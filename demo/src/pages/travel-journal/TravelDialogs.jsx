import { TravelImage } from './TravelImage.jsx';
import { RemoteMedia } from './remoteMedia.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, PencilSimpleLine, Plus, X } from '@phosphor-icons/react';
import { useModalDialog } from '../../shared/hooks/useModalDialog.js';
import { formatTravelDates } from './records.js';

export { RecordEditor } from './RecordEditor.jsx';

function isBackdrop(event) {
  if (event.target !== event.currentTarget) return false;
  const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function TravelList({ records, onSelect, onClose, onAdd }) {
  const close = useRef(null), dialog = useModalDialog(close);
  const pressedOutside = useRef(false);
  return <dialog className="travel-dialog travel-list-dialog" ref={dialog}
    onKeyDown={event => { if (event.key === 'Escape') event.preventDefault(); }}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onPointerDown={event => { pressedOutside.current = isBackdrop(event); }}
    onPointerCancel={() => { pressedOutside.current = false; }}
    onClick={event => {
      if (pressedOutside.current && isBackdrop(event)) onClose();
      pressedOutside.current = false;
    }}>
    <header className="travel-dialog-header"><h2>我的旅程</h2><button ref={close} className="travel-icon-button" onClick={onClose} aria-label="关闭旅程列表"><X size={22} /></button></header>
    <div className="travel-list-rows">{records.map(record => <button className="travel-list-row" key={record.id} onClick={() => onSelect(record.id)}>
      {record.photos[0] ? <TravelImage src={record.photos[0].displaySrc} alt="" /> : <span className="travel-list-image"><MapPin size={28} /></span>}
      <span><small>{record.place} · {record.country}{record.isExample ? ' · 示例' : ''}</small><strong>{record.title}</strong><time>{formatTravelDates(record)}</time></span><ArrowRight size={20} />
    </button>)}</div>
    <footer className="travel-dialog-footer"><button className="travel-primary" onClick={onAdd}><Plus size={18} /> 记录下一站</button></footer>
  </dialog>;
}

function ClipPlayer({ photo }) {
  const player = useRef(null);
  useEffect(() => {
    const video = player.current;
    let active = true;
    let posterUrl;
    const url = photo.blob instanceof Blob ? URL.createObjectURL(photo.blob) : null;
    if (url) video.src = url;
    else photo.blob.url().then(src => { if (active) video.src = src; })
      .catch(() => { if (active) video.setAttribute('aria-label', '视频加载失败'); });
    if (photo.displaySrc instanceof RemoteMedia) {
      photo.displaySrc.image().then(blob => {
        if (active) {
          posterUrl = URL.createObjectURL(blob);
          video.poster = posterUrl;
        }
      }).catch(() => {});
    }
    const pause = () => { if (document.hidden) video.pause(); };
    document.addEventListener('visibilitychange', pause);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      video.pause();
      video.removeAttribute('src');
      video.load();
      active = false;
      if (url) URL.revokeObjectURL(url);
      if (posterUrl) {
        video.removeAttribute('poster');
        URL.revokeObjectURL(posterUrl);
      }
    };
  }, [photo.blob, photo.displaySrc]);
  return <video ref={player} controls playsInline preload="metadata" poster={typeof photo.displaySrc === 'string' ? photo.displaySrc : undefined} aria-label={photo.caption || '旅行视频'} />;
}

export function PhotoViewer({ photos, initialIndex = 0, label = '旅行回忆', onClose }) {
  const [index, setIndex] = useState(initialIndex);
  const close = useRef(null), dialog = useModalDialog(close);
  const photo = photos[index];
  const step = amount => setIndex(value => (value + amount + photos.length) % photos.length);
  return <dialog className="travel-photo-viewer" ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }} onKeyDown={event => { if (event.target.tagName === 'VIDEO') return; if (event.key === 'ArrowRight') { event.preventDefault(); step(1); } if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); } }}>
    <header><span>{photo.context || label} <small>{index + 1} / {photos.length}</small></span><button ref={close} className="travel-icon-button" aria-label="关闭影像" onClick={onClose}><X size={24} /></button></header>
    <div className="travel-photo-viewer-stage"><button className="travel-gallery-arrow" aria-label="上一个影像" onClick={() => step(-1)} disabled={photos.length < 2}><ArrowLeft size={24} /></button>{photo.poster ? <ClipPlayer photo={photo} /> : <TravelImage src={photo.displaySrc} alt={photo.caption || '旅行照片'} />}<button className="travel-gallery-arrow" aria-label="下一个影像" onClick={() => step(1)} disabled={photos.length < 2}><ArrowRight size={24} /></button></div>
    {photo.caption && <p><PencilSimpleLine size={18} />{photo.caption}</p>}
  </dialog>;
}
