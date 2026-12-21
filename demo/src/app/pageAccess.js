import { parsePageHash } from '../shared/navigation.js';
import { pages } from './pageRegistry.js';

const entryKey = 'uu.page-entry';

export function restorePageEntry(hash, storage) {
  try {
    const pageId = (storage ?? globalThis.sessionStorage).getItem(entryKey);
    const entry = { pageId, enteredAt: new Date() };
    return activePage(entry, hash) ? entry : null;
  } catch {
    return null;
  }
}

export function rememberPageEntry(entry, storage) {
  try {
    const session = storage ?? globalThis.sessionStorage;
    if (entry) session.setItem(entryKey, entry.pageId);
    else session.removeItem(entryKey);
  } catch {
    // The entry still works in memory if browser storage is unavailable.
  }
}

export function activePage(entry, hash, registry = pages) {
  const { pageId } = parsePageHash(hash);
  if (!entry || !pageId || entry.pageId !== pageId) return null;
  return registry.find(page => page.id === pageId) ?? null;
}
