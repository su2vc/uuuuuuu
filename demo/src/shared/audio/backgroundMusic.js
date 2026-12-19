import { arrange } from './scores.js';

export function createBackgroundMusic({ getContext, canPlay, onBlocked = () => {} }) {
  let theme = 'default';
  let { beat, duration, score } = arrange(theme);
  let enabled = true, entered = false, disposed = false, running = false;
  let context, master, timer, cleanup, generation = 0, position = 0, origin = 0, cursor = 0, cycle = 0;
  const voices = new Set();
  const clearVoices = () => {
    clearTimeout(cleanup);
    for (const source of voices) { try { source.stop(); } catch { /* Already ended. */ } }
    voices.clear();
  };
  const pause = (immediate = false) => {
    generation++;
    clearInterval(timer);
    if (running) position = Math.max(0, context.currentTime - origin) % duration;
    running = false;
    if (!master) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(0, context.currentTime, immediate ? .001 : .035);
    clearTimeout(cleanup);
    if (immediate) clearVoices();
    else cleanup = setTimeout(clearVoices, 180);
  };
  const note = (event, when) => {
    const source = context.createOscillator(), gain = context.createGain();
    source.type = event.wave ?? (event.note < 55 ? 'sine' : 'triangle');
    source.frequency.value = 440 * 2 ** ((event.note - 69) / 12);
    const length = event.length * beat;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(event.volume, when + (event.attack ?? .025));
    gain.gain.exponentialRampToValueAtTime(.0001, when + length);
    source.connect(gain).connect(master);
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); gain.disconnect(); };
    source.start(when);
    source.stop(when + length + .02);
  };
  const tick = () => {
    if (!canPlay()) { pause(); return; }
    // Only schedule 200ms ahead; a hidden/blocked page never queues a backlog.
    const horizon = context.currentTime + .2;
    while (origin + cycle * duration + score[cursor].at * beat < horizon) {
      const event = score[cursor], when = origin + cycle * duration + event.at * beat;
      if (when >= context.currentTime) note(event, when);
      if (++cursor === score.length) { cursor = 0; cycle++; }
    }
  };
  const sync = () => {
    if (disposed) return;
    if (!enabled || !entered || !canPlay()) { pause(); return; }
    if (running) return;
    const current = ++generation;
    try {
      context = getContext();
      if (!context) { enabled = false; onBlocked(); return; }
      const start = () => {
        if (current !== generation || disposed || !enabled || !entered || !canPlay()) return;
        if (context.state !== 'running') return;
        clearVoices();
        master ||= context.createGain();
        master.disconnect();
        master.connect(context.destination);
        master.gain.cancelScheduledValues(context.currentTime);
        master.gain.setValueAtTime(0, context.currentTime);
        master.gain.linearRampToValueAtTime(.55, context.currentTime + .7);
        origin = context.currentTime + .04 - position;
        cycle = 0;
        cursor = score.findIndex(event => event.at * beat >= position);
        if (cursor < 0) { cursor = 0; cycle = 1; }
        running = true;
        tick();
        timer = setInterval(tick, 80);
      };
      // Always enqueue resume, including a fast return while suspend is pending.
      context.resume().then(start).catch(error => {
        if (current !== generation || disposed || error.name === 'NotAllowedError' || context.state === 'suspended') return;
        enabled = false;
        onBlocked();
      });
    } catch { enabled = false; onBlocked(); }
  };
  return {
    sync,
    retry() {
      if (entered && enabled && !running && canPlay()) sync();
    },
    pause,
    setEntered(value, id = theme) {
      if (id !== theme) {
        pause(true);
        theme = id;
        ({ beat, duration, score } = arrange(theme));
        position = 0;
      }
      entered = value;
      sync();
    },
    setEnabled(value) { enabled = value; sync(); },
    dispose() { disposed = true; pause(true); master?.disconnect(); }
  };
}
