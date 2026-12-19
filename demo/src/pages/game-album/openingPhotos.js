import { themes } from '../../themes/rules.js';

// A single local triptych per theme, independent of the game catalog and OSS.
export function openingPhotoPath(id) {
  const theme = Object.hasOwn(themes, id) ? id : 'default';
  return `assets/opening/${theme}.webp`;
}

// Each square reads one third of the same texture. Inset the edges to keep
// neighbouring colours out of the mipmaps when the prints are small.
export function selectPhotoPanel(uv, index) {
  const inset = 0.008;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, (index + inset + uv.getX(i) * (1 - 2 * inset)) / 3);
  }
}
