import { asset } from '../../../shared/assets.js';
import s from './editor.module.css';

export function Details({ section, value, update }) {
  const field = (label, key, max = 100, rows = 0) => {
    const props = { value: value[key] ?? '', maxLength: max, onChange: e => update({ [key]: e.target.value }) };
    return <label>{label}{rows ? <textarea rows={rows} {...props}/> : <input {...props}/>}</label>;
  };
  if (section === 'settings') return <>
    {field('生日开屏祝福 · 10 月 20 日', 'birthdayTitle', 20)}
    {field('长按头像后的留言', 'avatarMessage', 5000, 7)}
  </>;
  if (section === 'info') return <>
    {field('游戏名', 'title')}
    {field('英文名', 'englishTitle')}
    <div className={s.pair}>
      {field('平台', 'platform', 60)}
      <label>时长（小时）<input type="number" min="0" step="any" value={value.hours ?? ''}
        onChange={e => update({ hours: e.target.value === '' ? null : e.target.valueAsNumber })}/></label>
      {['start', 'end'].map((key, i) => <label key={key}>{i ? '结束日期' : '开始日期'}
        <input type="date" value={value.playPeriod?.[key] ?? ''} onChange={e => {
          const period = { start: '', end: '', ...value.playPeriod, [key]: e.target.value };
          update({ playPeriod: period.start || period.end ? period : null });
        }}/></label>)}
    </div>
  </>;
  if (section === 'notes') return <>
    {field('标题', 'title', 150)}
    {field('摘要', 'excerpt', 3000, 2)}
    {field('展开后的正文 · 每行一段', 'body', 30000, 7)}
  </>;
  if (section === 'photos') return <>
    <img className={s.print} src={asset(value.src)} alt={value.caption || '相片预览'}/>
    {field('相片说明（可选）', 'caption', 200)}
    {field('背面留言 · 留空时不翻转', 'note', 3000, 3)}
  </>;
  return <>
    <video key={value.src} controls playsInline preload="metadata" src={value.src} aria-label={value.title}/>
    {field('标题', 'title', 150)}
    {field('描述', 'description', 3000, 3)}
  </>;
}
