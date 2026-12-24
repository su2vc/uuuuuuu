import { useEffect, useRef } from 'react';
import { Plus } from '@phosphor-icons/react';
import { diaryWeekday, formatDiaryDate } from './diary.js';

export function DiaryTabs({ days, activeId, onSelect, prefix, onAdd, disabled = false }) {
  const buttons = useRef([]);
  const strip = useRef(null);
  useEffect(() => {
    const list = strip.current;
    const wheel = event => {
      // Leave pinch zoom, Shift+wheel and horizontal trackpad gestures native.
      if (!event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1;
      const max = list.scrollWidth - list.clientWidth;
      const next = Math.max(0, Math.min(max, list.scrollLeft + event.deltaY * unit));
      if (Math.abs(next - list.scrollLeft) < 0.5) return;
      event.preventDefault();
      list.scrollLeft = next;
    };
    list.addEventListener('wheel', wheel, { passive: false });
    return () => list.removeEventListener('wheel', wheel);
  }, []);
  const dayOrder = JSON.stringify(days.map(day => day.id));
  useEffect(() => {
    const button = buttons.current[days.findIndex(day => day.id === activeId)];
    const list = button?.parentElement;
    if (!list) return;
    const left = button.offsetLeft;
    const right = left + button.offsetWidth;
    if (left >= list.scrollLeft && right <= list.scrollLeft + list.clientWidth) return;
    list.scrollTo({ left: Math.max(0, right - list.clientWidth + 8), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [activeId, dayOrder]);
  const move = (event, index) => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % days.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + days.length) % days.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = days.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    onSelect(days[next].id);
  };
  return <div className="travel-diary-navigation">
    <div ref={strip} className="travel-diary-tabs" role="tablist" aria-label="旅行日期">{days.map((day, index) => <button
      key={day.id} ref={element => { buttons.current[index] = element; }} type="button" role="tab"
      id={`${prefix}-tab-${encodeURIComponent(day.id)}`} aria-controls={`${prefix}-panel-${encodeURIComponent(day.id)}`} aria-selected={day.id === activeId} aria-label={`${formatDiaryDate(day.date)}，${day.entries.length}条记录`}
      tabIndex={day.id === activeId ? 0 : -1} disabled={disabled}
      className={day.id === activeId ? 'is-active' : ''} onClick={() => onSelect(day.id)} onKeyDown={event => move(event, index)}
    ><span>{formatDiaryDate(day.date, true)}</span><small>{diaryWeekday(day.date)}<i aria-hidden="true">{day.entries.length ? '●' : '○'}</i></small></button>)}</div>
    {onAdd && <button type="button" className="travel-diary-add-day" onClick={onAdd} disabled={disabled}><Plus size={17} /><span>添加一天</span></button>}
  </div>;
}
