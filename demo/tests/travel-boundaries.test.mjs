import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { IDBFactory } from 'fake-indexeddb';
import { createBoundaryService, areaFromFeature, findArea, matchRecordArea } from '../src/pages/travel-journal/boundaries.js';
import { cleanRegion, regionBounds, regionContainsPoint, regionLevelLabel } from '../src/pages/travel-journal/regions.js';
import { createTravelRepository } from '../src/pages/travel-journal/storage.js';

const root = new URL('../public/pages/travel-journal/boundaries/', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const catalog = await read('catalog.json');
const countryAreas = async code => (await read(catalog.countries[code].path)).features.map(feature => areaFromFeature(feature, catalog));

test('country catalog has unique complete chunks and Chinese province-city hierarchy', async () => {
  const world = await read('world.json');
  assert.equal(new Set(world.features.map(feature => feature.id)).size, world.features.length);
  assert.equal(catalog.countries.AUS.name, '澳大利亚');
  assert.equal(catalog.failedCountries.length, 0);
  assert.ok(Object.values(catalog.countries).filter(country => country.path).length >= 190);
  const china = await countryAreas('CHN');
  assert.equal(china.length, 34);
  const shaanxi = china.find(area => area.place === '陕西省');
  const entry = catalog.countries.CHN.children[shaanxi.region.id];
  const cities = (await read(entry.path)).features.map(feature => areaFromFeature(feature, catalog));
  assert.equal(cities.length, 10);
  assert.ok(cities.some(city => city.place === '西安市'));
  assert.ok(cities.every(city => city.region.parent === shaanxi.region.id && city.region.level === 'ADM2'));
  assert.equal(regionLevelLabel(china.find(area => area.place === '北京市').region), '直辖市');
});

test('Thai selection includes all 77 provinces and the complete Chiang Mai province', async () => {
  const areas = await countryAreas('THA');
  assert.equal(areas.length, 77);
  const chiangMai = areas.find(area => area.place === '清迈府');
  assert.ok(chiangMai);
  assert.equal(regionLevelLabel(chiangMai.region), '府级');
  const [[west, south], [east, north]] = regionBounds(chiangMai.region.geometry);
  assert.ok(east - west > 1.5 && north - south > 2.5, 'province must cover the surrounding travel region');
  assert.ok(regionContainsPoint(chiangMai.region.geometry, 98.9859, 18.7883), 'Chiang Mai city');
  assert.ok(regionContainsPoint(chiangMai.region.geometry, 98.487, 18.588), 'Doi Inthanon');
  assert.ok(regionContainsPoint(chiangMai.region.geometry, 98.94, 18.92), 'Mae Rim');
  assert.equal(findArea(areas, 98.9859, 18.7883).place, '清迈府');
  const legacy = { place: '清迈', country: '泰国', longitude: 98.9859, latitude: 18.7883, region: { id: 'osm:R18271830' } };
  assert.equal(matchRecordArea(legacy, areas).region.id, chiangMai.region.id);
});

test('all country chunks match their manifest and contain valid region identities', async () => {
  for (const [code, entry] of Object.entries(catalog.countries)) {
    if (!entry.path) continue;
    const data = await read(entry.path);
    assert.equal(data.features.length, entry.count, code);
    assert.equal(new Set(data.features.map(feature => feature.id)).size, data.features.length, code);
    for (const feature of data.features) {
      const area = areaFromFeature(feature, catalog);
      assert.equal(area.region.countryCode, code);
      assert.ok(cleanRegion(area.region));
      assert.ok(Number.isFinite(area.longitude) && Number.isFinite(area.latitude));
    }
  }
});

test('world point lookup distinguishes countries and handles islands across the dateline', async () => {
  const world = (await read('world.json')).features.map(feature => areaFromFeature(feature, catalog));
  for (const [longitude, latitude, code] of [[108.94, 34.26, 'CHN'], [98.98, 18.78, 'THA'], [2.35, 48.86, 'FRA'], [151.21, -33.87, 'AUS']]) {
    assert.equal(findArea(world, longitude, latitude)?.region.countryCode, code);
  }
  const crossing = { type: 'Polygon', coordinates: [[[179, -2], [-179, -2], [-179, 2], [179, 2], [179, -2]]] };
  assert.ok(regionContainsPoint(crossing, 179.5, 0));
  assert.ok(regionContainsPoint(crossing, -179.5, 0));
  assert.ok(!regionContainsPoint(crossing, 0, 0));
});

test('country downloads are deduplicated, persisted, and usable on offline reopen', async () => {
  const factory = new IDBFactory();
  const first = createTravelRepository({ indexedDB: factory });
  await first.initialize();
  const requests = [];
  const fetcher = async url => {
    const path = url.replace('https://preview.test/boundaries/', '');
    requests.push(path);
    return { ok: true, json: () => read(path) };
  };
  const service = createBoundaryService({ catalog, baseURL: 'https://preview.test/boundaries/', repository: first, fetcher });
  await Promise.all([service.world(), service.country('THA'), service.country('THA')]);
  assert.equal(requests.filter(path => path === 'countries/THA.json').length, 1);
  await first.save({ id: 'saved-memory', place: '清迈府', title: '山里的风', country: '泰国', longitude: 98.98, latitude: 18.78, photos: [] });
  service.dispose();
  await first.close();
  const second = createTravelRepository({ indexedDB: factory });
  let offlineRequests = 0;
  const offline = createBoundaryService({ catalog, baseURL: 'https://preview.test/boundaries/', repository: second, fetcher: async () => { offlineRequests++; throw new Error('offline'); } });
  assert.equal((await offline.country('THA')).length, 77);
  assert.ok((await offline.world()).length >= 230);
  assert.ok((await second.list()).some(record => record.id === 'saved-memory'));
  assert.equal(offlineRequests, 0, 'warm start must not wait for a network failure');
  offline.dispose();
  await second.close();
});

test('updated dataset revision reloads boundaries and failed requests can retry', async () => {
  const repository = createTravelRepository({ indexedDB: new IDBFactory() });
  const requests = [];
  let shouldFail = true;
  const service = createBoundaryService({ catalog: { ...catalog, revision: 'test-new-revision' }, baseURL: '/', repository, fetcher: async url => {
    const path = url.slice(1);
    requests.push(path);
    if (path === 'countries/THA.json' && shouldFail) return { ok: false };
    return { ok: true, json: () => read(path) };
  } });
  await assert.rejects(() => service.country('THA'));
  shouldFail = false;
  assert.equal((await service.country('THA')).length, 77);
  assert.equal(requests.filter(path => path === 'countries/THA.json').length, 2);
  assert.ok(await repository.getBoundaryCache('test-new-revision:countries/THA.json'));
  service.dispose();
  await repository.close();
});
