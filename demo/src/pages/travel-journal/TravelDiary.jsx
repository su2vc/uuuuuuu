import { FramedImage } from './TravelImage.jsx';
import { clipTime } from './photos.js';
import { useId } from 'react';
import { Clock, PencilSimpleLine, Plus, Notebook } from '@phosphor-icons/react';
import { DiaryTabs } from './DiaryTabs.jsx';
import { formatDiaryDate, getDiaryDays, sortDiaryDays, sortDiaryEntries } from './diary.js';

export function TravelDiary({ record, activeDayId, onSelectDay, onEdit, onViewPhotos, disabled }) {
  const prefix = useId();
  const days = sortDiaryDays(getDiaryDays(record));
  const day = days.find(item => item.id === activeDayId) || days[0];
  const frames = day?.entries.flatMap(entry => entry.photos.map(photo => ({
    ...photo, context: [record.place, formatDiaryDate(day.date), entry.time].filter(Boolean).join(' · '),
    time: entry.time,
  }))) || [];
  const cover = frames[0];
  return <section className="travel-diary" aria-label={`${record.place}的旅行日记`}>
    <header className="travel-diary-title"><h2>{record.title}</h2></header>
    <DiaryTabs prefix={prefix} days={days} activeId={day?.id} onSelect={onSelectDay} disabled={disabled} onAdd={() => onEdit(day?.id, 'new-day')} />
    {day ? <div className="travel-diary-day" key={day.id} id={`${prefix}-panel-${encodeURIComponent(day.id)}`} role="tabpanel" aria-labelledby={`${prefix}-tab-${encodeURIComponent(day.id)}`} tabIndex={0}>
      <div className="travel-diary-date"><time dateTime={day.date || undefined}>{formatDiaryDate(day.date)}</time><span>{day.entries.length} 段记忆{frames.length > 0 && ` · 照片/视频 ${frames.length}`}</span></div>
      {cover && <button className="travel-day-print" type="button" onClick={() => onViewPhotos(frames, 0)} aria-label={`翻看当天的照片和视频，共 ${frames.length} 个`}>
        <FramedImage photo={cover} src={cover.displaySrc} alt={cover.caption || '当日影像'} decoding="async" />
        {cover.poster && <span className="travel-clip-mark">▶ {clipTime(cover.duration)}</span>}
        <span className="travel-print-caption">{cover.time && <time>{cover.time}</time>}{cover.caption && <span>{cover.caption}</span>}<small>1 / {frames.length}</small></span>
      </button>}
      {day.entries.length ? <ol className="travel-diary-timeline">{sortDiaryEntries(day.entries).map((entry, index) => {
        const offset = entry.photos[0]?.id === cover?.id && cover ? 1 : 0;
        const thumbnails = entry.photos.slice(offset);
        return <li key={entry.id} style={{ '--entry-delay': `${Math.min(index * 35, 210)}ms` }}>
        <div className="travel-diary-time">{entry.time ? <time dateTime={day.date ? `${day.date}T${entry.time}` : undefined}>{entry.time}</time> : <span>未填时间</span>}<i aria-hidden="true" /></div>
        <article className="travel-diary-moment">
          <button className="travel-diary-edit-entry" type="button" aria-label={`编辑${formatDiaryDate(day.date)}${entry.time || '这条'}记录`} disabled={disabled} onClick={() => onEdit(day.id, entry.id)}><PencilSimpleLine size={17} /></button>
          {entry.note && <div className="travel-diary-note">{entry.note.split('\n').map((line, lineIndex) => line ? <p key={lineIndex}>{line}</p> : <br key={lineIndex} />)}</div>}
          {!!thumbnails.length && <div className={`travel-diary-photos${thumbnails.length === 1 ? ' is-single' : ''}`}>{thumbnails.slice(0, 4).map((photo, photoIndex) => <button type="button" key={photo.id} aria-label={`查看${entry.time || '这一刻'}的影像${photoIndex + offset + 1}`} onClick={() => onViewPhotos(entry.photos, photoIndex + offset, `${formatDiaryDate(day.date)} ${entry.time}`)}>
            <FramedImage photo={photo} src={photo.displaySrc} alt={photo.caption || '旅行照片'} loading="lazy" decoding="async" />
            {photo.poster && <i className="travel-clip-mark">▶ {clipTime(photo.duration)}</i>}
            {photoIndex === 3 && thumbnails.length > 4 && <span>+{thumbnails.length - 4}</span>}
          </button>)}</div>}
          {offset === 1 && <button type="button" className="travel-print-link" onClick={() => onViewPhotos(entry.photos, 0)}>{cover.poster ? '播放视频' : '看照片'} ↗</button>}
          {!entry.note && !entry.photos.length && <button className="travel-diary-unwritten" type="button" onClick={() => onEdit(day.id, entry.id)} disabled={disabled}><PencilSimpleLine size={18} /> 写下这一刻</button>}
        </article>
      </li>;
      })}</ol> : <div className="travel-diary-empty"><Notebook size={31} weight="duotone" /><p>这一天，还等着你慢慢写。</p></div>}
      <button type="button" className="travel-diary-add-moment" disabled={disabled} onClick={() => onEdit(day.id, 'new')}><Plus size={18} /> 记下一刻 <Clock size={16} /></button>
    </div> : <div className="travel-diary-empty"><Notebook size={32} weight="duotone" /><p>选一个日子，开始写这趟旅行。</p></div>}
  </section>;
}
