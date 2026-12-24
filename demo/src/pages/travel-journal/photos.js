import { VIDEO_TYPES, IMAGE_TYPES, MAX_FILE_BYTES, VIDEO_LIMIT } from './diary.js';

export async function preparePhoto(file, signal) {
  const type = file.type || (/\.mov$/i.test(file.name || '') ? 'video/quicktime' : '');
  if (VIDEO_TYPES.has(type)) return prepareClip(file, type, signal);
  if (!IMAGE_TYPES.has(file.type)) throw new Error('请选择 JPG、PNG、WebP 或 AVIF 照片，或 MP4、MOV 视频。');
  if (file.size > MAX_FILE_BYTES) throw new Error('单张照片请小于 25 MB。');
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法处理照片，请换一张重试。');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('照片处理失败。')), 'image/webp', 0.86));
    return { id: crypto.randomUUID(), blob, caption: '' };
  } finally { bitmap.close(); }
}

// Decode one at a time on mobile; a bad clip must not discard its neighbours.
export async function prepareSelection(files, signal) {
  const photos = [], failures = [];
  for (const file of files) {
    signal.throwIfAborted();
    try { photos.push(await preparePhoto(file, signal)); }
    catch (error) {
      signal.throwIfAborted();
      failures.push(`${file.name}：${error.message || '无法读取文件'}`);
    }
  }
  return { photos, failures };
}

export function clipTime(seconds) {
  const whole = Math.max(1, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

async function prepareClip(file, type, signal) {
  if (!file.size || file.size > VIDEO_LIMIT) throw new Error('每段视频最大 100 MB。');
  const atom = await file.slice(4, 8).text();
  // Older QuickTime containers can start with a movie or media-data atom.
  if (atom !== 'ftyp' && !(type === 'video/quicktime' && ['moov', 'mdat', 'wide'].includes(atom))) {
    throw new Error('无法识别 MP4 或 MOV 视频。');
  }
  signal?.throwIfAborted();
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const blob = file.type === type ? file : file.slice(0, file.size, type);
  const source = URL.createObjectURL(blob);
  const stop = AbortSignal.timeout(20000);
  const cancel = signal ? AbortSignal.any([signal, stop]) : stop;
  let fail;
  try {
    // Assign handlers before src/currentTime (cached metadata and short seeks can be fast).
    const wait = (event, start) => new Promise((resolve, reject) => {
      cancel.throwIfAborted();
      fail = () => reject(new Error('无法读取视频画面，请尝试 H.264 编码的 MP4。'));
      video.onerror = fail;
      cancel.addEventListener('abort', fail, { once: true });
      video[event] = () => { cancel.removeEventListener('abort', fail); resolve(); };
      start();
    });
    video.preload = 'auto';
    await wait('onloadedmetadata', () => { video.src = source; });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) throw new Error('视频时长或画面无效。');
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (const fraction of [0.25, 0.55, 0.8]) {
      await wait('onseeked', () => { video.currentTime = video.duration * fraction; });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let visible = 0, samples = 0;
      for (let i = 0; i < data.length; i += 4 * 17) {
        const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
        if (data[i + 3] > 128 && light > 18 && light < 237) visible++;
        samples++;
      }
      if (visible > samples * 0.04) break;
    }
    const poster = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!poster) throw new Error('视频封面生成失败，请重试。');
    return { id: crypto.randomUUID(), blob, poster, duration: video.duration, caption: '' };
  } finally {
    cancel.removeEventListener('abort', fail);
    video.onseeked = video.onloadedmetadata = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(source);
  }
}
