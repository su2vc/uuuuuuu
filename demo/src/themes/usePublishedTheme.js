import { useEffect, useState } from 'react';
import { defaults, parseTheme } from './rules.js';
import { readTheme } from './store.js';

const cache = 'uu.theme.v1';
function cached() {
  try { return parseTheme(JSON.parse(localStorage.getItem(cache))); }
  catch { return defaults; }
}
export function rememberTheme(config) {
  try { localStorage.setItem(cache, JSON.stringify(config)); } catch { /* Storage can be disabled. */ }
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
    if (!import.meta.env.PROD) return () => window.removeEventListener('storage', sync);
    const timeout = setTimeout(() => controller.abort(), 6000);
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
