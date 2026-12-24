import { TravelImage } from './TravelImage.jsx';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Clock, ImageSquare, MapPin, Plus, Trash, X, ArrowCounterClockwise } from '@phosphor-icons/react';
import { useModalDialog } from '../../shared/hooks/useModalDialog.js';
import { createDiaryDay, createDiaryEntry, formatDiaryDate, nextDiaryDate, PHOTO_LIMIT, sortDiaryDays } from './diary.js';
import { DiaryTabs } from './DiaryTabs.jsx';
import { clipTime, preparePhoto } from './photos.js';
import { regionLevelLabel } from './regions.js';
import { usePhotoURLs } from './usePhotoURLs.js';

export function RecordEditor({ draft, initialDayId, initialEntryId, onChange, onSave, onClose, onPickPosition, busy, error, cloud, progress, conflict }) {
  const focus = useRef(null), fileInput = useRef(null), uploadTarget = useRef(null), notes = useRef(new Map());
  const mounted = useRef(false), processingTask = useRef(null);
  const dialog = useModalDialog(focus);
  const prefix = useId();
  const [activeId, setActiveId] = useState(initialDayId || draft.days[0]?.id);
  const [focusEntryId, setFocusEntryId] = useState(initialEntryId);
  const [processing, setProcessing] = useState(false), [localError, setLocalError] = useState('');
  const [uploading, setUploading] = useState(0);
  const [confirmDay, setConfirmDay] = useState(false), [removed, setRemoved] = useState(null);
  const rows = useMemo(() => [draft], [draft]);
  const hydrated = usePhotoURLs(rows)[0];
  const days = sortDiaryDays(draft.days);
  const day = days.find(item => item.id === activeId) || days[0];
  const locked = busy || processing;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; processingTask.current?.abort(); }; }, []);
  useEffect(() => { if (focusEntryId) notes.current.get(focusEntryId)?.focus(); }, [focusEntryId, day?.id]);

  const updateEntry = (dayId, entryId, patch) => onChange(previous => ({ ...previous, days: previous.days.map(item => item.id === dayId ? {
    ...item, entries: item.entries.map(entry => entry.id === entryId ? { ...entry, ...patch } : entry),
  } : item) }));
  const addDay = () => {
    const added = createDiaryDay(nextDiaryDate(days));
    onChange(previous => ({ ...previous, days: [...previous.days, added] }));
    setActiveId(added.id);
    setFocusEntryId(added.entries[0].id);
    setConfirmDay(false);
    setLocalError('');
  };
  const selectDay = id => { setActiveId(id); setFocusEntryId(''); setConfirmDay(false); setLocalError(''); };
  const changeDate = value => {
    if (days.some(item => item.id !== day.id && item.date === value)) { setLocalError('这天已经记过啦，选那一天就好。'); return; }
    setLocalError('');
    onChange(previous => ({ ...previous, days: previous.days.map(item => item.id === day.id ? { ...item, date: value } : item) }));
  };
  const addEntry = () => {
    const entry = createDiaryEntry(day.date);
    onChange(previous => ({ ...previous, days: previous.days.map(item => item.id === day.id ? { ...item, entries: [...item.entries, entry] } : item) }));
    setFocusEntryId(entry.id);
  };
  const deleteEntry = entry => {
    setRemoved({ kind: 'entry', dayId: day.id, entry, index: day.entries.findIndex(item => item.id === entry.id) });
    onChange(previous => ({ ...previous, days: previous.days.map(item => item.id === day.id ? { ...item, entries: item.entries.filter(value => value.id !== entry.id) } : item) }));
  };
  const deleteDay = () => {
    setRemoved({ kind: 'day', day });
    onChange(previous => ({ ...previous, days: previous.days.filter(item => item.id !== day.id) }));
    setActiveId(days.find(item => item.id !== day.id)?.id);
    setConfirmDay(false);
  };
  const undo = () => {
    if (removed.kind === 'day') {
      const existing = days.find(item => item.date === removed.day.date);
      onChange(previous => ({ ...previous, days: existing
        ? previous.days.map(item => item.id === existing.id ? { ...item, entries: [...item.entries, ...removed.day.entries] } : item)
        : [...previous.days, removed.day] }));
      setActiveId(existing?.id || removed.day.id);
    } else {
      onChange(previous => ({ ...previous, days: previous.days.map(item => {
        if (item.id !== removed.dayId) return item;
        const entries = [...item.entries];
        entries.splice(removed.index, 0, removed.entry);
        return { ...item, entries };
      }) }));
      setActiveId(removed.dayId);
    }
    setRemoved(null);
  };
  const choosePhotos = entryId => { uploadTarget.current = { dayId: day.id, entryId }; fileInput.current?.click(); };
  const addPhotos = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const target = uploadTarget.current;
    const entry = draft.days.find(item => item.id === target?.dayId)?.entries.find(item => item.id === target.entryId);
    if (!entry || !files.length) return;
    setLocalError('');
    if (files.length + entry.photos.length > PHOTO_LIMIT) { setLocalError(`每条日记最多放 ${PHOTO_LIMIT} 张照片或视频。`); return; }
    processingTask.current = new AbortController();
    setProcessing(true);
    try {
      const photos = [];
      for (const file of files) {
        photos.push(await preparePhoto(file, processingTask.current.signal));
        if (!mounted.current) return;
      }
      updateEntry(target.dayId, target.entryId, { photos: [...entry.photos, ...photos] });
      if (cloud) {
        setUploading(count => count + 1);
        void cloud.stageMedia(photos).catch(() => {
          // The draft keeps the local files. Saving retries only unfinished uploads.
        }).finally(() => {
          if (mounted.current) setUploading(count => count - 1);
        });
      }
    } catch (reason) { if (mounted.current) setLocalError(reason.message || '照片或视频没能添加，再试试吧。'); }
    finally { if (mounted.current) setProcessing(false); }
  };

  return <dialog className="travel-dialog travel-editor travel-diary-editor" ref={dialog} onCancel={event => { event.preventDefault(); if (!locked) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); if (!locked && !conflict) onSave(day?.id || ''); }}>
      <header className="travel-dialog-header"><h2>{draft.updatedAt ? '编辑日记' : '记录旅行'}</h2><button type="button" className="travel-icon-button" onClick={onClose} disabled={locked} aria-label="关闭编辑"><X size={22} /></button></header>
      <div className="travel-editor-body">
        <div className="travel-location-confirmed"><MapPin size={20} weight="duotone" /><span>{draft.place}<small>{draft.country} · {regionLevelLabel(draft.region)}</small></span><button type="button" onClick={() => onPickPosition(day?.id || '')} disabled={locked}>换个地点</button></div>
        <label>旅行的名字<input ref={focus} required maxLength={120} value={draft.title} disabled={locked} onChange={event => onChange(previous => ({ ...previous, title: event.target.value }))} placeholder="例如：在曼谷，慢慢过几天" /></label>
        <DiaryTabs prefix={prefix} days={days} activeId={day?.id} onSelect={selectDay} onAdd={addDay} disabled={locked} />
        {day ? <section className="travel-editor-day" id={`${prefix}-panel-${encodeURIComponent(day.id)}`} role="tabpanel" aria-labelledby={`${prefix}-tab-${encodeURIComponent(day.id)}`}>
          <div className="travel-editor-day-heading"><label>日期<input type="date" aria-label="当前日记日期" value={day.date} disabled={locked} onChange={event => changeDate(event.target.value)} /></label><button type="button" className="travel-diary-delete-day" disabled={locked} onClick={() => setConfirmDay(true)}><Trash size={16} /> 删除这一天</button></div>
          {confirmDay && <div className="travel-diary-delete-confirm" role="alert"><span>删除{formatDiaryDate(day.date, true)}的 {day.entries.length} 条记录？</span><button type="button" onClick={() => setConfirmDay(false)}>取消</button><button type="button" disabled={locked} onClick={deleteDay}>删除</button></div>}
          <div className="travel-editor-moments">{day.entries.map((entry, index) => {
            const photos = hydrated?.days.find(item => item.id === day.id)?.entries.find(item => item.id === entry.id)?.photos || [];
            const previews = new Map(photos.map(photo => [photo.id, photo.displaySrc]));
            return <fieldset className="travel-moment-editor" disabled={locked} key={entry.id}>
              <legend>第 {index + 1} 段记忆</legend>
              <div className="travel-moment-editor-heading"><label><Clock size={17} /><span>时间</span><input type="time" aria-label={`第${index + 1}条记录的时间`} value={entry.time} onChange={event => updateEntry(day.id, entry.id, { time: event.target.value })} /></label><button type="button" className="travel-icon-button" aria-label={`删除第${index + 1}条记录`} onClick={() => deleteEntry(entry)}><Trash size={17} /></button></div>
              <label className="travel-moment-description">这一刻<textarea ref={element => { if (element) notes.current.set(entry.id, element); else notes.current.delete(entry.id); }} rows={3} maxLength={20000} value={entry.note} onChange={event => updateEntry(day.id, entry.id, { note: event.target.value })} placeholder="走到哪里、看见什么，或者只是记住当时的心情……" /></label>
              <div className="travel-field-heading"><span>照片与视频 <small>{entry.photos.length} / {PHOTO_LIMIT}</small></span><button type="button" className="travel-inline-button" onClick={() => choosePhotos(entry.id)} disabled={entry.photos.length >= PHOTO_LIMIT}><Plus size={17} /> 添加照片或视频</button></div>
              <small className="travel-file-help">照片每张最多 25 MB · MP4 每段最多 100 MB</small>
              {entry.photos.length ? <div className="travel-editor-photos">{entry.photos.map(photo => <div className="travel-editor-photo" key={photo.id}>
                {previews.get(photo.id) ? <TravelImage src={previews.get(photo.id)} alt={photo.caption || '旅行照片'} loading="lazy" decoding="async" /> : <span className="travel-editor-photo-pending"><ImageSquare size={24} /></span>}
                {photo.poster && <span className="travel-clip-mark">▶ {clipTime(photo.duration)}</span>}
                <button type="button" aria-label={`移除${photo.caption || '影像'}`} onClick={() => updateEntry(day.id, entry.id, { photos: entry.photos.filter(item => item.id !== photo.id) })}><Trash size={15} /></button>
                <input aria-label="影像说明" value={photo.caption} maxLength={300} placeholder="写一句说明" onChange={event => updateEntry(day.id, entry.id, { photos: entry.photos.map(item => item.id === photo.id ? { ...item, caption: event.target.value } : item) })} />
              </div>)}</div> : <button type="button" className="travel-moment-add-photos" onClick={() => choosePhotos(entry.id)}><ImageSquare size={21} weight="duotone" /> 选照片或视频</button>}
            </fieldset>;
          })}</div>
          <button type="button" className="travel-diary-add-moment" disabled={locked} onClick={addEntry}><Plus size={18} /> 记下一刻</button>
        </section> : <button type="button" className="travel-diary-first-day" disabled={locked} onClick={addDay}><Plus size={22} /> 添加第一天的日记</button>}
        <input type="file" ref={fileInput} multiple accept="image/jpeg,image/png,image/webp,image/avif,video/mp4" onChange={addPhotos} hidden />
        {removed && <div className="travel-diary-undo" role="status"><span>已移除{removed.kind === 'day' ? '这一天' : '这条记录'}</span><button type="button" disabled={locked} onClick={undo}><ArrowCounterClockwise size={16} /> 撤销</button></div>}
        {localError && <p className="travel-form-error" role="alert">{localError}</p>}
      </div>
      {error && <div className="travel-form-error travel-cloud-conflict" role="alert">{error}</div>}
      <footer className="travel-editor-footer"><span role="status">{progress || (uploading ? '正在上传附件…' : cloud ? '' : '临时预览，退出后清空')}</span>
        {conflict ? <button type="button" className="travel-primary" disabled={locked} onClick={() => onSave(day?.id || '', true)}>另存一份</button>
          : <button type="submit" className="travel-primary" disabled={locked}><Check size={20} weight="bold" />{processing ? '正在添加…' : busy ? '正在保存…' : cloud ? '保存' : '保存到预览'}</button>}</footer>
    </form>
  </dialog>;
}
