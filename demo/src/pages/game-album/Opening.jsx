import { useTheme } from '../../themes/Theme.jsx';
import { Scenery } from '../../themes/Season.jsx';
import { isGreetingDay } from '../../themes/rules.js';
import { Fireworks, Greeting, TapSparkle } from './HolidayMagic.jsx';
import { Gift } from '../../themes/Illustrations.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { BirthdayCelebration } from './BirthdayCelebration.jsx';
import { createOpeningScene } from './openingScene.js';
import { asset } from '../../shared/assets.js';
import { openingPhotoPath } from './openingPhotos.js';
import { useSqueezePress } from './useSqueezePress.js';
import { ReleaseMagic } from './ReleaseMagic.jsx';
import { useKeepsakeAudio } from '../../shared/audio/KeepsakeSound.jsx';
export function Opening({
  onComplete,
  onReveal,
  birthdayTitle,
  previewGreeting = false,
  celebrate = false
}) {
  const { id, palette, greeting } = useTheme();
  const sceneRef = useRef(null);
  const mount = useRef(null),
    motion = useRef({
      hover: false,
      overBox: false,
      x: 0,
      y: 0
    }),
    done = useRef(onComplete),
    reveal = useRef(onReveal);
  const [phase, setPhase] = useState('idle'),
    [fallback, setFallback] = useState(false);
  const [celebrating, setCelebrating] = useState(celebrate),
    openingScreen = useRef(null);
  const finishBirthday = () => setCelebrating(false);
  const [release, setRelease] = useState(null);
  const endRain = useCallback(() => setRelease(null), []);
  const audio = useKeepsakeAudio();
  const squeeze = useSqueezePress({
    holdMs: 5000,
    disabled: celebrating || phase !== 'idle',
    onStart: duration => {
      audio.startCharge(duration);
      if (greeting && (previewGreeting || isGreetingDay(id))) {
        document.fonts?.load('40px "Ma Shan Zheng"', greeting).catch(() => {});
      }
    },
    onEnd: audio.stopEffects,
    onRelease: () => {
      audio.play('rain');
      const message = previewGreeting || isGreetingDay(id) ? greeting : null;
      setRelease({ at: performance.now(), message });
    }
  });
  done.current = onComplete;
  reveal.current = onReveal;
  useEffect(() => {
    try {
      const scene = createOpeningScene(mount.current, motion.current, {
        onReveal: () => {
          setPhase('reveal');
          reveal.current?.();
        },
        onComplete: () => done.current()
      });
      sceneRef.current = scene;
      return () => {
        scene.dispose();
        sceneRef.current = null;
      };
    } catch (error) {
      console.error('纪念盒 3D 场景初始化失败', error);
      setFallback(true);
    }
  }, []);
  useEffect(() => { sceneRef.current?.setTheme(id, palette); }, [id, palette]);
  useEffect(() => {
    if (!celebrating) openingScreen.current?.focus({
      preventScroll: true
    });
  }, [celebrating]);
  const open = () => {
    if (phase !== 'idle' || celebrating) return;
    audio.play('box', 1, palette.notes);
    if (fallback || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done.current();
      return;
    }
    sceneRef.current?.open();
    setPhase('opening');
  };
  return <section ref={openingScreen} tabIndex={-1} className={`opening opening-${phase}`} aria-label="纪念册开屏" onPointerMove={e => {
    motion.current.x = (e.clientX / innerWidth - .5) * 2;
    motion.current.y = (e.clientY / innerHeight - .5) * 2;
    const over = mount.current.contains(e.target) && sceneRef.current?.hitBox(e.clientX, e.clientY);
    if (motion.current.overBox !== over) {
      motion.current.overBox = over;
      mount.current.style.cursor = over ? 'pointer' : '';
    }
  }} onPointerLeave={() => {
    motion.current.overBox = false;
    motion.current.x = 0;
    motion.current.y = 0;
  }}>
    {!celebrating && id !== 'default' && <><Scenery/><TapSparkle scene={mount}/></>}
    <h1 className="brand-u"><button className="opening-secret" aria-label="U，长按 5 秒后松开有惊喜"
      disabled={celebrating || phase !== 'idle'} {...squeeze.bindings}>U</button></h1>
    <div className="opening-scene" ref={mount} role="img" aria-label="立体纪念盒，内有回忆照片"
      onClick={e => { if (sceneRef.current?.hitBox(e.clientX, e.clientY)) open(); }}/>
    {fallback && <div className="opening-fallback fest-fallback" onClick={open} aria-hidden="true">
      <div className="fallback-gift" style={{ '--prints': `url("${asset(openingPhotoPath(id))}")` }}>
        <span/><span/><span/><Gift/>
      </div>
    </div>}
    <button className="opening-enter" aria-label="打开纪念盒" onClick={open} disabled={phase !== 'idle' || celebrating}
      onFocus={() => motion.current.hover = true} onBlur={() => motion.current.hover = false}
      onPointerEnter={() => motion.current.hover = true} onPointerLeave={() => motion.current.hover = false}>
      <ArrowRight size={27} weight="bold" aria-hidden="true"/>
    </button>
    {release && <div key={release.at} className="opening-magic">
      <Fireworks/>
      <ReleaseMagic variant="rain" onComplete={endRain}/>
      {release.message && <Greeting message={release.message}/>}
    </div>}
    {celebrating && <BirthdayCelebration title={birthdayTitle} onComplete={finishBirthday}/>}
  </section>;
}
