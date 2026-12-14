import albumImages from 'virtual:album-images';
import { asset as localAsset } from '../../shared/assets.js';

export const asset = path => Object.hasOwn(albumImages, path) ? albumImages[path] : localAsset(path);
export const imageCrossOrigin = path => asset(path).startsWith('https://') ? 'anonymous' : undefined;
