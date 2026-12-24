import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { run as runCatalog } from '../fc/album-video/catalog.mjs';
import { handler } from '../fc/album-video/index.js';
import { isClip, mergeCatalog, basicHeader } from '../src/pages/game-album/videoCatalog.js';
import { validateContent } from '../src/pages/game-album/content.js';
import { uploadClip } from '../src/pages/game-album/editor/upload.js';

import { draftFor, diffDraft, applyEdit } from '../src/pages/game-album/editor/draft.js';

const content = JSON.parse(await readFile(new URL('../public/content.json', import.meta.url)));
const seed = Object.fromEntries(content.games.map(g => [g.id, g.memories.filter(isClip)]));
const fullSeed = Object.fromEntries(content.games.map(g => [g.id, {
  videos: seed[g.id], notes: g.memories.filter(m => m.type === 'text'),
  images: g.memories.filter(m => m.type === 'gallery').flatMap(m => m.images)
}]));
const key = randomBytes(32);
const run = (oss, data) => runCatalog(oss, fullSeed, data, key);
function mockStorage() {
  let log;
  return {
    async get() {
      if (!log) throw Object.assign(new Error(), { code: 'NoSuchKey' });
      return { content: log };
    },
    async append(key, bytes, options) {
      assert.equal(options.headers['x-oss-object-acl'], 'private');
      if (Number(options.position) !== (log?.length || 0)) throw Object.assign(new Error(), { code: 'PositionNotEqualToLength' });
      log = Buffer.concat([log || Buffer.alloc(0), bytes]);
    },
    async listV2({ prefix }) {
      return { objects: Object.values(seed).flat().map(v => ({
        name: decodeURIComponent(new URL(v.src).pathname.slice(1)), size: 50
      })).filter(v => v.name.startsWith(prefix)) };
    }
  };
}

test('FC 拒绝访客写入和非本站来源，即使没有配置函数角色也不会执行 OSS 操作', async () => {
  for (const [origin, status] of [['https://7uuuuuuu.cn', 401], ['https://wrong.example', 403]]) {
    const event = { headers: { Origin: origin }, requestContext: { http: { method: 'POST' } }, body: '{"action":"start"}' };
    assert.equal((await handler(Buffer.from(JSON.stringify(event)), {})).statusCode, status);
  }
});

test('仅更改本游戏片单，保留特别剪辑身份与照片，允许清空且拒绝跨游戏引用', async () => {
  const oss = mockStorage();
  const save = { game: 'split', action: 'save', revision: 0 };
  await assert.rejects(run(oss, { ...save, videos: seed.chained }), /不存在/);
  const { revision } = await run(oss, { ...save, videos: [{ ...seed.split[0], title: '改名', type: 'video' }] });
  const { games } = await run(oss, { action: 'read' });
  const merged = validateContent(mergeCatalog(content, { games }));
  assert.equal(games.split[0].type, 'featuredVideo');
  assert.equal(games.split[0].title, '改名');
  assert.deepEqual(merged.games.find(g => g.id === 'split').memories.filter(m => !isClip(m)),
    content.games.find(g => g.id === 'split').memories.filter(m => !isClip(m)));
  await run(oss, { ...save, revision, videos: [] });
  assert.deepEqual((await run(oss, { action: 'read' })).games.split, []);
});

test('两个标签页并发保存，仅一个版本能写入', async () => {
  const oss = mockStorage();
  const outcomes = await Promise.allSettled([1, 2].map(() => run(oss, { action: 'save', game: 'peak', revision: 0, videos: [] })));
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(r => r.reason).reason.status, 409);
});

test('OSS 只存密文，未配置密钥、用错密钥或篡改片单均拒绝处理', async () => {
  const oss = mockStorage();
  const read = { action: 'read' };
  const save = { action: 'save', game: 'split', revision: 0, videos: seed.split };
  await assert.rejects(runCatalog(oss, fullSeed, save, Buffer.alloc(0)), /密钥/);
  const { revision } = await run(oss, save);
  const { content } = await oss.get();
  assert.equal(content.length, revision);
  assert.deepEqual(Object.keys(JSON.parse(content)), ['data']);
  assert.equal(content.includes(seed.split[0].src), false);
  await assert.rejects(runCatalog(oss, fullSeed, read, randomBytes(32)));
  assert.deepEqual((await run(oss, read)).games.split, seed.split);
  content[20] = content[20] === 65 ? 66 : 65;
  await assert.rejects(run(oss, read));
});

test('中文文件名分片直传，失败只重传当前分片，完成后返回持久地址', async () => {
  const file = new File(['0000ftyp', new Uint8Array(8 * 1024 ** 2)], '海边.mp4');
  const numbers = [];
  let retried = false;
  const store = {
    initMultipartUpload: async () => ({ uploadId: 'xyz' }),
    signatureUrlV4: async (method, seconds, request, key) => {
      assert.match(key, /^uu-video\/games\/peak\/海边-/);
      numbers.push(request.queries.partNumber);
      return 'https://storage.example.com/part?signature=mock&number=' + request.queries.partNumber;
    },
    completeMultipartUpload: async (key, id, parts) => assert.deepEqual(parts, [
      { number: 1, etag: '1'.repeat(32) }, { number: 2, etag: '2'.repeat(32) },
    ])
  };
  const clip = await uploadClip(file, 'peak', body => run(store, body), () => {}, new AbortController().signal,
    async (url, options) => {
      const params = new URL(url).searchParams;
      assert.equal(params.get('signature'), 'mock');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'strict-origin');
      assert.equal(options.headers?.Authorization, undefined);
      if (params.get('number') === '2' && !retried) {
        retried = true;
        return new Response(null, { status: 503 });
      }
      return new Response(null, { headers: { ETag: params.get('number').repeat(32) } });
    });
  assert.deepEqual(numbers, ['1','2','2']);
  assert.equal(clip.title, '海边');
  assert.equal(new URL(clip.src).search, '');
});

test('Basic 使用固定用户名，密码不裁剪，支持 UTF-8', () => {
  const password = ' 测试:123!Aa ';
  assert.equal(basicHeader(password), 'Basic ' + Buffer.from('album-editor:' + password).toString('base64'));
});

test('旧片单、新笔记、相片与生日祝福独立保存，重读与预览一致', async () => {
  const oss = mockStorage();
  const game = 'split';
  const start = await run(oss, { action: 'save', game, revision: 0, videos: seed.split.slice(0, 1) });
  const input = applyEdit(content, game, start);
  const base = draftFor(input, input.games.find(g => g.id === game));
  assert.deepEqual(diffDraft(base, base), {});
  const draft = structuredClone(base);
  draft.notes[0].body = '第一行\n\n第二行';
  draft.photos.reverse();
  draft.photos[0].note = '翻面';
  draft.settings.birthdayTitle = '生日快乐';
  const patch = diffDraft(base, draft);
  assert.equal(patch.videos, undefined);
  const next = await run(oss, { action: 'save', game, revision: start.revision, ...patch });
  const saved = applyEdit(input, game, next);
  const again = validateContent(mergeCatalog(content, await run(oss, { action: 'read' })));
  const get = c => draftFor(c, c.games.find(g => g.id === game));
  assert.deepEqual(get(saved), get(again));
  assert.equal(get(again).settings.birthdayTitle, '生日快乐');
  assert.equal(get(again).photos[0].note, '翻面');
  assert.equal(get(again).notes[0].body, '第一行\n第二行');
  assert.equal(get(again).videos[0].type, 'featuredVideo');
  const final = await run(oss, { action: 'save', game, revision: next.revision, changes: { photos: [] } });
  assert.equal(get(validateContent(applyEdit(saved, game, final))).photos.length, 0);
});

test('拒绝跨游戏图片、重复相片与错误日期，拒绝未开通的图片上传', async t => {
  const oss = mockStorage();
  const save = changes => run(oss, { action: 'save', revision: 0, game: 'peak', changes });
  const env = process.env.PHOTO_UPLOAD;
  t.after(() => { if (env === undefined) delete process.env.PHOTO_UPLOAD; else process.env.PHOTO_UPLOAD = env; });
  process.env.PHOTO_UPLOAD = 'false';
  const request = { game: 'peak', action: 'signPhoto', mime: 'image/png', size: 999 };
  await assert.rejects(run(oss, request), /暂未开通/);
  process.env.PHOTO_UPLOAD = 'true';
  await assert.rejects(save({ photos: fullSeed.split.images }), /不属于/);
  await assert.rejects(save({ photos: [...fullSeed.peak.images, ...fullSeed.peak.images] }), /重复/);
  await assert.rejects(save({ info: { hours: 5, playPeriod: { start: '2026-02-30', end: '2026-03-02' } } }), /日期/);
  await assert.rejects(run(oss, { ...request, mime: 'image/svg+xml' }), /JPG/);
  await assert.rejects(run(oss, { ...request, size: 16777217 }), /JPG/);
  oss.signatureUrlV4 = async (verb, ttl, options, key) => {
    assert.equal(verb, 'PUT');
    assert.equal(ttl, 300);
    assert.equal(options.headers['content-length'], '999');
    assert.match(key, /^uu-album\/games\/peak\/photos\/editor-[a-f0-9-]{36}\.png$/);
    return 'signed';
  };
  assert.equal((await run(oss, request)).signed, 'signed');
});
