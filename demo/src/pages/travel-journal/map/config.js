export const MIN_MAP_ZOOM = -1.5;
export const MAX_MAP_ZOOM = 6;
export const CITY_MAP_ZOOM = 5.8;
export const REGION_MAP_ZOOM = 5;

export function clampMapZoom(zoom = CITY_MAP_ZOOM) {
  const requested = Number.isFinite(zoom) ? zoom : CITY_MAP_ZOOM;
  return Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, requested));
}
