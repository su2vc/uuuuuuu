// Game IDs stay stable across renames. Only this namespace can be created online.
export const newGameId = /^game-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function blankGame(id) {
  return { id, title: '', englishTitle: '', platform: 'Steam', hours: null, playPeriod: null,
    character: 'assets/game-default.svg', memories: [] };
}

// A resized OSS preview and its source are one library item. Never change
// the saved URL or use this comparison key for upload authorization.
export const mediaKey = src => src.split('?x-oss-process=')[0];

export const isClip = item => item.type === 'video' || item.type === 'featuredVideo';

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
