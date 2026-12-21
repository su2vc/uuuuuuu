import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHash, parsePageHash } from '../src/shared/navigation.js';
import { activePage, rememberPageEntry, restorePageEntry } from '../src/app/pageAccess.js';
import { createPageRegistry } from '../src/app/pageRegistry.js';

const registry = createPageRegistry([
  { id: 'game-album', title: '纪念册', password: '1020', blocked: true, load: () => {} },
  { id: 'new-idea', title: '新点子', password: '123456', load: () => {} },
]);

test('page and game navigation use separate route segments', () => {
  assert.equal(pageHash('game-album'), '#/game-album');
  assert.equal(pageHash('game-album', ['peak']), '#/game-album/peak');
  assert.deepEqual(parsePageHash('#/game-album/peak'), { pageId: 'game-album', segments: ['peak'] });
  const nested = ['我的章节', 'part/one'];
  assert.deepEqual(parsePageHash(pageHash('new-idea', nested)), { pageId: 'new-idea', segments: nested });
});

test('entrance, legacy and malformed hashes are handled safely', () => {
  for (const hash of ['', '#', '#/', '#peak', '#/../secret', '#/%E0%A4', null]) {
    assert.deepEqual(parsePageHash(hash), { pageId: null, segments: [] });
  }
  assert.throws(() => pageHash('../secret'));
});

test('a direct URL without an unlocked entry cannot open a page', () => {
  for (const hash of ['#/game-album', '#/game-album/peak', '#/new-idea']) {
    assert.equal(activePage(null, hash, registry), null);
  }
});

test('refresh restores only the unlocked page in this browser session', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  assert.equal(restorePageEntry('#/game-album', storage), null);
  rememberPageEntry({ pageId: 'game-album', password: 'not-stored' }, storage);
  assert.deepEqual([...values.values()], ['game-album']);
  assert.equal(restorePageEntry('#/game-album/peak', storage).pageId, 'game-album');
  assert.ok(restorePageEntry('#/game-album/peak', storage).enteredAt instanceof Date);
  assert.equal(restorePageEntry('#/travel-journal', storage), null);
  assert.equal(restorePageEntry('#/', storage), null);
  rememberPageEntry({ pageId: 'travel-journal' }, storage);
  assert.equal(restorePageEntry('#/travel-journal', storage).pageId, 'travel-journal');
  rememberPageEntry(null, storage);
  assert.equal(restorePageEntry('#/travel-journal', storage), null);
});

test('unavailable session storage does not prevent manually opening a page', () => {
  const storage = {
    getItem() { throw new Error('storage disabled'); },
    setItem() { throw new Error('storage disabled'); },
    removeItem() { throw new Error('storage disabled'); },
  };
  assert.equal(restorePageEntry('#/game-album', storage), null);
  assert.doesNotThrow(() => rememberPageEntry({ pageId: 'game-album' }, storage));
  assert.doesNotThrow(() => rememberPageEntry(null, storage));
});

test('unlocking a page grants only that page and its internal sections', () => {
  const entry = { pageId: 'game-album' };
  assert.equal(activePage(entry, '#/game-album', registry), registry[0]);
  assert.equal(activePage(entry, '#/game-album/peak', registry), registry[0]);
  assert.equal(activePage(entry, '#/new-idea', registry), null);
  assert.equal(activePage(entry, '#/', registry), null);
  assert.equal(activePage({ pageId: 'missing' }, '#/missing', registry), null);
  assert.equal(activePage({ pageId: 'new-idea' }, '#/new-idea', registry), registry[1]);
});
