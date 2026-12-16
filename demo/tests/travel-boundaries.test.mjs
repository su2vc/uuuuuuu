import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBoundaryService, areaFromFeature, findArea, matchRecordArea } from '../src/pages/travel-journal/boundaries.js';
import { cleanRegion, regionBounds, regionContainsPoint, regionLevelLabel } from '../src/pages/travel-journal/regions.js';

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

test('French regions have Chinese labels, searchable original names and stable identities', async () => {
  const regions = await countryAreas('FRA');
  assert.equal(regions.length, 13);
  assert.ok(regions.every(area => /\p{Script=Han}/u.test(area.place) && area.originalName));
  const normandy = regions.find(area => area.originalName === 'Normandie');
  assert.equal(normandy.place, '诺曼底');
  assert.equal(regionLevelLabel(normandy.region), '大区');
  assert.equal(matchRecordArea({ place: 'Normandie', region: { id: 'gb:FRA:ADM1:FR-NOR' } }, regions), normandy);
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

test('boundary requests share one download and use the catalog revision as the HTTP cache key', async () => {
  const requests = [];
  const fetcher = async (url, { signal, cache }) => {
    requests.push({ url, signal, cache });
    return { ok: true, json: () => read(url.split('?')[0]) };
  };
  const service = createBoundaryService({ catalog, baseURL: '', fetcher });
  const [a, b] = await Promise.all([service.world(), service.world()]);
  assert.equal(a, b);
  assert.equal(await service.world(), a);
  assert.equal((await service.country('THA')).length, 77);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'world.json?v=' + catalog.revision);
  assert.equal(requests[1].url, 'countries/THA.json?v=' + catalog.revision);
  assert.ok(requests.every(request => request.cache === 'force-cache'));
  service.dispose();
  assert.ok(requests.every(request => request.signal.aborted));
});

test('updated dataset revision reloads boundaries and failed requests can retry', async () => {
  let requests = 0;
  const service = createBoundaryService({ catalog: { ...catalog, revision: 'test-new-revision' }, baseURL: '/', fetcher: async url => {
    assert.equal(url, '/countries/THA.json?v=test-new-revision');
    return { ok: ++requests > 1, json: () => read('countries/THA.json') };
  } });
  await assert.rejects(() => service.country('THA'));
  assert.equal((await service.country('THA')).length, 77);
  assert.equal(requests, 2);
  service.dispose();
});
