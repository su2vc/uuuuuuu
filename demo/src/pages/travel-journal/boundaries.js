import { regionContainsPoint, sameCity } from './regions.js';

export function areaFromFeature(feature, catalog) {
  const properties = feature.properties;
  const country = catalog.countries[properties.countryCode];
  return {
    place: properties.name, country: country?.name || properties.countryCode,
    longitude: properties.center[0], latitude: properties.center[1],
    region: { id: properties.id, label: properties.name, level: properties.level, countryCode: properties.countryCode,
      ...(properties.previousId ? { previousId: properties.previousId } : {}),
      ...(properties.parent ? { parent: properties.parent } : {}), geometry: feature.geometry },
  };
}

export function findArea(areas, longitude, latitude) {
  return areas.find(area => regionContainsPoint(area.region.geometry, longitude, latitude));
}

export function matchRecordArea(record, areas) {
  const name = record.place.replace(/市$/, '');
  return areas.find(area => (record.region && sameCity(record, area)) || (
    (!record.region || record.region.id.startsWith('osm:')) && record.country === area.country &&
    area.place.startsWith(name) && regionContainsPoint(area.region.geometry, record.longitude, record.latitude)
  ));
}

export function createBoundaryService({ baseURL, catalog, repository, fetcher = fetch }) {
  const memory = new Map();
  const pending = new Map();
  const controller = new AbortController();
  const fetchJSON = async path => {
    const response = await fetcher(`${baseURL}${path}`, { signal: controller.signal });
    if (!response.ok) throw new Error('区域数据加载失败，请重试。');
    return response.json();
  };
  const read = async path => {
    const key = `${catalog.revision}:${path}`;
    if (memory.has(key)) return memory.get(key);
    if (pending.has(key)) return pending.get(key);
    const request = (async () => {
      const cached = await repository?.getBoundaryCache(key).catch(() => undefined);
      if (cached) { memory.set(key, cached); return cached; }
      const data = await fetchJSON(path);
      memory.set(key, data);
      // Rendering the world does not depend on the disk write completing.
      repository?.cacheBoundaries(key, data).catch(() => {});
      return data;
    })().finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
  return {
    async world() {
      const data = await read('world.json');
      return data.features.map(feature => areaFromFeature(feature, catalog));
    },
    async country(code) {
      const entry = catalog.countries[code];
      if (!entry?.path) return [];
      const data = await read(entry.path);
      return data.features.map(feature => areaFromFeature(feature, catalog));
    },
    async province(province) {
      const entry = catalog.countries.CHN.children?.[province.region.id];
      if (!entry) return [];
      const data = await read(entry.path);
      return data.features.map(feature => areaFromFeature(feature, catalog));
    },
    dispose: () => controller.abort(),
  };
}
