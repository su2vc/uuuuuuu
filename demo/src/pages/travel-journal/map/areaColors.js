import { LAND_COLORS } from './config.js';

// Assign the busiest borders first, then rotate through the available washes.
// The world is colored at build time. Only the active subdivisions run in the browser.
export function areaColors(features, key = 'id') {
  const neighbors = new Map(features.map(({ properties }) => [properties[key], new Set()]));
  const vertices = new Map();
  for (const { geometry, properties: { [key]: code } } of features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const [ring] of polygons) {
      for (const point of ring) {
        // Boundary data uses five decimal places. Pack each pair into a safe integer.
        const vertex = Math.round(point[0] * 1e5) * 2e7 + Math.round(point[1] * 1e5);
        const other = vertices.get(vertex);
        if (other && other !== code) {
          neighbors.get(code).add(other);
          neighbors.get(other).add(code);
        }
        vertices.set(vertex, code);
      }
    }
  }
  const colors = {};
  const order = [...neighbors].sort((a, b) => b[1].size - a[1].size);
  for (const [index, [code, adjacent]] of order.entries()) {
    const taken = new Set([...adjacent].map(other => colors[other]).filter(Number.isInteger));
    let tone = index % LAND_COLORS.length;
    while (taken.has(tone) && taken.size < LAND_COLORS.length) tone = (tone + 1) % LAND_COLORS.length;
    colors[code] = tone;
  }
  return colors;
}
