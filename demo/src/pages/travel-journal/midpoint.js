// This element is dedicated to poster extraction. Never seek the visible player.
export function loadMidpoint(video, src, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let sought = false;
    const finish = error => {
      signal.removeEventListener('abort', abort);
      video.onloadedmetadata = video.onloadeddata = video.onseeked = video.onerror = null;
      if (error) reject(error); else resolve();
    };
    const abort = () => finish(signal.reason);
    const ready = () => { if (sought && !video.seeking && video.readyState >= 2) finish(); };
    video.onerror = () => finish(new Error('视频画面暂不可读'));
    video.onloadedmetadata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return finish(new Error('视频时长无效'));
      try { video.currentTime = video.duration / 2; } catch (error) { finish(error); }
    };
    video.onseeked = () => { sought = true; ready(); };
    video.onloadeddata = ready;
    signal.addEventListener('abort', abort, { once: true });
    video.src = src;
  });
}
