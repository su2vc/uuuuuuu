import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runAlbum } from '../fc/album-video/catalog.mjs';
import { prefix, current } from '../fc/album-video/versions.mjs';
import { migrate } from '../fc/album-video/migrate.mjs';
import { loadVideoCatalog, readPublished, isClip } from '../src/pages/game-album/videoCatalog.js';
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
