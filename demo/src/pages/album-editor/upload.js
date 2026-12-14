export async function uploadClip(file, game, call, progress, signal, send = fetch) {
  if (!/\.mp4$/i.test(file.name) || !file.size || file.size > 1024 ** 3) {
    throw new Error('请选择不超过 1 GB 的 MP4 视频');
  }
  const header = await file.slice(4, 8).text();
  if (header !== 'ftyp') throw new Error('无法识别 MP4 文件，请检查视频格式');
  const { key, uploadId, partSize } = await call({ action: 'start', game, size: file.size, name: file.name }, signal);
  const task = { game, key, uploadId, size: file.size };
  const etags = [];
  try {
    for (let offset = 0; offset < file.size; offset += partSize) {
      const part = file.slice(offset, offset + partSize, 'application/octet-stream');
      for (let attempt = 1; ; attempt++) {
        signal.throwIfAborted();
        try {
          const { signed } = await call({ ...task, action: 'sign', number: etags.length + 1 }, signal);
          const response = await send(signed, { method: 'PUT', body: part, signal, redirect: 'error' });
          if (!response.ok) throw new Error('上传失败，请检查 OSS 写入权限');
          const tag = response.headers.get('etag');
          if (!tag) throw new Error('无法读取分片校验值，请检查 OSS 跨域规则的 ETag 设置');
          etags.push(tag);
          break;
        } catch (error) {
          if (attempt === 3 || signal.aborted) throw error;
        }
      }
      progress(Math.round(99 * (offset + part.size) / file.size));
    }
    const { src } = await call({ ...task, action: 'finish', etags }, signal);
    return { src, title: file.name.slice(0, -4), description: '', type: 'video' };
  } catch (error) {
    await call({ ...task, action: 'abort' }, AbortSignal.timeout(5000)).catch(() => {});
    throw error;
  }
}
