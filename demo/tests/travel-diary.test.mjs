import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { cleanRecord, exampleRecords } from '../src/pages/travel-journal/records.js';
import { cleanDiaryDays, createDiaryDay, createDiaryEntry, nextDiaryDate } from '../src/pages/travel-journal/diary.js';
import { createTravelRepository, decodeBackup, encodeBackup } from '../src/pages/travel-journal/storage.js';

const legacy = () => ({ ...exampleRecords[0], id: 'legacy-trip', isExample: false, photos: [{ id: 'old-photo', caption: '旧照片', blob: new Blob(['photo-bytes'], { type: 'image/webp' }) }] });
const photo = id => ({ id, caption: id, blob: new Blob([`bytes:${id}`], { type: 'image/webp' }) });
const trip = () => ({
  ...legacy(), id: 'bangkok-trip', place: '曼谷', country: '泰国', startDate: '', endDate: '',
  days: [
    { id: 'second-day', date: '2026-11-19', entries: [
      { id: 'evening', time: '18:30', note: '河边的晚风', photos: [photo('river')] },
      { id: 'morning', time: '08:15', note: '早餐的热气', photos: [photo('breakfast'), photo('coffee')] },
    ] },
    { id: 'first-day', date: '2026-11-18', entries: [
      { id: 'arrive', time: '12:10', note: '终于抵达曼谷', photos: [photo('arrival')] },
    ] },
  ],
});

test('legacy notes, photos and travel dates become editable diary content without invented hours', async () => {
  const old = legacy();
  const migrated = cleanRecord(old);
  assert.equal(migrated.days[0].date, old.startDate);
  assert.equal(migrated.days[0].entries[0].time, '');
  assert.equal(migrated.days[0].entries[0].note, old.note);
  assert.equal(await migrated.days[0].entries[0].photos[0].blob.text(), 'photo-bytes');
  assert.equal(migrated.endDate, old.endDate);
  assert.deepEqual(cleanRecord(migrated), migrated);
  const undated = cleanRecord({ ...old, startDate: '', endDate: '' });
  assert.equal(undated.days[0].date, '');
  assert.equal(undated.days[0].entries[0].time, '');
});

test('days and moments sort by entered local date and time with stable IDs and equal-time order', () => {
  const clean = cleanRecord(trip());
  assert.deepEqual(clean.days.map(day => day.id), ['first-day', 'second-day']);
  assert.deepEqual(clean.days[1].entries.map(entry => entry.id), ['morning', 'evening']);
  assert.equal(clean.startDate, '2026-11-18');
  assert.equal(clean.endDate, '2026-11-19');
  assert.deepEqual(clean.photos.map(item => item.id), ['arrival', 'breakfast', 'coffee', 'river']);
  assert.deepEqual(cleanDiaryDays([{ id: 'day', date: '', entries: [
    { id: 'one', time: '09:00', note: '', photos: [] },
    { id: 'two', time: '09:00', note: '', photos: [] },
    { id: 'unknown', time: '', note: '', photos: [] },
  ] }])[0].entries.map(entry => entry.id), ['one', 'two', 'unknown']);
});

test('multiple days support more than twelve photos and twenty thousand characters across a trip', () => {
  const record = trip();
  let count = 0;
  for (const day of record.days) for (const entry of day.entries) {
    entry.note = '日记'.repeat(6000);
    entry.photos = Array.from({ length: 6 }, () => photo(`picture-${count++}`));
  }
  const clean = cleanRecord(record);
  assert.equal(clean.photos.length, 18);
  assert.ok(clean.note.length > 20000);
  assert.deepEqual(cleanRecord(clean), clean);
});

test('reopening preserves multiple days, edits, removals and photo byte ownership', async () => {
  const factory = new IDBFactory();
  const first = createTravelRepository({ indexedDB: factory });
  await first.initialize();
  await first.save(trip());
  await first.close();
  const second = createTravelRepository({ indexedDB: factory });
  const stored = (await second.list()).find(record => record.id === 'bangkok-trip');
  assert.equal(await stored.days[1].entries[0].photos[0].blob.text(), 'bytes:breakfast');
  stored.days[0].date = '2026-11-20';
  stored.days[1].entries[0].note = '早餐换成了街边小摊';
  stored.days[1].entries[0].photos.splice(1, 1);
  stored.days[1].entries.splice(1, 1);
  await second.save(stored);
  await second.close();
  const third = createTravelRepository({ indexedDB: factory });
  const edited = (await third.list()).find(record => record.id === 'bangkok-trip');
  assert.deepEqual(edited.days.map(day => day.date), ['2026-11-19', '2026-11-20']);
  assert.equal(edited.days[0].entries[0].note, '早餐换成了街边小摊');
  assert.deepEqual(edited.photos.map(item => item.id), ['breakfast', 'arrival']);
  assert.equal(edited.startDate, '2026-11-19');
  await third.close();
});

test('version two backup stores each attachment at its moment and restores the full timeline', async () => {
  const original = cleanRecord(trip());
  const text = await encodeBackup([original]);
  const wire = JSON.parse(text);
  assert.equal(wire.schemaVersion, 2);
  assert.equal(wire.records[0].photos, undefined);
  assert.equal(wire.records[0].note, undefined);
  assert.ok(wire.records[0].days[1].entries[0].photos[0].data);
  const restored = decodeBackup(text)[0];
  assert.deepEqual(restored.days.map(day => day.date), ['2026-11-18', '2026-11-19']);
  assert.equal(await restored.days[1].entries[0].photos[1].blob.text(), 'bytes:coffee');
  const repository = createTravelRepository({ indexedDB: new IDBFactory() });
  await repository.initialize();
  await repository.save(original);
  const [imported] = await repository.importRecords([restored]);
  assert.notEqual(imported.id, original.id);
  assert.equal(imported.days[1].entries[0].id, 'morning');
  assert.equal((await repository.list()).filter(record => record.place === '曼谷').length, 2);
  await repository.close();
});

test('version one backups still import original photos and descriptions', () => {
  const original = legacy();
  const restored = decodeBackup(JSON.stringify({ schemaVersion: 1, records: [{
    ...original, photos: [{ id: 'old-photo', caption: '旧照片', mime: 'image/webp', data: btoa('photo-bytes') }],
  }] }))[0];
  assert.equal(restored.days[0].entries[0].note, original.note);
  assert.equal(restored.days[0].entries[0].time, '');
  assert.equal(restored.photos[0].blob.type, 'image/webp');
});

test('an existing pre-diary IndexedDB record opens and can be extended without losing uploaded bytes', async () => {
  const factory = new IDBFactory();
  await new Promise((resolve, reject) => {
    const request = factory.open('legacy-diary-database', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records', { keyPath: 'id' });
      request.result.createObjectStore('settings');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['records', 'settings'], 'readwrite');
      tx.objectStore('records').put(legacy());
      tx.objectStore('settings').put(true, 'initialized');
      tx.onerror = () => reject(tx.error);
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  });
  const repository = createTravelRepository({ indexedDB: factory, databaseName: 'legacy-diary-database' });
  await repository.initialize();
  const [record] = await repository.list();
  assert.equal(record.days[0].entries[0].note, legacy().note);
  assert.equal(await record.photos[0].blob.text(), 'photo-bytes');
  record.days.push({ id: 'new-day', date: '2026-09-24', entries: [{ id: 'later-entry', time: '17:10', note: '后来又想起了这一天', photos: [] }] });
  await repository.save(record);
  const saved = (await repository.list())[0];
  assert.equal(saved.days.at(-1).entries[0].time, '17:10');
  assert.equal(await saved.days[0].entries[0].photos[0].blob.text(), 'photo-bytes');
  await repository.close();
});

test('invalid times, dates, identities and malformed imports fail before replacing saved memories', async () => {
  const repository = createTravelRepository({ indexedDB: new IDBFactory() });
  await repository.initialize();
  await repository.save(trip());
  const invalid = [
    [{ id: 'day', date: '2026-02-30', entries: [] }],
    [{ id: 'day', date: '2026-11-18', entries: [{ id: 'bad', time: '24:00', note: '', photos: [] }] }],
    [{ id: 'day', date: '2026-11-18', entries: [{ id: 'bad', time: '09:61', note: '', photos: [] }] }],
    [{ id: 'one', date: '2026-11-18', entries: [] }, { id: 'two', date: '2026-11-18', entries: [] }],
    [{ id: 'day', date: '', entries: [{ id: 'day', time: '', note: '', photos: [] }] }],
    [{ id: 'day', date: '', entries: [{ id: 'entry', time: '', note: {}, photos: [] }] }],
    [{ id: 'day', date: '', entries: [{ id: 'entry', time: '', note: '', photos: Array.from({ length: 13 }, (_, index) => photo(`photo-${index}`)) }] }],
  ];
  for (const days of invalid) await assert.rejects(() => repository.save({ ...trip(), days }));
  assert.equal((await repository.list()).find(record => record.id === 'bangkok-trip').days[1].entries.length, 2);
  await assert.rejects(() => repository.importRecords([trip(), { ...trip(), days: invalid[0] }]));
  assert.equal((await repository.list()).length, 4);
  assert.throws(() => decodeBackup(JSON.stringify({ schemaVersion: 2, records: [{ ...trip(), days: [{ id: 'bad', entries: null }] }] })));
  await repository.close();
});

test('empty days and an emptied diary remain editable and new dates cross month/year boundaries', () => {
  assert.equal(nextDiaryDate([{ date: '2026-12-31' }]), '2027-01-01');
  assert.equal(nextDiaryDate([{ date: '2028-02-28' }]), '2028-02-29');
  const day = createDiaryDay('2026-11-18');
  assert.ok(day.id && day.entries[0].id);
  assert.equal(createDiaryEntry('2020-01-01').time, '');
  assert.deepEqual(cleanRecord({ ...trip(), days: [] }).days, []);
  const clean = cleanRecord({ ...trip(), days: [{ id: 'empty', date: '2026-11-18', entries: [] }] });
  assert.equal(clean.startDate, '2026-11-18');
  assert.equal(clean.photos.length, 0);
});
