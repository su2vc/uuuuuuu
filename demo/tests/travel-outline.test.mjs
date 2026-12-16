import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { LAND_COLORS } from '../src/pages/travel-journal/map/config.js';
import { areaColors } from '../src/pages/travel-journal/map/areaColors.js';
import { canRevealMap } from '../src/pages/travel-journal/map/style.js';
import { travelOutline } from '../scripts/travel-outline.mjs';

test('first paint uses a compact projected world path with closed nonempty rings', async () => {
  const world = JSON.parse(await readFile(new URL('../public/pages/travel-journal/boundaries/world.json', import.meta.url)));
  const outline = travelOutline(world);
  const { paths, viewBox, colors } = outline;
  assert.ok(gzipSync(JSON.stringify(outline)).length < 24 * 1024);
  assert.equal(paths.length, LAND_COLORS.length);
  assert.ok(paths.every(value => value.startsWith('M')));
  assert.ok(world.features.every(({ properties }) => LAND_COLORS[colors[properties.countryCode]]));
  for (const [a, b] of [['CHN', 'IND'], ['CHN', 'MNG'], ['USA', 'CAN'], ['THA', 'MMR']]) {
    assert.notEqual(colors[a], colors[b]);
  }
  const path = paths.join('');
  assert.ok(path.split('M').length > 180);
  assert.match(path, /^(M-?\d+,-?\d+l-?\d+,-?\d+( -?\d+,-?\d+)+z)+$/);
  assert.ok(viewBox.split(' ').every(value => Number(value) > 0));
});

test('subdivisions use stable watercolor tints and distinguish neighboring regions', async () => {
  for (const [file, first, second] of [
    ['countries/SAU', '东部省', '利雅得省'],
    ['countries/CHN', '陕西省', '山西省'],
    ['china/610000', '西安市', '咸阳市'],
    ['countries/THA', '清迈府', '清莱府'],
  ]) {
    const url = new URL(`../public/pages/travel-journal/boundaries/${file}.json`, import.meta.url);
    const { features } = JSON.parse(await readFile(url));
    const colors = areaColors(features);
    assert.deepEqual(areaColors(structuredClone(features)), colors);
    assert.ok(features.every(({ properties }) => LAND_COLORS[colors[properties.id]]));
    assert.ok(new Set(Object.values(colors)).size >= 4);
    const tint = name => colors[features.find(feature => feature.properties.name === name).properties.id];
    assert.notEqual(tint(first), tint(second));
  }
});

test('world outline stays visible until the map has a real layout and rendered land', () => {
  const host = { clientWidth: 1400, clientHeight: 0 };
  const canvas = { clientWidth: 1400, clientHeight: 300 };
  let loaded = true;
  let land = [{}];
  const map = {
    getContainer: () => host,
    getCanvas: () => canvas,
    isSourceLoaded: id => id === 'travel-countries' && loaded,
    queryRenderedFeatures: ({ layers }) => layers.includes('travel-country-areas') ? land : [],
  };
  assert.equal(canRevealMap(map), false, 'a fallback canvas in a clipped host can report land');
  host.clientHeight = 900;
  assert.equal(canRevealMap(map), false, 'resize is still pending');
  canvas.clientHeight = 900;
  loaded = false;
  assert.equal(canRevealMap(map), false);
  loaded = true;
  land = [];
  assert.equal(canRevealMap(map), false);
  land = [{}];
  assert.equal(canRevealMap(map), true);
});
