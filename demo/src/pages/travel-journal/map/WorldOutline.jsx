import outline from 'virtual:travel-outline';
import { LAND_COLORS, WORLD_PADDING } from './config.js';
import { palette } from './style.js';

export function WorldOutline() {
  const { top, right, bottom, left } = WORLD_PADDING;
  return <svg className="travel-map-outline" aria-hidden="true" viewBox={outline.viewBox}
    style={{ padding: [top, right, bottom, left].map(value => value + 'px').join(' ') }}>
    {outline.paths.map((path, index) => <path d={path} key={index} fill={LAND_COLORS[index]}
      stroke={palette.ink} strokeOpacity=".58" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
  </svg>;
}
