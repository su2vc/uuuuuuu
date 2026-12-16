import { areaColors } from '../src/pages/travel-journal/map/areaColors.js';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { LAND_COLORS, WORLD_BOUNDS } from '../src/pages/travel-journal/map/config.js';

function ringPath(ring) {
  const [[x, y]] = ring;
  return 'M' + x + ',' + y + 'l' + ring.slice(1, -1).map(([a, b], i) =>
    [a - ring[i][0], b - ring[i][1]].join(',')).join(' ') + 'z';
}

export function travelOutline(world) {
  const extent = 4096;
  const colors = areaColors(world.features, 'countryCode');
  const tile = new GeoJSONVT(world, { extent, buffer: 0, tolerance: 4, indexMaxZoom: 0 }).getTile(0, 0, 0);
  const paths = LAND_COLORS.map(() => '');
  for (const feature of tile.features) {
    paths[colors[feature.tags.countryCode]] += feature.geometry.filter(ring => ring.length >= 4).map(ringPath).join('');
  }
  const [[west, south], [east, north]] = WORLD_BOUNDS;
  const projectY = lat => extent / 2 * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI);
  const viewBox = [(west + 180) * extent / 360, projectY(north), (east - west) * extent / 360,
    projectY(south) - projectY(north)].join(' ');
  return { paths, colors, viewBox };
}
