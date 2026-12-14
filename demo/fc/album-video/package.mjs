import { readFile, writeFile, mkdtemp, copyFile, cp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { groupMemories, validateContent } from '../../src/pages/game-album/content.js';

const dir = fileURLToPath(new URL('.', import.meta.url));
const content = validateContent(JSON.parse(await readFile(join(dir, '../../public/content.json'), 'utf8')));
const seed = Object.fromEntries(content.games.map(game => {
  const { photos, notes, videos } = groupMemories(game.memories);
  return [game.id, { images: photos.flatMap(p => p.images), notes, videos }];
}));
const temp = await mkdtemp(join(tmpdir(), 'album-video-'));
try {
  const stage = join(temp, 'code');
  await mkdir(stage);
  for (const file of ['index.js', 'catalog.mjs', 'sections.mjs', 'package.json']) await copyFile(join(dir, file), join(stage, file));
  await cp(join(dir, 'node_modules'), join(stage, 'node_modules'), { recursive: true, verbatimSymlinks: true });
  await writeFile(join(stage, 'seed.json'), JSON.stringify(seed));
  // Always create a fresh archive so deleted dependencies cannot survive a rebuild.
  const zip = join(temp, 'function.zip');
  execFileSync('zip', ['-q', '-r', zip, '.'], { cwd: stage });
  const dist = join(dir, '../../dist');
  await mkdir(dist, { recursive: true });
  const target = join(dist, 'album-video-fc.zip');
  await copyFile(zip, target);
  console.log(target);
} finally {
  await rm(temp, { recursive: true, force: true });
}
