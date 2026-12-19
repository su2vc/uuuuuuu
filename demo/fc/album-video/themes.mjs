import { themeKey } from '../../src/themes/store.js';
import { defaults, parseTheme } from '../../src/themes/rules.js';
import { ClientError } from './versions.mjs';

async function read(oss) {
  try {
    const { content } = await oss.get(themeKey, { headers: { 'Cache-Control': 'no-cache' } });
    const data = JSON.parse(content.toString());
    if (!Number.isSafeInteger(data.version) || data.version < 1) throw new Error('主题版本无效');
    return { ...parseTheme(data), version: data.version };
  } catch (error) {
    if (error.code === 'NoSuchKey') return { ...defaults, version: 0 };
    throw error;
  }
}

// Independent of album drafts. A theme change must never publish a game edit.
export async function handleTheme(oss, body) {
  const current = await read(oss);
  if (body.action === 'getTheme') return current;
  if (body.action !== 'saveTheme' || body.version !== current.version)
    throw new ClientError('主题已更新，请重新登录后再编辑', 409);
  let config;
  // A tab opened before scheduling was added must not reset the published dates.
  try {
    config = parseTheme({ schedule: current.schedule, ...body.config });
  }
  catch (e) { throw new ClientError(e.message); }
  const next = { ...config, version: current.version + 1 };
  await oss.put(themeKey, Buffer.from(JSON.stringify(next)), {
    mime: 'application/json', headers: { 'Cache-Control': 'no-store' }
  });
  return read(oss);
}
