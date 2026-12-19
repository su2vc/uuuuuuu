import { useEffect, useState } from 'react';
import './holidayMagic.css';

function Burst({ x, y, end }) {
  return <span aria-hidden="true" className="fest-burst" style={{ left:x, top:y }} onAnimationEnd={end}>
    {Array.from({length:26},(_,i)=><i key={i} style={{rotate:(i*360/26)+'deg','--distance':(i%2?58:92)+'px'}}/>)}
  </span>;
}

export function TapSparkle({ scene }) {
  const [burst, setBurst] = useState(null);
  useEffect(() => {
    function sparkle(event) {
      if (event.target.tagName !== 'CANVAS' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      setBurst({ x:event.clientX, y:event.clientY, at:event.timeStamp });
    }
    const root = scene.current;
    root.addEventListener('click', sparkle);
    return () => root.removeEventListener('click', sparkle);
  }, [scene]);
  return burst && <Burst key={burst.at} {...burst} end={()=>setBurst(null)}/>;
}

export function Fireworks() {
  return <div className="fest-show" aria-hidden="true">
    <Burst x="18%" y="30%"/><Burst x="82%" y="40%"/><Burst x="54%" y="20%"/>
  </div>;
}

export function Greeting({ message }) {
  const letters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('zh').segment(message), part => part.segment)
    : Array.from(message);
  const stagger = Math.min(115, 1250 / letters.length);
  return <p className="fest-wish" role="status" aria-label={message} data-long={letters.length > 10}
    style={{ '--draw-at': (letters.length * stagger + 280) + 'ms' }}>
    <span className="fest-script" aria-hidden="true">
      {letters.map((letter, i) => <span key={i}
        style={{ animationDelay: (150 + i * stagger) + 'ms' }}>{letter}</span>)}
    </span>
    <svg aria-hidden="true" viewBox="0 0 240 24" fill="none">
      <path pathLength="1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
        d="M9 17 Q88 -3 210 8 Q143 8 110 18 Q150 12 223 14"/>
      <path fill="currentColor" d="M227 0Q228 10 237 11Q228 12 227 23Q226 12 217 11Q226 10 227 0"/>
    </svg>
  </p>;
}
