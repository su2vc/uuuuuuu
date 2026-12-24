import { httpsUrl, privateRequest, retryTransfer, transferFiles } from '../../../shared/cloud.js';

// The album bucket checks the referring site. Only send the origin, never its path.
function putAlbumFile(send, signed, body, signal) {
  const timeout = AbortSignal.timeout(120000);
  return send(httpsUrl(signed, { signed: true }), {
    ...privateRequest, referrerPolicy: 'strict-origin', method: 'PUT', body,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
}

export async function uploadClip(file, game, call, progress, signal, send = fetch) {
  if (!/\.mp4$/i.test(file.name) || !file.size || file.size > 1024 ** 3) {
    throw new Error('请选择不超过 1 GB 的 MP4 视频');
  }
  const header = await file.slice(4, 8).text();
  if (header !== 'ftyp') throw new Error('无法识别 MP4 文件，请检查视频格式');
  const { key, uploadId, partSize } = await call({ action: 'start', game, size: file.size, name: file.name }, signal);
  const task = { game, key, uploadId, size: file.size };
  let uploaded = 0;
  try {
    const offsets = Array.from({ length: Math.ceil(file.size / partSize) }, (_, index) => index * partSize);
    const etags = await transferFiles(offsets, 2, async (offset, index) => {
      const part = file.slice(offset, offset + partSize, 'application/octet-stream');
      const tag = await retryTransfer(async () => {
        const { signed } = await call({ ...task, action: 'sign', number: index + 1 }, signal);
        const response = await putAlbumFile(send, signed, part, signal);
        if (!response.ok) throw Object.assign(new Error('上传失败，请检查 OSS 写入权限'), { status: response.status });
        const value = response.headers.get('etag');
        if (!value) throw new Error('无法读取分片校验值，请检查 OSS 跨域规则的 ETag 设置');
        return value;
      }, signal);
      uploaded += part.size;
      progress(Math.round(99 * uploaded / file.size));
      return tag;
    }, signal);
    const { src } = await call({ ...task, action: 'finish', etags }, signal);
    return { src, title: file.name.slice(0, -4), description: '', type: 'video' };
  } catch (error) {
    await call({ ...task, action: 'abort' }, AbortSignal.timeout(5000)).catch(() => {});
    throw error;
  }
}

export async function uploadPhoto(file, game, call, signal, send = fetch, action = 'signPhoto') {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > 16 * 1024 ** 2) {
    throw new Error('请选择 16 MB 以内的 JPG、PNG 或 WebP');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('图片无法打开'); });
  bitmap.close();
  const { signed, src } = await retryTransfer(() =>
    call({ action, game, size: file.size, mime: file.type }, signal), signal);
  // Reuse the same signed key: a lost response must not create duplicate photos.
  await retryTransfer(async () => {
    const response = await putAlbumFile(send, signed, file, signal);
    if (!response.ok) throw Object.assign(new Error(response.status === 403
      ? '相片上传被拒绝，请检查游戏图片目录的写入权限' : '相片上传失败，请重试'), { status: response.status });
  }, signal);
  return { src };
}
