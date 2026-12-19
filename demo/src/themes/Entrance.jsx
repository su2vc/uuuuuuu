import { useEffect, useState } from 'react';
import { EntryGate } from '../entry/EntryGate.jsx';
import { Theme } from './Theme.jsx';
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
    if (!import.meta.env.PROD) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    readTheme(controller.signal).then(next => {
      if (!controller.signal.aborted) { rememberTheme(next); setConfig(next); }
    }).catch(() => {}).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [enabled]);
  return config;
}

export function Entrance({ config, onUnlock }) {
  return <Theme config={config}><EntryGate onUnlock={onUnlock}/></Theme>;
}
