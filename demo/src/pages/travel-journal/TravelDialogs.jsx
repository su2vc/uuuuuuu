import { posterKey, captureOnPlayback, cachedPoster } from './recoverPoster.js';
import { TravelImage } from './TravelImage.jsx';
import { RemoteMedia } from './remoteMedia.js';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = player.current;
    let active = true;
    const key = posterKey(photo);
    if (key) video.crossOrigin = 'anonymous';
    const cached = key && cachedPoster(key);
    const releaseCapture = key && !cached ? captureOnPlayback(video, key) : null;
    if (cached) video.poster = cached;
    let posterUrl;
    const url = photo.blob instanceof Blob ? URL.createObjectURL(photo.blob) : null;
    if (url) video.src = url;
    else photo.blob.url().then(src => { if (active) video.src = src; })
      .catch(() => { if (active) setFailed('无法获取视频，请检查网络后重新打开。'); });
    if (!cached && photo.displaySrc instanceof RemoteMedia) {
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
      releaseCapture?.();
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
  }, [photo.blob, photo.displaySrc, photo.pendingPoster, photo.id, photo.poster]);
  return <>
    <video ref={player} controls playsInline preload="metadata" hidden={Boolean(failed)}
      poster={typeof photo.displaySrc === 'string' ? photo.displaySrc : undefined}
      aria-label={photo.caption || '旅行视频'} onError={event => {
        const video = event.currentTarget;
        if (video.hasAttribute('crossorigin') && video.src) {
          // Playback is more important than canvas access if CORS is unavailable.
          video.removeAttribute('crossorigin'); video.load(); return;
        }
        setFailed([3, 4].includes(video.error?.code)
        ? '当前浏览器无法解码或不支持此视频格式，请尝试导出为 H.264 编码的 MP4。'
        : '视频读取失败，请检查网络后重新打开。'); }} />
    {failed && <span className="travel-gallery-status" role="status">{failed}</span>}
  </>;
}

function GalleryImage({ photo, index, current, pending, onStatus }) {
  const fail = useCallback(() => onStatus(index, false), [index, onStatus]);
  return <TravelImage src={photo.displaySrc} alt={photo.caption || '旅行照片'}
    className={pending ? 'is-pending' : current ? 'is-current' : undefined}
    aria-hidden={!current || pending} onLoad={() => onStatus(index, true)} onError={fail} onSourceError={fail} />;
}

export function PhotoViewer({ photos, initialIndex = 0, label = '旅行回忆', onClose }) {
  const [{ index, shown, failed }, setSlide] = useState({ index: initialIndex, shown: null, failed: false });
  const close = useRef(null), dialog = useModalDialog(close);
  const titleId = useId();
  const photo = photos[index];
  const pending = !photo.poster && index !== shown && !failed;
  const step = amount => {
    if (photos.length < 2) return;
    setSlide(previous => {
      const next = (previous.index + amount + photos.length) % photos.length;
      return { index: next, shown: photos[next].poster ? null : previous.shown, failed: false };
    });
  };
  const onStatus = useCallback((loadedIndex, loaded) => setSlide(previous => previous.index === loadedIndex
    ? { ...previous, shown: loaded ? loadedIndex : null, failed: !loaded }
    : previous), []);
  // Keep at most one decoded still while the requested photo loads; never keep a video playing offscreen.
  const photosInFrame = photo.poster ? [] : pending && shown !== null ? [shown, index] : [index];
  return <dialog className="travel-photo-viewer" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.target.tagName === 'VIDEO') return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        step(event.key === 'ArrowRight' ? 1 : -1);
      }
    }}>
    <header><h2 id={titleId}>{photo.context || label}</h2><small aria-live="polite">{index + 1} / {photos.length}</small><button ref={close} className="travel-icon-button" aria-label="关闭影像" onClick={onClose}><X size={24} /></button></header>
    <div className="travel-photo-viewer-stage">
      <button className="travel-gallery-arrow" aria-label="上一个影像" onClick={() => step(-1)} disabled={photos.length < 2}><ArrowLeft size={24} /></button>
      <div className="travel-gallery-frame">
        {photo.poster ? <ClipPlayer key={index} photo={photo} /> : photosInFrame.map(frameIndex =>
          <GalleryImage key={frameIndex} photo={photos[frameIndex]} index={frameIndex} current={frameIndex === index}
            pending={frameIndex === index && (pending || failed)} onStatus={onStatus} />)}
        {pending && <span className="travel-gallery-status is-loading" role="status">照片加载中…</span>}
        {failed && <span className="travel-gallery-status" role="status">照片暂时打不开</span>}
      </div>
      <button className="travel-gallery-arrow" aria-label="下一个影像" onClick={() => step(1)} disabled={photos.length < 2}><ArrowRight size={24} /></button>
    </div>
    <footer className="travel-gallery-caption" key={index} tabIndex={photo.caption ? 0 : undefined}>
      {photo.caption && <p><PencilSimpleLine aria-hidden="true" size={18} /><span>{photo.caption}</span></p>}
    </footer>
  </dialog>;
}
