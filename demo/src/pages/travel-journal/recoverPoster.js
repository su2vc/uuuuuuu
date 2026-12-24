// A successful upload never depends on this local, best-effort preview cache.
const legacyTile = 'e455eed02aa8d9386af3578b09ab73f178006af4e45aae4f06687be4c649b5a3';
const memory = new Map(), watchers = new Map();
let tail = Promise.resolve();
const limit = 40;
export function posterKey(photo) {
  if (!photo?.blob || !(photo.pendingPoster === true || photo.poster?.hash === legacyTile)) return null;
  return photo.blob.hash || `draft:${photo.id}:${photo.blob.size}`;
}
export const cachedPoster = key => memory.get(key);
const cachePath = key => new URL(`./__travel_local_posters__/${encodeURIComponent(key)}`, location.href).href.split('#')[0];
function publish(key, url) {
  memory.set(key, url);
  if (memory.size > limit) memory.delete(memory.keys().next().value);
  for (const entry of watchers.get(key) || []) entry.show(url);
}
async function draw(video, key, active) {
  if (!active() || !video.videoWidth || video.readyState < 2) return false;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.78);
  if (!url.startsWith('data:image/') || !active()) return false;
  publish(key, url);
  // Persist only verified remote content identities, never signed URLs or video bytes.
  if (!key.startsWith('draft:')) try {
    const cache = await caches.open('travel-local-posters-v1');
    await cache.put(cachePath(key), new Response(url));
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(old);
  } catch { /* Private browsing and quota errors leave the session cache usable. */ }
  return true;
}
export function captureOnPlayback(video, key) {
  let active = true, frame;
  const take = () => { void draw(video, key, () => active).catch(() => {}); };
  const playing = () => {
    if (video.requestVideoFrameCallback) frame = video.requestVideoFrameCallback(take);
    else video.addEventListener('timeupdate', take, { once: true });
  };
  video.addEventListener('playing', playing, { once: true });
  return () => { active = false; video.removeEventListener('playing', playing); video.removeEventListener('timeupdate', take); if (frame != null) video.cancelVideoFrameCallback(frame); };
}
async function recover(key, source, signal) {
  if (!key.startsWith('draft:')) try {
    const cached = await (await caches.open('travel-local-posters-v1')).match(cachePath(key));
    if (cached) { const url = await cached.text(); if (!signal.aborted) publish(key, url); return; }
  } catch { /* Storage is optional. */ }
  if (signal.aborted || memory.has(key)) return;
  const local = source instanceof Blob;
  const url = local ? URL.createObjectURL(source) : await source.url();
  const video = document.createElement('video');
  let seek, timeout;
  try {
    signal.throwIfAborted();
    video.muted = video.playsInline = true;
    video.crossOrigin = 'anonymous'; video.preload = 'auto';
    await new Promise(resolve => {
      const finish = () => { signal.removeEventListener('abort', finish); resolve(); };
      signal.addEventListener('abort', finish, { once: true });
      video.onerror = finish;
      video.onloadeddata = video.onseeked = () => { if (video.readyState >= 2) finish(); };
      // Metadata can arrive late over cellular. Start the fallback seek timer
      // from metadata, not from the instant the signed URL was assigned.
      video.onloadedmetadata = () => {
        seek = setTimeout(() => {
          if (video.readyState >= 2) finish();
          else if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = Math.min(.4, video.duration / 2);
        }, 350);
      };
      timeout = setTimeout(finish, 5500);
      video.src = url;
    });
    await draw(video, key, () => !signal.aborted && !memory.has(key));
  } finally {
    clearTimeout(seek); clearTimeout(timeout);
    video.onloadedmetadata = video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src'); video.load(); if (local) URL.revokeObjectURL(url);
  }
}
export function watchPoster(element, key, source, show) {
  const group = watchers.get(key) || new Set(); watchers.set(key, group);
  const entry = { show, visible: false }; group.add(entry);
  const visible = () => [...group].some(item => item.visible);
  const update = value => {
    entry.visible = value;
    if (!visible()) { group.task?.abort(); return; }
    if (memory.has(key)) { show(memory.get(key)); return; }
    if (group.task && !group.task.signal.aborted) return;
    const task = group.task = new AbortController();
    tail = tail.then(() => !task.signal.aborted && recover(key, source, task.signal)).catch(() => {});
  };
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([item]) => update(item.isIntersecting)) : null;
  if (observer) observer.observe(element); else update(true);
  return () => { observer?.disconnect(); group.delete(entry); if (!visible()) group.task?.abort(); if (!group.size) watchers.delete(key); };
}
