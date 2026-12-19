import { useEffect, useState } from 'react';
import { useTheme } from './Theme.jsx';
import { Ornament } from './Illustrations.jsx';
import { countdown, themes } from './rules.js';

export function Scenery() {
  const { id } = useTheme();
  if (id === 'default') return null;
  return <div aria-hidden="true" className="fest-scenery">
    <Ornament id={id} side="left"/><Ornament id={id} side="right"/>
    {Array.from({length: id === 'christmas' ? 48 : 32}, (_, i) => <i key={i} style={{
      left: (i*37%101) + '%', '--star-y': (i*47%97) + '%',
      animationDelay: -(i*1.71) + 's', animationDuration: (id === 'newYear' ? 2+i%4 : 10+i%9) + 's',
      width: 3+i%5
    }}/>)}
  </div>;
}

function Burst({ x, y, end }) {
  return <span aria-hidden="true" className="fest-burst" style={{ left:x, top:y }} onAnimationEnd={end}>
    {Array.from({length:26},(_,i)=><i key={i} style={{rotate:(i*360/26)+'deg','--distance':(i%2?58:92)+'px'}}/>)}
  </span>;
}

// Only mounted on the opening screen. No timers or ambient animation while viewing videos.
export function Celebration({ scene, rehearse = false, raining }) {
  const { id, greeting, schedule } = useTheme();
  const [remaining, setRemaining] = useState(null);
  const [burst, setBurst] = useState(null);
  useEffect(() => {
    if (id === 'default') return;
    const target = Date.now() + 5000;
    let timer;
    function tick() {
      const now = Date.now();
      const seconds = rehearse ? Math.ceil((target-now)/1000) : countdown(id, now, schedule);
      setRemaining(seconds !== null && seconds > -8 ? seconds : null);
      if (rehearse && seconds <= -8) return;
      timer = setTimeout(tick, (seconds === null ? 60000 - now%60000 : 1000 - now%1000) + 10);
    }
    if (themes[id].countdown || rehearse) tick();
    function sparkle(event) {
      if (event.target.tagName !== 'CANVAS' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      setBurst({ x:event.clientX, y:event.clientY, at:event.timeStamp });
    }
    const root = scene.current;
    root.addEventListener('click', sparkle);
    return () => { clearTimeout(timer); root.removeEventListener('click', sparkle); };
  }, [id, scene, rehearse, schedule]);
  const finale = remaining !== null && remaining <= 0;
  return <>
    <Scenery/>
    {burst && <Burst key={burst.at} {...burst} end={()=>setBurst(null)}/>}
    {remaining !== null ? <div className="fest-count" role="timer">{finale ? greeting : remaining}</div> :
      raining && <p className="fest-count">{greeting}</p>}
    {finale && <div className="fest-show" key={Math.floor(-remaining/2)}>
      <Burst x="18%" y="27%"/><Burst x="82%" y="39%"/><Burst x="54%" y="18%"/>
    </div>}
  </>;
}
