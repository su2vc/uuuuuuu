import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { managementCache } from '../src/shared/managementSession.js';

const endpoint = 'https://example.test/';
const editor = managementCache(endpoint, 'album-editor');
const journal = managementCache(endpoint, 'travel-owner');
const password = ' 测试:Only!🌳 ';
const minute = 60_000;

test.beforeEach(t => {
  globalThis.indexedDB = new IDBFactory();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
});
test.afterEach(() => { delete globalThis.indexedDB; });

async function stored(change) {
  const request = indexedDB.open('uu.management.v1');
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('logins', 'readwrite');
      const cursor = transaction.objectStore('logins').openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (row && change) row.update(change(row.value));
      };
      transaction.oncomplete = () => resolve(cursor.result?.value);
      transaction.onabort = () => reject(transaction.error);
      db.close();
    };
  });
}

test('re-entry survives a new client but does not extend the 30-minute window', async t => {
  assert.equal(await editor.read(), null);
  await editor.remember(password);
  const entry = await stored();
  assert.equal(entry.key.extractable, false);
  assert.equal(JSON.stringify(entry).includes(password), false);
  assert.notEqual(new TextDecoder().decode(entry.data), password);
  const reopened = managementCache(endpoint, 'album-editor');
  t.mock.timers.tick(30 * minute - 1);
  assert.equal((await reopened.read()).password, password);
  t.mock.timers.tick(1);
  assert.equal(await reopened.read(), null);
  assert.equal(await stored(), undefined);
});

test('FC and account scopes are separate and signing out affects only the editor', async () => {
  await editor.remember(password);
  assert.equal(await journal.read(), null);
  assert.equal(await managementCache('https://other.example/', 'album-editor').read(), null);
  await journal.remember('journal-test');
  await editor.forget();
  assert.equal(await editor.read(), null);
  assert.equal((await journal.read()).password, 'journal-test');
});

test('a rejected old login cannot clear newer credentials', async () => {
  await editor.remember(password);
  const previous = await editor.read();
  await editor.remember('new-test');
  await editor.forget(previous.id);
  assert.equal((await editor.read()).password, 'new-test');
  await editor.forget((await editor.read()).id);
  assert.equal(await editor.read(), null);
});

test('a changed expiry or invalid ciphertext cannot be used', async () => {
  await editor.remember(password);
  await stored(entry => ({ ...entry, expires: entry.expires - minute }));
  assert.equal(await editor.read(), null);
  await editor.remember(password);
  await stored(entry => ({ ...entry, data: new ArrayBuffer(5) }));
  assert.equal(await editor.read(), null);
  assert.equal(await stored(), undefined);
});

test('blocked storage and local previews do not require a cache', async () => {
  delete globalThis.indexedDB;
  assert.equal(managementCache('', 'travel-owner'), null);
  await journal.remember(password);
  assert.equal(await journal.read(), null);
  await journal.forget();
});


test('journal can remember seven days without extending editor access', async t => {
  const week = 7 * 24 * 60 * minute;
  const personal = managementCache(endpoint, 'travel-owner', week);
  await personal.remember(password);
  await editor.remember(password);
  t.mock.timers.tick(week - 1);
  assert.equal(await editor.read(), null);
  assert.equal((await personal.read()).password, password);
  t.mock.timers.tick(1);
  assert.equal(await personal.read(), null);
});
