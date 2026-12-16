export const palette = {
  paper: '#fff8e9', land: '#eeead2', water: '#cfe6e5', ink: '#826c50', coral: '#de937b',
};

const ramp = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

export function createTravelMapStyle() {
  const style = { version: 8, name: '旅行手帐 · 国家、省份与城市', sources: {}, layers: [] };
  const empty = () => ({ type: 'FeatureCollection', features: [] });
  style.sources['travel-cities'] = { type: 'geojson', data: empty(), attribution: '<a href="https://www.geoboundaries.org/" target="_blank" rel="noopener noreferrer">geoBoundaries</a> · <a href="https://datav.aliyun.com/portal/school/atlas/area_selector" target="_blank" rel="noopener noreferrer">DataV.GeoAtlas</a>' };
  style.sources['travel-city-centers'] = { type: 'geojson', data: empty() };
  style.sources['travel-countries'] = { type: 'geojson', promoteId: 'id', data: empty(), attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>' };
  style.sources['travel-selection'] = { type: 'geojson', data: empty() };
  style.sources['travel-country-centers'] = { type: 'geojson', data: empty() };
  const oceans = [['太平洋', -137, 0], ['大西洋', -39, 23], ['印度洋', 80, -22], ['北冰洋', 68, 78]];
  style.sources['travel-oceans'] = { type: 'geojson', data: {
    type: 'FeatureCollection', features: oceans.map(([name, ...coordinates]) => ({
      type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates },
    })),
  } };
  const noCity = ['==', ['get', 'id'], ''];
  const tint = ['to-color', ['get', 'tint'], palette.land];
  style.layers.push(
    { id: 'travel-local-sea', type: 'background', paint: { 'background-color': palette.water } },
    { id: 'travel-country-areas', type: 'fill', source: 'travel-countries', paint: {
      // Keep neighboring countries lightly tinted even at the closest zoom.
      'fill-color': ramp(2, ['case', ['boolean', ['feature-state', 'hover'], false], '#f9c8a0', tint], 9, '#f6efd9'),
    } },
    { id: 'travel-local-ink', type: 'line', source: 'travel-countries', layout: { 'line-join': 'round' },
      paint: { 'line-color': palette.ink, 'line-opacity': 0.58, 'line-width': ramp(0, 0.85, 6, 1.5) } },
    { id: 'travel-city-areas', type: 'fill', source: 'travel-cities', minzoom: 2.5,
      paint: { 'fill-color': tint, 'fill-opacity': ramp(2.5, 0.4, 3.5, ['case', ['has', 'backdrop'], 0.5, 0.94]) } },
    { id: 'travel-region-outlines', type: 'line', source: 'travel-cities', minzoom: 2.5, paint: { 'line-color': palette.ink, 'line-width': 1, 'line-opacity': ['case', ['has', 'backdrop'], 0.23, 0.5] } },
    { id: 'travel-city-hover-fill', type: 'fill', source: 'travel-cities', minzoom: 2.5, filter: noCity, paint: { 'fill-color': palette.coral, 'fill-opacity': 0.15 } },
    { id: 'travel-city-selected-fill', type: 'fill', source: 'travel-selection', minzoom: 2.5, paint: { 'fill-color': palette.coral, 'fill-opacity': 0.23 } },
    { id: 'travel-city-hover-outline', type: 'line', source: 'travel-cities', minzoom: 2.5, filter: noCity, paint: { 'line-color': '#b66e56', 'line-width': 2 } },
    { id: 'travel-city-selected-outline', type: 'line', source: 'travel-selection', minzoom: 2.5, paint: { 'line-color': '#b66e56', 'line-width': 3 } },
    { id: 'travel-ocean-labels', type: 'symbol', source: 'travel-oceans', maxzoom: 4,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['PingFang SC', 'Microsoft YaHei'],
        'text-letter-spacing': 0.32, 'text-size': ramp(0, 10, 2, 14, 4, 17) },
      paint: { 'text-color': '#4e8086', 'text-opacity': ramp(0, 0.72, 2, 0.85, 4, 0) } },
    { id: 'travel-country-labels', type: 'symbol', source: 'travel-country-centers',
      filter: ['>=', ['zoom'], ['get', 'minZoom']],
      layout: { 'text-field': ['get', 'place'], 'text-font': ['Noto Sans Bold', 'PingFang SC', 'Microsoft YaHei'],
        'symbol-sort-key': ['get', 'rank'], 'text-padding': 10, 'text-size': ramp(0, 12, 2, 15, 4, 16, 6, 18) },
      paint: { 'text-color': '#695640', 'text-halo-color': palette.paper, 'text-halo-width': 1.6,
        'text-opacity': ramp(0, 0.92, 3, 1, 6, 0.55) } },
    { id: 'travel-city-dots', type: 'circle', source: 'travel-city-centers', minzoom: 3, paint: { 'circle-color': '#b77960', 'circle-radius': ramp(3, 1.6, 5, 3), 'circle-stroke-color': palette.paper, 'circle-stroke-width': ramp(3, 0.8, 5, 1.5) } },
    { id: 'travel-city-labels', type: 'symbol', source: 'travel-city-centers', minzoom: 3,
      layout: { 'text-field': ['get', 'place'], 'text-font': ['Noto Sans Bold', 'PingFang SC', 'Microsoft YaHei'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [0.6, 0], 'text-allow-overlap': false },
      paint: { 'text-color': '#70523e', 'text-halo-color': palette.paper, 'text-halo-width': 2 } },
  );
  return style;
}

// MapLibre can query features on a fallback 400 × 300 surface even when
// the host is collapsed. Wait for the canvas to match the visible host.
export function canRevealMap(map) {
  const host = map.getContainer();
  const canvas = map.getCanvas();
  if (!host.clientWidth || !host.clientHeight ||
    canvas.clientWidth !== host.clientWidth || canvas.clientHeight !== host.clientHeight) return false;
  return map.isSourceLoaded('travel-countries') &&
    map.queryRenderedFeatures({ layers: ['travel-country-areas'] }).length > 0;
}
