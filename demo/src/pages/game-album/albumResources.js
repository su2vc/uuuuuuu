import { asset } from './assets.js';
import { prepareContent } from './content.js';
import { loadVideoCatalog } from './videoCatalog.js';
import { imagePreloadGroups, preloadImageGroups } from './imagePreloads.js';

// Each unlock reads a fresh revision. The opening and the album share this load.
export async function loadAlbumContent({ signal } = {}) {
  const { content } = await loadVideoCatalog(asset('content.json'), undefined, signal);
  signal?.throwIfAborted();
  const album = prepareContent(content);
  preloadImageGroups(imagePreloadGroups(album), asset, Image, signal).catch(() => {});
  return album;
}
