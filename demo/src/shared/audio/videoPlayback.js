// Media events don't bubble. A detached player may never send its final pause
// to the document, so observe removals only while a video is playing.
export function watchVideoPlayback(root, onChange) {
  const playing = new Set();
  const removed = new MutationObserver(() => {
    for (const video of playing) {
      if (!video.isConnected) update(video, false);
    }
  });
  function update(video, active) {
    const wasPlaying = playing.size > 0;
    if (active) playing.add(video);
    else playing.delete(video);
    if (wasPlaying === (playing.size > 0)) return;
    if (playing.size) removed.observe(root, { childList: true, subtree: true });
    else removed.disconnect();
    onChange(playing.size > 0);
  }
  const handle = ({ target }) => {
    if (target instanceof HTMLVideoElement) update(target, !target.paused && !target.ended && !target.error);
  };
  const events = ['play', 'pause', 'ended', 'emptied', 'error'];
  for (const event of events) root.addEventListener(event, handle, true);
  for (const target of root.querySelectorAll('video')) handle({ target });
  return () => {
    removed.disconnect();
    for (const event of events) root.removeEventListener(event, handle, true);
    playing.clear();
  };
}
