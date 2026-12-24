// Optional, disposable cache of immutable objects, never a source of authentication.
export function deviceCache(api) {
  const name = `travel-device-v1:${api}`;
  const limit = 64 * 1024 ** 2;
  let queue = Promise.resolve();
  function enabled() {
    try { return !!globalThis.caches && localStorage.getItem(name) === 'on'; } catch { return false; }
  }
  const path = (kind, hash) => `${location.origin}/__travel_cache__/${kind}/${hash}`;
  return {
    get enabled() { return enabled(); },
    async toggle(on) {
      if (!globalThis.caches) throw new Error('此浏览器无法使用设备缓存');
      if (on) localStorage.setItem(name, 'on'); else localStorage.removeItem(name);
      if (!on) { await queue; await caches.delete(name); }
    },
    async read(kind, hash) {
      if (enabled()) try {
        const response = await (await caches.open(name)).match(path(kind, hash));
        if (response && enabled()) return await response.blob();
      } catch { /* cache miss */ }
    },
    put(kind, hash, blob) {
      if (!enabled() || blob.size > limit) return;
      queue = queue.then(async () => {
        if (!enabled()) return;
        const cache = await caches.open(name);
        // Trim oldest insertions using response headers, not image bodies.
        const key = path(kind, hash);
        await cache.put(key, new Response(blob, { headers: { 'content-length': String(blob.size) } }));
        const keys = await cache.keys();
        let total = 0;
        for (const request of keys.reverse()) {
          const entry = await cache.match(request);
          total += Number(entry?.headers.get('content-length') || 0);
          if (total > limit) await cache.delete(request);
        }
      }).catch(() => {});
    },
  };
}
