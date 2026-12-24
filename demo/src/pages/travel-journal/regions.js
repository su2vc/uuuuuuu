const polygonTypes = new Set(['Polygon', 'MultiPolygon']);

export const placeName = value => String(value || '').split(/[;；]/)[0].trim();

export function cleanRegion(region) {
  if (!region) return undefined;
  if (typeof region.id !== 'string' || !region.id || region.id.length > 120 || !polygonTypes.has(region.geometry?.type)) {
    throw new Error('城市边界数据无效，请重新选择城市。');
  }
  const polygons = region.geometry.type === 'Polygon' ? [region.geometry.coordinates] : region.geometry.coordinates;
  let vertices = 0;
  if (!Array.isArray(polygons) || !polygons.length) throw new Error('城市边界数据为空。');
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || !polygon.length) throw new Error('城市边界数据无效。');
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 4) throw new Error('城市边界数据无效。');
      for (const point of ring) {
        vertices += 1;
        if (vertices > 250000 || !Array.isArray(point) || point.length !== 2 || !Number.isFinite(point[0]) || Math.abs(point[0]) > 180 || !Number.isFinite(point[1]) || Math.abs(point[1]) > 90) {
          throw new Error('城市边界数据无效或过大。');
        }
      }
      if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) throw new Error('城市边界尚未闭合。');
    }
  }
  const clean = { id: region.id, geometry: structuredClone(region.geometry) };
  for (const key of ['label', 'level', 'countryCode', 'parent', 'previousId']) {
    if (region[key] === undefined) continue;
    if (typeof region[key] !== 'string' || region[key].length > 160) throw new Error('区域信息无效。');
    clean[key] = region[key];
  }
  return clean;
}

export function sameCity(first, second) {
  if (!first?.place || !second?.place) return false;
  if (first.region && second.region) return first.region.id === second.region.id || first.region.previousId === second.region.id || second.region.previousId === first.region.id;
  return placeName(first.place).replace(/市$/, '') === placeName(second.place).replace(/市$/, '') && placeName(first.country) === placeName(second.country);
}

export function cityFeatureCollection(cities) {
  const unique = new Map();
  for (const city of cities) {
    if (!city?.region) continue;
    unique.set(city.region.id, {
      type: 'Feature', id: city.region.id,
      properties: { id: city.region.id, place: city.place, country: city.country, countryCode: city.region.countryCode },
      geometry: city.region.geometry,
    });
  }
  return { type: 'FeatureCollection', features: [...unique.values()] };
}

function ringContainsPoint(ring, longitude, latitude) {
  const reference = ring[0][0];
  const unwrap = value => reference + ((value - reference + 540) % 360) - 180;
  const x = unwrap(longitude);
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const ax = unwrap(ring[index][0]), ay = ring[index][1];
    const bx = unwrap(ring[previous][0]), by = ring[previous][1];
    if ((ay > latitude) !== (by > latitude) && x < (bx - ax) * (latitude - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function regionContainsPoint(geometry, longitude, latitude) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(polygon => ringContainsPoint(polygon[0], longitude, latitude) && !polygon.slice(1).some(ring => ringContainsPoint(ring, longitude, latitude)));
}

export function regionBounds(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const area = polygon => Math.abs(polygon[0].reduce((sum, point, index, ring) => {
    const next = ring[(index + 1) % ring.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0));
  const polygon = polygons.reduce((largest, item) => area(item) > area(largest) ? item : largest);
  const longitudes = polygon[0].map(point => point[0]);
  const latitudes = polygon[0].map(point => point[1]);
  return [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
}

export function regionLevelLabel(region) {
  if (!region) return '地点坐标';
  if (region?.level === 'ADM0') return '国家 / 地区';
  if (region?.level === 'ADM2') return '市级';
  if (region?.level === 'ADM1') {
    if (region.countryCode === 'THA') return '府级';
    if (region.countryCode === 'FRA') return '大区';
    if (region.countryCode === 'CHN') {
      if (/市$/.test(region.label)) return '直辖市';
      if (/特别行政区$/.test(region.label)) return '特别行政区';
      return '省级';
    }
    return '一级行政区';
  }
  return '城市范围';
}
