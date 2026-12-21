import { useEffect, useState } from 'react';
import { defaults, parseTheme } from './rules.js';
import { readTheme } from './store.js';
import { isFresh, readPublicCache, writePublicCache } from '../shared/publicCache.js';

const cache = 'uu.theme.v2';
const cachedEntry = () => readPublicCache(cache, parseTheme);
function cached() {
  const entry = cachedEntry();
  if (entry) return entry.value;
  try { return parseTheme(JSON.parse(localStorage.getItem('uu.theme.v1'))); }
  catch { return defaults; }
}
export function rememberTheme(config) {
  writePublicCache(cache, config);
}

export function usePublishedTheme(enabled) {
  const [config, setConfig] = useState(cached);
  useEffect(() => {
    if (!enabled) return;
    setConfig(cached());
    const controller = new AbortController();
    const sync = event => {
      if (event.key !== cache) return;
      controller.abort();
      setConfig(cached());
    };
    window.addEventListener('storage', sync);
    if (!import.meta.env.PROD || isFresh(cachedEntry())) return () => window.removeEventListener('storage', sync);
    const timeout = setTimeout(() => controller.abort(), 12000);
    readTheme(controller.signal).then(next => {
      if (!controller.signal.aborted) { rememberTheme(next); setConfig(next); }
    }).catch(() => {}).finally(() => clearTimeout(timeout));
    return () => {
      window.removeEventListener('storage', sync);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [enabled]);
  return config;
}
