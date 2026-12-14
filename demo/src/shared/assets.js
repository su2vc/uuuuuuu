import optimizedImages from 'virtual:optimized-images';

// Local image overrides are emitted by Vite. Other files respect the deployment base.
export const asset = path => Object.hasOwn(optimizedImages, path) ? optimizedImages[path]
  : /^(?:https?:\/\/|\/)/.test(path) ? path : `${import.meta.env.BASE_URL}${path}`;
