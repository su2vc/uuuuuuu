import { cleanRecord } from './records.js';
import { IMAGE_TYPES, MAX_FILE_BYTES } from './diary.js';

// A backup adds memories. New IDs ensure existing work is never overwritten.
export function prepareImport(records) {
  if (!Array.isArray(records) || records.length > 500) throw new Error('备份最多支持 500 条记录。');
  return records.map(row => ({ ...cleanRecord(row), id: crypto.randomUUID(), isExample: false }));
}

export async function encodeBackup(records) {
  const data = await Promise.all(records.map(async record => {
    const { photos, note, days, ...trip } = cleanRecord(record);
    return { ...trip, days: await Promise.all(days.map(async day => ({
      ...day, entries: await Promise.all(day.entries.map(async entry => ({
        ...entry, photos: await Promise.all(entry.photos.map(encodePhoto)),
      }))),
    }))) };
  }));
  return JSON.stringify({ schemaVersion: 2, exportedAt: new Date().toISOString(), records: data });
}

async function encodePhoto(photo) {
  if (!(photo.blob instanceof Blob)) return { id: photo.id, src: photo.src, caption: photo.caption };
  if (photo.poster) throw new Error('视频需使用 .travel 格式备份。');
  const bytes = new Uint8Array(await photo.blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { id: photo.id, caption: photo.caption, mime: photo.blob.type, data: btoa(binary) };
}

function decodePhoto(photo) {
  if (!photo.data) return photo;
  if (typeof photo.data !== 'string' || photo.data.length > MAX_FILE_BYTES * 1.4 || !IMAGE_TYPES.has(photo.mime)) throw new Error('备份中的照片无效或过大。');
  const bytes = Uint8Array.from(atob(photo.data), character => character.charCodeAt(0));
  return { id: photo.id, caption: photo.caption, blob: new Blob([bytes], { type: photo.mime }) };
}

export function decodeBackup(text) {
  const backup = JSON.parse(text);
  if (![1, 2].includes(backup.schemaVersion) || !Array.isArray(backup.records) || backup.records.length > 500) throw new Error('这不是受支持的旅行手帐备份。');
  return backup.records.map(record => {
    if (backup.schemaVersion === 1) return cleanRecord({ ...record, days: undefined, photos: (record.photos || []).map(decodePhoto) });
    if (!Array.isArray(record.days)) throw new Error('备份中的日记日期无效。');
    return cleanRecord({ ...record, days: record.days.map(day => {
      if (!day || !Array.isArray(day.entries)) throw new Error('备份中有一条日记无法读取。');
      return { ...day, entries: day.entries.map(entry => {
        if (!entry || !Array.isArray(entry.photos)) throw new Error('备份中的日记照片无效。');
        return { ...entry, photos: entry.photos.map(decodePhoto) };
      }) };
    }) });
  });
}
