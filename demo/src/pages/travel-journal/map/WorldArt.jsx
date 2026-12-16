import { useEffect, useRef } from 'react';
import sailboat from '../sailboat.webp';
import './world-art.css';

// Little ink drawings on a 64-unit square. Only the moving parts animate.
function Waves() {
  return <g fill="none" stroke="#589c9a" strokeWidth="2" className="atlas-tide">
    <path d="M7 50q6-4 13 0t13 0 13 0 11 0M15 55q5-3 12 0t12 0 10-1" />
    <path d="M23 59q4-2 8 0t8 0" opacity=".6" />
  </g>;
}

function Spark() {
  return <path className="atlas-glint" fill="#fff8b8" stroke="#bd7939" strokeWidth="1.2" d="M49 6q0 8 6 9-6 1-6 9-1-8-7-9 6-1 7-9Z" />;
}

function Whale() {
  return <>
    <g className="atlas-bob">
      <path fill="#699caa" d="M45 35q-3-7 2-12 5 1 6 7 4-7 10-5-1 10-12 11-5 18-31 14C-4 48 4 25 21 25c14-1 17 15 24 10Z" />
      <path fill="#fff4d5" d="M6 39q13 7 24 1 10 7 20-2C42 55 8 54 6 39Z" />
      <path d="m13 42 2 5m3-4 2 6m3-6 2 6" strokeWidth="1" />
      <path fill="#548596" d="M27 39q1 9 12 8l-4-8" />
      <circle cx="16" cy="35" r="1.7" fill="#473a37" stroke="none" />
      <ellipse cx="20" cy="38" rx="3" ry="1.6" fill="#edab92" stroke="none" />
      <path className="atlas-spray" fill="none" stroke="#559eac" strokeWidth="2.6" d="M23 21Q20 9 14 14m11 6Q28 6 35 10m-11 4-1-7m14 6 1 2m-28 3-1 2" />
    </g>
    <Waves />
  </>;
}

function Island() {
  return <>
    <circle fill="#ecae52" stroke="#cc844d" cx="44" cy="31" r="11" />
    <path fill="#f9d596" d="M5 49q24-21 53 0Z" />
    <path fill="#bd8553" d="M25 43q9-16 0-27 13 12 5 27Zm3-6 4 1m-3-7 4 1" />
    <g className="atlas-sway" fill="#80a16a">
      <path d="M26 18Q11 10 6 27l7-4 2-4 1 3Zm0 0Q8 12 17 6q7 1 9 12Z" />
      <path d="M25 18q1-13 15-12L30 16q14-8 19 4l-9-1-3-3-1 3Z" />
      <path fill="#588763" d="M26 17Q12 20 17 34l5-7v-4l2 1Z" />
      <circle fill="#ae7142" cx="27" cy="20" r="3" />
    </g>
    <Waves />
  </>;
}

function Iceberg() {
  return <>
    <path fill="#fffdf0" d="m3 40 12-15 13 4 10-12 18 19 4 6-29 6Z" />
    <path fill="#9dced0" d="M3 40l28 3 29-3-9 10-31 2-12-5Zm32-3 3-20 13 19-8-4Z" />
    <g className="atlas-bob" fill="#425c67">
      <path d="M18 38q-4-4-5-14C9 24 9 33 6 30q0-11 8-13Q13 4 21 4q8 0 8 14l6 8-1 3-6-4q2 8-2 13Z" />
      <path fill="#fff8e4" d="M23 10q6 0 6 11t-2 16h-7q-5-9-1-19-4-7 4-8Z" />
      <path fill="#f6b54f" d="m26 13 9 3-9 2ZM16 39l3-3 4 3h-7Zm7 0 3-3 4 3Z" />
      <circle cx="23" cy="13" r="1" />
      <path stroke="#dd6e49" strokeWidth="4" d="m15 20 13 1m-10 1-1 7" />
    </g>
    <Waves />
  </>;
}

function Tower() {
  return <>
    <ellipse cx="31" cy="57" rx="23" ry="3" fill="#a09b64" stroke="none" opacity=".65" />
    <path fill="#bd895c" d="M30 10h3q0 25 17 46h-8q-10-21-21 0h-8q16-19 17-46Z" />
    <path fill="#fff1cc" d="m31 25-5 14h11Zm-7 17 14 1-9-9 5-5" />
    <path fill="#86563e" d="M20 38h23v4H20zm6-13h11v3H26zm3-15h5v4h-5Z" />
    <path d="M31 10V2M19 49l5 1-2-4m19 1 4 3-4 1" fill="none" />
    <path className="atlas-sway" fill="#d96e4d" d="M32 3h10l-4 3 4 2H32Z" />
    <Spark />
  </>;
}

function Fuji() {
  return <>
    <circle cx="43" cy="22" r="13" fill="#df775a" stroke="#bc6143" />
    <path fill="#8aa4b3" d="M2 49q13-9 22-29l10 1q11 17 28 27Z" />
    <path fill="#617f96" stroke="none" d="m30 23 8 23 20 1-20-16Z" />
    <path fill="#fffdf0" d="m17 33 7-13 10 1 11 14-10-5-1 6-6-6-5 6 1-6Z" />
    <path fill="#79946f" d="M2 49q7-7 15-3 6-4 11 1 9-3 15-1 8-5 19 2l-1 4H5Z" />
    <path className="atlas-tide" fill="#fffdf1" stroke="#aa967d" d="M4 24q1-5 7-5 4-8 10-1 7 0 7 5Z" />
    <path fill="none" stroke="#589c9a" d="M12 55h35m-22 4h14" />
  </>;
}

function Pyramids() {
  return <>
    <circle cx="22" cy="24" r="13" stroke="none" fill="#ed9761" />
    <path fill="#edb462" d="m2 46 16-21 17 22Z" />
    <path fill="#ffda8c" d="M14 49 36 15l25 33Z" />
    <path fill="#c58648" d="m36 15 5 34 20-1ZM18 25l1 16 6-5Z" />
    <path fill="#f5cc80" d="M3 50q15-6 30-1t28-2m-44 9 22 1m-13-20h5m-9 5h4m5-12h4" />
    <path fill="none" className="atlas-tide" d="M7 13q3-1 5 3 1-5 6-5m0-5 3 2 4-4" />
  </>;
}

function Opera() {
  return <>
    <path fill="#e1ac6f" d="m2 46 52-5 7 8H3Z" />
    <path fill="#769aa2" d="m6 42 17-13 12 10 14-7 8 10Z" />
    <path fill="#fff9df" d="M19 41Q14 26 3 22q20-1 27 19Zm9-1Q26 24 14 12q23 4 25 26l-4 3Z" />
    <path fill="#fff9df" d="M31 40q6-23 26-23-9 8-11 22Zm9 2q10-14 22-10l-8 10Z" />
    <path fill="#c5d2cc" d="M31 40q8-11 16-9l-7 10Zm-3 1-9-12 2 12Z" />
    <path className="atlas-tide" fill="none" d="M36 9q4-1 6 3l6-6" />
    <Waves />
  </>;
}

function Liberty() {
  return <>
    <path fill="#cb9d6c" d="M17 60v-5h4V43h22v12h4v5Z" />
    <g fill="#83b5a0">
      <path d="m16 14 9 11 5-2 8 1 6 7-3 16H22l4-16-13-15Z" />
      <path d="m26 20-9-3 9-1-6-8 10 6 2-12 2 12 9-7-5 9 10 1-10 4-4 6h-4Z" />
      <path fill="#acd0b1" d="M28 19h8l-1 5-3 3-3-3Z" />
      <path d="m36 32 10-4 3 11-11 4Zm-13 9 10-11m-6 16 8-9m-3 3 1 5" />
      <path d="M12 17 8 10h11l-4 7Z" />
    </g>
    <path fill="#f4a041" className="atlas-glint" d="M11 10Q7 6 15 1q-1 4 3 5l-2 4Z" />
  </>;
}

function Wall() {
  return <>
    <path fill="#88a16a" d="M2 47q13-22 24-16 13-26 35 13l-5 8H7Z" />
    <path fill="#bf8658" d="M10 47h10q19-16 27-11l5-13q-16-3-22 7L9 40Z" />
    <path fill="#f4c685" d="M6 54V39h18v15Zm32-27V15h15v12ZM4 36h5v3h4v-3h4v3h4v-3h5v6H4Zm32-23h4v2h4v-2h4v2h4v-2h3v5H36Z" />
    <path fill="#79513c" d="M12 54v-6q3-6 6 0v6Zm32-27v-5q2-4 4 0v5Z" />
    <path fill="none" d="m23 35 15-9M45 13V2m-17 36 3 2m1-5 3 2" />
    <path className="atlas-sway" fill="#de6345" d="M45 2h12l-3 3 3 3H45Z" />
  </>;
}

function Maple() {
  return <g className="atlas-sway">
    <path fill="#db7350" d="m31 50-17 2 2-6L2 34l6-2-2-11 11 3 2-5 6 9-3-19 6 3 5-10 6 11 6-3-4 19 7-9 2 5 10-2-3 10 5 3-15 11 2 5-16-2Z" />
    <path stroke="#994a36" d="M30 61q3-17 3-43m-1 25L15 32m18 11 15-10" />
    <path stroke="#ffd685" d="M26 15l2 7m-17 5 5 1m32 1 6-2" />
  </g>;
}

function Toucan() {
  return <>
    <path strokeWidth="4" d="M8 55q17-6 46-3" />
    <path fill="#83a669" d="M44 52q5-13 17-12-4 10-17 12ZM13 53Q3 53 2 43q11 0 11 10Z" />
    <path fill="#42585b" d="M18 53q-5-12-2-28C11 4 38 3 39 18q4 8-4 12 12 24-9 19L10 61Z" />
    <path fill="#ffe8b2" d="M35 16q-14-3-10 10l5 16q9 3 5-12l4-10Z" />
    <path fill="#eeac40" d="M36 14q25-1 25 20-6-7-23-7Z" />
    <path fill="#cc5f3f" d="M38 23q16-1 23 11-7-6-23-7Z" />
    <circle cx="31" cy="20" r="2.2" fill="#463c2c" />
    <path className="atlas-sway" fill="#548281" d="M23 28Q9 30 8 48q16-3 15-20Z" />
    <path stroke="#c58037" strokeWidth="3" d="m25 48-1 5m7-5-1 5" />
  </>;
}

function Boat() {
  return <img alt="" src={sailboat} decoding="async" fetchPriority="low" className="atlas-bob" />;
}

const oceans = [
  { Art: Boat, at: [-137, 19], size: 70 },
  { Art: Whale, at: [-27, -21], size: 62 },
  { Art: Island, at: [77, -5], size: 50 },
  { Art: Iceberg, at: [22, -62], size: 49 },
];

// Keep crowded coasts legible with a short ink leader to the actual location.
const drawings = [
  ...oceans,
  { Art: Tower, at: [2.29, 48.86], size: 48, dx: -54, dy: -21 },
  { Art: Fuji, at: [138.73, 35.36], size: 53, dx: 44, dy: -15 },
  { Art: Pyramids, at: [31.13, 29.98], size: 39, dx: -6, dy: 1 },
  { Art: Opera, at: [151.22, -33.86], size: 49, dx: 14, dy: 15 },
  { Art: Liberty, at: [-74.04, 40.69], size: 49, dx: 24, dy: 11 },
  { Art: Wall, at: [116.57, 40.43], size: 39, dx: 2, dy: 1 },
  { Art: Maple, at: [-97, 55], size: 33, dx: -3 },
  { Art: Toucan, at: [-50, -14], size: 35, dx: 3, dy: 6 },
];

export function WorldArt({ mapRef, pins, records }) {
  const layer = useRef(null);
  useEffect(() => {
    const map = mapRef.current;
    const root = layer.current;
    let lastZoom;
    const place = event => {
      const zoom = map.getZoom();
      root.hidden = zoom >= 2.5;
      if (root.hidden) return;
      const scale = Math.min(1.15, Math.max(0.58, 2 ** zoom * 0.55));
      // Panning moves the pins and illustrations together. Only zoom changes their spacing.
      const check = zoom !== lastZoom || event?.type === 'zoomend';
      lastZoom = zoom;
      if (check) root.style.opacity = Math.min(1, (2.5 - zoom) / 0.55);
      const photos = check && [...pins.current.values()].map(pin => map.project([pin.longitude, pin.latitude]));
      drawings.forEach(({ at, dx = 0, dy = 0, size }, i) => {
        const node = root.children[i];
        const { x, y } = map.project(at);
        if (check) {
          const cx = x + dx * scale, cy = y + dy * scale;
          const margin = size * scale / 2;
          node.hidden = (zoom < 0.35 && i >= oceans.length) || photos.some(point =>
            Math.abs(point.x - cx) < 50 + margin && cy > point.y - 120 - margin && cy < point.y + 12 + margin);
        }
        if (!node.hidden) node.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
      });
    };
    place();
    map.on('move', place);
    map.on('zoomend', place);
    return () => {
      map.off('move', place);
      map.off('zoomend', place);
    };
  }, [mapRef, pins, records]);
  return <div ref={layer} className="travel-world-art" aria-hidden="true" hidden>
    {drawings.map(({ Art, at, size, dx = 0, dy = 0 }, index) =>
      <div key={at.join()} style={{ '--atlas-delay': -index * 0.84 + 's' }}>
        {Math.hypot(dx, dy) > 24 && <svg className="atlas-leader" width="1" height="1">
          <path d={`M0 0 Q${dx * 0.72} ${dy * 0.18} ${dx} ${dy}`} />
        </svg>}
        <div style={{ width: size, left: dx - size / 2, top: dy - size / 2 }}>
          {Art === Boat ? <Boat /> : <svg viewBox="0 0 64 64" fill="none" stroke="#765039" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><Art /></svg>}
        </div>
      </div>)}
  </div>;
}
