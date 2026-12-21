// Public, infrequently changing data only. Never store authenticated responses here.
export const PUBLIC_CACHE_TTL = 10 * 60 * 1000;

export function readPublicCache(key, validate, storage) {
  try {
    const { value, checkedAt } = JSON.parse((storage ?? globalThis.localStorage).getItem(key));
    if (!Number.isFinite(checkedAt) || checkedAt > Date.now()) return null;
    return { value: validate(value), checkedAt };
  } catch {
    return null;
  }
}

export function writePublicCache(key, value, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(key, JSON.stringify({ value, checkedAt: Date.now() }));
  } catch { /* Browsing still works when storage is unavailable or full. */ }
}

export function isFresh(entry) {
  return Boolean(entry && Date.now() - entry.checkedAt < PUBLIC_CACHE_TTL);
}
