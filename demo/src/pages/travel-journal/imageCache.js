// Keep only a bounded set of private image bytes in this open journal session.
// Queue signing and downloading together so a large album cannot flood FC.
export function createImageCache(read, signal, { concurrency = 3, maxBytes = 48 * 1024 ** 2 } = {}) {
  const cached = new Map();
  const pending = new Map();
  const queue = [];
  let active = 0, bytes = 0;

  function seed(hash, blob) {
    if (signal.aborted || cached.has(hash) || blob.size > maxBytes) return;
    while (bytes + blob.size > maxBytes && cached.size) {
      const key = cached.keys().next().value;
      bytes -= cached.get(key).size;
      cached.delete(key);
    }
    cached.set(hash, blob);
    bytes += blob.size;
  }
  function drain() {
    while (active < concurrency && queue.length) {
      const { hash, resolve, reject } = queue.shift();
      active++;
      Promise.resolve().then(() => {
        signal.throwIfAborted();
        return read(hash);
      }).then(blob => {
        signal.throwIfAborted();
        seed(hash, blob);
        return blob;
      }).finally(() => {
        active--;
        pending.delete(hash);
        drain();
      }).then(resolve, reject);
    }
  }
  signal.addEventListener('abort', () => {
    cached.clear();
    bytes = 0;
    for (const task of queue.splice(0)) {
      pending.delete(task.hash);
      task.reject(signal.reason);
    }
  }, { once: true });

  const get = hash => {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (cached.has(hash)) {
      const blob = cached.get(hash);
      cached.delete(hash);
      cached.set(hash, blob);
      return Promise.resolve(blob);
    }
    if (pending.has(hash)) return pending.get(hash);
    const promise = new Promise((resolve, reject) => queue.push({ hash, resolve, reject }));
    pending.set(hash, promise);
    drain();
    return promise;
  };
  return Object.assign(get, { seed });
}
