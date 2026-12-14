import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { run as runCatalog } from '../fc/album-video/catalog.mjs';
import { handler } from '../fc/album-video/index.js';
import { isClip, mergeVideos } from '../src/shared/videoCatalog.js';
import { validateContent } from '../src/pages/game-album/content.js';
import { uploadClip } from '../src/pages/album-editor/upload.js';

const content = JSON.parse(await readFile(new URL('../public/content.json', import.meta.url)));
const seed = Object.fromEntries(content.games.map(g => [g.id, g.memories.filter(isClip)]));
const key = randomBytes(32);
const run = (oss, seed, data) => runCatalog(oss, seed, data, key);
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
  await assert.rejects(run(oss, seed, { ...save, videos: seed.chained }), /不存在/);
  const { revision } = await run(oss, seed, { ...save, videos: [{ ...seed.split[0], title: '改名', type: 'video' }] });
  const { games } = await run(oss, seed, { action: 'read' });
  const merged = validateContent(mergeVideos(content, games));
  assert.equal(games.split[0].type, 'featuredVideo');
  assert.equal(games.split[0].title, '改名');
  assert.deepEqual(merged.games.find(g => g.id === 'split').memories.filter(m => !isClip(m)),
    content.games.find(g => g.id === 'split').memories.filter(m => !isClip(m)));
  await run(oss, seed, { ...save, revision, videos: [] });
  assert.deepEqual((await run(oss, seed, { action: 'read' })).games.split, []);
});

test('两个标签页并发保存，仅一个版本能写入', async () => {
  const oss = mockStorage();
  const outcomes = await Promise.allSettled([1, 2].map(() => run(oss, seed, { action: 'save', game: 'peak', revision: 0, videos: [] })));
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(r => r.reason).reason.status, 409);
});

test('OSS 只存密文，未配置密钥、用错密钥或篡改片单均拒绝处理', async () => {
  const oss = mockStorage();
  const read = { action: 'read' };
  const save = { action: 'save', game: 'split', revision: 0, videos: seed.split };
  await assert.rejects(runCatalog(oss, seed, save, Buffer.alloc(0)), /密钥/);
  const { revision } = await run(oss, seed, save);
  const { content } = await oss.get();
  assert.equal(content.length, revision);
  assert.deepEqual(Object.keys(JSON.parse(content)), ['data']);
  assert.equal(content.includes(seed.split[0].src), false);
  await assert.rejects(runCatalog(oss, seed, read, randomBytes(32)));
  assert.deepEqual((await run(oss, seed, read)).games.split, seed.split);
  content[20] = content[20] === 65 ? 66 : 65;
  await assert.rejects(run(oss, seed, read));
});

test('中文文件名分片直传，失败只重传当前分片，完成后返回持久地址', async () => {
  const file = new File(['0000ftyp', new Uint8Array(8 * 1024 ** 2)], '海边.mp4');
  const numbers = [];
  const store = {
    initMultipartUpload: async () => ({ uploadId: 'xyz' }),
    signatureUrlV4: async (method, seconds, request, key) => {
      assert.match(key, /^uu-video\/games\/peak\/海边-/);
      numbers.push(request.queries.partNumber);
      return 'signed';
    },
    completeMultipartUpload: async (key, id, parts) => assert.deepEqual(parts.map(p => p.number), [1, 2])
  };
  const clip = await uploadClip(file, 'peak', body => run(store, seed, body), () => {}, new AbortController().signal,
    async () => new Response(null, { status: numbers.length === 2 ? 503 : 200, headers: { ETag: 'a'.repeat(32) } }));
  assert.deepEqual(numbers, ['1','2','2']);
  assert.equal(clip.title, '海边');
  assert.equal(new URL(clip.src).search, '');
});
