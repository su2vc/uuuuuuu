import { createContext, useContext, useEffect, useState } from 'react';
import { beijing, defaults, resolveTheme, themes } from './rules.js';
import { palettes, swatches } from './palettes.js';
import './theme.css';

const ThemeContext = createContext({ id: 'default', palette: palettes.default });
export const useTheme = () => useContext(ThemeContext);

export function useToday(config) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!config.auto) return;
    let timer;
    function refresh() {
      const time = Date.now();
      setNow(time);
      clearTimeout(timer);
      timer = setTimeout(refresh, 86400000 - beijing(time).getTime() % 86400000 + 20);
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [config.auto]);
  return resolveTheme(config, now);
}

export function Theme({ config = defaults, override, children }) {
  const today = useToday(config);
  const id = override || today;
  const greeting = config.greetings[id] || themes[id].greeting;
  return <ThemeContext.Provider value={{ id, palette: palettes[id], greeting, schedule: config.schedule }}>
    <div className="fest-scope" data-season={id} style={swatches(id)}>{children}</div>
  </ThemeContext.Provider>;
}
