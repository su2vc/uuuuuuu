export const MIN_MAP_ZOOM = -1.5;
export const MAX_MAP_ZOOM = 6;
export const CITY_MAP_ZOOM = 5.8;
export const REGION_MAP_ZOOM = 5;

export function clampMapZoom(zoom = CITY_MAP_ZOOM) {
  const requested = Number.isFinite(zoom) ? zoom : CITY_MAP_ZOOM;
  return Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, requested));
}

export const WORLD_BOUNDS = [[-177, -57], [179, 79]];
export const WORLD_PADDING = { top: 98, right: 40, bottom: 100, left: 40 };

// The build-time silhouette and interactive map share this watercolor palette.
export const LAND_COLORS = ['#d1dfbd', '#f5e3b7', '#f2cfb7', '#e5e3be', '#f5ecd3', '#e7d3c4'];
