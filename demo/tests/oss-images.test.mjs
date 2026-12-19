import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { PlaneGeometry } from 'three';
import { themes } from '../src/themes/rules.js';
import { openingPhotoPath, selectPhotoPanel } from '../src/pages/game-album/openingPhotos.js';

test('图像使用 OSS 映射或上传直链，小型开屏风景可随项目静态发布', async () => {
  const config = JSON.parse(await readFile(new URL('../oss-images.json', import.meta.url)));
  const content = JSON.parse(await readFile(new URL('../public/content.json', import.meta.url)));
  assert.equal(config.origin, 'https://uu-memories-1.oss-cn-hongkong.aliyuncs.com');
  const paths = new Set();
  const keys = new Set();
  for (const image of config.images) {
    assert.ok(!paths.has(image.sourcePath), `Duplicate source: ${image.sourcePath}`);
    assert.ok(!keys.has(image.objectKey), `Duplicate object: ${image.objectKey}`);
    paths.add(image.sourcePath);
    keys.add(image.objectKey);
    assert.match(image.objectKey, /^uu-album\/.+\.webp$/);
    assert.ok(image.objectKey.endsWith(`-${image.sha256.slice(0, 10)}.webp`));
    assert.ok(image.bytes > 0);
  }
  const required = [
    ...content.avatars.map(avatar => avatar.src),
    ...content.games.flatMap(game => [game.character, ...game.memories.flatMap(memory =>
      memory.type === 'gallery' ? memory.images.map(image => image.src) : memory.poster ? [memory.poster] : []
    )]),
  ];
  for (const path of required) {
    if (/^https?:\/\//.test(path)) {
      const uploaded = new URL(path);
      assert.equal(uploaded.origin, config.origin, `Uploaded image must use the configured OSS origin: ${path}`);
      assert.match(uploaded.pathname, /^\/uu-album\/.+\.(?:jpe?g|png|webp)$/i);
    } else assert.ok(paths.has(path), `Missing OSS mapping: ${path}`);
  }
});

test('每种主题独立使用一张本地图集，三张相纸各取一格', async () => {
  const { images } = JSON.parse(await readFile(new URL('../oss-images.json', import.meta.url)));
  const paths = Object.keys(themes).map(openingPhotoPath);
  assert.equal(new Set(paths).size, paths.length);
  assert.equal(openingPhotoPath('unknown'), openingPhotoPath('default'));
  for (const path of paths) {
    assert.match(path, /^assets\/opening\/\w+\.webp$/);
    assert.ok(!images.some(image => image.sourcePath === path));
    const file = await readFile(new URL(`../public/${path}`, import.meta.url));
    const {width, height, format} = await sharp(file).metadata();
    assert.equal(format, 'webp');
    assert.equal(width, height * 3);
    assert.ok(file.length < 160000, path);
  }
  for (let panel = 0; panel < 3; panel++) {
    const geometry = new PlaneGeometry();
    const uv = geometry.attributes.uv;
    selectPhotoPanel(uv, panel);
    assert.ok(uv.getX(0) > panel / 3 && uv.getX(1) < (panel + 1) / 3);
    assert.ok(uv.getX(1) - uv.getX(0) > .32);
    geometry.dispose();
  }
});
