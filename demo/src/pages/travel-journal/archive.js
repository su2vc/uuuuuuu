import { RemoteMedia } from './remoteMedia.js';
import { cleanRecord } from './records.js';
import { VIDEO_TYPES, IMAGE_TYPES, MAX_FILE_BYTES, VIDEO_LIMIT, PHOTO_LIMIT } from './diary.js';
import { decodeBackup, encodeBackup } from './storage.js';

// The same manifest works on disk and in private object storage. No signed
// URLs, File metadata, or derived top-level photos/note are serialized.
const magic = 'UUTRAVEL';
export const MANIFEST_LIMIT = 32 * 1024 ** 2;
const invalid = () => new Error('备份内容不完整或格式不正确，原有记录已保留。');

export async function digest(blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export function* attachments(records) {
  if (!Array.isArray(records) || records.length > 500) throw invalid();
  for (const record of records) {
    if (!Array.isArray(record?.days)) throw invalid();
    for (const day of record.days) {
      if (!Array.isArray(day?.entries)) throw invalid();
      for (const entry of day.entries) {
        if (!Array.isArray(entry?.photos) || entry.photos.length > PHOTO_LIMIT) throw invalid();
        for (const item of entry.photos) {
          if (!item || typeof item !== 'object') throw invalid();
          if (item.blob) yield [item, 'blob'];
          if (item.poster) yield [item, 'poster'];
        }
      }
    }
  }
}

export async function pack(records, signal, hashFile = digest) {
  const rows = records.map(record => {
    const { photos, note, ...row } = cleanRecord(record);
    return row;
  });
  const files = new Map();
  // Sequential hashing bounds peak memory to one clip, even on long trips.
  for (const [item, field] of attachments(rows)) {
    signal?.throwIfAborted();
    const file = item[field];
    const remote = file instanceof RemoteMedia;
    const hash = remote ? file.hash : await hashFile(file);
    if (!remote) files.set(hash, file);
    item[field] = { hash, size: file.size, type: file.type };
  }
  // Identical content must have the same key when retrying a lost commit response.
  const manifest = new Blob([JSON.stringify({ schemaVersion: 3, records: rows })], { type: 'application/json' });
  if (manifest.size > MANIFEST_LIMIT) throw new Error('手帐记录太多了，请分批备份。');
  return { manifest, files };
}

export async function unpack(manifest, getFile) {
  if (!manifest.size || manifest.size > MANIFEST_LIMIT) throw invalid();
  const { schemaVersion, records } = JSON.parse(await manifest.text());
  if (schemaVersion !== 3) throw invalid();
  const files = new Map();
  for (const [item, field] of attachments(records)) {
    const { hash, size, type } = item[field];
    const clip = field === 'blob' && VIDEO_TYPES.has(type);
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || (!clip && !IMAGE_TYPES.has(type))
      || !Number.isSafeInteger(size) || size <= 0 || size > (clip ? VIDEO_LIMIT : MAX_FILE_BYTES)) throw invalid();
    if (!files.has(hash)) {
      const file = await getFile(hash, size);
      if (file.size !== size || await digest(file) !== hash) throw invalid();
      files.set(hash, file);
    }
    const file = files.get(hash);
    if (file.size !== size) throw invalid();
    item[field] = file.slice(0, size, type);
  }
  return records.map(cleanRecord);
}

// Retain human-readable v2 JSON for small photo-only journals. A clip would make
// base64 JSON expensive, so v3 appends raw bytes in first-reference order.
export async function exportFile(records) {
  const items = records.flatMap(row => row.photos);
  const total = items.reduce((bytes, item) => bytes + (item.blob?.size || 0), 0);
  if (!items.some(item => item.poster) && total <= 32 * 1024 ** 2) {
    return { extension: 'json', file: new Blob([await encodeBackup(records)], { type: 'application/json' }) };
  }
  const { manifest, files } = await pack(records);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, manifest.size);
  return { extension: 'travel', file: new Blob([magic, length, manifest, ...files.values()], { type: 'application/octet-stream' }) };
}

export async function importFile(file) {
  if (await file.slice(0, 8).text() !== magic) {
    if (/\.travel$/i.test(file.name || '')) throw invalid();
    return decodeBackup(await file.text());
  }
  if (file.size < 12) throw invalid();
  const length = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0);
  let offset = 12 + length;
  if (offset > file.size) throw invalid();
  const records = await unpack(file.slice(12, offset), (_, size) => {
    const start = offset;
    offset += size;
    return file.slice(start, offset);
  });
  if (offset !== file.size) throw invalid();
  return records;
}
