import cities from './chinaCityIndex.json' with { type: 'json' };
import { CITY_MAP_ZOOM, REGION_MAP_ZOOM } from './map/config.js';
import { placeName } from './regions.js';

let lastRequestAt = 0;
let requestQueue = Promise.resolve();
const cache = new Map();
const cityTypes = new Set(['city', 'municipality', 'town']);
const areaZooms = new Map([
  ['country', 3.5], ['state', REGION_MAP_ZOOM], ['province', REGION_MAP_ZOOM], ['region', REGION_MAP_ZOOM],
  ...[...cityTypes].map(type => [type, CITY_MAP_ZOOM]),
]);

function placeType(item) {
  const type = item.addresstype || item.type;
  if (item.address?.country_code !== 'cn') return type;
  const level = Number(item.extratags?.admin_level);
  const name = placeName(item.name);
  if (level === 5 || (level === 4 && /^(北京|天津|上海|重庆)市?$/.test(name)) || (level === 6 && name.endsWith('市'))) return 'city';
  if (cityTypes.has(type) && (level > 5 || /[区县旗镇]$/.test(name))) return undefined;
  return type;
}

export function normalizeSearchResults(data) {
  const results = [];
  for (const item of data) {
    const type = placeType(item);
    const zoom = areaZooms.get(type);
    const longitude = Number(item.lon);
    const latitude = Number(item.lat);
    if (zoom === undefined || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(latitude) || Math.abs(latitude) > 85) continue;
    results.push({
      id: String(item.place_id), place: placeName(item.name || item.display_name?.split(',')[0]),
      label: item.display_name || item.name, country: placeName(item.address?.country),
      longitude, latitude, zoom, type,
    });
  }
  return results;
}

function waitForRequest(delay, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason || new DOMException('已取消', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, delay);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

// Explicit searches are serialized and cached. Area selection uses the complete local datasets.
function requestJSON(path, parameters, { signal, fetcher = fetch } = {}) {
  const query = new URLSearchParams({
    format: 'jsonv2', addressdetails: '1', extratags: '1', 'accept-language': 'zh-CN,en',
    ...parameters,
  });
  const key = `${path}?${query}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  const request = requestQueue.catch(() => {}).then(async () => {
    signal?.throwIfAborted();
    if (cache.has(key)) return cache.get(key);
    await waitForRequest(Math.max(0, 1100 - (Date.now() - lastRequestAt)), signal);
    signal?.throwIfAborted();
    lastRequestAt = Date.now();
    let response;
    try { response = await fetcher(`https://nominatim.openstreetmap.org/${key}`, { signal }); }
    catch {
      signal?.throwIfAborted();
      throw new Error('地点搜索服务暂时连不上，请稍后重试，或直接在地图上选。');
    }
    if (!response.ok) throw new Error('暂时搜不到地点，稍后再试试。');
    const data = await response.json();
    if (data.error) throw new Error('没找到这个地方，试试其他名字吧。');
    cache.set(key, data);
    return data;
  });
  requestQueue = request;
  return request;
}

export async function searchPlaces(query, options = {}) {
  const text = query.trim();
  if (text.length < 2) throw new Error('输入至少两个字试试吧。');
  const bounds = options.bounds;
  options.signal?.throwIfAborted();
  // Exact city names from the bundled DataV boundaries, without fetching geometry.
  const local = cities.filter(([name, x, y]) => (name === text || name.slice(0, -1) === text) && (!bounds ||
    (x >= bounds[0][0] && x <= bounds[1][0] && y >= bounds[0][1] && y <= bounds[1][1])));
  if (local.length) return local.map(([place, longitude, latitude]) => ({ id: `cn:${place}`, place,
    label: `${place}，中国`, country: '中国', longitude, latitude, type: 'city', zoom: CITY_MAP_ZOOM }));
  const data = await requestJSON('search', { q: text, layer: 'address', limit: '10',
    ...(bounds ? { viewbox: bounds.flat().join(','), bounded: '1' } : {}),
  }, options);
  const rows = normalizeSearchResults(data);
  return (bounds ? rows.filter(row => cityTypes.has(row.type)) : rows).slice(0, 5);
}
