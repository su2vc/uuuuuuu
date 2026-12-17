import { createHash } from 'node:crypto';

export const prefix = 'uu-album/content/v1/';
const log = prefix + 'revisions.log';
const snapshot = hash => prefix + 'snapshots/' + hash + '.json';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fresh = () => ({ headers: { 'Cache-Control': 'no-cache' } });

export class ClientError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export async function current(oss) {
  let content;
  try {
    ({ content } = await oss.get(log, fresh()));
  } catch (error) {
    if (error.code === 'NoSuchKey') return null;
    throw error;
  }
  const hash = content.subarray(-65, -1).toString();
  if (!content.length || content.length % 65 || content.at(-1) !== 10 || !/^[a-f0-9]{64}$/.test(hash)) {
    throw new ClientError('版本记录异常，已停止写入', 503);
  }
  const first = content.subarray(0, 64).toString();
  if (!/^[a-f0-9]{64}$/.test(first)) throw new ClientError('初始版本异常', 503);
  return { hash, revision: content.length, first };
}

export async function readSnapshot(oss, hash) {
  const { content } = await oss.get(snapshot(hash), fresh());
  if (digest(content) !== hash) throw new ClientError('纪念册内容校验失败', 503);
  return JSON.parse(content.toString());
}

// Only the append makes a snapshot current. Losing a race never changes the
// winning version, and a lost acknowledgement is checked before retrying.
export async function commit(oss, content, previous) {
  const bytes = Buffer.from(JSON.stringify(content));
  if (bytes.length > 4 * 1024 * 1024) throw new ClientError('纪念册清单超过 4 MB');
  const hash = digest(bytes);
  if (previous?.hash === hash) return previous;
  const position = previous?.revision ?? 0;
  try {
    await oss.put(snapshot(hash), bytes, {
      mime: 'application/json', headers: { 'x-oss-forbid-overwrite': 'true', 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    if (error.code !== 'FileAlreadyExists') throw error;
  }
  await readSnapshot(oss, hash);
  try {
    await oss.append(log, Buffer.from(hash + '\n'), {
      position: String(position), mime: 'text/plain', headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    const head = await current(oss);
    if (head?.hash === hash && head.revision === position + 65) return head;
    if (head && head.revision !== position) throw new ClientError('纪念册已更新，请重新登录后再编辑', 409);
    throw error;
  }
  return { hash, revision: position + 65, first: previous?.first ?? hash };
}
