import { handleTheme } from './themes.mjs';
import { ClientError, commit, current, readSnapshot } from './versions.mjs';
import { mergeCatalog, isClip, newGameId, blankGame } from '../../src/pages/game-album/catalogModel.mjs';
import { groupMemories, validateContent } from '../../src/pages/game-album/content.js';
export { ClientError };
import { validateSections } from './sections.mjs';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';

export const bucket = 'uu-memories-1';
export const region = 'oss-cn-hongkong';
const origin = 'https://' + bucket + '.' + region + '.aliyuncs.com';
const journal = 'uu-album/editor/videos-v1.ndjson';
const partSize = 8 * 1024 * 1024;
const maxSize = 1024 ** 3;
const prefix = game => 'uu-video/games/' + game + '/';
const url = key => origin + '/' + key.split('/').map(encodeURIComponent).join('/');
const photoPrefix = game => 'uu-album/games/' + game + '/photos/';
const imageTypes = new Map([['image/jpeg','jpg'], ['image/png','png'], ['image/webp','webp']]);
const conflict = '清单已更新，请重新载入后再编辑';

function check(condition, message = '请求参数不正确') {
  if (!condition) throw new ClientError(message);
}

// The existing bucket policy permits anonymous GetObject, even for the editor prefix.
// Bind each encrypted snapshot to its byte position to prevent swapping lines.
function seal(snapshot, position, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(journal + ':' + position));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final()]);
  const data = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
  return Buffer.from(JSON.stringify({ data }) + '\n');
}

function unseal(line, position, key) {
  const bytes = Buffer.from(JSON.parse(line).data, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(journal + ':' + position));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
}

async function readJournal(oss, journalKey) {
  let content;
  try {
    ({ content } = await oss.get(journal, { headers: { 'Cache-Control': 'no-cache' } }));
  } catch (error) {
    if (error.code === 'NoSuchKey') return { revision: 0, games: {}, sections: {}, settings: {} };
    throw error;
  }
  const games = {}, sections = {}, settings = {};
  let position = 0;
  for (const line of content.toString('utf8').trim().split('\n')) {
    const { game, videos, changes, settings: global } = unseal(line, position, journalKey);
    if (videos) games[game] = videos;
    if (changes) sections[game] = { ...sections[game], ...changes };
    if (global) Object.assign(settings, global);
    position += Buffer.byteLength(line) + 1;
  }
  return { revision: content.length, games, sections, settings };
}

async function inventory(oss, game, photos = false, logos = false) {
  const dir = photos ? photoPrefix(game) : prefix(game);
  const fileType = photos ? /^[^/\\]+\.(?:png|jpe?g|webp)$/i : /^[^/\\]+\.mp4$/i;
  const items = [];
  let continuationToken;
  do {
    const page = await oss.listV2({ prefix: dir, continuationToken, 'max-keys': 500 });
    for (const { name, size } of page.objects || []) {
      const file = name.slice(dir.length);
      if (photos && file.startsWith('editor-logo-') !== logos) continue;
      if (size && name.startsWith(dir) && fileType.test(file)) {
        items.push({ src: url(name), name: file, size });
      }
    }
    continuationToken = page.nextContinuationToken;
  } while (continuationToken);
  return items;
}

async function videosForSave(oss, original, game, videos, current) {
  check(Array.isArray(videos) && videos.length <= 500);
  const old = current.games[game] ?? original;
  const available = new Set((await inventory(oss, game)).map(item => item.src));
  const seen = new Set();
  return videos.map(item => {
    check(item && typeof item.src === 'string' && available.has(item.src), '视频不存在或不属于当前游戏');
    check(!seen.has(item.src), '同一视频只能添加一次');
    seen.add(item.src);
    check(typeof item.title === 'string' && item.title.trim() && item.title.length <= 150, '请填写视频标题（最多 150 字）');
    check(typeof item.description === 'string' && item.description.length <= 3000, '描述最多 3000 字');
    const previous = old.find(v => v.src === item.src) ?? original.find(v => v.src === item.src);
    return {
      ...(previous ?? { id: game + '-' + randomUUID(), type: 'video', src: item.src }),
      title: item.title.trim(), description: item.description.trim()
    };
  });
}

async function checkedEdit(oss, seed, body, current) {
  const { game, videos, changes, settings } = body;
  const record = { game, at: new Date() };
  if (videos !== undefined) record.videos = await videosForSave(oss, seed[game].videos, game, videos, current);
  if (changes) {
    check(typeof changes === 'object' && !Array.isArray(changes));
    const known = (current.sections[game]?.photos || []).map(p => p.src);
    const existing = new Set([...seed[game].images.map(p => p.src), ...known]);
    if (Array.isArray(changes.photos) && changes.photos.some(p => !existing.has(p?.src))) {
      check(process.env.PHOTO_UPLOAD === 'true', '图片上传暂未开通');
      for (const item of await inventory(oss, game, true)) existing.add(item.src);
    }
    record.changes = validateSections(changes, seed[game], existing, check);
    const character = changes.info?.character;
    if (character !== undefined && character !== seed[game].character) {
      check(process.env.PHOTO_UPLOAD === 'true', '图片上传暂未开通');
      const logos = await inventory(oss, game, true, true);
      check(logos.some(file => file.src === character), '角色图不存在或不属于当前游戏');
      record.changes.info.character = character;
    }
  }
  if (settings) {
    check(typeof settings.avatarMessage === 'string' && settings.avatarMessage.length <= 5000);
    check(typeof settings.birthdayTitle === 'string' && settings.birthdayTitle.trim() && settings.birthdayTitle.length <= 20);
    record.settings = { avatarMessage: settings.avatarMessage.trim(), birthdayTitle: settings.birthdayTitle.trim() };
  }
  check(record.videos || record.settings || Object.keys(record.changes || {}).length);
  return record;
}

async function save(oss, seed, body, journalKey) {
  const { revision } = body;
  const current = await readJournal(oss, journalKey);
  if (current.revision !== revision) throw new ClientError(conflict, 409);
  const record = await checkedEdit(oss, seed, body, current);
  // OSS accepts only an exact append position, even for two simultaneous saves.
  const line = seal(record, revision, journalKey);
  try {
    await oss.append(journal, line, {
      position: String(revision), mime: 'application/x-ndjson',
      headers: { 'x-oss-object-acl': 'private', 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    if (error.code === 'PositionNotEqualToLength') throw new ClientError(conflict, 409);
    throw error;
  }
  return { revision: revision + line.length, ...record };
}

export async function run(oss, seed, body, journalKey = Buffer.from(process.env.JOURNAL_KEY || '', 'base64')) {
  const { action, game, key, uploadId, size, number, etags } = body;
  if (action === 'read' || action === 'save') {
    if (journalKey.length !== 32) throw new ClientError('片单加密密钥未配置', 503);
  }
  const photoUpload = process.env.PHOTO_UPLOAD === 'true';
  if (action === 'read') return { ...await readJournal(oss, journalKey), photoUpload };
  check(Object.hasOwn(seed, game) && typeof game === 'string', '游戏不存在');
  if (action === 'photos' || action === 'signPhoto' || action === 'signCharacter') {
    check(photoUpload, '图片上传暂未开通');
    if (action === 'photos') return { files: await inventory(oss, game, true) };
    check(Number.isSafeInteger(size) && size > 0 && size <= 16 * 1024 ** 2 && imageTypes.has(body.mime), '请选择 16 MB 以内的 JPG、PNG 或 WebP');
    const key = photoPrefix(game) + (action === 'signCharacter' ? 'editor-logo-' : 'editor-') + randomUUID() + '.' + imageTypes.get(body.mime);
    const signed = await oss.signatureUrlV4('PUT', 300, {
      headers: { 'content-type': body.mime, 'content-length': String(size) }
    }, key, ['content-length']);
    return { signed, src: url(key) };
  }
  if (action === 'list') return { files: await inventory(oss, game) };
  if (action === 'save') return save(oss, seed, body, journalKey);
  if (action === 'start') {
    check(Number.isSafeInteger(size) && size > 0 && size <= maxSize, '视频大小须在 1 GB 以内');
    check(typeof body.name === 'string' && /\.mp4$/i.test(body.name), '请选择 MP4 格式的视频');
    const stem = [...body.name.slice(0, -4).normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-')].slice(0, 60).join('');
    const key = prefix(game) + (stem || 'clip') + '-' + randomUUID() + '.mp4';
    const upload = await oss.initMultipartUpload(key, { mime: 'video/mp4' });
    return { key, uploadId: upload.uploadId, partSize };
  }
  check(typeof key === 'string' && key.startsWith(prefix(game)) &&
    /^[\p{L}\p{N}_-]+-[a-f0-9-]{36}\.mp4$/u.test(key.slice(prefix(game).length)));
  check(typeof uploadId === 'string' && /^[a-z0-9_-]{1,128}$/i.test(uploadId));
  if (action === 'abort') {
    await oss.abortMultipartUpload(key, uploadId);
    return { cancelled: true };
  }
  check(Number.isSafeInteger(size) && size > 0 && size <= maxSize);
  const count = Math.ceil(size / partSize);
  if (action === 'sign') {
    check(Number.isInteger(number) && number > 0 && number <= count);
    const bytes = Math.min(partSize, size - (number - 1) * partSize);
    const signed = await oss.signatureUrlV4('PUT', 900, {
      queries: { partNumber: String(number), uploadId },
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes) }
    }, key, ['content-length']);
    return { signed };
  }
  check(action === 'finish' && Array.isArray(etags) && etags.length === count);
  const parts = etags.map((etag, i) => {
    check(typeof etag === 'string' && /^"?[a-f0-9]{32}"?$/i.test(etag), '分片校验失败');
    return { number: i + 1, etag };
  });
  await oss.completeMultipartUpload(key, uploadId, parts, { headers: { 'x-oss-forbid-overwrite': 'true' } });
  return { src: url(key) };
}

// Public edits start from the last committed snapshot. Never merge the old
// private editor journal into a visitor response, even on first deployment.
export async function runAlbum(oss, body, uploadGames) {
  const { action, game } = body;
  if (action === 'getTheme' || action === 'saveTheme') return handleTheme(oss, body);
  if (action === 'read' || action === 'save') {
    throw new ClientError('编辑室版本已更新，请刷新页面后重新登录', 409);
  }
  if (action !== 'openAlbum' && action !== 'saveAlbum') {
    // The authenticated editor may upload into a fresh UUID folder before
    // publishing a draft. Never accept an arbitrary directory or path.
    check(typeof game === 'string' && (uploadGames?.includes(game) || newGameId.test(game)), '游戏不存在');
    return run(oss, { [game]: {} }, body);
  }
  const head = await current(oss);
  if (!head) throw new ClientError('纪念册尚未完成迁移', 503);
  if (action === 'saveAlbum' && body.revision !== head.revision) throw new ClientError(conflict, 409);
  const content = validateContent(await readSnapshot(oss, head.hash));
  // Keep removed original photos and the featured clip recoverable from the library.
  const needOriginal = action === 'openAlbum' || body.changes?.photos || body.videos;
  const original = needOriginal && head.first !== head.hash
    ? validateContent(await readSnapshot(oss, head.first)) : content;
  if (action === 'openAlbum') {
    return { ...head, content, createGame: true, original: original === content ? undefined : original, photoUpload: process.env.PHOTO_UPLOAD === 'true' };
  }
  if (body.createGame === true) {
    check(typeof game === 'string' && newGameId.test(game), '游戏编号无效');
    check(!content.games.some(g => g.id === game), '该游戏已创建');
    check(body.changes?.info, '请填写游戏资料');
    content.games.push(blankGame(game));
  }
  const selected = content.games.find(g => g.id === game);
  check(selected, '游戏不存在');
  const latest = groupMemories(selected.memories);
  const initial = groupMemories(original.games.find(g => g.id === game)?.memories ?? []);
  const seed = { [game]: {
    character: selected.character,
    images: [...initial.photos, ...latest.photos].flatMap(m => m.images),
    notes: latest.notes, videos: initial.videos
  } };
  const { changes, videos, settings } = await checkedEdit(oss, seed, body, {
    games: { [game]: latest.videos }, sections: {}
  });
  if (changes?.info && (body.createGame || changes.info.title !== selected.title)) {
    const name = changes.info.title.toLowerCase();
    check(!content.games.some(g => g.id !== game && g.title.trim().toLowerCase() === name), '游戏名已存在');
  }
  const updated = validateContent(mergeCatalog(content, {
    sections: changes ? { [game]: changes } : {},
    games: videos ? { [game]: videos } : {},
    settings,
  }));
  const next = await commit(oss, updated, head);
  return { ...next, content: updated };
}
