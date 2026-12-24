import { deviceCache } from './deviceCache.js';
import { basicAuth, httpsUrl, postFunction, privateRequest, retryTransfer, transferFiles } from '../../shared/cloud.js';
import { formatBytes } from './usage.js';
import { cleanRecord } from './records.js';
import { RemoteMedia } from './remoteMedia.js';
import { createImageCache } from './imageCache.js';
import { attachments, digest, MANIFEST_LIMIT, pack, unpack } from './archive.js';

export const journalUser = 'travel-owner';

// A slow request must eventually release its slot and allow a retry.
function deadline(signal, ms) {
  return AbortSignal.any([signal, AbortSignal.timeout(ms)]);
}

export function createJournalClient(endpoint, password, send = fetch) {
  const api = httpsUrl(endpoint);
  const disk = deviceCache(api);
  const authorization = basicAuth(journalUser, password);
  const signedUrl = value => httpsUrl(value, { signed: true });

  async function call(body, signal) {
    const timeout = body.action === 'commit' ? 65000 : 15000;
    const response = await postFunction(api, body, { authorization, signal: deadline(signal, timeout), send });
    if (response.status === 409) throw new ConflictError();
    if (!response.ok) {
      const denied = response.status === 401 || response.status === 403;
      const error = new Error(denied ? '暗号不对，或暂时打不开手帐。'
        : response.status === 400 ? '手帐内容有点问题，请检查后重试。' : '手帐暂时打不开，稍后再试吧。');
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
  const uploadInfo = (hash, file) => ({ hash, type: file.type, size: file.size });
  async function putIfMissing(kind, hash, file, signal, grant) {
    const request = { action: 'upload', kind, ...uploadInfo(hash, file) };
    const { exists, signed } = grant ?? await call(request, signal);
    if (exists === true) return;
    const response = await send(signedUrl(signed), {
      ...privateRequest, signal: deadline(signal, file.type.startsWith('image/') ? 45000 : 180000),
      method: 'PUT', body: file,
      headers: { 'Content-Type': file.type, 'x-oss-forbid-overwrite': 'true' },
    });
    if (response.status === 409) {
      const found = await call(request, signal);
      if (found.exists === true) return;
    }
    if (!response.ok) throw Object.assign(new Error(response.status === 403
      ? '照片或视频没传上去，再保存一次试试。'
      : '上传中断了，再保存一次试试。'), { status: response.status });
  }
  function download(kind, hash, signal, timeout = 120000) {
    let refreshed = false;
    return retryTransfer(async () => {
      try {
        return await getFile(kind, hash, signal, timeout);
      } catch (error) {
        if (error.expiredMediaLink && !refreshed) {
          refreshed = true;
          return getFile(kind, hash, signal, timeout);
        }
        throw error;
      }
    }, signal);
  }
  async function getFile(kind, hash, signal, timeout) {
    const { signed } = await call({ action: 'download', kind, hash }, signal);
    const response = await send(signedUrl(signed), { ...privateRequest, signal: deadline(signal, timeout) });
    if (!response.ok) throw Object.assign(new Error('没能下载手帐，再试试吧。'), {
      status: response.status, expiredMediaLink: response.status === 403,
    });
    return response.blob();
  }

  const session = new AbortController();
  const signal = session.signal;
  let revision, records, saving = false;
  const sign = hash => retryTransfer(async () =>
    signedUrl((await call({ action: 'download', hash, kind: 'media' }, signal)).signed), signal);
  const readImage = createImageCache(async hash => {
    const info = media.get(hash);
    const cached = await disk.read('media', hash);
    if (info && cached?.size === info.size && await digest(cached) === hash) return cached;
    const blob = await download('media', hash, signal, 25000);
    if (info && blob.size !== info.size) throw new Error('照片没有完整加载');
    if (info && !signal.aborted) disk.put('media', hash, blob);
    return blob;
  }, signal);

  // Reuse unexpired signatures across edits. Only keep files in the latest snapshot.
  let media = new Map();
  const uploaded = new Set();
  const digests = new WeakMap();
  let saveProgress, activeProgress = '';
  let uploadTail = Promise.resolve();
  let batchAvailable = true;
  let hashTail = Promise.resolve();
  function hashFile(file) {
    if (!digests.has(file)) {
      const task = hashTail.then(() => digest(file));
      hashTail = task.catch(() => {});
      digests.set(file, task.catch(error => {
        digests.delete(file);
        throw error;
      }));
    }
    return digests.get(file);
  }

  async function uploadMedia(files, report) {
    const pending = [...files].filter(([hash]) => !media.has(hash) && !uploaded.has(hash));
    let completed = 0;
    if (pending.length) report(`正在上传 0/${pending.length}`);
    // Limit the number of grants issued at once so queued PUTs start before expiry.
    for (let offset = 0; offset < pending.length; offset += 24) {
      const batch = pending.slice(offset, offset + 24);
      let grants;
      if (batchAvailable) {
        try {
          const { uploads } = await retryTransfer(() => call({
            action: 'uploadBatch', files: batch.map(([hash, file]) => uploadInfo(hash, file)),
          }, signal), signal);
          grants = new Map(uploads.map(grant => [grant.hash, grant]));
          if (batch.some(([hash]) => !grants.has(hash))) throw new Error('上传授权不完整，请重试。');
        } catch (error) {
          // Old deployments reject the batch action. Keep them working during rollout.
          if (error.status !== 400) throw error;
          batchAvailable = false;
        }
      }
      const concurrency = batch.some(([, file]) => file.type.startsWith('video/')) ? 1 : 2;
      await transferFiles(batch, concurrency, async ([hash, file]) => {
        let grant = grants?.get(hash);
        const refreshAt = Date.now() + 300000;
        await retryTransfer(async () => {
          const currentGrant = Date.now() < refreshAt ? grant : undefined;
          grant = undefined;
          try {
            await putIfMissing('media', hash, file, signal, currentGrant);
          } catch (error) {
            if (!currentGrant || error.status !== 403) throw error;
            await putIfMissing('media', hash, file, signal);
          }
        }, signal);
        uploaded.add(hash);
        if (file.type.startsWith('image/')) {
          readImage.seed(hash, file);
          disk.put('media', hash, file);
        }
        report(`已上传 ${++completed}/${pending.length} · ${formatBytes(file.size)}`);
      }, signal);
    }
  }

  function queueMedia(files, report = () => {}) {
    const task = uploadTail.then(async () => {
      try {
        await uploadMedia(files, message => {
          activeProgress = message;
          report(message);
          if (saveProgress && saveProgress !== report) saveProgress(message);
        });
      } finally { activeProgress = ''; }
    });
    uploadTail = task.catch(() => {});
    return task;
  }

  async function stageMedia(photos, report) {
    const files = new Map();
    for (const photo of photos) {
      for (const file of [photo.blob, photo.poster]) {
        if (file instanceof Blob) files.set(await hashFile(file), file);
      }
    }
    return queueMedia(files, report);
  }
  async function decode(manifest) {
    const data = JSON.parse(await manifest.text());
    if (data.schemaVersion !== 3 || !Array.isArray(data.records) || !data.records.length) throw new Error('手帐内容无法读取，请重试。');
    const pool = new Map();
    for (const [item, field] of attachments(data.records)) {
      const info = item[field];
      const existing = pool.get(info.hash) || media.get(info.hash);
      if (existing && (existing.size !== info.size || existing.type !== info.type)) throw new Error('照片或视频无法读取，请重试。');
      pool.set(info.hash, existing || new RemoteMedia(info, sign, readImage));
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
    const opening = deadline(signal, 30000);
    const head = await retryTransfer(() => call({ action: 'current' }, opening), opening);
    if (!Number.isSafeInteger(head.revision) || head.revision < 0 ||
        (head.revision === 0 ? head.hash !== null : !/^[a-f0-9]{64}$/.test(head.hash))) throw new Error('手帐暂时无法读取，请重试。');
    let snapshot = { rows: [], media: new Map() };
    if (head.hash) {
      let manifest = await disk.read('snapshot', head.hash);
      if (!manifest || manifest.size > MANIFEST_LIMIT || await digest(manifest) !== head.hash) {
        manifest = await download('snapshot', head.hash, opening, 20000);
        if (manifest.size > MANIFEST_LIMIT || await digest(manifest) !== head.hash) throw new Error('日记没能完整读取，请重新打开手帐。');
        disk.put('snapshot', head.hash, manifest);
      }
      snapshot = await decode(manifest);
    }
    opening.throwIfAborted();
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
      throw new Error('暂时无法确认是否保存成功，重新打开手帐看看吧。');
    }
    return result;
  }

  async function write(changes, report = () => {}) {
    if (!records || saving) throw new Error('请打开手帐，等上次保存完成再试。');
    saving = true;
    try {
      const ids = new Set(changes.map(record => record.id));
      const rows = [...changes, ...records.filter(record => !ids.has(record.id))];
      if (!changes.length || changes.length !== ids.size || rows.some(row => row.isExample)) throw new Error('请选择要保存的旅程。');
      report('正在整理手帐…');
      const { manifest, files } = await pack(rows, signal, hashFile);

      if (files.size) {
        saveProgress = report;
        report(activeProgress || '正在核对已上传的附件…');
        await queueMedia(files, report);
      }
      report('正在保存日记…');
      const [hash, next] = await Promise.all([digest(manifest), decode(manifest)]);
      await upload('snapshot', hash, manifest, signal);
      report('正在确认保存…');
      const saved = accept(next, await commit(hash));
      disk.put('snapshot', hash, manifest);
      return saved;
    } finally { saveProgress = undefined; saving = false; }
  }

  return {
    list, write, stageMedia, deviceCache: disk,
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
    super('手帐刚有了新内容，可以把这次编辑另存一份。');
    this.name = 'ConflictError';
  }
}
