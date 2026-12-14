import { cleanRecord } from './records.js';
import { RemoteMedia } from './remoteMedia.js';
import { attachments, digest, MANIFEST_LIMIT, pack, unpack } from './archive.js';

export function createJournalClient(endpoint, password, send = fetch) {
  const api = new URL(endpoint);
  if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash) throw new Error('请配置安全的手帐服务地址。');
  const credentials = new TextEncoder().encode('travel-owner:' + password);
  const authorization = 'Basic ' + btoa(String.fromCharCode(...credentials));
  const options = { credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' };

  async function call(body, signal) {
    const response = await send(api.href, {
      ...options, signal, method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: authorization },
    });
    if (response.status === 401 || response.status === 403) throw new Error('管理密码不正确或当前站点无权访问。');
    if (response.status === 409) throw new ConflictError();
    if (!response.ok) throw new Error('云端暂时无法访问，请稍后重试。');
    return response.json();
  }
  function signedUrl(value) {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('无效的临时存储地址。');
    return url.href;
  }
  async function upload(kind, hash, file, signal) {
    const { exists, signed } = await call({ action: 'upload', kind, hash, type: file.type, size: file.size }, signal);
    if (exists === true) return;
    const response = await send(signedUrl(signed), {
      ...options, signal, method: 'PUT', body: file,
      headers: { 'Content-Type': file.type, 'x-oss-forbid-overwrite': 'true' },
    });
    if (!response.ok) throw new Error('上传中断，再次保存时会跳过已上传的影像。');
  }
  async function download(kind, hash, signal) {
    const { signed } = await call({ action: 'download', kind, hash }, signal);
    const response = await send(signedUrl(signed), { ...options, signal });
    if (!response.ok) throw new Error('无法下载手帐，原有记录已保留。');
    return response.blob();
  }

  const session = new AbortController();
  const signal = session.signal;
  let revision, records, saving = false;
  const sign = async hash => signedUrl((await call({ action: 'download', hash, kind: 'media' }, signal)).signed);

  async function decode(manifest) {
    const data = JSON.parse(await manifest.text());
    if (data.schemaVersion !== 3 || !Array.isArray(data.records) || !data.records.length) throw new Error('手帐清单无效。');
    const pool = new Map();
    for (const [item, field] of attachments(data.records)) {
      const info = item[field];
      if (!pool.has(info.hash)) pool.set(info.hash, new RemoteMedia(info, sign));
      item[field] = pool.get(info.hash);
    }
    return data.records.map(cleanRecord);
  }

  async function list() {
    const head = await call({ action: 'current' }, signal);
    if (!Number.isSafeInteger(head.revision) || head.revision < 0 ||
        (head.revision === 0 ? head.hash !== null : !/^[a-f0-9]{64}$/.test(head.hash))) throw new Error('云端版本无效。');
    let rows = [];
    if (head.hash) {
      const manifest = await download('snapshot', head.hash, signal);
      if (manifest.size > MANIFEST_LIMIT || await digest(manifest) !== head.hash) throw new Error('日记清单校验失败。');
      rows = await decode(manifest);
    }
    signal.throwIfAborted();
    revision = head.revision;
    records = rows;
    return rows;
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
      let index = 0;
      for (const [hash, file] of files) {
        report('正在上传影像 ' + (++index) + ' / ' + files.size);
        await upload('media', hash, file, signal);
      }
      report('正在保存到云端…');
      const hash = await digest(manifest);
      await upload('snapshot', hash, manifest, signal);
      const committed = await call({ action: 'commit', hash, revision }, signal);
      if (committed.hash !== hash || ![revision, revision + 65].includes(committed.revision)) throw new Error('云端版本未确认，请重新打开手帐核对。');
      revision = committed.revision;
      records = next;
      return records;
    } finally { saving = false; }
  }

  return {
    list, write,
    async materialize() {
      const { manifest } = await pack(records, signal);
      return unpack(manifest, hash => download('media', hash, signal));
    },
    close() { session.abort(); records = undefined; },
  };
}

export class ConflictError extends Error {
  constructor() {
    super('云端已有更新。可以保留原版，把本次编辑另存为新旅程。');
    this.name = 'ConflictError';
  }
}
