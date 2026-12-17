import { copyFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// Stage from an explicit file list, never the whole service or the static site.
export async function packageFunction(moduleUrl, files, { generated = {} } = {}) {
  const dir = fileURLToPath(new URL('.', moduleUrl));
  const name = basename(dir);
  const temp = await mkdtemp(join(tmpdir(), name + '-'));
  try {
    const stage = join(temp, 'code');
    await mkdir(stage);
    for (const file of files) await copyFile(join(dir, file), join(stage, file));
    await cp(join(dir, 'node_modules'), join(stage, 'node_modules'), { recursive: true, verbatimSymlinks: true });
    for (const [file, data] of Object.entries(generated)) await writeFile(join(stage, file), data);
    const zip = join(temp, 'function.zip');
    execFileSync('zip', ['-qr', zip, '.'], { cwd: stage });
    const dist = join(dir, '../../dist');
    await mkdir(dist, { recursive: true });
    const target = join(dist, name + '-fc.zip');
    await copyFile(zip, target);
    console.log(target);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
