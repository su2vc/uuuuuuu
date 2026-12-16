// Chrome may fetch several MB just to show the first frame. Skip clips scrolled
// past quickly and leave the connection to the active player.
export function observeVideoPreload(video, onNear, Observer = globalThis.IntersectionObserver, clock = globalThis) {
  if (!Observer || globalThis.navigator?.connection?.saveData) return () => {};
  let disposed = false;
  let timer;
  const root = video.closest('.memories');
  function dispose() {
    disposed = true;
    clock.clearTimeout(timer);
    observer.disconnect();
  }
  const observer = new Observer(entries => {
    if (disposed) return;
    clock.clearTimeout(timer);
    if (entries.at(-1).intersectionRatio < .5) return;
    timer = clock.setTimeout(() => {
      if (disposed) return;
      if (Array.from(root.querySelectorAll('video')).some(clip => !clip.paused)) return;
      dispose();
      onNear();
    }, 220);
  }, { root, threshold: .5 });
  observer.observe(video);
  return dispose;
}
