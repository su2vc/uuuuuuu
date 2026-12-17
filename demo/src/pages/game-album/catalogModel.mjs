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
