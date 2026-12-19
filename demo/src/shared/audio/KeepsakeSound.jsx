import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MusicNotes } from '@phosphor-icons/react';
import { watchVideoPlayback } from './videoPlayback.js';
import './music.css';
import { useTheme } from '../../themes/Theme.jsx';
import { createKeepsakeAudio } from './keepsakeAudio.js';
import { createBackgroundMusic } from './backgroundMusic.js';

const AudioContext = createContext(null);
export const useKeepsakeAudio = () => useContext(AudioContext);

export function KeepsakeAudioProvider({ children }) {
  const engine = useRef(null), music = useRef(null);
  const [musicEnabled, setMusicEnabled] = useState(true);
  // Initialize before the child ThemeMusic effect requests playback.
  useLayoutEffect(() => {
    const audio = createKeepsakeAudio();
    let playingVideo = false;
    const background = createBackgroundMusic({
      getContext: audio.getContext,
      canPlay: () => !document.hidden && !playingVideo,
      onBlocked: () => setMusicEnabled(false)
    });
    engine.current = audio;
    music.current = background;
    const hide = () => {
      if (document.hidden) { background.pause(true); audio.suspend(); }
      else background.sync();
    };
    const stopWatching = watchVideoPlayback(document, playing => {
      playingVideo = playing;
      background.sync();
    });
    // Some browsers leave resume() pending until a trusted gesture.
    const gestures = ['click', 'keydown', 'touchend', 'input'];
    const retry = event => {
      if (event.isTrusted && !event.target.closest?.('.keepsake-music-toggle')) background.retry();
    };
    for (const event of gestures) document.addEventListener(event, retry, true);
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      for (const event of gestures) document.removeEventListener(event, retry, true);
      stopWatching();
      background.dispose();
      audio.dispose();
      engine.current = null;
      music.current = null;
    };
  }, []);
  // Stable actions let page lifecycle effects depend on them without restarting music.
  const actions = useMemo(() => ({
    prepare: () => engine.current?.prepare(),
    startCharge: duration => engine.current?.startCharge(duration),
    stopEffects: () => engine.current?.stop(),
    play: (effect, strength, notes) => engine.current?.play(effect, strength, notes),
    setEntered: (entered, theme) => music.current?.setEntered(entered, theme)
  }), []);
  const value = useMemo(() => ({
    ...actions,
    musicEnabled,
    toggleMusic: () => {
      setMusicEnabled(!musicEnabled);
      music.current?.setEnabled(!musicEnabled);
    }
  }), [actions, musicEnabled]);
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

// Only unlocked experiences and their previews mount this component.
export function ThemeMusic() {
  const { setEntered } = useKeepsakeAudio();
  const { id } = useTheme();
  useEffect(() => {
    setEntered(true, id);
    return () => setEntered(false);
  }, [id, setEntered]);
  return null;
}

export function KeepsakeSoundToggle() {
  const audio = useKeepsakeAudio();
  if (!audio) return null;
  const musicLabel = audio.musicEnabled ? '暂停背景音乐' : '播放背景音乐';
  return <button type="button" className="keepsake-music-toggle" onClick={audio.toggleMusic} aria-label={musicLabel} title={`${musicLabel}，播放视频时自动暂停`} aria-pressed={audio.musicEnabled}>
    <MusicNotes size={19} aria-hidden="true" />
  </button>;
}
