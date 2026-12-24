import { useCallback } from 'react';
import { bindImage, RemoteMedia } from './remoteMedia.js';

export function TravelImage({ src, onSourceError, ...props }) {
  const attach = useCallback(element => bindImage(element, src, onSourceError), [src, onSourceError]);
  return src instanceof RemoteMedia
    ? <img {...props} ref={attach} referrerPolicy="no-referrer" />
    : <img {...props} src={src} />;
}
