import { defaults, parseTheme } from './rules.js';

// Small public settings only. Never request album contents or editor credentials at the gate.
export const themeKey = 'uu-album/content/v1/snapshots/themes.json';
const address = 'https://uu-memories-1.oss-cn-hongkong.aliyuncs.com/' + themeKey;
export async function readTheme(signal, send = fetch) {
  const response = await send(address, {
    credentials: 'omit', cache: 'no-store', referrerPolicy: 'strict-origin', redirect: 'error', signal
  });
  if (response.status === 404) return defaults;
  if (!response.ok) throw new Error('主题读取失败');
  return parseTheme(await response.json());
}
