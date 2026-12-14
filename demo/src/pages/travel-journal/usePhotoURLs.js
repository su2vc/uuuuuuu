import { RemoteMedia } from './remoteMedia.js';
import { useEffect, useRef, useState } from 'react';
import { asset } from '../../shared/assets.js';
import { getDiaryDays } from './diary.js';

export function usePhotoURLs(records) {
  const [visible, setVisible] = useState([]);
  const cache = useRef(new Map());
  useEffect(() => {
    const used = new Set();
    const urlFor = blob => {
      if (blob instanceof RemoteMedia) return blob;
      used.add(blob);
      let url = cache.current.get(blob);
      if (!url) {
        url = URL.createObjectURL(blob);
        cache.current.set(blob, url);
      }
      return url;
    };
    const hydrate = photo => {
      if (photo.poster) return { ...photo, displaySrc: urlFor(photo.poster) };
      return { ...photo, displaySrc: photo.blob ? urlFor(photo.blob) : asset(photo.src) };
    };
    setVisible(records.map(record => {
      const days = getDiaryDays(record).map(day => ({
        ...day, entries: day.entries.map(entry => ({ ...entry, photos: entry.photos.map(hydrate) })),
      }));
      return { ...record, days, photos: days.flatMap(day => day.entries.flatMap(entry => entry.photos)) };
    }));
    for (const [blob, url] of cache.current) {
      if (!used.has(blob)) { URL.revokeObjectURL(url); cache.current.delete(blob); }
    }
  }, [records]);
  useEffect(() => () => {
    for (const url of cache.current.values()) URL.revokeObjectURL(url);
    cache.current.clear();
  }, []);
  return visible;
}
