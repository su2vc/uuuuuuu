import { RemoteMedia } from './remoteMedia.js';
// Keep the on-disk "photos" array for existing diaries. New entries can mix
// images and clips in the order chosen, with a still frame for each clip.
export const PHOTO_LIMIT = 12;
export const VIDEO_LIMIT = 100 * 1024 * 1024;
export const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime']);
export const isClip = item => VIDEO_TYPES.has(item.blob?.type);
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

export function localDiaryDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function nextDiaryDate(days) {
  const dates = days.map(day => day.date).filter(Boolean).sort();
  if (!dates.length) return localDiaryDate();
  const date = new Date(`${dates.at(-1)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  const result = date.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : '';
}

export function createDiaryEntry(date) {
  const now = new Date();
  const time = date === localDiaryDate() ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` : '';
  return { id: crypto.randomUUID(), time, note: '', photos: [] };
}

export function createDiaryDay(date = localDiaryDate()) {
  return { id: crypto.randomUUID(), date, entries: [createDiaryEntry(date)] };
}

export function sortDiaryDays(days) {
  return [...days].sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));
}

export function sortDiaryEntries(entries) {
  return [...entries].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

export function getDiaryDays(record) {
  if (record.days !== undefined) {
    if (!Array.isArray(record.days)) throw new Error('旅行日记格式不正确。');
    return record.days;
  }
  const legacyId = encodeURIComponent(record.id);
  const days = [{
    id: `legacy-day-${legacyId}`, date: record.startDate || record.endDate || '',
    entries: [{ id: `legacy-entry-${legacyId}`, time: '', note: String(record.note || ''), photos: record.photos || [] }],
  }];
  if (record.startDate && record.endDate && record.endDate !== record.startDate) {
    days.push({ id: `legacy-end-${legacyId}`, date: record.endDate, entries: [] });
  }
  return days;
}

export function validateDiaryDate(date) {
  if (typeof date !== 'string' || (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date))) {
    throw new Error('日记日期格式不正确。');
  }
}

function cleanPhotos(photos, usedPhotoIds) {
  if (!Array.isArray(photos) || photos.length > PHOTO_LIMIT) throw new Error(`每条日记最多放 ${PHOTO_LIMIT} 张照片或视频。`);
  return photos.map(photo => {
    if (!photo || typeof photo.id !== 'string' || !photo.id || usedPhotoIds.has(photo.id)) throw new Error('照片编号无效或重复。');
    usedPhotoIds.add(photo.id);
    if (photo.blob instanceof Blob || photo.blob instanceof RemoteMedia) {
      if (isClip(photo)) {
        if (!photo.blob.size || photo.blob.size > VIDEO_LIMIT || !(photo.poster instanceof Blob || photo.poster instanceof RemoteMedia)
          || !IMAGE_TYPES.has(photo.poster.type) || !photo.poster.size || photo.poster.size > MAX_FILE_BYTES
          || (photo.duration !== null && (!Number.isFinite(photo.duration) || photo.duration <= 0))) throw new Error('视频或封面无效，请重新选择 100 MB 以内的 MP4 或 MOV。');
        return { id: photo.id, caption: String(photo.caption || ''), blob: photo.blob, poster: photo.poster, ...(photo.pendingPoster === true ? { pendingPoster: true } : {}), duration: photo.duration };
      }
      if (!IMAGE_TYPES.has(photo.blob.type) || photo.blob.size > MAX_FILE_BYTES) throw new Error('照片格式或大小不受支持。');
      return { id: photo.id, caption: String(photo.caption || ''), blob: photo.blob };
    }
    if (typeof photo.src !== 'string' || !/^assets\/travel\/[a-z0-9-]+\.webp$/.test(photo.src)) throw new Error('照片内容无效，请重新选择照片。');
    return { id: photo.id, caption: String(photo.caption || ''), src: photo.src };
  });
}

export function cleanDiaryDays(days) {
  if (!Array.isArray(days)) throw new Error('旅行日记格式不正确。');
  const ids = new Set(), dates = new Set(), photoIds = new Set();
  const useId = (id, label) => {
    if (typeof id !== 'string' || !id || ids.has(id)) throw new Error(`${label}编号无效或重复。`);
    ids.add(id);
  };
  return sortDiaryDays(days.map(day => {
    if (!day || !Array.isArray(day.entries)) throw new Error('日记日期内容无效。');
    useId(day.id, '日期');
    validateDiaryDate(day.date);
    if (dates.has(day.date)) throw new Error('同一天的记录请放在同一个日期下。');
    dates.add(day.date);
    const entries = day.entries.map(entry => {
      if (!entry) throw new Error('有一条日记无法读取。');
      useId(entry.id, '记录');
      const time = entry.time ?? '';
      if (typeof time !== 'string' || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error('请填写有效的时间。');
      if (typeof entry.note !== 'string' || entry.note.length > 20000) throw new Error('这段日记文字无效或超过 20000 字。');
      return { id: entry.id, time, note: entry.note, photos: cleanPhotos(entry.photos, photoIds) };
    });
    return { id: day.id, date: day.date, entries: sortDiaryEntries(entries) };
  }));
}

export function formatDiaryDate(date, compact = false) {
  if (!date) return '日期待补';
  const [, month, day] = date.split('-');
  return compact ? `${Number(month)}月${Number(day)}日` : `${date.slice(0, 4)}年${Number(month)}月${Number(day)}日`;
}

export function diaryWeekday(date) {
  return date ? new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)) : '待补充';
}
