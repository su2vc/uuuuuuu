import { basicAuth, postFunction } from '../../shared/cloud.js';
import { validateContent } from './content.js';
import { isFresh, readPublicCache, writePublicCache } from '../../shared/publicCache.js';
export { isClip, mergeCatalog } from './catalogModel.mjs';

export const videoApi = import.meta.env?.VITE_ALBUM_VIDEO_API ||
  (import.meta.env?.PROD ? 'https://album-video-numfqqzowf.cn-hongkong.fcapp.run' : '');
export const editorUser = 'album-editor';
const catalogRoot = 'https://uu-memories-1.oss-cn-hongkong.aliyuncs.com/uu-album/content/v1/';
export const albumCacheKey = 'uu.album.published.v1';

export const cachedAlbum = storage => readPublicCache(albumCacheKey, checkEdition, storage);

export function rememberAlbum(edition, storage) {
  const { revision, hash, content } = checkEdition(edition);
  const cached = cachedAlbum(storage);
  if (cached && cached.value.revision > revision) return cached.value;
  const value = { revision, hash, content };
  writePublicCache(albumCacheKey, value, storage);
  return value;
}

export function basicHeader(password) {
  return basicAuth(editorUser, password);
}

export async function videoRequest(password, payload, signal) {
  if (!videoApi.startsWith('https://') || !password) throw new Error('请登录云端编辑室');
  const timeout = AbortSignal.timeout(['saveAlbum', 'saveTheme', 'finish'].includes(payload.action) ? 65000 : 20000);
  const response = await postFunction(videoApi, payload, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout, authorization: basicHeader(password),
  });
  if (response.status === 401 || response.status === 403) throw Object.assign(new Error('管理密码不正确或没有访问权限'), { status: response.status });
  const data = await response.json().catch(() => { throw new Error('编辑服务暂时无法访问'); });
  if (!response.ok) throw Object.assign(new Error(data.error || '编辑服务暂时无法访问'), { status: response.status });
  return data;
}

export function checkEdition(data) {
  if (!Number.isSafeInteger(data.revision) || data.revision < 65 || data.revision % 65 ||
      !/^[a-f0-9]{64}$/.test(data.hash)) throw new Error('云端版本无效，请重新登录核对');
  validateContent(data.content);
  return data;
}

async function readPublishedEdition(signal, send = fetch, cached) {
  const read = async key => {
    const response = await send(catalogRoot + key, {
      signal, credentials: 'omit', referrerPolicy: 'strict-origin', cache: 'no-store', redirect: 'error'
    });
    if (!response.ok) throw new Error('读取云端纪念册失败');
    return response;
  };
  const log = await (await read('revisions.log')).text();
  const hash = log.slice(-65, -1);
  if (!log.endsWith('\n') || log.length % 65 || !/^[a-f0-9]{64}$/.test(hash)) {
    throw new Error('云端版本记录无效');
  }
  if (cached?.hash === hash && cached.revision === log.length) return cached;
  const bytes = await (await read('snapshots/' + hash + '.json')).arrayBuffer();
  const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(checksum, n => n.toString(16).padStart(2, '0')).join('') !== hash) {
    throw new Error('云端纪念册校验失败');
  }
  return { hash, revision: log.length, content: validateContent(JSON.parse(new TextDecoder().decode(bytes))) };
}

export async function readPublished(signal, send = fetch) {
  return (await readPublishedEdition(signal, send)).content;
}

// Cached content is already verified. Check just the revision when it expires.
export async function refreshPublishedAlbum(signal, { send = fetch, storage, timeoutMs = 18000 } = {}) {
  signal?.throwIfAborted();
  const cached = cachedAlbum(storage);
  if (isFresh(cached)) return cached.value;
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, { once: true });
  const timeout = setTimeout(stop, timeoutMs);
  try {
    const next = await readPublishedEdition(controller.signal, send, cached?.value);
    signal?.throwIfAborted();
    controller.signal.throwIfAborted();
    return rememberAlbum(next, storage);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', stop);
  }
}

// Only visitors may fall back to the pre-migration file. Never edit a stale copy.
export async function loadVideoCatalog(path, password, signal, {
  cloud = import.meta.env?.PROD, send = fetch, request = videoRequest
} = {}) {
  if (password) {
    const data = checkEdition(await request(password, { action: 'openAlbum' }, signal));
    return { ...data, original: data.original ? validateContent(data.original) : data.content };
  }
  if (cloud) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal?.throwIfAborted();
    signal?.addEventListener('abort', stop, { once: true });
    const timeout = setTimeout(stop, 6000);
    try {
      const content = await readPublished(controller.signal, send);
      return { content, original: content };
    } catch (error) {
      signal?.throwIfAborted();
      console.warn('云端纪念册暂不可用，使用随站备份', error.message);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', stop);
    }
  }
  const response = await send(path, { signal });
  if (!response.ok) throw new Error('读取纪念册失败');
  const content = validateContent(await response.json());
  return { original: content, content, revision: 0 };
}
