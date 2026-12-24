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
  if (seconds === null) return '视频';
  const whole = Math.max(1, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// Small reusable play tile, independent of the device's image/video encoders.
let placeholder;
function genericClipPoster() {
  return placeholder ??= new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAA0ElEQVR4nO3QsQ0CUQDD0BuPEejZmyEoqG8D6L4dyZIHSN71eD3rRxe+QF5AAQUUUEDiAgoooIACEhdQQAEFFJC4gJRA388bf24HWjEigSaYeCA5kwVIayQCcjLpgGxGRiAVkxdIYqQGMjANALFGG0Ag0xIQYjQGdJ5pEuik0STQyaljQOenLgEhUzeAkJEzQKCOHYilsQPhNF4gHEUNhIt4gXALNRAO4QXCCbxA+Hk1EP5cDTRUQAEFFFBA4gIKKKCAAhIXUEABBRSQuID+dAPrtYtfNtnuDgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], { type: 'image/png' });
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
  const stop = AbortSignal.timeout(3500);
  const cancel = signal ? AbortSignal.any([signal, stop]) : stop;
  let fail;
  try {
    video.preload = 'auto';
    // Keep playback paused at the beginning. loadeddata (unlike metadata or
    // seeked) means the current frame is available to drawImage.
    await new Promise((resolve, reject) => {
      cancel.throwIfAborted();
      fail = () => reject(new Error('无法读取视频画面，请尝试 H.264 编码的 MP4。'));
      video.onerror = fail;
      cancel.addEventListener('abort', fail, { once: true });
      video.onloadeddata = () => { if (video.readyState >= 2) resolve(); };
      video.src = source;
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) throw new Error('视频时长或画面无效。');
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const poster = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!poster) throw new Error('视频封面生成失败，请重试。');
    return { id: crypto.randomUUID(), blob, poster, duration: video.duration, caption: '' };
  } catch {
    // The original passes the container and size checks above. A local decoder
    // or canvas failure should not decide whether the file can be stored.
    signal?.throwIfAborted();
    return { id: crypto.randomUUID(), blob, poster: genericClipPoster(), pendingPoster: true,
      duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null, caption: '' };
  } finally {
    cancel.removeEventListener('abort', fail);
    video.onloadeddata = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(source);
  }
}
