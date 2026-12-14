import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { createTileCache, mapRequest, installTileCache } from '../src/pages/travel-journal/map/tileCache.js';

const source = 'https://tiles.openfreemap.org/planet';
const template = source + '/20261122_124456_pt/{z}/{x}/{y}.pbf';
const tile = index => template.replace('{z}/{x}/{y}', '3/' + index + '/0');
const url = path => mapRequest(path, path === source ? 'Source' : 'Tile');
const read = (cache, path, controller = new AbortController()) => cache.load(url(path), controller).then(row => row.data);
const response = (path, ttl = 'public, max-age=3600') => new Response(
  path === source ? JSON.stringify({ tiles: [template] }) : new Uint8Array([26, 0]),
  { headers: { 'cache-control': ttl } },
);

test('only direct public tile and source requests are routed through this protocol', async () => {
  assert.match(url(source).url, /^traveltiles:/);
  assert.match(url(tile(1)).url, /^traveltiles:/);
  for (const path of ['https://oss.example.com/private', tile(2) + '?sig=x', source + '/evil', 'blob:http://localhost/1']) {
    assert.equal(url(path).url, path);
  }
  assert.equal(mapRequest(tile(2), 'Image').url, tile(2));
  let called = false;
  const cache = createTileCache({ indexedDB: null, fetcher: () => { called = true; } });
  await assert.rejects(cache.load({ url: 'traveltiles://other.test/path' }, new AbortController()));
  assert.equal(called, false);
  cache.dispose();
});

test('a cold start persists TileJSON and vector bytes before worker transfer, a warm start makes zero requests', async () => {
  const indexedDB = new IDBFactory();
  let requests = 0;
  const first = createTileCache({ indexedDB, fetcher: async path => { requests++; return response(path); } });
  const metadata = await read(first, source);
  assert.deepEqual(metadata.tiles, [template]);
  metadata.tiles.length = 0; // MapLibre mutates TileJSON options after reading.
  const bytes = await read(first, tile(1));
  structuredClone(bytes, { transfer: [bytes] });
  first.dispose();
  assert.equal(requests, 2);
  const next = createTileCache({ indexedDB, fetcher: async () => { requests++; throw new Error('offline'); } });
  assert.deepEqual((await read(next, source)).tiles, [template]);
  assert.deepEqual([...new Uint8Array(await read(next, tile(1)))], [26, 0]);
  assert.equal(requests, 2);
  await assert.rejects(read(next, tile(1).replace('20261122', '20261214')), /offline/);
  next.dispose();
});

test('stale metadata can be used while refresh is offline, with a hard expiry and cleanup on exit', async () => {
  const indexedDB = new IDBFactory();
  let time = 0, calls = 0, aborted = false;
  const cache = createTileCache({ indexedDB, now: () => time, fetcher: async (path, { signal }) => {
    if (++calls === 1) return response(path);
    if (calls > 2) throw new Error('expired');
    return new Promise((_, reject) => signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }));
  } });
  await read(cache, source);
  time += 3600 * 1000;
  assert.deepEqual((await read(cache, source)).tiles, [template]);
  await read(cache, source);
  assert.equal(calls, 2);
  time += 8 * 86400 * 1000;
  await assert.rejects(read(cache, source), /expired/);
  cache.dispose();
  assert.ok(aborted);
});

test('FIFO bound, invalid response, no-store and unavailable IndexedDB do not break later network loads', async () => {
  const indexedDB = new IDBFactory();
  let time = 0;
  const calls = [];
  const cache = createTileCache({ indexedDB, limit: 2, now: () => ++time, fetcher: async path => {
    calls.push(path);
    if (path === tile(4)) return response(path, 'no-store');
    if (path === tile(5)) return new Response('<html>error</html>');
    if (path === tile(6)) return new Response('', { status: 500 });
    return response(path);
  } });
  for (const index of [0, 1, 2, 2, 1, 0, 4, 4]) await read(cache, tile(index));
  assert.deepEqual(calls, [0, 1, 2, 0, 4, 4].map(tile));
  for (const index of [5, 5, 6, 6]) await assert.rejects(read(cache, tile(index)));
  assert.equal(calls.length, 10);
  cache.dispose();
  const denied = createTileCache({ indexedDB: null, fetcher: async path => response(path) });
  assert.equal((await read(denied, tile(3))).byteLength, 2);
  const cancel = new AbortController();
  cancel.abort();
  await assert.rejects(read(denied, tile(3), cancel), { name: 'AbortError' });
  denied.dispose();
});

test('the page unregisters the custom protocol and cancels work on unmount', async () => {
  const protocols = new Map();
  const release = installTileCache({
    addProtocol: (name, load) => protocols.set(name, load),
    removeProtocol: name => protocols.delete(name),
  });
  const load = protocols.get('traveltiles');
  release();
  assert.equal(protocols.size, 0);
  await assert.rejects(load(url(source), new AbortController()), { name: 'AbortError' });
});

test('storage writes failing due to quota do not block map data', async () => {
  const db = {
    transaction(_name, mode) {
      if (mode === 'readwrite') throw new DOMException('full', 'QuotaExceededError');
      return { objectStore: () => ({ get() {
        const result = {};
        queueMicrotask(() => result.onsuccess());
        return result;
      } }) };
    },
    close() {},
  };
  const cache = createTileCache({ indexedDB: { open() {
    const request = { result: db };
    queueMicrotask(() => request.onsuccess());
    return request;
  } }, fetcher: async path => response(path) });
  assert.equal((await read(cache, tile(1))).byteLength, 2);
  cache.dispose();
});
