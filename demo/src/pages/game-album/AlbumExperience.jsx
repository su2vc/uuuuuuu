import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowClockwise } from '@phosphor-icons/react';
import { Album } from './Album.jsx';
import { initialAlbumContent, loadAlbumContent } from './albumResources.js';
import { KeepsakeSoundToggle, useKeepsakeAudio } from '../../shared/audio/KeepsakeSound.jsx';
import { pageHash, parsePageHash } from '../../shared/navigation.js';
const Opening = lazy(() => import('./Opening.jsx').then(module => ({ default: module.Opening })));
export default function AlbumExperience({
  birthday
}) {
  const [content, setContent] = useState(initialAlbumContent);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [initialGame] = useState(() => parsePageHash(window.location.hash).segments[0]);
  const [phase, setPhase] = useState(() => initialGame ? 'entered' : 'opening');
  const [replays, setReplays] = useState(0);
  const audio = useKeepsakeAudio();
  const entered = phase === 'entered';
  const hasContent = Boolean(content);
  const replay = () => {
    audio.stopEffects();
    history.replaceState(null, '', pageHash('game-album'));
    setReplays(value => value + 1);
    setPhase('opening');
  };
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    loadAlbumContent({
      signal: controller.signal,
      gameId: initialGame,
      onContent: value => { if (!controller.signal.aborted) setContent(value); }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason);
    });
    return () => controller.abort();
  }, [attempt, initialGame]);
  useEffect(() => {
    if (!entered || !hasContent) return;
    document.getElementById('current-game-title')?.focus({
      preventScroll: true
    });
  }, [entered, hasContent]);
  const loading = <div className="loading" role={error ? 'alert' : 'status'}>
    {error ? <div><p>内容加载失败</p><p>{error.message}</p><button onClick={() => setAttempt(value => value + 1)}>重试</button></div> : '…'}
  </div>;
  // Start the birthday timer only after the published greeting has loaded.
  if (birthday && !entered && !content) return <><KeepsakeSoundToggle/>{loading}</>;
  return <>
    <div className={`album-stage ${phase === 'opening' ? 'is-covered' : 'is-visible'}`} inert={!entered}>
      {content ? <Album key={replays} content={content} initialGame={replays === 0 ? initialGame : undefined} syncRoute={entered} /> : loading}
    </div>
    {!entered ? <Suspense fallback={<div className="loading" role="status">…</div>}><Opening birthdayTitle={content?.birthdayTitle} celebrate={birthday && replays === 0} onComplete={() => setPhase('entered')} onReveal={() => setPhase('revealed')} /></Suspense> : <button className="opening-replay" aria-label="回到箱子页" onClick={replay}><ArrowClockwise size={18} aria-hidden="true" /></button>}
    <KeepsakeSoundToggle/>
  </>;
}
