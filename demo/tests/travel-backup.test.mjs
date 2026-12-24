import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { run, authorize, storageOptions } from '../fc/travel-journal/index.mjs';
import { createJournalClient } from '../src/pages/travel-journal/cloud.js';
import { createImageCache } from '../src/pages/travel-journal/imageCache.js';
import { exampleRecords } from './travel-fixtures.mjs';
import { cleanRecord } from '../src/pages/travel-journal/records.js';
import { clipTime, preparePhoto, prepareSelection } from '../src/pages/travel-journal/photos.js';
import { exportFile, importFile, pack, unpack } from '../src/pages/travel-journal/archive.js';
import { prepareImport, encodeBackup } from '../src/pages/travel-journal/storage.js';

const picture = () => new Blob(['still'], { type: 'image/webp' });
const clip = () => ({ id: 'boat', caption: '轮渡', duration: 65.7, poster: picture(), blob: new Blob(['movie'], { type: 'video/mp4' }) });
const trip = () => cleanRecord({ ...exampleRecords[0], id: 'trip', isExample: false, days: [
  { id: 'd', date: '2026-01-02', entries: [{ id: 'e', time: '09:15', note: '风起', photos: [clip(), { id: 'img', blob: picture() }] }] },
] });

test('mixed clips and stills keep order, poster, text and bytes through binary restore', async () => {
  const original = trip();
  const { extension, file } = await exportFile([original]);
  assert.equal(extension, 'travel');
  await assert.rejects(encodeBackup([original]), /travel/);
  const [saved] = prepareImport(await importFile(file));
  assert.notEqual(saved.id, original.id);
  assert.equal(saved.days[0].entries[0].time, '09:15');
  assert.equal(saved.note, '风起');
  assert.equal(saved.photos[0].caption, '轮渡');
  assert.equal(clipTime(saved.photos[0].duration), '1:06');
  assert.equal(await saved.photos[0].blob.text(), 'movie');
  assert.equal(await saved.photos[0].poster.text(), 'still');
  assert.equal(await saved.photos[1].blob.text(), 'still');
});

test('deduplicate binary attachments and reject damaged or incomplete archives', async () => {
  const row = trip();
  const { manifest, files } = await pack([row]);
  assert.equal(files.size, 2);
  const wire = JSON.parse(await manifest.text());
  assert.equal(wire.records[0].photos, undefined);
  assert.equal(wire.records[0].note, undefined);
  assert.equal(row.photos[0].blob.type, 'video/mp4');
  await assert.rejects(unpack(manifest, () => new Blob(['wrong'])), /不完整/);
  const { file } = await exportFile([row]);
  await assert.rejects(importFile(file.slice(0, -1)), /不完整/);
  await assert.rejects(importFile(new Blob([file, 'junk'])), /不完整/);
  const legacy = await exportFile([cleanRecord(exampleRecords[1])]);
  assert.equal(legacy.extension, 'json');
  assert.equal((await importFile(legacy.file))[0].place, '大理');
});

test('invalid or oversized clips, missing posters, and non-image posters are rejected', async () => {
  for (const patch of [{ duration: 0 }, { poster: null }, { poster: new Blob(['x'], { type: 'text/html' }) }]) {
    const record = trip();
    Object.assign(record.photos[0], patch);
    assert.throws(() => cleanRecord(record), /视频/);
  }
  await assert.rejects(preparePhoto({ type: 'video/mp4', size: 101 * 1024 ** 2 }), /100 MB/);
  await assert.rejects(preparePhoto(new Blob(['invalid'], { type: 'video/mp4' })), /识别/);
});

test('new travel photos have an empty caption regardless of the filename', async t => {
  const output = picture();
  const bitmap = { width: 900, height: 1600, close: t.mock.fn() };
  const canvas = { getContext: () => ({ drawImage() {} }), toBlob: callback => callback(output) };
  const originalBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => bitmap });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } });
  t.after(() => {
    if (originalBitmap) Object.defineProperty(globalThis, 'createImageBitmap', originalBitmap);
    else delete globalThis.createImageBitmap;
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
  });
  const photo = await preparePhoto(new File(['image'], '1.png', { type: 'image/png' }));
  assert.equal(photo.caption, '');
  assert.equal(photo.blob, output);
  assert.equal(bitmap.close.mock.callCount(), 1);
});

const origin = 'https://example.com';
const endpoint = 'https://api.example.com/';
const password = 'Test-Only-Password1!';
const env = { TRAVEL_ORIGIN: origin };
const header = value => ({ origin, authorization: 'Basic ' + btoa(value) });

test('travel-api owns password rotation while the function checks origin and account', () => {
  const good = header('travel-owner:' + password);
  authorize(good, env);
  authorize(header('travel-owner:' + password + 'x'), env);
  assert.throws(() => authorize(good, {}), { status: 503 });
  assert.throws(() => authorize({ ...good, origin: 'https://other.example' }, env), { status: 403 });
  for (const request of [{ origin }, { origin, authorization: 'Bearer token' },
    { origin, authorization: good.authorization + '!' }, header('travel-owner:'),
    header('travel-owner-other:' + password), header('album-editor:' + password)]) {
    assert.throws(() => authorize(request, env), { status: 401 });
  }
});

test('FC rejects the album bucket and invalid signing inputs', async () => {
  const config = { TRAVEL_BUCKET: 'travel-only', TRAVEL_REGION: 'oss-cn-shanghai', TRAVEL_MEDIA_HOST: 'travel.example.com', ALIBABA_CLOUD_SECURITY_TOKEN: 'token' };
  assert.equal(storageOptions(config).cname, true);
  assert.throws(() => storageOptions({ ...config, TRAVEL_BUCKET: 'uu-memories-1' }));
  const request = { action: 'upload', kind: 'media', type: 'video/mp4', size: 2, hash: 'a'.repeat(64) };
  for (const patch of [{ action: 'delete' }, { hash: '../album' }, { type: 'text/html' }, { size: 0 }, { size: 101 * 1024 ** 2 }, { kind: 'snapshot' }]) {
    await assert.rejects(run({}, { ...request, ...patch }), error => error.status === 400);
  }
  assert.throws(() => createJournalClient('http://example.com', password));
});

function simulatedService() {
  const storage = new Map(), writes = [];
  const oss = {
    async head(key) {
      if (!storage.has(key)) throw Object.assign(new Error(), { status: 404 });
      return { res: { headers: { 'content-length': storage.get(key).size } } };
    },
    async get(key) {
      if (!storage.has(key)) throw Object.assign(new Error(), { code: 'NoSuchKey' });
      return { content: Buffer.from(await storage.get(key).arrayBuffer()) };
    },
    async append(key, bytes, { position }) {
      assert.equal(key, 'travel-journal/v1/revisions.log');
      const file = storage.get(key) || new Blob();
      if (file.size !== +position) throw Object.assign(new Error(), { code: 'PositionNotEqualToLength' });
      storage.set(key, new Blob([file, bytes]));
    },
    async signatureUrlV4(method, seconds, options, key, additional) {
      assert.match(key, /^travel-journal\/v1\/(media\/[0-9a-f]{64}|snapshots\/[0-9a-f]{64}\.json)$/);
      if (method === 'PUT') {
        assert.equal(options.headers['x-oss-forbid-overwrite'], 'true');
        assert.deepEqual(additional, ['content-length']);
      }
      assert.ok(seconds <= 600);
      return 'https://storage.example.com/' + key;
    },
  };
  const state = { storage, writes, actions: [], fail: false };
  state.connect = () => createJournalClient(endpoint, password, async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    if (url === endpoint) {
      authorize({ origin, authorization: options.headers.Authorization }, env);
      assert.ok(!options.body.includes('风起'));
      try {
        const request = JSON.parse(options.body);
        state.actions.push(request.action);
        if (request.action === 'commit' && state.stopBeforeCommit) throw new TypeError('离线');
        const result = await run(oss, request);
        if (request.action === 'commit' && state.loseResponse) throw new Error('响应中断');
        return Response.json(result);
      }
      catch (error) {
        if (!error.status) throw error;
        return Response.json({ error: error.message }, { status: error.status });
      }
    }
    assert.equal(options.headers?.Authorization, undefined);
    const key = new URL(url).pathname.slice(1);
    if (options.method === 'PUT') {
      if (state.fail && writes.length === 1) return new Response('', { status: 500 });
      assert.equal(options.headers['x-oss-forbid-overwrite'], 'true');
      assert.equal(storage.has(key), false);
      assert.equal(options.headers['Content-Type'], options.body.type);
      storage.set(key, options.body);
      writes.push(key);
      if (state.losePutResponse) {
        state.losePutResponse = false;
        throw new TypeError('上传响应丢失');
      }
    }
    if (options.method !== 'PUT' && state.failRead) {
      state.failRead = false;
      throw new TypeError('下载响应丢失');
    }
    if (options.method !== 'PUT' && key.includes('/media/') && state.expiredLink) {
      state.expiredLink = false;
      return new Response('', { status: 403 });
    }
    if (options.method !== 'PUT' && key.includes('/media/')) state.mediaReads++;
    return new Response(storage.get(key));
  });
  state.mediaReads = 0;
  state.oss = oss;
  return state;
}

test('partial uploads stay invisible, retry skips completed bytes, other devices open the latest trip without preloading media', async () => {
  const service = simulatedService();
  const { storage, writes, connect } = service;
  const first = connect();
  await assert.rejects(first.write([trip()]));
  assert.deepEqual(await first.list(), []);
  const save = () => first.write([trip(), { ...trip(), id: 'two', title: '第二趟' }]);
  service.fail = true;
  await assert.rejects(save(), /上传中断/);
  assert.deepEqual(await connect().list(), []);
  service.fail = false;
  await save();
  assert.equal(writes.length, 3);
  assert.match(writes.at(-1), /snapshots/);
  const second = connect();
  const rows = await second.list();
  assert.deepEqual(rows.map(row => row.title), [trip().title, '第二趟']);
  assert.equal(service.mediaReads, 0);
  assert.equal((await rows[0].photos[0].blob.url()).startsWith('https://storage.example.com/'), true);
  await second.write([{ ...rows[0], title: '新标题' }]);
  const reopened = await connect().list();
  assert.deepEqual(reopened.map(row => row.title), ['新标题', '第二趟']);
  assert.equal(service.mediaReads, 0);
  assert.equal(writes.filter(key => key.includes('/media/')).length, 2);
  assert.equal(await (await second.materialize())[0].photos[0].blob.text(), 'movie');
  storage.set(writes[0], new Blob(['wrong']));
  await assert.rejects(second.materialize(), /不完整/);
  storage.set(writes.at(-1), new Blob(['{}']));
  await assert.rejects(connect().list(), /日记没能完整读取/);
});

test('verifying a lost commit response and saving unchanged rows never duplicate a revision', async () => {
  const service = simulatedService();
  const client = service.connect();
  await client.list();
  const draft = trip();
  service.loseResponse = true;
  const saved = await client.write([draft]);
  assert.equal(saved[0].id, draft.id);
  assert.deepEqual(service.actions.slice(-2), ['commit', 'current']);
  service.loseResponse = false;
  const rows = await client.write([draft]);
  await client.write(rows);
  assert.equal(service.storage.get('travel-journal/v1/revisions.log').size, 65);
  assert.equal(service.writes.filter(key => key.includes('/snapshots/')).length, 1);
});

test('stale saves are rejected, a copy preserves the latest cloud changes and the original draft', async () => {
  const { connect } = simulatedService();
  const phone = connect(), desktop = connect();
  await phone.list();
  await phone.write([trip()]);
  const [draft] = await desktop.list();
  await phone.write([{ ...trip(), title: '手机修改' }]);
  await assert.rejects(desktop.write([{ ...draft, title: '电脑修改' }]), { name: 'ConflictError' });
  assert.equal((await desktop.list())[0].title, '手机修改');
  await desktop.write([{ ...draft, id: 'copy', title: '电脑修改' }]);
  const rows = await phone.list();
  assert.deepEqual(rows.map(r => r.title), ['电脑修改', '手机修改']);
});

test('simultaneous writers cannot replace each other at the same append offset', async () => {
  const { connect, oss, storage } = simulatedService();
  const left = connect(), right = connect();
  await Promise.all([left.list(), right.list()]);
  const append = oss.append;
  let release;
  const both = new Promise(resolve => { release = resolve; });
  let wait = true;
  oss.append = async (...args) => {
    if (wait) { wait = false; await both; }
    else release();
    return append(...args);
  };
  const row = { ...trip(), days: [] };
  const result = await Promise.allSettled([left.write([row]), right.write([{ ...row, id: 'r' }])]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.name, 'ConflictError');
  assert.equal(storage.get('travel-journal/v1/revisions.log').size, 65);
});

test('only a valid manifest with all referenced attachments can become current', async () => {
  const { storage, oss } = simulatedService();
  const { manifest } = await pack([trip()]);
  const hash = createHash('sha256').update(await manifest.text()).digest('hex');
  const request = { action: 'commit', hash, revision: 0 };
  storage.set('travel-journal/v1/snapshots/' + hash + '.json', manifest);
  await assert.rejects(run(oss, request));
  assert.deepEqual(await run(oss, { action: 'current' }), { revision: 0, hash: null });
});

test('a fresh cloud journal stays empty until an explicit import or save', async () => {
  const service = simulatedService();
  const client = service.connect();
  assert.deepEqual(await client.list(), []);
  assert.equal(service.storage.size, 0);
  assert.equal(prepareImport([exampleRecords[0]])[0].isExample, false);
  assert.deepEqual(await service.connect().list(), []);
});

test('a lost save that did not reach OSS is never reported as successful', async () => {
  const service = simulatedService();
  const client = service.connect();
  await client.list();
  service.stopBeforeCommit = true;
  await assert.rejects(client.write([trip()]), /离线/);
  assert.deepEqual(client.usage(), { bytes: 0, files: 0 });
  assert.deepEqual(await service.connect().list(), []);
  service.stopBeforeCommit = false;
  await client.write([trip()]);
  assert.equal(service.storage.get('travel-journal/v1/revisions.log').size, 65);
});

test('usage counts each digest once including posters, text edits reuse signed URLs within one session', async () => {
  const service = simulatedService();
  const client = service.connect();
  await client.list();
  const rows = await client.write([trip(), { ...trip(), id: 'another' }]);
  const media = rows[0].photos[0].blob;
  await media.url();
  service.actions.length = 0;
  const edited = await client.write([{ ...rows[0], title: '只改标题' }]);
  assert.equal(edited[0].photos[0].blob, media);
  await edited[0].photos[0].blob.url();
  assert.deepEqual(client.usage(), { bytes: 10, files: 2 });
  assert.deepEqual(service.actions, ['upload', 'commit']);
  service.actions.length = 0;
  await client.write([{ ...trip(), id: 'reselected' }]);
  assert.deepEqual(service.actions, ['upload', 'commit'], 'reselecting known content does not request a media upload');
  const other = await service.connect().list();
  assert.notEqual(other[0].photos[0].blob, media);
  client.close();
  assert.equal(client.usage().bytes, 0);
});

test('private images retry expired links and reuse bytes across map and diary', async () => {
  const service = simulatedService();
  const writer = service.connect();
  await writer.list();
  const [fresh] = await writer.write([trip()]);
  await fresh.photos[1].blob.image();
  assert.equal(service.mediaReads, 0, 'reuse locally uploaded image');
  const client = service.connect();
  const [row] = await client.list();
  service.actions.length = 0;
  service.expiredLink = true;
  const photo = row.photos[1].blob;
  const [left, right] = await Promise.all([photo.image(), photo.image()]);
  assert.equal(await left.text(), 'still');
  assert.equal(await right.text(), 'still');
  assert.equal(service.mediaReads, 1);
  assert.deepEqual(service.actions, ['download', 'download']);
  await photo.image();
  assert.equal(service.mediaReads, 1);
  client.close();
  await assert.rejects(photo.image(), { name: 'AbortError' });
});

test('staging requests a single batch and saving reuses staged bytes', async () => {
  const service = simulatedService();
  const client = service.connect();
  const draft = cleanRecord({
    ...trip(), days: [{ id: 'day', date: '2026-01-02', entries: [{
      id: 'entry', time: '', note: '', photos: ['a', 'b', 'c'].map(id => ({
        id, blob: new Blob([id], { type: 'image/webp' }),
      })),
    }] }],
  });
  await client.list();
  service.actions.length = 0;
  await Promise.all([client.stageMedia(draft.photos), client.stageMedia(draft.photos)]);
  assert.deepEqual(service.actions, ['uploadBatch']);
  assert.equal(service.writes.length, 3);
  await client.write([draft]);
  assert.deepEqual(service.actions, ['uploadBatch', 'upload', 'commit']);
  assert.equal(service.writes.length, 4);
});

test('image queue bounds parallel transfers and evicts older bytes', async () => {
  const controller = new AbortController();
  let active = 0, maxActive = 0, calls = 0;
  const image = createImageCache(async hash => {
    calls++;
    active++;
    maxActive = Math.max(active, maxActive);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return new Blob([hash]);
  }, controller.signal, { concurrency: 2, maxBytes: 4 });
  await Promise.all(['aa', 'bb', 'cc', 'cc'].map(image));
  assert.equal(maxActive, 2);
  assert.equal(calls, 3);
  await image('cc');
  assert.equal(calls, 3);
  await image('aa');
  assert.equal(calls, 4);
  controller.abort();
});

test('上传或读取短暂断网后重新核对摘要，丢失成功响应时不重复上传', async () => {
  const service = simulatedService();
  const client = service.connect();
  await client.list();
  service.losePutResponse = true;
  const rows = await client.write([trip()]);
  assert.equal(rows.length, 1);
  assert.equal(service.writes.length, 3);
  assert.equal(service.actions.filter(a => a === 'uploadBatch').length, 1);
  assert.equal(service.actions.filter(a => a === 'upload').length, 2);
  service.failRead = true;
  assert.equal((await service.connect().list())[0].title, trip().title);
  assert.equal(service.actions.filter(a => a === 'download').length, 2);
});


test('iPhone MOV preserves MIME and bytes from picker to archive and cloud restore', async t => {
  const type = 'video/quicktime';
  const bytes = '0000ftypqt  test';
  const video = { duration: 1, videoWidth: 8, videoHeight: 8, removeAttribute() {}, load() {},
    set src(value) {
      this.readyState = 1;
      this.onloadedmetadata?.();
      this.onloadeddata?.();
    },
    set currentTime(value) { assert.equal(value, this.duration / 2); setImmediate(() => { this.readyState = 2; this.onseeked(); }); } };
  let draws = 0;
  const canvas = { getContext: () => ({ drawImage(frame) { assert.equal(frame.readyState, 2); draws++; } }), toBlob: cb => cb(picture()) };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: tag => tag === 'video' ? video : canvas } });
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'document', descriptor); else delete globalThis.document; });
  for (const mime of [type, '']) {
    const item = await preparePhoto(new File([bytes], 'IMG_0123.MOV', { type: mime }));
    assert.equal(item.blob.type, type);
    const row = trip();
    Object.assign(row.photos[0], item);
    const { file } = await exportFile([row]);
    const [restored] = await importFile(file);
    assert.equal(restored.photos[0].blob.type, type);
    const service = simulatedService();
    const client = service.connect();
    await client.list();
    await client.write([restored]);
    const reader = service.connect();
    await reader.list();
    const [saved] = await reader.materialize();
    assert.equal(saved.photos[0].blob.type, type);
    assert.equal(await saved.photos[0].blob.text(), bytes);
    assert.equal(await saved.photos[0].poster.text(), 'still');
  }
  // Metadata and frame decode can both fail in Safari without invalidating the original.
  const src = Object.getOwnPropertyDescriptor(video, 'src');
  Object.defineProperty(video, 'src', { configurable: true, set() { this.duration = NaN; this.onerror(); } });
  const batch = await prepareSelection(['a', 'b'].map(n => new File([bytes + n], n + '.mov')), new AbortController().signal);
  assert.deepEqual(batch.failures, []);
  assert.equal(batch.photos.length, 2);
  assert.equal(batch.photos[0].duration, null);
  assert.equal(clipTime(null), '视频');
  assert.equal(batch.photos[0].poster.type, 'image/png');
  const fallbackTrip = trip();
  fallbackTrip.days[0].entries[0].photos = batch.photos;
  const offline = await exportFile([cleanRecord(fallbackTrip)]);
  const [restoredFallback] = await importFile(offline.file);
  assert.equal(restoredFallback.photos[0].pendingPoster, true);
  const client = simulatedService().connect();
  await client.list();
  await client.write([restoredFallback]);
  const [reopened] = await client.materialize();
  assert.deepEqual(await Promise.all(reopened.photos.map(p => p.blob.text())), [bytes+'a', bytes+'b']);
  Object.defineProperty(video, 'src', src);
  video.duration = 1;
  const before = draws;
  const { photos, failures } = await prepareSelection([new File([bytes], 'a.MOV'), new File(['broken'], 'bad.mov'), new File([bytes], 'b.mov')], new AbortController().signal);
  assert.equal(photos.length, 2);
  assert.equal(draws - before, 2, 'draw the first available frame exactly once per clip');
  assert.match(failures.join(), /bad.mov/);
  await assert.rejects(preparePhoto(new File([bytes], 'test.mov', { type: 'application/octet-stream' })), /请选择/);
  await assert.rejects(preparePhoto(new File([bytes], 'test.mov.txt')), /请选择/);
  await assert.rejects(preparePhoto(new File(['not a movie'], 'test.mov')), /识别/);
});

test('both travel signers bind QuickTime MIME and enforce the same video limit', async () => {
  const item = { kind: 'media', type: 'video/quicktime', size: 100 * 1024 ** 2, hash: 'a'.repeat(64) };
  const oss = { async head() { throw Object.assign(new Error(), { status: 404 }); },
    async signatureUrlV4(method, ttl, { headers }) {
      assert.equal(headers['content-type'], item.type);
      assert.equal(headers['content-length'], String(item.size));
      return 'signed';
    } };
  for (const request of [file => ({ action: 'upload', ...file }), file => ({ action: 'uploadBatch', files: [file] })]) {
    await run(oss, request(item));
    for (const patch of [{ size: item.size + 1 }, { type: 'video/unknown' }]) {
      await assert.rejects(run(oss, request({ ...item, ...patch })), { status: 400 });
    }
  }
});


test('opt-in device cache reopens the authenticated revision without signing image or manifest reads', async t => {
  const settings = new Map(), entries = new Map();
  const cache = {
    async match(k) { return entries.get(k)?.clone(); }, async put(k, v) { entries.set(k, v); },
    async keys() { return [...entries.keys()]; }, async delete(k) { return entries.delete(k); },
  };
  for (const [name, value] of Object.entries({ location: { origin: 'https://journal.test' },
    localStorage: { getItem: k => settings.get(k), setItem: (k,v) => settings.set(k,v), removeItem: k => settings.delete(k) },
    caches: { open: async () => cache, delete: async () => entries.clear() } })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  const service = simulatedService(), first = service.connect();
  assert.equal(first.deviceCache.enabled, false);
  await first.list(); await first.deviceCache.toggle(true); await first.write([trip()]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(entries.size, 2, 'one snapshot and one image, no video');
  const next = service.connect(); service.actions.length = 0;
  const [row] = await next.list(); await row.photos[1].blob.image();
  assert.deepEqual(service.actions, ['current']);
  await next.deviceCache.toggle(false); assert.equal(entries.size, 0);
  assert.equal(first.deviceCache.enabled, false);
});
