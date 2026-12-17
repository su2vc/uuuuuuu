import { readFile } from 'node:fs/promises';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { packageFunction } from '../package-function.mjs';

// Bundle the exact same validator and patch rules used by the browser.
const { output } = await build({
  configFile: false, publicDir: false,
  build: {
    ssr: fileURLToPath(new URL('catalog.mjs', import.meta.url)), write: false,
    rollupOptions: { output: { format: 'es', inlineDynamicImports: true } },
  },
});
// Upload signatures only need an allowlist of directories, not the album text.
const { games } = JSON.parse(await readFile(new URL('../../public/content.json', import.meta.url)));
await packageFunction(import.meta.url, ['index.js', 'package.json'], {
  generated: { 'catalog.mjs': output[0].code, 'games.json': JSON.stringify(games.map(g => g.id)) },
});
