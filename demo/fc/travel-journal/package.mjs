import { copyFile, cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Package only this service and its own locked production dependencies.
const stage = await mkdtemp(join(tmpdir(), 'travel-fc-'));
try {
  await copyFile(new URL('./index.mjs', import.meta.url), join(stage, 'index.mjs'));
  await cp(new URL('./node_modules', import.meta.url), join(stage, 'node_modules'), { recursive: true, verbatimSymlinks: true });
  execFileSync('zip', ['-qr', 'function.zip', 'index.mjs', 'node_modules'], { cwd: stage });
  const out = new URL('../../dist/travel-journal-fc.zip', import.meta.url);
  await mkdir(new URL('.', out), { recursive: true });
  await copyFile(join(stage, 'function.zip'), out);
  console.log(out.pathname);
} finally {
  await rm(stage, { recursive: true, force: true });
}
