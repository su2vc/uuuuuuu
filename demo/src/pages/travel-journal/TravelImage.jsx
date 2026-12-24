import { useCallback, useState } from 'react';
import { bindImage, RemoteMedia } from './remoteMedia.js';

export function TravelImage({ src, onSourceError, ...props }) {
  const attach = useCallback(element => bindImage(element, src, onSourceError), [src, onSourceError]);
  return src instanceof RemoteMedia
    ? <img {...props} ref={attach} referrerPolicy="no-referrer" />
    : <img {...props} src={src} />;
}

// Keep the native image dimensions and accessible description while loading.
export function FramedImage({ src, ...props }) {
  const [result, setResult] = useState(null);
  const failed = useCallback(() => setResult({ src, ok: false }), [src]);
  const state = result?.src === src ? (result.ok ? 'ready' : 'error') : 'loading';
  return <span className="travel-image-frame" data-state={state}>
    <TravelImage {...props} src={src} onLoad={() => setResult({ src, ok: true })} onError={failed} onSourceError={failed} />
    {state !== 'ready' && <i className="travel-image-indicator" role="img" aria-label={state === 'loading' ? '正在加载影像' : '影像暂时无法加载'}>{state === 'error' ? '◇' : ''}</i>}
  </span>;
}
