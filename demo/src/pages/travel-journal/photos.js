import { IMAGE_TYPES, MAX_FILE_BYTES, VIDEO_LIMIT } from './diary.js';

export async function preparePhoto(file, signal) {
  if (file.type === 'video/mp4') return prepareClip(file, signal);
  if (!IMAGE_TYPES.has(file.type)) throw new Error('请选择 JPG、PNG、WebP 或 AVIF 照片，或 MP4 视频。');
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
    return { id: crypto.randomUUID(), blob, caption: file.name.replace(/\.[^.]+$/, '') };
  } finally { bitmap.close(); }
}

export function clipTime(seconds) {
  const whole = Math.max(1, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

async function prepareClip(file, signal) {
  if (!file.size || file.size > VIDEO_LIMIT) throw new Error('每段 MP4 视频最大 100 MB。');
  if (await file.slice(4, 8).text() !== 'ftyp') throw new Error('无法识别 MP4 视频。');
  signal?.throwIfAborted();
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const source = URL.createObjectURL(file);
  const stop = AbortSignal.timeout(20000);
  const cancel = signal ? AbortSignal.any([signal, stop]) : stop;
  let fail;
  try {
    await new Promise((resolve, reject) => {
      fail = () => reject(new Error('无法读取视频画面，请尝试 H.264 编码的 MP4。'));
      video.onerror = fail;
      cancel.addEventListener('abort', fail, { once: true });
      video.onloadedmetadata = () => {
        if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) return fail();
        video.currentTime = Math.min(0.4, video.duration / 2);
      };
      video.onseeked = resolve;
      video.src = source;
    });
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const poster = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!poster) throw new Error('视频封面生成失败，请重试。');
    return { id: crypto.randomUUID(), blob: file.slice(0, file.size, 'video/mp4'), poster, duration: video.duration, caption: '' };
  } finally {
    cancel.removeEventListener('abort', fail);
    video.onseeked = video.onloadedmetadata = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(source);
  }
}
