import { cleanRecord, exampleRecords } from './records.js';
import { IMAGE_TYPES, MAX_FILE_BYTES } from './diary.js';

const DATABASE = 'uu-travel-journal';
const VERSION = 1;

// Upgrade the untouched illustration in the reader only. Never replace a
// user's edited example or persist sample text over an existing trip.
function readRecord(row) {
  const record = cleanRecord(row);
  const seed = exampleRecords[0];
  if (!record.isExample || record.id !== seed.id || record.updatedAt !== seed.updatedAt
    || JSON.stringify(record.days) !== JSON.stringify(cleanRecord(seed).days)) return record;
  const [street, maple, garden] = record.photos;
  return cleanRecord({ ...record, days: [
    { id: 'kyoto-arrival', date: seed.startDate, entries: [
      { id: 'kyoto-walk', time: '07:20', note: '清晨的小巷还没醒，只有自行车从石板路上轻轻滑过。', photos: [street] },
      { id: 'kyoto-coffee', time: '15:45', note: '街角的咖啡店有个靠窗的位置。坐到太阳落下去，今天就不赶路了。', photos: [maple] },
    ] },
    { id: 'kyoto-farewell', date: seed.endDate, entries: [
      { id: 'kyoto-rest', time: '10:30', note: '离开前又去了那座小庭院。回程的车票夹在书里，带走了一片落叶。', photos: [garden] },
    ] },
  ] });
}

// A backup adds memories. New IDs ensure existing work is never overwritten.
export function prepareImport(records) {
  if (!Array.isArray(records) || records.length > 500) throw new Error('备份最多支持 500 条记录。');
  return records.map(row => ({ ...cleanRecord(row), id: crypto.randomUUID(), isExample: false }));
}

export function createTravelRepository({ indexedDB = globalThis.indexedDB, databaseName = DATABASE } = {}) {
  let opening;
  const open = () => {
    if (!indexedDB) return Promise.reject(new Error('当前浏览器无法保存记录，请使用普通浏览模式。'));
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('records', { keyPath: 'id' });
        request.result.createObjectStore('settings');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = undefined; };
        resolve(db);
      };
      request.onerror = () => { opening = undefined; reject(request.error); };
      request.onblocked = () => { opening = undefined; reject(new Error('请先关闭其他打开的旅行手帐标签页，再重试。')); };
    });
    return opening;
  };

  const transaction = async (stores, mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('记录未能保存，请重试。'));
      try { work(tx, value => { result = value; }); } catch (error) { tx.abort(); reject(error); }
    });
  };

  return {
    async initialize() {
      await transaction(['records', 'settings'], 'readwrite', tx => {
        const check = tx.objectStore('settings').get('initialized');
        check.onsuccess = () => {
          if (check.result) return;
          for (const record of exampleRecords) tx.objectStore('records').put(cleanRecord(record));
          tx.objectStore('settings').put(true, 'initialized');
        };
      });
    },
    list: () => transaction(['records'], 'readonly', (tx, done) => {
      const request = tx.objectStore('records').getAll();
      request.onsuccess = () => done(request.result);
    }).then(rows => rows.map(readRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    getBoundaryCache: key => transaction(['settings'], 'readonly', (tx, done) => {
      const request = tx.objectStore('settings').get(`boundaries:${key}`);
      request.onsuccess = () => done(request.result);
    }),
    cacheBoundaries: (key, data) => transaction(['settings'], 'readwrite', tx => {
      tx.objectStore('settings').put(data, `boundaries:${key}`);
    }),
    async save(record) {
      const clean = cleanRecord(record);
      await transaction(['records'], 'readwrite', tx => tx.objectStore('records').put(clean));
      return clean;
    },
    async importRecords(records) {
      const imported = prepareImport(records);
      await transaction(['records'], 'readwrite', tx => {
        for (const record of imported) tx.objectStore('records').put(record);
      });
      return imported;
    },
    async close() { if (opening) (await opening).close(); opening = undefined; },
  };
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
      if (!day || !Array.isArray(day.entries)) throw new Error('备份中的日记节点无效。');
      return { ...day, entries: day.entries.map(entry => {
        if (!entry || !Array.isArray(entry.photos)) throw new Error('备份中的日记照片无效。');
        return { ...entry, photos: entry.photos.map(decodePhoto) };
      }) };
    }) });
  });
}
