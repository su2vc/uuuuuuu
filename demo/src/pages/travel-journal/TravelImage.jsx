import { useCallback, useEffect, useRef, useState } from 'react';
import { bindImage, RemoteMedia } from './remoteMedia.js';

import { needsNativePreview, openingFrameURL } from './nativePreview.js';

export function TravelImage({ src, onSourceError, ...props }) {
  const attach = useCallback(element => bindImage(element, src, onSourceError), [src, onSourceError]);
  return src instanceof RemoteMedia
    ? <img {...props} ref={attach} referrerPolicy="no-referrer" />
    : <img {...props} src={src} />;
}

// Let the native media pipeline paint the decoded frame directly: no canvas,
// cross-origin pixel reads, autoplay, or dependency on a seeked callback.
function OpeningFrame({ source, label }) {
  const ref = useRef(null);
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    const video = ref.current;
    let active = true, local;
    setStatus('loading');
    async function load() {
      try {
        const url = source instanceof Blob ? (local = URL.createObjectURL(source)) : await source.url();
        if (active) video.src = openingFrameURL(url);
      } catch { if (active) setStatus('error'); }
    }
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
    }) : null;
    if (observer) observer.observe(video); else void load();
    return () => { active = false; observer?.disconnect(); video.removeAttribute('src'); video.load(); if (local) URL.revokeObjectURL(local); };
  }, [source]);
  return <span className="travel-image-frame" data-state={status}>
    <video ref={ref} muted playsInline preload="auto" aria-label={label || '视频预览'}
      onLoadedData={() => setStatus('ready')} onError={() => setStatus('error')} />
    {status !== 'ready' && <i className="travel-image-indicator" role="img" aria-label={status === 'error' ? '视频预览不可用' : '正在加载视频画面'}>{status === 'error' ? '◇' : ''}</i>}
  </span>;
}

export function FramedImage({ src, photo, ...props }) {
  const [result, setResult] = useState(null);
  const failed = useCallback(() => setResult({ src, ok: false }), [src]);
  if (needsNativePreview(photo)) return <OpeningFrame source={photo.blob} label={props.alt} />;
  const state = result?.src === src ? (result.ok ? 'ready' : 'error') : 'loading';
  return <span className="travel-image-frame" data-state={state}>
    <TravelImage {...props} src={src} onLoad={() => setResult({ src, ok: true })} onError={failed} onSourceError={failed} />
    {state !== 'ready' && <i className="travel-image-indicator" role="img" aria-label={state === 'loading' ? '正在加载影像' : '影像暂时无法加载'}>{state === 'error' ? '◇' : ''}</i>}
  </span>;
}
