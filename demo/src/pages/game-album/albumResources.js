import { asset } from './assets.js';
import { prepareContent } from './content.js';
import { cachedAlbum, loadVideoCatalog, refreshPublishedAlbum } from './videoCatalog.js';
import { imagePreloadGroups, preloadImageGroups } from './imagePreloads.js';

export function initialAlbumContent() {
  const cached = import.meta.env.PROD ? cachedAlbum() : null;
  return cached ? prepareContent(cached.value.content) : null;
}

// Display the cached edition or bundled backup while the public revision is checked.
export async function loadAlbumContent({ signal, onContent, gameId } = {}) {
  const cached = import.meta.env.PROD ? cachedAlbum() : null;
  let published = Boolean(cached);
  let shown = false;
  let hash = cached?.value.hash;
  const warmed = new Set();
  const display = content => {
    signal?.throwIfAborted();
    const album = prepareContent(content);
    shown = true;
    onContent(album);
    const groups = imagePreloadGroups(album, gameId).map(paths => paths.filter(path => {
      if (warmed.has(path)) return false;
      warmed.add(path);
      return true;
    }));
    preloadImageGroups(groups, asset, Image, signal).catch(() => {});
  };
  const refresh = import.meta.env.PROD
    ? refreshPublishedAlbum(signal).then(edition => {
      published = true;
      if (!shown || edition.hash !== hash) display(edition.content);
      hash = edition.hash;
    }).catch(error => {
      if (!signal?.aborted) console.warn('纪念册更新暂时不可用', error.message);
    })
    : Promise.resolve();
  if (cached) display(cached.value.content);
  else {
    try {
      const { content } = await loadVideoCatalog(asset('content.json'), undefined, signal, { cloud: false });
      if (!published) display(content);
    } catch (error) {
      await refresh;
      if (!shown) throw error;
    }
  }
  await refresh;
  signal?.throwIfAborted();
}
