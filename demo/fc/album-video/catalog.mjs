import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';

export const bucket = 'uu-memories-1';
export const region = 'oss-cn-hongkong';
const origin = 'https://' + bucket + '.' + region + '.aliyuncs.com';
const journal = 'uu-album/editor/videos-v1.ndjson';
const partSize = 8 * 1024 * 1024;
const maxSize = 1024 ** 3;
const prefix = game => 'uu-video/games/' + game + '/';
const url = key => origin + '/' + key.split('/').map(encodeURIComponent).join('/');
const conflict = '清单已更新，请重新载入后再编辑';

export class ClientError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function check(condition, message = '请求参数不正确') {
  if (!condition) throw new ClientError(message);
}

// The existing bucket policy permits anonymous GetObject, even for the editor prefix.
// Bind each encrypted snapshot to its byte position to prevent swapping lines.
function seal(snapshot, position, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(journal + ':' + position));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final()]);
  const data = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
  return Buffer.from(JSON.stringify({ data }) + '\n');
}

function unseal(line, position, key) {
  const bytes = Buffer.from(JSON.parse(line).data, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(journal + ':' + position));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
}

async function readJournal(oss, journalKey) {
  let content;
  try {
    ({ content } = await oss.get(journal, { headers: { 'Cache-Control': 'no-cache' } }));
  } catch (error) {
    if (error.code === 'NoSuchKey') return { revision: 0, games: {} };
    throw error;
  }
  const games = {};
  let position = 0;
  for (const line of content.toString('utf8').trim().split('\n')) {
    const { game, videos } = unseal(line, position, journalKey);
    games[game] = videos;
    position += Buffer.byteLength(line) + 1;
  }
  return { revision: content.length, games };
}

async function inventory(oss, game) {
  const items = [];
  let continuationToken;
  do {
    const page = await oss.listV2({ prefix: prefix(game), continuationToken, 'max-keys': 500 });
    for (const { name, size } of page.objects) {
      const file = name.slice(prefix(game).length);
      if (size && name.startsWith(prefix(game)) && /^[^/\\]+\.mp4$/i.test(file)) {
        items.push({ src: url(name), name: file, size });
      }
    }
    continuationToken = page.nextContinuationToken;
  } while (continuationToken);
  return items;
}

async function save(oss, seed, { game, revision, videos }, journalKey) {
  check(Array.isArray(videos) && videos.length <= 500);
  const current = await readJournal(oss, journalKey);
  if (current.revision !== revision) throw new ClientError(conflict, 409);
  const old = current.games[game] ?? seed[game];
  const available = new Set((await inventory(oss, game)).map(item => item.src));
  const seen = new Set();
  const records = videos.map(item => {
    check(item && typeof item.src === 'string' && available.has(item.src), '视频不存在或不属于当前游戏');
    check(!seen.has(item.src), '同一视频只能添加一次');
    seen.add(item.src);
    check(typeof item.title === 'string' && item.title.trim() && item.title.length <= 150, '请填写视频标题（最多 150 字）');
    check(typeof item.description === 'string' && item.description.length <= 3000, '描述最多 3000 字');
    const previous = old.find(v => v.src === item.src) ?? seed[game].find(v => v.src === item.src);
    return {
      ...(previous ?? { id: game + '-' + randomUUID(), type: 'video', src: item.src }),
      title: item.title.trim(), description: item.description.trim()
    };
  });
  // OSS accepts only an exact append position, even for two simultaneous saves.
  const line = seal({ at: new Date(), game, videos: records }, revision, journalKey);
  try {
    await oss.append(journal, line, {
      position: String(revision), mime: 'application/x-ndjson',
      headers: { 'x-oss-object-acl': 'private', 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    if (error.code === 'PositionNotEqualToLength') throw new ClientError(conflict, 409);
    throw error;
  }
  return { revision: revision + line.length, videos: records };
}

export async function run(oss, seed, body, journalKey = Buffer.from(process.env.JOURNAL_KEY || '', 'base64')) {
  const { action, game, key, uploadId, size, number, etags } = body;
  if (action === 'read' || action === 'save') {
    if (journalKey.length !== 32) throw new ClientError('片单加密密钥未配置', 503);
  }
  if (action === 'read') return readJournal(oss, journalKey);
  check(Object.hasOwn(seed, game) && typeof game === 'string', '游戏不存在');
  if (action === 'list') return { files: await inventory(oss, game) };
  if (action === 'save') return save(oss, seed, body, journalKey);
  if (action === 'start') {
    check(Number.isSafeInteger(size) && size > 0 && size <= maxSize, '视频大小须在 1 GB 以内');
    check(typeof body.name === 'string' && /\.mp4$/i.test(body.name), '请选择 MP4 格式的视频');
    const stem = [...body.name.slice(0, -4).normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-')].slice(0, 60).join('');
    const key = prefix(game) + (stem || 'clip') + '-' + randomUUID() + '.mp4';
    const upload = await oss.initMultipartUpload(key, { mime: 'video/mp4' });
    return { key, uploadId: upload.uploadId, partSize };
  }
  check(typeof key === 'string' && key.startsWith(prefix(game)) &&
    /^[\p{L}\p{N}_-]+-[a-f0-9-]{36}\.mp4$/u.test(key.slice(prefix(game).length)));
  check(typeof uploadId === 'string' && /^[a-z0-9_-]{1,128}$/i.test(uploadId));
  if (action === 'abort') {
    await oss.abortMultipartUpload(key, uploadId);
    return { cancelled: true };
  }
  check(Number.isSafeInteger(size) && size > 0 && size <= maxSize);
  const count = Math.ceil(size / partSize);
  if (action === 'sign') {
    check(Number.isInteger(number) && number > 0 && number <= count);
    const bytes = Math.min(partSize, size - (number - 1) * partSize);
    const signed = await oss.signatureUrlV4('PUT', 900, {
      queries: { partNumber: String(number), uploadId },
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes) }
    }, key, ['content-length']);
    return { signed };
  }
  check(action === 'finish' && Array.isArray(etags) && etags.length === count);
  const parts = etags.map((etag, i) => {
    check(typeof etag === 'string' && /^"?[a-f0-9]{32}"?$/i.test(etag), '分片校验失败');
    return { number: i + 1, etag };
  });
  await oss.completeMultipartUpload(key, uploadId, parts, { headers: { 'x-oss-forbid-overwrite': 'true' } });
  return { src: url(key) };
}
