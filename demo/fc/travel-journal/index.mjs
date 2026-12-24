import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const logKey = 'travel-journal/v1/revisions.log';
const media = 'travel-journal/v1/media/';
const snapshots = 'travel-journal/v1/snapshots/';
const hashPattern = /^[0-9a-f]{64}$/;
const videoTypes = new Set(['video/mp4', 'video/quicktime']);
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', ...videoTypes]);

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(ok) {
  if (!ok) throw new RequestError(400, '手帐请求无效');
}

// Append one fixed-length snapshot hash per successful save. The byte offset
// is the compare-and-swap revision. Uncommitted PUTs are never treated as current.
async function current(oss) {
  let content;
  try {
    ({ content } = await oss.get(logKey, { headers: { 'Cache-Control': 'no-cache' } }));
  } catch (error) {
    if (error.code === 'NoSuchKey') return { revision: 0, hash: null };
    throw error;
  }
  const hash = content.subarray(-65, -1).toString();
  if (!content.length || content.length % 65 || !hashPattern.test(hash) || content.at(-1) !== 10) {
    throw new RequestError(503, '版本记录异常，已停止写入');
  }
  return { revision: content.length, hash };
}

const conflict = () => new RequestError(409, '云端手帐已更新，请重新读取后再保存');

async function manifestFiles(oss, hash) {
  const { content } = await oss.get(snapshots + hash + '.json');
  check(content.length <= 32 * 1024 ** 2 && createHash('sha256').update(content).digest('hex') === hash);
  const { schemaVersion, records } = JSON.parse(content.toString());
  check(schemaVersion === 3 && Array.isArray(records) && records.length > 0 && records.length <= 500);
  const files = new Map(), ids = new Set();
  for (const row of records) {
    check(typeof row?.id === 'string' && row.id && !ids.has(row.id) && !row.isExample && Array.isArray(row.days));
    ids.add(row.id);
    for (const day of row.days) {
      check(Array.isArray(day?.entries));
      for (const entry of day.entries) {
        check(Array.isArray(entry?.photos) && entry.photos.length <= 12);
        for (const item of entry.photos) {
          if (item.src && /^assets\/travel\/[a-z0-9-]+\.webp$/.test(item.src)) continue;
          check(item.blob && (!videoTypes.has(item.blob.type) || (item.poster && !videoTypes.has(item.poster.type))));
          for (const file of [item.blob, item.poster].filter(Boolean)) {
            check(hashPattern.test(file.hash) && allowedTypes.has(file.type) && Number.isSafeInteger(file.size) && file.size > 0);
            check(!files.has(file.hash) || files.get(file.hash) === file.size);
            files.set(file.hash, file.size);
          }
        }
      }
    }
  }
  return { files, ids };
}

async function commit(oss, hash, revision) {
  check(typeof hash === 'string' && hashPattern.test(hash) && Number.isSafeInteger(revision) && revision >= 0);
  const previous = await current(oss);
  if (previous.hash === hash) return previous;
  if (previous.revision !== revision) throw conflict();
  const next = await manifestFiles(oss, hash);
  const old = previous.hash && await manifestFiles(oss, previous.hash);
  // This editor supports inserts/edits. Never replace an existing journal
  // with a partial list (e.g. a device that failed to load all trips).
  if (old) for (const id of old.ids) check(next.ids.has(id));
  const added = [...next.files].filter(([id, size]) => old?.files.get(id) !== size);
  for (let start = 0; start < added.length; start += 8) {
    await Promise.all(added.slice(start, start + 8).map(async ([id, size]) => {
      const result = await oss.head(media + id);
      check(Number(result.res.headers['content-length']) === size);
    }));
  }
  try {
    await oss.append(logKey, Buffer.from(hash + '\n'), {
      position: String(revision), mime: 'text/plain', headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error.code !== 'PositionNotEqualToLength') throw error;
    const latest = await current(oss);
    if (latest.hash === hash) return latest;
    throw conflict();
  }
  return { revision: revision + 65, hash };
}

function uploadKey({ hash, size, type, kind }) {
  check(typeof hash === 'string' && hashPattern.test(hash) && ['media', 'snapshot'].includes(kind));
  const snapshot = kind === 'snapshot';
  check(snapshot ? type === 'application/json' : allowedTypes.has(type));
  const limit = snapshot ? 32 : videoTypes.has(type) ? 100 : 25;
  check(Number.isSafeInteger(size) && size > 0 && size <= limit * 1024 ** 2);
  return snapshot ? snapshots + hash + '.json' : media + hash;
}

async function authorizeUpload(oss, key, { size, type }, signer) {
  try {
    const result = await oss.head(key);
    if (Number(result.res.headers['content-length']) !== size) throw new RequestError(409, '同名文件大小异常，请核对备份');
    return { exists: true };
  } catch (error) {
    if (error.code !== 'NoSuchKey' && error.status !== 404) throw error;
  }
  const signed = await signer.signatureUrlV4('PUT', 600, { headers: {
    'content-length': String(size), 'content-type': type, 'x-oss-forbid-overwrite': 'true',
  } }, key, ['content-length']);
  return { signed };
}

// Only sign keys derived here. The client never chooses a bucket or path.
export async function run(oss, body, mediaSigner = oss) {
  const { action, hash, kind } = body || {};
  if (action === 'current') return current(oss);
  if (action === 'commit') return commit(oss, hash, body.revision);
  if (action === 'uploadBatch') {
    check(Array.isArray(body.files) && body.files.length > 0 && body.files.length <= 24);
    const files = body.files.map(file => {
      check(file && typeof file === 'object');
      const item = { ...file, kind: 'media' };
      return { item, key: uploadKey(item) };
    });
    check(new Set(files.map(file => file.key)).size === files.length);
    const uploads = [];
    for (let offset = 0; offset < files.length; offset += 6) {
      uploads.push(...await Promise.all(files.slice(offset, offset + 6).map(async ({ item, key }) =>
        ({ hash: item.hash, ...await authorizeUpload(oss, key, item, mediaSigner) }))));
    }
    return { uploads };
  }
  if (action === 'download') {
    check(typeof hash === 'string' && hashPattern.test(hash) && ['media', 'snapshot'].includes(kind));
    const key = kind === 'snapshot' ? snapshots + hash + '.json' : media + hash;
    return { signed: await (kind === 'media' ? mediaSigner : oss).signatureUrlV4('GET', 300, {}, key) };
  }
  check(action === 'upload');
  return authorizeUpload(oss, uploadKey(body), body, kind === 'media' ? mediaSigner : oss);
}

// FC verifies the password before invocation. Only expose this function
// through the Basic-authenticated travel-api trigger.
export function authorize(headers, env) {
  if (!env.TRAVEL_ORIGIN) throw new RequestError(503, '手帐服务未配置');
  if (headers.origin !== env.TRAVEL_ORIGIN) throw new RequestError(403, '来源不允许');
  const token = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(headers.authorization || '')?.[1];
  if (!token || !/^travel-owner:.+$/.test(Buffer.from(token, 'base64').toString('utf8'))) {
    throw new RequestError(401, '请验证手帐管理密码');
  }
}

export function storageOptions(env) {
  const { TRAVEL_BUCKET: bucket, TRAVEL_REGION: region, TRAVEL_MEDIA_HOST: host } = env;
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket || '') || bucket === 'uu-memories-1'
      || !/^oss-cn-[a-z0-9-]+$/.test(region || '') || (host && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host))
      || !env.ALIBABA_CLOUD_SECURITY_TOKEN) throw new RequestError(503, '请配置独立的旅行存储与函数角色');
  return { bucket, region, secure: true, authorizationV4: true, ...(host ? { cname: true, endpoint: 'https://' + host } : {}),
    accessKeyId: env.ALIBABA_CLOUD_ACCESS_KEY_ID, accessKeySecret: env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
    stsToken: env.ALIBABA_CLOUD_SECURITY_TOKEN };
}

export function mediaSigningOptions(options) {
  // Bucket-prefixed global endpoint, still signed for the bucket's actual region.
  return { ...options, endpoint: 'https://oss-accelerate.aliyuncs.com', cname: false };
}

async function handle(request, response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (request.method === 'OPTIONS') return response.writeHead(204).end();
    if (request.method !== 'POST') throw new RequestError(405, '请使用 POST');
    authorize(request.headers, process.env);
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4096) throw new RequestError(413, '请求过大');
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { throw new RequestError(400, '请求格式错误'); }
    const { default: OSS } = await import('ali-oss');
    const options = storageOptions(process.env);
    const oss = new OSS(options);
    const accelerated = process.env.TRAVEL_OSS_ACCELERATION === undefined
      ? options.bucket === 'uu-travel-journal-1' && options.region === 'oss-cn-hongkong'
      : process.env.TRAVEL_OSS_ACCELERATION === 'true';
    const mediaSigner = accelerated && ['upload', 'uploadBatch', 'download'].includes(body?.action)
      ? new OSS(mediaSigningOptions(options)) : oss;
    response.end(JSON.stringify(await run(oss, body, mediaSigner)));
  } catch (error) {
    if (error instanceof RequestError) return response.writeHead(error.status).end(JSON.stringify({ error: error.message }));
    console.error('Travel storage', error.code, error.requestId);
    response.writeHead(502).end(JSON.stringify({ error: '暂时无法访问私有存储' }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer(handle).listen(9000, '0.0.0.0');
}
