import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runAlbum } from '../fc/album-video/catalog.mjs';
import { prefix, current } from '../fc/album-video/versions.mjs';
import { migrate } from '../fc/album-video/migrate.mjs';
import { albumCacheKey, cachedAlbum, loadVideoCatalog, readPublished, refreshPublishedAlbum, rememberAlbum, isClip } from '../src/pages/game-album/videoCatalog.js';
import { PUBLIC_CACHE_TTL } from '../src/shared/publicCache.js';
import { draftFor, diffDraft } from '../src/pages/game-album/editor/draft.js';

const source = JSON.parse(await readFile(new URL('../public/content.json', import.meta.url)));
const log = prefix + 'revisions.log';
const split = album => draftFor(album, album.games.find(g => g.id === 'split'));
const save = (revision, patch) => ({ action: 'saveAlbum', game: 'split', revision, ...patch });
const greeting = birthdayTitle => ({ settings: { birthdayTitle, avatarMessage: '测试留言' } });
function storage() {
  const files = new Map();
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  return {
    files,
    async get(key) {
      if (!files.has(key)) fail('NoSuchKey');
      return { content: files.get(key) };
    },
    async put(key, bytes, { headers }) {
      assert.equal(headers['x-oss-forbid-overwrite'], 'true');
      if (files.has(key)) fail('FileAlreadyExists');
      files.set(key, bytes);
    },
    async append(key, bytes, { position }) {
      const old = files.get(key) ?? Buffer.alloc(0);
      if (Number(position) !== old.length) fail('PositionNotEqualToLength');
      files.set(key, Buffer.concat([old, bytes]));
    },
    async listV2({ prefix }) {
      return { objects: source.games.flatMap(g => g.memories.filter(isClip)).map(m => ({
        name: decodeURIComponent(new URL(m.src).pathname.slice(1)), size: 500
      })).filter(file => file.name.startsWith(prefix)) };
    },
    async send(url, options) {
      const path = new URL(url);
      assert.equal(path.origin, 'https://uu-memories-1.oss-cn-hongkong.aliyuncs.com');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'strict-origin');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.headers, undefined);
      const bytes = files.get(path.pathname.slice(1));
      return new Response(bytes, { status: bytes ? 200 : 404 });
    }
  };
}

test('首迁完整保留清单，重复执行不新增版本，拒绝覆盖其他内容', async () => {
  const oss = storage();
  await assert.rejects(migrate(oss, source), /未找到/);
  await assert.rejects(runAlbum(oss, { action: 'openAlbum' }), { status: 503 });
  const head = await migrate(oss, source, true);
  assert.equal(head.revision, 65);
  assert.deepEqual(await migrate(oss, source, true), head);
  await assert.rejects(migrate(oss, { ...source, avatarMessage: '不同版本' }, true), /未覆盖/);
  assert.equal(oss.files.size, 2);
  assert.deepEqual(await readPublished(undefined, oss.send), source);
});

test('编辑室保存资料、笔记、相片、视频和彩蛋后，重新进入即可读到全部改动', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  const visit = () => loadVideoCatalog('fallback', undefined, undefined, { cloud: true, send: oss.send });
  assert.deepEqual((await visit()).content, source);
  const editor = await loadVideoCatalog('fallback', 'test', undefined, {
    request: (_, body) => runAlbum(oss, body), send: assert.fail
  });
  const base = split(editor.content);
  const edited = structuredClone(base);
  edited.info.hours += 1;
  edited.notes[0].body = '第一段\n第二段';
  edited.photos.reverse();
  edited.photos[0].note = '背面';
  edited.videos[0].description = '新描述';
  edited.settings = greeting('新的祝福').settings;
  const next = await runAlbum(oss, save(editor.revision, diffDraft(base, edited)));
  const { content } = await visit();
  assert.deepEqual(content, next.content);
  const after = split(content);
  assert.equal(after.info.hours, edited.info.hours);
  assert.equal(after.notes[0].body, edited.notes[0].body);
  assert.deepEqual(after.photos.map(p => p.src), edited.photos.map(p => p.src));
  assert.equal(after.photos[0].note, '背面');
  assert.equal(after.videos[0].type, 'featuredVideo');
  assert.equal(after.videos[0].description, '新描述');
  assert.deepEqual(after.settings, edited.settings);
  const others = album => album.games.filter(g => g.id !== 'split');
  assert.deepEqual(others(content), others(source));
});

test('访客缓存命中不请求 OSS，过期仅核对版本，更新后才下载新快照', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  const entries = new Map();
  const local = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const requests = [];
  const send = (url, options) => { requests.push(url); return oss.send(url, options); };
  const visit = () => refreshPublishedAlbum(undefined, { send, storage: local });
  const expire = () => {
    const saved = JSON.parse(entries.get(albumCacheKey));
    saved.checkedAt -= PUBLIC_CACHE_TTL + 1;
    entries.set(albumCacheKey, JSON.stringify(saved));
  };
  const first = await visit();
  assert.equal(requests.length, 2);
  assert.deepEqual(cachedAlbum(local).value.content, source);
  assert.deepEqual(await visit(), first);
  assert.equal(requests.length, 2);
  expire();
  assert.deepEqual(await visit(), first);
  assert.equal(requests.length, 3);
  assert.match(requests.at(-1), /revisions\.log$/);
  const next = await runAlbum(oss, save(first.revision, greeting('新版本')));
  expire();
  assert.equal((await visit()).content.birthdayTitle, '新版本');
  assert.equal(requests.length, 5);
  // The editor immediately updates the same browser's public cache.
  const saved = await runAlbum(oss, save(next.revision, greeting('再次保存')));
  rememberAlbum(saved, local);
  rememberAlbum(first, local);
  assert.equal((await visit()).content.birthdayTitle, '再次保存');
  assert.equal(requests.length, 5);
  expire();
  await assert.rejects(refreshPublishedAlbum(undefined, { storage: local, send: async () => { throw new Error('offline'); } }));
  assert.equal(cachedAlbum(local).value.content.birthdayTitle, '再次保存');
});

test('移除后重新登录可从初始清单恢复照片和特别视频', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  await runAlbum(oss, save(65, { changes: { photos: [] }, videos: [] }));
  const { revision, original } = await runAlbum(oss, { action: 'openAlbum' });
  const { photos, videos } = split(original);
  const { content } = await runAlbum(oss, save(revision, { changes: { photos }, videos }));
  assert.deepEqual(split(content).videos, videos);
  assert.equal(split(content).photos.length, photos.length);
});

test('同时保存只发布一份，旧版客户端、未知游戏、非法引用均无法覆盖', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  const results = await Promise.allSettled(['甲', '乙'].map(t => runAlbum(oss, save(65, greeting(t)))));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.reason).reason.status, 409);
  const head = await current(oss);
  assert.equal(head.revision, 130);
  for (const body of [{ action: 'save' }, { action: 'read' }, save(65, greeting('旧版'))]) {
    await assert.rejects(runAlbum(oss, body), { status: 409 });
  }
  for (const patch of [{ game: 'unknown' }, greeting(' '), { videos: [{ src: 'bad' }] },
    { changes: { photos: [{ src: 'bad' }] } }]) {
    await assert.rejects(runAlbum(oss, save(130, patch)), { status: 400 });
  }
  assert.deepEqual(await current(oss), head);
});

test('快照回读失败保持旧版本，追加响应丢失仍能确认成功', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  const broken = { ...oss, put: key => oss.files.set(key, Buffer.from('bad')) };
  await assert.rejects(runAlbum(broken, save(65, greeting('损坏'))), /校验失败/);
  assert.deepEqual(await readPublished(undefined, oss.send), source);
  const unreliable = { ...oss, async append(...args) { await oss.append(...args); throw new Error('timeout'); } };
  assert.equal((await runAlbum(unreliable, save(65, greeting('成功')))).revision, 130);
  assert.equal((await readPublished(undefined, oss.send)).birthdayTitle, '成功');
});

test('快照或日志损坏时访客可以回退，编辑室禁止用本地副本保存，取消不会触发回退', async () => {
  const oss = storage();
  const { hash } = await migrate(oss, source, true);
  oss.files.set(prefix + 'snapshots/' + hash + '.json', Buffer.from('{}'));
  const send = (url, opts) => url === 'fallback' ? Response.json(source) : oss.send(url, opts);
  const guest = signal => loadVideoCatalog('fallback', undefined, signal, { cloud: true, send });
  assert.equal((await guest()).revision, 0);
  await assert.rejects(loadVideoCatalog('fallback', 'test', undefined, {
    request: (_, body) => runAlbum(oss, body), send: assert.fail
  }), /校验失败/);
  oss.files.set(log, Buffer.from('bad'));
  await assert.rejects(readPublished(undefined, oss.send), /版本记录/);
  await assert.rejects(runAlbum(oss, { action: 'openAlbum' }), { status: 503 });
  await assert.rejects(guest(AbortSignal.abort()), { name: 'AbortError' });
});

test('上传只核对目录白名单，无需按分片读取纪念册', async () => {
  const oss = storage();
  const body = { action: 'list', game: 'split' };
  await assert.rejects(runAlbum(oss, body, ['peak']), /游戏不存在/);
  assert.equal((await runAlbum(oss, body, ['split'])).files.length, split(source).videos.length);
});

test('新游戏在首次保存前直传相片、角色图和视频，发布后可重读、改名及恢复素材', async t => {
  const { blankGame } = await import('../src/pages/game-album/catalogModel.mjs');
  const { gamePatch, applyEdit } = await import('../src/pages/game-album/editor/draft.js');
  const { uploadPhoto, uploadClip } = await import('../src/pages/game-album/editor/upload.js');
  const env = process.env.PHOTO_UPLOAD;
  t.after(() => { if (env === undefined) delete process.env.PHOTO_UPLOAD; else process.env.PHOTO_UPLOAD = env; });
  process.env.PHOTO_UPLOAD = 'true';
  const oss = storage();
  await migrate(oss, source, true);
  const call = body => runAlbum(oss, body, ['peak']);
  const initial = await call({ action: 'openAlbum' });
  assert.equal(initial.createGame && initial.photoUpload, true);
  const game = blankGame('game-' + crypto.randomUUID());
  const base = draftFor(initial.content, game);
  const draft = structuredClone(base);
  const signal = new AbortController().signal;
  const files = new Map();
  oss.listV2 = async ({ prefix }) => ({
    objects: [...files].filter(([key]) => key.startsWith(prefix)).map(([name, size]) => ({ name, size }))
  });
  oss.signatureUrlV4 = async (method, ttl, { headers }, key) => {
    assert.equal(method, 'PUT');
    assert.ok(key.includes('/' + game.id + '/'));
    return 'https://example.com/' + key + '?size=' + headers['content-length'];
  };
  oss.initMultipartUpload = async () => ({ uploadId: 'sample' });
  oss.completeMultipartUpload = async key => assert.ok(files.has(key));
  const send = async (signed, options) => {
    assert.equal(options.method, 'PUT');
    assert.equal(options.credentials, 'omit');
    const url = new URL(signed);
    assert.equal(options.body.size, Number(url.searchParams.get('size')));
    files.set(decodeURIComponent(url.pathname.slice(1)), options.body.size);
    return new Response(null, { headers: { ETag: '"'+ 'a'.repeat(32) + '"' } });
  };
  const prev = globalThis.createImageBitmap;
  t.after(() => { globalThis.createImageBitmap = prev; });
  globalThis.createImageBitmap = async () => ({ close() {} });
  const photo = new File(['sample'], '照片.png', { type: 'image/png' });
  const logo = await uploadPhoto(photo, game.id, call, signal, send, 'signCharacter');
  draft.photos.push(await uploadPhoto(photo, game.id, call, signal, send));
  draft.videos.push(await uploadClip(new File(['0000ftypvideo'], '旅途.mp4'), game.id, call, () => {}, signal, send));
  Object.assign(draft.info, { title: '新旅程', hours: 1.5, playPeriod: { start: '2026-01-01', end: '2026-01-12' }, character: logo.src });
  const patch = gamePatch(base, draft, true);
  const publish = (revision, patch) => call({ action: 'saveAlbum', revision, game: game.id, ...patch });
  const preview = applyEdit({ ...source, games: [...source.games, game] }, game.id, patch);
  assert.equal(preview.games.at(-1).character, logo.src);
  assert.equal((await readPublished(undefined, oss.send)).games.length, source.games.length);
  await publish(65, patch);
  const after = (await call({ action: 'openAlbum' })).content;
  assert.deepEqual(await readPublished(undefined, oss.send), after);
  assert.deepEqual(after.games.slice(0, -1), source.games);
  const saved = draftFor(after, after.games.at(-1));
  assert.deepEqual(saved.info, { ...draft.info, englishTitle: '新旅程' });
  assert.equal(saved.photos[0].src, draft.photos[0].src);
  assert.equal(saved.videos[0].src, draft.videos[0].src);
  const library = await call({ action: 'photos', game: game.id });
  assert.deepEqual(library.files.map(f => f.src), [draft.photos[0].src]);
  await assert.rejects(publish(130, patch), /已创建/);
  await assert.rejects(publish(130, { changes: { info: { ...saved.info, character: 'https://example.org/a.png' } } }), /角色图/);
  await publish(130, { changes: { info: { ...saved.info, title: '新旅程 2' }, photos: [] }, videos: [] });
  const final = await publish(195, { changes: { photos: saved.photos }, videos: saved.videos });
  assert.equal(final.content.games.at(-1).title, '新旅程 2');
  assert.equal(final.content.games.at(-1).memories.length, 2);
});

test('新游戏可以不填日期、时长和角色图，禁止越权路径、同名游戏和无效周期', async () => {
  const oss = storage();
  await migrate(oss, source, true);
  const game = 'game-' + crypto.randomUUID();
  const info = { title: '新游戏', hours: null, platform: 'PC', playPeriod: null };
  const create = (id, fields) => runAlbum(oss, { action: 'saveAlbum', revision: 65,
    createGame: true, game: id, changes: { info: { ...info, ...fields } } });
  for (const id of ['peak', 'game-../abc', 'game-', 'constructor', game + '/abc']) {
    await assert.rejects(create(id), /编号/);
    await assert.rejects(runAlbum(oss, { action: 'list', game: id }, []), /不存在/);
  }
  await assert.rejects(create(game, { title: ' peak ' }), /已存在/);
  await assert.rejects(create(game, { playPeriod: { start: '2026-12-25', end: '2026-12-20' } }), /日期/);
  await assert.rejects(create(game, { hours: -1 }), /时长/);
  const result = await create(game);
  assert.equal(result.content.games.at(-1).character, 'assets/game-default.svg');
});

test('新增游戏和原有游戏共用相片授权范围，策略不包含删除和其他目录的写入', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const script = fileURLToPath(new URL('../fc/album-video/photo-policy.mjs', import.meta.url));
  const { Statement } = JSON.parse(execFileSync(process.execPath, [script]));
  assert.equal(Statement.length, 2);
  const [list, write] = Statement;
  assert.deepEqual(list.Action, ['oss:ListObjects']);
  assert.deepEqual(list.Condition.StringLike['oss:Prefix'], ['uu-album/games/*/photos/']);
  assert.deepEqual(write.Action, ['oss:PutObject']);
  assert.deepEqual(write.Resource, ['jpg', 'png', 'webp'].map(ext =>
    'acs:oss:*:*:uu-memories-1/uu-album/games/*/photos/editor-*.' + ext));
});

test('素材库按 OSS 路径识别缩略图，保存仍只允许已核验的完整地址', async t => {
  const { mediaKey } = await import('../src/pages/game-album/catalogModel.mjs');
  const oss = storage();
  await migrate(oss, source, true);
  const env = process.env.PHOTO_UPLOAD;
  t.after(() => { if (env === undefined) delete process.env.PHOTO_UPLOAD; else process.env.PHOTO_UPLOAD = env; });
  process.env.PHOTO_UPLOAD = 'true';
  const preview = split(source).photos.find(p => p.src.includes('?x-oss-process='));
  const raw = new URL(preview.src);
  raw.search = '';
  assert.equal(mediaKey(preview.src), raw.href);
  oss.listV2 = async () => ({ objects: [{ name: raw.pathname.slice(1), size: 768 }] });
  const publish = photos => runAlbum(oss, save(65, { changes: { photos } }));
  await assert.rejects(publish([preview, { src: raw.href }]), /重复/);
  await assert.rejects(publish([{ src: raw.href + '?x-oss-process=untrusted' }]), /不属于/);
  assert.equal(split((await publish([preview])).content).photos[0].src, preview.src);
});
