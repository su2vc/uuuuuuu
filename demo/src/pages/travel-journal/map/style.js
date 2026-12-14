import { MAX_MAP_ZOOM } from './config.js';

export const palette = {
  paper: '#fff8e9', land: '#eeead2', water: '#d9e8e8', ink: '#705b43', sage: '#c7d3ac', coral: '#de937b',
};

const ramp = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

const regionLayers = new Set([
  'background',
  'landcover_wood',
  'landcover_grass',
  'landcover_ice',
  'landcover_sand',
  'water',
  'boundary_3',
  'boundary_2',
  'boundary_disputed',
  'water_name_point_label',
  'water_name_line_label',
  'label_town',
  'label_state',
  'label_city',
  'label_city_capital',
  'label_country_3',
  'label_country_2',
  'label_country_1',
]);

export function createTravelMapStyle(base) {
  const style = structuredClone(base);
  style.name = '旅行手帐 · 国家、省份与城市';
  delete style.sources.ne2_shaded;
  delete style.sprite;
  // MapLibre draws labels with local fonts when no glyph service is set.
  delete style.glyphs;
  style.sources.openmaptiles.maxzoom = MAX_MAP_ZOOM;
  style.sources.openmaptiles.attribution = '<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>';
  style.layers = style.layers.filter(layer => regionLayers.has(layer.id));
  for (const layer of style.layers) {
    const source = layer['source-layer'];
    layer.paint ||= {};
    if (layer.type === 'background') layer.paint['background-color'] = ramp(0, palette.land, 7, '#f4efdf', 9, '#f8f2e2');
    if (layer.type === 'fill') {
      delete layer.paint['fill-pattern'];
      if (source === 'water') layer.paint['fill-color'] = palette.water;
      else if (source === 'landcover') {
        layer.paint['fill-color'] = /ice|sand/.test(layer.id) ? '#f6efd9' : palette.sage;
        layer.paint['fill-opacity'] = ramp(0, 0.65, 8, 0.5, 9, 0.4);
      }
    }
    if (layer.type === 'line') {
      if (source === 'boundary') {
        layer.paint['line-color'] = /disputed/.test(layer.id) ? '#a4937d' : palette.ink;
        layer.paint['line-width'] = layer.id === 'boundary_2' ? ramp(0, 1.5, 5, 1.7, 9, 1.2) : ramp(4, 0.6, 8, 0.9, 9, 0.8);
        layer.paint['line-opacity'] = ramp(0, 0.8, 7, 0.68, 9, 0.55);
      }
    }
    if (layer.type === 'symbol') {
      layer.layout ||= {};
      for (const key of Object.keys(layer.layout)) {
        if (key.startsWith('icon-')) delete layer.layout[key];
      }
      if (layer.layout['text-field']) {
        const name = ['coalesce', ['get', 'name:zh-Hans'], ['get', 'name:zh'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
        layer.layout['text-field'] = ['case', ['>=', ['index-of', ';', name], 0], ['slice', name, 0, ['index-of', ';', name]], name];
        layer.paint['text-color'] = source === 'water_name' ? '#6e9295' : '#796b58';
        layer.paint['text-halo-color'] = '#fff8e9';
        layer.paint['text-halo-width'] = 1.6;
        layer.paint['text-halo-blur'] = 0.4;
        layer.layout['text-font'] = ['Noto Sans Regular', 'PingFang SC', 'Microsoft YaHei'];
        delete layer.layout['text-transform'];
      }
      if (source === 'place') {
        layer.paint['text-color'] = '#695640';
        if (layer.id.includes('country')) {
          layer.layout['text-font'] = ['Noto Sans Bold', 'PingFang SC', 'Microsoft YaHei'];
          layer.layout['text-size'] = ramp(0, 12, 4, 17, 8, 18);
          layer.paint['text-opacity'] = ramp(1, 0.7, 3, 1, 4.5, 0.55, 5.5, 0.2);
        }
      }
      if (layer.id === 'label_state') {
        layer.maxzoom = MAX_MAP_ZOOM + 1;
        layer.paint['text-opacity'] = ramp(4, 0.65, 5.5, 0.4, 6.2, 0.25);
      }
      if (['label_city', 'label_city_capital', 'label_town'].includes(layer.id)) {
        layer.minzoom = layer.id === 'label_town' ? 5 : 3;
        layer.layout['text-size'] = ramp(3, 11, 5, 14, 6.2, 16);
      }
    }
  }
  const waterIndex = style.layers.findIndex(layer => layer.id === 'water');
  style.layers.splice(waterIndex + 1, 0, {
    id: 'travel-coast-ink', type: 'line', source: 'openmaptiles', 'source-layer': 'water',
    maxzoom: MAX_MAP_ZOOM + 1, filter: ['!=', ['get', 'brunnel'], 'tunnel'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': palette.ink, 'line-width': ramp(0, 1.2, 5, 1.8, 7, 1.2, 9, 0.8), 'line-opacity': ramp(0, 0.85, 5, 0.85, 9, 0.65) },
  });
  const empty = () => ({ type: 'FeatureCollection', features: [] });
  style.sources['travel-cities'] = { type: 'geojson', data: empty(), attribution: '<a href="https://www.geoboundaries.org/" target="_blank" rel="noopener noreferrer">geoBoundaries</a> · <a href="https://datav.aliyun.com/portal/school/atlas/area_selector" target="_blank" rel="noopener noreferrer">DataV.GeoAtlas</a>' };
  style.sources['travel-city-centers'] = { type: 'geojson', data: empty() };
  style.sources['travel-countries'] = { type: 'geojson', data: empty(), attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>' };
  style.sources['travel-selection'] = { type: 'geojson', data: empty() };
  // Reuse the selectable country geometry as a backdrop during tile loading.
  // Hide these layers together once the detailed basemap is ready.
  style.layers.splice(1, 0,
    { id: 'travel-local-sea', type: 'background', paint: { 'background-color': palette.water } },
    { id: 'travel-local-land', type: 'fill', source: 'travel-countries', paint: { 'fill-color': palette.land } },
    { id: 'travel-local-ink', type: 'line', source: 'travel-countries', paint: { 'line-color': palette.ink, 'line-opacity': 0.65, 'line-width': 1.1 } },
  );
  const labelsIndex = style.layers.findIndex(layer => layer.type === 'symbol');
  const noCity = ['==', ['get', 'id'], ''];
  style.layers.splice(labelsIndex, 0,
    { id: 'travel-country-areas', type: 'fill', source: 'travel-countries', paint: { 'fill-color': palette.coral, 'fill-opacity': 0.001 } },
    { id: 'travel-city-areas', type: 'fill', source: 'travel-cities', minzoom: 2.5, paint: { 'fill-color': palette.coral, 'fill-opacity': 0.025 } },
    { id: 'travel-region-outlines', type: 'line', source: 'travel-cities', minzoom: 2.5, paint: { 'line-color': palette.ink, 'line-width': 0.9, 'line-opacity': 0.4 } },
    { id: 'travel-city-hover-fill', type: 'fill', source: 'travel-cities', minzoom: 2.5, filter: noCity, paint: { 'fill-color': palette.coral, 'fill-opacity': 0.15 } },
    { id: 'travel-city-selected-fill', type: 'fill', source: 'travel-selection', minzoom: 2.5, paint: { 'fill-color': palette.coral, 'fill-opacity': 0.23 } },
    { id: 'travel-city-hover-outline', type: 'line', source: 'travel-cities', minzoom: 2.5, filter: noCity, paint: { 'line-color': '#b66e56', 'line-width': 2 } },
    { id: 'travel-city-selected-outline', type: 'line', source: 'travel-selection', minzoom: 2.5, paint: { 'line-color': '#b66e56', 'line-width': 3 } },
  );
  style.layers.push(
    { id: 'travel-city-dots', type: 'circle', source: 'travel-city-centers', minzoom: 3, paint: { 'circle-color': '#b77960', 'circle-radius': 3, 'circle-stroke-color': palette.paper, 'circle-stroke-width': 1.5 } },
    { id: 'travel-city-labels', type: 'symbol', source: 'travel-city-centers', minzoom: 3,
      layout: { 'text-field': ['get', 'place'], 'text-font': ['Noto Sans Bold', 'PingFang SC', 'Microsoft YaHei'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [0.6, 0], 'text-allow-overlap': false },
      paint: { 'text-color': '#70523e', 'text-halo-color': palette.paper, 'text-halo-width': 2 } },
  );
  return style;
}
