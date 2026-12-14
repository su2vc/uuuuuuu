import { readFile } from 'node:fs/promises';
import { packageFunction } from '../package-function.mjs';
import { groupMemories, validateContent } from '../../src/pages/game-album/content.js';

const content = validateContent(JSON.parse(await readFile(new URL('../../public/content.json', import.meta.url), 'utf8')));
const seed = Object.fromEntries(content.games.map(game => {
  const { photos, notes, videos } = groupMemories(game.memories);
  return [game.id, { images: photos.flatMap(p => p.images), notes, videos }];
}));
await packageFunction(import.meta.url, ['index.js', 'catalog.mjs', 'sections.mjs', 'package.json'], { seed });
