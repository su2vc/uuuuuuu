import { basicAuth, httpsUrl, postFunction, privateRequest, retryTransfer } from '../../shared/cloud.js';
import { formatBytes } from './usage.js';
import { cleanRecord } from './records.js';
import { RemoteMedia } from './remoteMedia.js';
import { attachments, digest, MANIFEST_LIMIT, pack, unpack } from './archive.js';

export const journalUser = 'travel-owner';

export function createJournalClient(endpoint, password, send = fetch) {
  const api = httpsUrl(endpoint);
  const authorization = basicAuth(journalUser, password);
  const signedUrl = value => httpsUrl(value, { signed: true });

  async function call(body, signal) {
    const response = await postFunction(api, body, { authorization, signal, send });
    if (response.status === 409) throw new ConflictError();
    if (!response.ok) {
      const denied = response.status === 401 || response.status === 403;
      const error = new Error(denied ? '管理密码不正确或当前站点无权访问。'
        : response.status === 400 ? '手帐内容未通过云端校验。' : '云端暂时无法访问，请稍后重试。');
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  // Check the digest again before retrying. A lost PUT response can mean
  // the immutable object was already accepted by OSS.
  function upload(kind, hash, file, signal) {
    return retryTransfer(() => putIfMissing(kind, hash, file, signal), signal);
  }
  async function putIfMissing(kind, hash, file, signal) {
    const { exists, signed } = await call({ action: 'upload', kind, hash, type: file.type, size: file.size }, signal);
    if (exists === true) return;
    const response = await send(signedUrl(signed), {
      ...privateRequest, signal, method: 'PUT', body: file,
      headers: { 'Content-Type': file.type, 'x-oss-forbid-overwrite': 'true' },
    });
    if (response.status === 409) {
      const found = await call({ action: 'upload', kind, hash, type: file.type, size: file.size }, signal);
      if (found.exists === true) return;
    }
    if (!response.ok) throw Object.assign(new Error(response.status === 403
      ? '手帐上传被拒绝，请检查存储权限或重新保存。'
      : '上传中断，再次保存时会跳过已上传的影像。'), { status: response.status });
  }
  function download(kind, hash, signal) {
    return retryTransfer(() => getFile(kind, hash, signal), signal);
  }
  async function getFile(kind, hash, signal) {
    const { signed } = await call({ action: 'download', kind, hash }, signal);
    const response = await send(signedUrl(signed), { ...privateRequest, signal });
    if (!response.ok) throw Object.assign(new Error('无法下载手帐，原有记录已保留。'), { status: response.status });
    return response.blob();
  }

  const session = new AbortController();
  const signal = session.signal;
  let revision, records, saving = false;
  const sign = hash => retryTransfer(async () =>
    signedUrl((await call({ action: 'download', hash, kind: 'media' }, signal)).signed), signal);

  // Reuse unexpired signatures across edits. Only keep files in the latest snapshot.
  let media = new Map();
  async function decode(manifest) {
    const data = JSON.parse(await manifest.text());
    if (data.schemaVersion !== 3 || !Array.isArray(data.records) || !data.records.length) throw new Error('手帐清单无效。');
    const pool = new Map();
    for (const [item, field] of attachments(data.records)) {
      const info = item[field];
      const existing = pool.get(info.hash) || media.get(info.hash);
      if (existing && (existing.size !== info.size || existing.type !== info.type)) throw new Error('云端影像元数据不一致。');
      pool.set(info.hash, existing || new RemoteMedia(info, sign));
      item[field] = pool.get(info.hash);
    }
    return { rows: data.records.map(cleanRecord), media: pool };
  }

  function accept(snapshot, head) {
    signal.throwIfAborted();
    revision = head.revision;
    media = snapshot.media;
    records = snapshot.rows;
    return records;
  }

  async function list() {
    const head = await retryTransfer(() => call({ action: 'current' }, signal), signal);
    if (!Number.isSafeInteger(head.revision) || head.revision < 0 ||
        (head.revision === 0 ? head.hash !== null : !/^[a-f0-9]{64}$/.test(head.hash))) throw new Error('云端版本无效。');
    let snapshot = { rows: [], media: new Map() };
    if (head.hash) {
      const manifest = await download('snapshot', head.hash, signal);
      if (manifest.size > MANIFEST_LIMIT || await digest(manifest) !== head.hash) throw new Error('日记清单校验失败。');
      snapshot = await decode(manifest);
    }
    return accept(snapshot, head);
  }

  async function commit(hash) {
    let result;
    try {
      result = await call({ action: 'commit', hash, revision }, signal);
    } catch (error) {
      // The append may have succeeded even though its response was lost.
      // Never repeat a write or adopt another device's snapshot on a guess.
      if (signal.aborted || error instanceof ConflictError || error.status < 500) throw error;
      const head = await call({ action: 'current' }, signal).catch(() => null);
      if (head?.hash !== hash) throw error;
      result = head;
    }
    if (result.hash !== hash || ![revision, revision + 65].includes(result.revision)) {
      throw new Error('云端版本未确认，请重新打开手帐核对。');
    }
    return result;
  }

  async function write(changes, report = () => {}) {
    if (!records || saving) throw new Error('请先打开云端手帐，等待上次保存结束。');
    saving = true;
    try {
      const ids = new Set(changes.map(record => record.id));
      const rows = [...changes, ...records.filter(record => !ids.has(record.id))];
      if (!changes.length || changes.length !== ids.size || rows.some(row => row.isExample)) throw new Error('请选择个人旅程。');
      report('正在整理手帐…');
      const { manifest, files } = await pack(rows, signal);
      const next = await decode(manifest);
      // A newly selected local File can match media already in the confirmed version.
      for (const hash of media.keys()) files.delete(hash);
      let index = 0;
      for (const [hash, file] of files) {
        report(`正在同步 ${++index}/${files.size} · ${formatBytes(file.size)}`);
        await upload('media', hash, file, signal);
      }
      report('正在保存到云端…');
      const hash = await digest(manifest);
      await upload('snapshot', hash, manifest, signal);
      return accept(next, await commit(hash));
    } finally { saving = false; }
  }

  return {
    list, write,
    usage() {
      let bytes = 0;
      for (const file of media.values()) bytes += file.size;
      return { bytes, files: media.size };
    },
    async materialize() {
      const { manifest } = await pack(records, signal);
      return unpack(manifest, hash => download('media', hash, signal));
    },
    close() { session.abort(); records = undefined; media.clear(); },
  };
}

export class ConflictError extends Error {
  constructor() {
    super('云端已有更新。可以保留原版，把本次编辑另存为新旅程。');
    this.name = 'ConflictError';
  }
}
