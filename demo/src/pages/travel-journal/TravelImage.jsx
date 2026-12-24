import { useCallback, useEffect, useRef, useState } from 'react';
import { bindImage, RemoteMedia } from './remoteMedia.js';

import { watchPoster, posterKey } from './recoverPoster.js';

export function TravelImage({ src, onSourceError, ...props }) {
  const attach = useCallback(element => bindImage(element, src, onSourceError), [src, onSourceError]);
  return src instanceof RemoteMedia
    ? <img {...props} ref={attach} referrerPolicy="no-referrer" />
    : <img {...props} src={src} />;
}

// Keep the native image dimensions and accessible description while loading.
export function FramedImage({ src: original, photo, ...props }) {
  const frame = useRef(null);
  const key = posterKey(photo);
  const [replacement, setReplacement] = useState(null);
  useEffect(() => key ? watchPoster(frame.current, key, photo.blob, url => setReplacement({ key, url })) : undefined, [key, photo?.blob]);
  const src = key && replacement?.key === key ? replacement.url : original;
  const [result, setResult] = useState(null);
  const failed = useCallback(() => setResult({ src, ok: false }), [src]);
  const awaitingFrame = key && replacement?.key !== key;
  const state = awaitingFrame ? 'waiting-frame' : result?.src === src ? (result.ok ? 'ready' : 'error') : 'loading';
  return <span ref={frame} className="travel-image-frame" data-state={state}>
    {awaitingFrame ? <img alt="" aria-hidden="true" /> : <TravelImage {...props} src={src} onLoad={() => setResult({ src, ok: true })} onError={failed} onSourceError={failed} />}
    {state !== 'ready' && state !== 'waiting-frame' && <i className="travel-image-indicator" role="img" aria-label={state === 'loading' ? '正在加载影像' : '影像暂时无法加载'}>{state === 'error' ? '◇' : ''}</i>}
  </span>;
}
