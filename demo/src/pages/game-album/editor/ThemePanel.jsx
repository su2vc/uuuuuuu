import { useEffect, useState } from 'react';
import { Check, Eye, Play, CalendarDots } from '@phosphor-icons/react';
import { defaults, parseTheme, themes } from '../../../themes/rules.js';
import { useToday } from '../../../themes/Theme.jsx';
import { rememberTheme } from '../../../themes/Entrance.jsx';
import { readTheme } from '../../../themes/store.js';
import { swatches } from '../../../themes/palettes.js';
import { Gift, Ornament } from '../../../themes/Illustrations.jsx';
import { videoApi, videoRequest } from '../videoCatalog.js';
import s from './editor.module.css';

export function useThemeEditor(password) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!videoApi) { setDraft(defaults); setSaved({ ...defaults, version: 0 }); return; }
    const controller = new AbortController();
    setDraft(null);
    setSaved(null);
    setError('');
    videoRequest(password, { action: 'getTheme' }, controller.signal).then(data => {
      if (!controller.signal.aborted) { setDraft(parseTheme(data)); setSaved(data); }
    }).catch(async () => {
      // Older FC versions can still display previews. Never pretend that a local change was published.
      if (controller.signal.aborted) return;
      const visible = await readTheme(controller.signal).catch(() => defaults);
      if (controller.signal.aborted) return;
      setDraft(visible);
      setSaved(visible);
      setError('暂时无法连接主题管理服务，仅可预览');
    });
    return () => controller.abort();
  }, [password, attempt]);
  const dirty = Boolean(saved && JSON.stringify(parseTheme(saved)) !== JSON.stringify(draft));
  async function save(signal) {
    const config = parseTheme(draft);
    const next = await videoRequest(password, { action: 'saveTheme', version: saved.version, config }, signal);
    if (JSON.stringify(parseTheme(next)) !== JSON.stringify(config)) throw new Error('主题已变更，请刷新后核对');
    setSaved(next);
    setDraft(config);
    rememberTheme(config);
  }
  return { saved, draft, setDraft, dirty, save, error, retry: () => setAttempt(n => n+1) };
}

export function ThemePanel({ editor, update, preview, locked }) {
  const { draft, saved, error, retry } = editor;
  const current = useToday(draft || defaults);
  const published = useToday(saved || defaults);
  if (!draft) return <div className={s.empty} role="status">{error || '读取主题中…'}{error && <button onClick={retry}>重试</button>}</div>;
  return <fieldset disabled={locked} className={s.themes}>
    {error && <p role="alert">{error} <button onClick={retry}>重试</button></p>}
    <div className={s.themeHeader}>
      <strong>当前主题 · {themes[published].name}</strong>
      <button role="switch" aria-checked={draft.auto} onClick={()=>update({auto:!draft.auto})}>
        自动跟随节日<span/>
      </button>
    </div>
    <div className={s.themeGrid}>
      {Object.entries(themes).map(([id, theme]) => <div key={id} data-season={id} className={s.themeCard}
        style={swatches(id)} data-active={current === id}>
        <button aria-pressed={current === id} aria-label={'固定使用' + theme.name}
          onClick={()=>update({manual:id, auto:false})}>
          <span className={s.swatch}>
            <Ornament id={id} side="left"/><Ornament id={id} side="right"/><Gift/>
          </span>
          <span className={s.themeName}>{theme.name}{current === id && <Check weight="bold" size={18}/>}</span>
        </button>
        <button className={s.look} aria-label={'预览' + theme.name} onClick={()=>preview(id)}><Eye size={17}/>预览</button>
      </div>)}
    </div>
    <div className={s.themeBottom}>
      <div className={s.paper}>
        <p className={s.label}><CalendarDots size={18}/>节日安排 · 北京时间</p>
        <dl>{['christmas','newYear','spring','default'].map(id=><div key={id} data-active={draft.auto && current===id}>
          <dt>{themes[id].period}</dt><dd>{themes[id].name}</dd>
        </div>)}</dl>
      </div>
      <div className={s.paper}>
        <p className={s.label}>长按 U 的节日祝福</p>
        {Object.entries(themes).filter(([,t])=>t.greeting).map(([id,t])=><div className={s.greeting} key={id}>
          <label htmlFor={'message-'+id}>{t.name}</label>
          <input id={'message-'+id} maxLength={36} placeholder={t.greeting} value={draft.greetings[id] ?? ''}
            onChange={e=>update({greetings:{...draft.greetings,[id]:e.target.value}})}/>
          {id!=='christmas' && <button aria-label={'预演'+t.name+'倒计时'} onClick={()=>preview(id,true)}><Play size={14}/>倒计时</button>}
        </div>)}
      </div>
    </div>
  </fieldset>;
}
