import { useEffect, useState } from 'react';
import { Check, Eye, Play, CalendarDots } from '@phosphor-icons/react';
import { defaults, parseTheme, themes, holidays, daysPerMonth, springDates, lunarOverlap } from '../../../themes/rules.js';
import { useToday } from '../../../themes/Theme.jsx';
import { rememberTheme } from '../../../themes/usePublishedTheme.js';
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
  let invalid = '';
  if (dirty) {
    try { parseTheme(draft); } catch (e) { invalid = e.message; }
  }
  async function save(signal) {
    const config = parseTheme(draft);
    const next = await videoRequest(password, { action: 'saveTheme', version: saved.version, config }, signal);
    if (JSON.stringify(parseTheme(next)) !== JSON.stringify(config)) throw new Error('主题已变更，请刷新后核对');
    setSaved(next);
    setDraft(config);
    rememberTheme(config);
  }
  return { saved, draft, setDraft, dirty, save, error, invalid, retry: () => setAttempt(n => n+1) };
}

export function ThemePanel({ editor, update, preview, locked }) {
  const { draft, saved, error, retry, invalid } = editor;
  const current = useToday(draft || defaults);
  const published = useToday(saved || defaults);
  if (!draft) return <div className={s.empty} role="status">{error || '读取主题中…'}{error && <button onClick={retry}>重试</button>}</div>;
  return <fieldset disabled={locked} className={s.themes}>
    {error && <p role="alert">{error} <button onClick={retry}>重试</button></p>}
    <div className={s.themeHeader}>
      <strong>当前全站主题 · {themes[published].name}</strong>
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
      <Schedule schedule={draft.schedule} invalid={invalid} update={schedule => update({schedule})}/>
      <div className={s.paper}>
        <p className={s.label}>纪念册 · 长按 U 的祝福</p>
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

const lunarDays = ['除夕','初一','初二','初三','初四','初五','初六','初七','初八','初九','初十','十一','十二','十三','十四','十五'];
const two = n => String(n).padStart(2,'0');
function DateField({ label, value, lunar, change }) {
  if (lunar) return <select aria-label={label} value={value} onChange={e=>change(+e.target.value)}>
    {lunarDays.map((day,i)=><option key={day} value={i}>{day}</option>)}
  </select>;
  const [month, day] = value.split('-').map(Number);
  return <span className={s.monthDay}>
    <select aria-label={label+'月份'} value={month} onChange={e=>{
      const m = +e.target.value;
      change(two(m)+'-'+two(Math.min(day,daysPerMonth[m-1])));
    }}>
      {daysPerMonth.map((_,i)=><option key={i} value={i+1}>{i+1}月</option>)}
    </select>
    <select aria-label={label+'日期'} value={day} onChange={e=>change(two(month)+'-'+two(e.target.value))}>
      {Array.from({length:daysPerMonth[month-1]},(_,i)=><option key={i} value={i+1}>{i+1}日</option>)}
    </select>
  </span>;
}

function Schedule({ schedule, invalid, update }) {
  const spring = schedule.spring;
  const dates = spring.lunar ? springDates(spring.start <= spring.end ? spring : defaults.schedule.spring) : null;
  const other = lunarOverlap(schedule, dates);
  return <div className={s.paper}>
    <div className={s.scheduleHeading}>
      <p className={s.label}><CalendarDots size={18}/>每年 · 北京时间</p>
      <button onClick={()=>update(defaults.schedule)}>恢复默认时间</button>
    </div>
    {holidays.map(id=>{
      const rule = schedule[id], name = themes[id].name;
      const patch = fields => update({...schedule,[id]:{ ...rule, ...fields }});
      return <div key={id} className={s.dateRow}>
        <label><input type="checkbox" checked={rule.enabled} onChange={e=>patch({enabled:e.target.checked})}/>{name}</label>
        <fieldset disabled={!rule.enabled} aria-label={name+'时间范围'}>
          <DateField label={name+'开始'} value={rule.start} lunar={rule.lunar} change={start=>patch({start})}/>
          <span>至</span>
          <DateField label={name+'结束'} value={rule.end} lunar={rule.lunar} change={end=>patch({end})}/>
        </fieldset>
        {id==='spring' && <label className={s.lunar}>
          <input type="checkbox" checked={!!rule.lunar} onChange={e=>{
            const {start,end} = dates || {start:'02-01',end:'02-15'};
            update({...schedule,spring:e.target.checked ? {...defaults.schedule.spring,enabled:rule.enabled}
              : {enabled:rule.enabled,start,end}});
          }}/>跟随农历{dates && <small>{dates.year} 年 {dates.start.replace('-','.')} – {dates.end.replace('-','.')}</small>}
        </label>}
        {!rule.lunar && rule.start>rule.end && <small>跨年</small>}
      </div>;
    })}
    {invalid ? <p className={s.invalid} role="alert">{invalid}</p>
      : other && <p role="status">{dates.year} 年与{themes[other].name}重叠，重叠日优先使用春节主题。</p>}
  </div>;
}
