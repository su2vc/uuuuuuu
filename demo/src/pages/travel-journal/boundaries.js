import { regionContainsPoint, sameCity } from './regions.js';

export function areaFromFeature(feature, catalog) {
  const properties = feature.properties;
  const country = catalog.countries[properties.countryCode];
  return {
    place: properties.name, originalName: properties.english, country: country?.name || properties.countryCode,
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

export function createBoundaryService({ baseURL, catalog, fetcher = fetch }) {
  const memory = new Map();
  const pending = new Map();
  const controller = new AbortController();
  const read = async path => {
    if (memory.has(path)) return memory.get(path);
    if (pending.has(path)) return pending.get(path);
    // The catalog digest changes with the boundary files. Only public geometry is cached.
    const url = `${baseURL}${path}?v=${encodeURIComponent(catalog.revision)}`;
    const request = fetcher(url, { signal: controller.signal, cache: 'force-cache' })
      .then(response => {
        if (!response.ok) throw new Error('地图没加载出来，再试试吧。');
        return response.json();
      })
      .then(data => {
        const areas = data.features.map(feature => areaFromFeature(feature, catalog));
        memory.set(path, areas);
        return areas;
      })
      .finally(() => pending.delete(path));
    pending.set(path, request);
    return request;
  };
  return {
    async world() {
      return read('world.json');
    },
    async country(code) {
      const entry = catalog.countries[code];
      if (!entry?.path) return [];
      return read(entry.path);
    },
    async province(province) {
      const entry = catalog.countries.CHN.children?.[province.region.id];
      if (!entry) return [];
      return read(entry.path);
    },
    dispose: () => controller.abort(),
  };
}
