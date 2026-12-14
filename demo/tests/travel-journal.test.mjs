import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { IDBFactory } from 'fake-indexeddb';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { createTravelRepository, encodeBackup, decodeBackup } from '../src/pages/travel-journal/storage.js';
import { cleanRecord, exampleRecords, groupMapRecords, mapStage, normalizeLongitude } from '../src/pages/travel-journal/records.js';
import { createTravelMapStyle } from '../src/pages/travel-journal/map/style.js';
import { CITY_MAP_ZOOM, MAX_MAP_ZOOM, REGION_MAP_ZOOM, clampMapZoom } from '../src/pages/travel-journal/map/config.js';
import { normalizeSearchResults } from '../src/pages/travel-journal/geocoding.js';
import { cleanRegion, cityFeatureCollection, sameCity } from '../src/pages/travel-journal/regions.js';
import { areaFromFeature } from '../src/pages/travel-journal/boundaries.js';
import { entryDecision } from '../src/entry/entryRules.js';

const newRecord = () => ({ ...exampleRecords[0], id: 'my-first-trip', place: '鸭川', title: '自己的回忆', isExample: false, updatedAt: '2026-11-04T08:00:00.000Z', photos: [{ id: 'uploaded-image', caption: '河边', blob: new Blob(['test-photo-content'], { type: 'image/webp' }) }] });
const catalog = JSON.parse(await readFile(new URL('../public/pages/travel-journal/boundaries/catalog.json', import.meta.url), 'utf8'));
const bundledCities = JSON.parse(await readFile(new URL('../public/pages/travel-journal/boundaries/countries/THA.json', import.meta.url), 'utf8')).features.map(feature => areaFromFeature(feature, catalog));

test('travel password opens a separate page and album entry remains intact', () => {
  assert.deepEqual(entryDecision('0101'), { granted: true, pageId: 'travel-journal' });
  for (const password of ['101', '2026']) {
    assert.deepEqual(entryDecision(password), { granted: false, pageId: null });
  }
  assert.deepEqual(entryDecision('1020'), { granted: true, pageId: 'game-album' });
});

test('the published journal includes the private login even without a repository variable', async () => {
  const assets = new URL('../dist/client/assets/', import.meta.url);
  for (const name of await readdir(assets)) {
    if (!name.endsWith('.js')) continue;
    const chunk = await readFile(new URL(name, assets), 'utf8');
    // Vite removes the login branch when the entry defaults to local storage.
    if (!chunk.includes('travel-owner') || !chunk.includes('手帐管理密码')) continue;
    assert.ok(!chunk.includes('uu-memories-1.oss-'));
    assert.ok(!chunk.includes('世界很大，慢慢走'), 'workspace should load after login');
    return;
  }
  assert.fail('生产构建缺少旅行手帐云端登录入口');
});

test('reopening the repository preserves edits and uploaded photo bytes', async () => {
  const factory = new IDBFactory();
  const first = createTravelRepository({ indexedDB: factory });
  await first.initialize();
  const initial = await first.list();
  assert.equal(initial.length, 3);
  const personal = newRecord();
  await first.save(personal);
  const edited = cleanRecord(initial[0]);
  edited.days[0].entries[0].note = '编辑后仍然保留';
  await first.save({ ...edited, isExample: false });
  await first.close();
  const second = createTravelRepository({ indexedDB: factory });
  await second.initialize();
  const records = await second.list();
  assert.equal(records.length, 4);
  const saved = records.find(record => record.id === personal.id);
  assert.equal(saved.place, '鸭川');
  assert.equal(await saved.photos[0].blob.text(), 'test-photo-content');
  const changed = records.find(record => record.id === initial[0].id);
  assert.equal(changed.days[0].entries[0].note, '编辑后仍然保留');
  assert.deepEqual(changed.days, edited.days);
  assert.equal(changed.note, edited.days.flatMap(day => day.entries.map(entry => entry.note)).join('\n\n'));
  await second.close();
});

test('backup roundtrip retains photos and imports without replacing existing memories', async () => {
  const original = newRecord();
  const decoded = decodeBackup(await encodeBackup([original]));
  assert.equal(decoded[0].title, original.title);
  assert.equal(await decoded[0].photos[0].blob.text(), 'test-photo-content');
  const repository = createTravelRepository({ indexedDB: new IDBFactory() });
  await repository.initialize();
  await repository.save(original);
  const imported = await repository.importRecords(decoded);
  assert.notEqual(imported[0].id, original.id);
  assert.equal((await repository.list()).length, 5);
  await assert.rejects(() => repository.importRecords([original, { ...original, longitude: 999 }]));
  assert.equal((await repository.list()).length, 5);
  await repository.close();
});

test('invalid coordinates, dates and untrusted photo URLs are rejected', () => {
  for (const invalid of [
    { longitude: NaN }, { latitude: 91 }, { place: ' ' }, { title: '' },
    { startDate: '2026-02-30' }, { startDate: '2026-11-05', endDate: '2026-11-01' },
    { photos: [{ id: 'bad', src: 'javascript:alert(1)' }] },
    { photos: [{ id: 'bad', blob: new Blob(['x'], { type: 'text/html' }) }] },
  ]) assert.throws(() => cleanRecord({ ...newRecord(), ...invalid }));
  assert.equal(normalizeLongitude(181), -179);
  assert.equal(normalizeLongitude(-181), 179);
});

test('regional map style limits detail to country, province and city layers', async () => {
  const base = JSON.parse(await readFile(new URL('../src/pages/travel-journal/map/liberty.json', import.meta.url), 'utf8'));
  const themed = createTravelMapStyle(base);
  assert.deepEqual(validateStyleMin(themed), []);
  const supportedSources = new Set(['landcover', 'water', 'boundary', 'water_name', 'place']);
  assert.ok(themed.layers.every(layer => layer.type === 'background' || supportedSources.has(layer['source-layer']) || ['travel-cities', 'travel-city-centers', 'travel-countries', 'travel-selection'].includes(layer.source)));
  assert.ok(themed.layers.every(layer => ['background', 'fill', 'line', 'symbol', 'circle'].includes(layer.type)));
  assert.ok(themed.layers.some(layer => layer.id === 'travel-coast-ink'));
  assert.ok(themed.layers.some(layer => layer.id === 'label_city'));
  assert.ok(themed.layers.some(layer => layer.id === 'label_state' && layer.maxzoom > MAX_MAP_ZOOM));
  assert.equal(themed.sources.openmaptiles.maxzoom, MAX_MAP_ZOOM);
  assert.equal(themed.sprite, undefined);
  assert.equal(themed.glyphs, undefined, 'map labels must not wait for external font requests');
  assert.equal(themed.layers.find(layer => layer.id === 'travel-local-land').source, 'travel-countries');
  assert.ok(themed.layers.findIndex(layer => layer.id === 'travel-local-land') < themed.layers.findIndex(layer => layer.source === 'openmaptiles'));
  assert.ok(themed.layers.every(layer => !layer.layout?.['icon-image']));
  assert.ok(base.layers.some(layer => layer.id === 'natural_earth'), 'source style remains untouched');
  assert.ok(themed.layers.some(layer => layer.id === 'travel-city-selected-outline'));
  assert.ok(themed.layers.some(layer => layer.id === 'travel-city-labels' && layer.minzoom === 3));
  assert.deepEqual([2, 5, 5.8, 6].map(mapStage), ['世界手帐', '区域足迹', '城市足迹', '城市足迹']);
});

test('camera requests from every entry point are clamped to city zoom', () => {
  assert.equal(MAX_MAP_ZOOM, 6);
  for (const requested of [12, 13, 15, 19]) assert.equal(clampMapZoom(requested), MAX_MAP_ZOOM);
  assert.equal(clampMapZoom(), CITY_MAP_ZOOM);
  assert.equal(clampMapZoom(NaN), CITY_MAP_ZOOM);
  assert.equal(clampMapZoom(REGION_MAP_ZOOM), REGION_MAP_ZOOM);
});

test('photo marker updates preserve engine positioning classes', async () => {
  const source = await readFile(new URL('../src/pages/travel-journal/map/TravelMap.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /pin\.button\.className\s*=/);
  assert.match(source, /button\.classList\.add\('travel-pin'\)/);
  assert.match(source, /pin\.button\.classList\.toggle\('is-selected'/);
});

test('city identity groups repeat trips while keeping neighboring cities distinct', () => {
  const bangkok = bundledCities.find(city => city.place === '曼谷');
  const pattaya = bundledCities.find(city => city.place === '春武里府');
  const trips = [{ ...bangkok, id: 'first' }, { ...bangkok, id: 'second' }, { ...pattaya, id: 'third' }];
  assert.ok(sameCity(trips[0], trips[1]));
  assert.ok(!sameCity(trips[0], trips[2]));
  assert.ok(sameCity({ place: '西安市', country: '中国' }, { place: '西安', country: '中国' }));
  assert.ok(!sameCity({ longitude: 0 }, { longitude: 0 }));
  const groups = groupMapRecords(trips, ([x, y]) => ({ x, y }), MAX_MAP_ZOOM);
  assert.deepEqual(groups.map(group => group.records.length), [2, 1]);
});

test('city boundary and photos persist together and survive backup roundtrip', async () => {
  const repository = createTravelRepository({ indexedDB: new IDBFactory() });
  await repository.initialize();
  const original = { ...newRecord(), ...bundledCities[0] };
  await repository.save(original);
  const saved = (await repository.list()).find(record => record.id === original.id);
  assert.deepEqual(saved.region, original.region);
  const restored = decodeBackup(await encodeBackup([saved]))[0];
  assert.deepEqual(restored.region, original.region);
  assert.equal(await restored.photos[0].blob.text(), 'test-photo-content');
  assert.equal(cleanRecord(newRecord()).region, undefined, 'legacy point-based records remain readable');
  for (const region of [
    { id: 'bad', geometry: { type: 'Point', coordinates: [100, 13] } },
    { id: 'bad', geometry: { type: 'Polygon', coordinates: [[[100, 13], [101, 13], [101, 14], [100, 14]]] } },
    { id: 'bad', geometry: { type: 'MultiPolygon', coordinates: [] } },
  ]) assert.throws(() => cleanRecord({ ...original, region }));
  await repository.close();
});

test('search results accept countries, provinces and cities and reject finer places', () => {
  const result = (id, addresstype, name) => ({ place_id: id, addresstype, name, display_name: name, type: 'administrative', lon: '100.5', lat: '13.75', address: { country: '泰国' } });
  const results = normalizeSearchResults([
    result(1, 'country', '泰国'), result(2, 'state', '清迈府'), result(3, 'city', '曼谷'),
    result(4, 'road', '某条道路'), result(5, 'suburb', '某个街区'), result(6, 'amenity', '某个景点'),
    { ...result(7, 'city', '无效位置'), lon: '999' },
  ]);
  assert.deepEqual(results.map(item => item.place), ['泰国', '清迈府', '曼谷']);
  assert.deepEqual(results.map(item => item.zoom), [3.5, REGION_MAP_ZOOM, CITY_MAP_ZOOM]);
});

test('nearby photos group at world scale and separate at city scale', () => {
  const records = [
    { id: 'one', longitude: 10, latitude: 10 },
    { id: 'two', longitude: 11, latitude: 11 },
    { id: 'far', longitude: 150, latitude: 50 },
  ];
  const project = ([x, y]) => ({ x, y });
  assert.equal(groupMapRecords(records, project, 3).length, 2);
  assert.equal(groupMapRecords(records, project, MAX_MAP_ZOOM).length, 3);
  assert.deepEqual(records.map(record => record.longitude), [10, 11, 150]);
});
