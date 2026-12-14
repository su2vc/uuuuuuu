export const videoApi = import.meta.env?.VITE_ALBUM_VIDEO_API ||
  (import.meta.env?.PROD ? 'https://album-video-numfqqzowf.cn-hongkong.fcapp.run' : '');
const publishedApi = import.meta.env?.VITE_ALBUM_PUBLISHED_API || '';
export const isClip = item => item.type === 'video' || item.type === 'featuredVideo';
export const editorUser = 'album-editor';

export function basicHeader(password) {
  const bytes = new TextEncoder().encode(editorUser + ':' + password);
  return 'Basic ' + btoa(String.fromCharCode(...bytes));
}

export async function videoRequest(password, payload, signal) {
  const published = payload.action === 'published';
  const endpoint = published ? publishedApi : videoApi;
  if (!endpoint || !endpoint.startsWith('https://')) throw new Error('尚未连接安全的编辑服务');
  const response = await fetch(endpoint, {
    method: 'POST', signal, redirect: 'error', cache: 'no-store', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', ...(!published && password ? { Authorization: basicHeader(password) } : {}) },
    body: JSON.stringify(payload)
  });
  if (response.status === 401 || response.status === 403) throw new Error('管理密码不正确或没有访问权限');
  const data = await response.json().catch(() => { throw new Error('编辑服务暂时无法访问'); });
  if (!response.ok) throw new Error(data.error || '编辑服务暂时无法访问');
  return data;
}

export function mergeCatalog(content, { games = {}, sections = {}, settings = {} }) {
  return { ...content, ...settings, games: content.games.map(game => {
    const { info, photos, notes } = sections[game.id] || {};
    const gallery = game.memories.find(m => m.type === 'gallery');
    let memories = game.memories;
    if (photos) {
      memories = memories.filter(m => m.type !== 'gallery');
      if (photos.length) memories = [{ ...(gallery || { type: 'gallery', id: game.id + '-photos' }), images: photos }, ...memories];
    }
    if (notes) memories = [...memories.filter(m => m.type !== 'text'), ...notes];
    if (Object.hasOwn(games, game.id)) memories = [...memories.filter(m => !isClip(m)), ...games[game.id]];
    return { ...game, ...info, memories };
  }) };
}

export async function loadVideoCatalog(path, password, signal) {
  const [base, changes] = await Promise.all([
    fetch(path, { signal }).then(response => {
      if (!response.ok) throw new Error('读取纪念册失败');
      return response.json();
    }),
    (password ? videoApi : publishedApi) ? videoRequest(password, { action: password ? 'read' : 'published' }, signal)
      : { revision: 0 }
  ]);
  return { original: base, content: mergeCatalog(base, changes), revision: changes.revision, photoUpload: changes.photoUpload };
}
