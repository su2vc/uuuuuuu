import { mediaKey } from '../../src/pages/game-album/catalogModel.mjs';
import { randomUUID } from 'node:crypto';

export function validateSections(patch, seed, available, check) {
  const next = {};
  const string = (value, limit, required = false) => {
    check(typeof value === 'string' && value.length <= limit && (!required || value.trim()), '请检查必填文案及字数');
    return value.trim();
  };
  if ('info' in patch) {
    const { title, englishTitle, platform, hours, playPeriod } = patch.info || {};
    check(hours === null || (Number.isFinite(hours) && hours >= 0), '时长需要是非负数');
    const date = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
    check(playPeriod === null || (date(playPeriod?.start) && date(playPeriod.end) && playPeriod.start <= playPeriod.end), '请检查游玩起止日期');
    next.info = {
      title: string(title, 100, true), englishTitle: string(englishTitle ?? '', 100) || title.trim(),
      platform: string(platform, 60, true), hours,
      playPeriod: playPeriod && { start: playPeriod.start, end: playPeriod.end }
    };
  }
  if ('photos' in patch) {
    check(Array.isArray(patch.photos) && patch.photos.length <= 500);
    const valid = new Set([...seed.images.map(item => item.src), ...available]);
    const used = new Set();
    next.photos = patch.photos.map(item => {
      check(valid.delete(item?.src), '照片重复、已丢失或不属于当前游戏');
      const key = mediaKey(item.src);
      check(!used.has(key), '照片重复');
      used.add(key);
      return { src: item.src, caption: string(item.caption ?? '', 200), note: string(item.note ?? '', 3000) };
    });
  }
  if ('notes' in patch) {
    check(Array.isArray(patch.notes) && patch.notes.length <= 100);
    const ids = new Set();
    next.notes = patch.notes.map(item => {
      check(item && Array.isArray(item.paragraphs) && item.paragraphs.length <= 200);
      const original = seed.notes.find(n => n.id === item.id);
      const id = original?.id || (/^note-[a-f0-9-]{36}$/.test(item.id) ? item.id : 'note-' + randomUUID());
      check(!ids.has(id), '笔记重复');
      ids.add(id);
      return { ...original, type: 'text', id, title: string(item.title, 150, true),
        excerpt: string(item.excerpt, 3000, true), paragraphs: item.paragraphs.map(p => string(p, 3000, true)) };
    });
  }
  return next;
}
