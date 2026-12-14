// Only OpenFreeMap's public TileJSON and versioned vector tiles go through this
// protocol. Keep evictable map data completely separate from the user's journal.
const origin = 'https://tiles.openfreemap.org';
const protocol = 'traveltiles';
const prefix = protocol + '://';
const source = origin + '/planet';
const tile = /^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\d+\/\d+\/\d+\.pbf$/;
const hour = 3600 * 1000;
const daily = 24 * hour;
const maxSize = 512 * 1024;

export function mapRequest(url, type) {
  if (typeof AbortSignal.any !== 'function') return { url };
  if ((type === 'Source' && url === source) || (type === 'Tile' && tile.test(url))) {
    return { url: prefix + url.slice('https://'.length) };
  }
  return { url };
}

function openStore(factory) {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const dbFactory = factory === undefined ? globalThis.indexedDB : factory;
    const request = dbFactory.open('uu-travel-map-cache', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('tiles').createIndex('saved', 'saved');
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onblocked = () => { blocked = true; reject(new Error('地图缓存暂不可用')); };
    request.onerror = () => reject(request.error);
  });
}

function lookup(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('tiles').objectStore('tiles').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// FIFO eviction, at most 128 x 512 KiB by default. A key cursor never reads
// old tile payloads into memory. The transaction clones data before worker transfer.
function remember(db, key, entry, limit) {
  const store = db.transaction('tiles', 'readwrite').objectStore('tiles');
  if (!entry) { store.delete(key); return; }
  store.put(entry, key);
  const count = store.count();
  count.onsuccess = () => {
    let excess = count.result - limit;
    if (excess <= 0) return;
    const oldest = store.index('saved').openKeyCursor();
    oldest.onsuccess = () => {
      const cursor = oldest.result;
      if (!cursor) return;
      store.delete(cursor.primaryKey);
      if (--excess > 0) cursor.continue();
    };
  };
}

function lifetime(response, isSource) {
  const cache = response.headers.get('cache-control') || '';
  if (/no-store|private|no-cache/i.test(cache)) return 0;
  const seconds = cache.match(/\bmax-age=(\d+)/i)?.[1];
  const cap = isSource ? hour : 30 * daily;
  return seconds === undefined ? cap : Math.min(cap, Number(seconds) * 1000);
}

export function createTileCache({ indexedDB, fetcher = fetch, now = Date.now, limit = 128 } = {}) {
  const opening = openStore(indexedDB).catch(() => null);
  const lifetimeController = new AbortController();
  const refreshing = new Set();
  const session = lifetimeController.signal;

  async function download(url, db, signal) {
    const response = await fetcher(url, { signal, credentials: 'omit', redirect: 'error' });
    if (!response.ok) throw new Error('地图数据请求失败');
    const isSource = url === source;
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    let data = bytes;
    if (isSource) {
      data = JSON.parse(new TextDecoder().decode(bytes));
      if (!Array.isArray(data?.tiles) || !data.tiles.length ||
          !data.tiles.every(template => typeof template === 'string' && tile.test(template.replace('{z}/{x}/{y}', '0/0/0')))) {
        throw new Error('底图目录格式无效');
      }
    } else if (bytes.byteLength && new Uint8Array(bytes)[0] !== 0x1a) {
      // OpenMapTiles PBF starts with the repeated layer field. Never cache an HTML error page.
      throw new Error('底图分块格式无效');
    }
    const ttl = lifetime(response, isSource);
    const saved = now();
    const entry = ttl && bytes.byteLength <= maxSize ? { data, saved, expires: saved + ttl } : null;
    if (db) {
      try { remember(db, url, entry, limit); } catch { /* Quota/privacy settings cannot block rendering. */ }
    }
    return { data };
  }

  async function load({ url }, controller) {
    if (!url.startsWith(prefix)) throw new Error('地图请求地址无效');
    const key = 'https://' + url.slice(prefix.length);
    if (key !== source && !tile.test(key)) throw new Error('地图请求地址无效');
    const signal = AbortSignal.any([session, controller.signal]);
    signal.throwIfAborted();
    const db = await opening;
    const cached = db && await lookup(db, key).catch(() => null);
    signal.throwIfAborted();
    if (cached && now() < cached.expires + 7 * daily) {
      if (now() >= cached.expires && !refreshing.has(key)) {
        refreshing.add(key);
        download(key, db, session).catch(() => {}).finally(() => refreshing.delete(key));
      }
      return { data: cached.data };
    }
    return download(key, db, signal);
  }

  return {
    load,
    dispose() {
      lifetimeController.abort();
      opening.then(db => db?.close());
    },
  };
}

export function installTileCache({ addProtocol, removeProtocol }) {
  const cache = createTileCache();
  addProtocol(protocol, cache.load);
  return () => {
    removeProtocol(protocol);
    cache.dispose();
  };
}
