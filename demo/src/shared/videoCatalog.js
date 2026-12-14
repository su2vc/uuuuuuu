export const videoApi = import.meta.env?.VITE_ALBUM_VIDEO_API ||
  (import.meta.env?.PROD ? 'https://album-video-numfqqzowf.cn-hongkong.fcapp.run' : '');
// The editor endpoint requires a private JWT even for reads. Never send that
// credential to the public album or use the editor as a visitor endpoint.
const publishedApi = import.meta.env?.VITE_ALBUM_PUBLISHED_API || '';
export const isClip = item => item.type === 'video' || item.type === 'featuredVideo';

export async function videoRequest(token, payload, signal) {
  const endpoint = payload.action === 'published' ? publishedApi : videoApi;
  if (!endpoint) throw new Error('视频编辑服务尚未连接');
  const response = await fetch(endpoint, {
    method: 'POST', signal, redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(payload)
  });
  if (response.status === 401 || response.status === 403) throw new Error('管理口令无效或已过期');
  const data = await response.json().catch(() => { throw new Error('编辑服务暂时无法访问'); });
  if (!response.ok) throw new Error(data.error || '编辑服务暂时无法访问');
  return data;
}

export function mergeVideos(content, changes) {
  return { ...content, games: content.games.map(game => {
    if (!Object.hasOwn(changes, game.id)) return game;
    return { ...game, memories: [...game.memories.filter(item => !isClip(item)), ...changes[game.id]] };
  }) };
}

export async function loadVideoCatalog(path, token, signal) {
  const [base, changes] = await Promise.all([
    fetch(path, { signal }).then(response => {
      if (!response.ok) throw new Error('读取纪念册失败');
      return response.json();
    }),
    (token ? videoApi : publishedApi) ? videoRequest(token, { action: token ? 'read' : 'published' }, signal)
      : { revision: 0, games: {} }
  ]);
  return { content: mergeVideos(base, changes.games), revision: changes.revision };
}
