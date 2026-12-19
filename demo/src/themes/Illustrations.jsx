// Small cut-paper illustrations. Shared by the editor's swatches and the two full-screen scenes.
export function Star({ x, y, size = 1 }) {
  return <path transform={`translate(${x} ${y}) scale(${size})`} fill="currentColor" d="M0-8Q1-1 6 0Q1 1 0 8Q-1 1-6 0Q-1-1 0-8"/>;
}
export function Pine({ x, y, scale }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path stroke="#866754" strokeWidth="4" d="M0 0V-22"/>
    {[-15,-31,-44].map((h,i) => <g key={h} transform={`translate(0 ${h}) scale(${1-i*.19})`}>
      <path d="M-25 5 Q0 15 25 5L0-38Z" fill={['#236451','#338167','#49937c'][i]}/>
      <path d="M0-38L-17-9Q-9-8-6-12Q0-5 5-12Q10-8 17-9Z" fill="#fffef5"/>
    </g>)}
    <path d="M-13-32Q-4-25 14-27M-18-18Q0-10 17-17" stroke="#ffe9a2" strokeDasharray="1 5" strokeWidth="3" strokeLinecap="round" fill="none"/>
    <circle cx="7" cy="-37" r="3" fill="#c44247"/><circle cx="-8" cy="-21" r="3" fill="#c44247"/>
    <Star x={0} y={-68} size={1.2}/>
  </g>;
}
export function Rocket({ x, y, scale, color }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} stroke={color} strokeLinecap="round" strokeWidth="1.6">
    {Array.from({ length: 20 }, (_, i) => <path key={i} transform={`rotate(${18*i})`}
      d={i%2 ? 'M0-7V-17M0-22v-1' : 'M0-12V-32M0-36v-2'}/>)}
  </g>;
}
export function Lantern({ x, length, scale }) {
  return <g transform={`translate(${x} 0) scale(${scale})`}>
    <path d={`M0 0V${length+59}`} stroke="#bf792e" strokeWidth="2"/>
    <g transform={`translate(0 ${length})`}>
      <rect x="-9" y="-4" width="18" height="49" rx="2" fill="#b66a22"/>
      <ellipse cy="21" rx="25" ry="21" fill="#c82e21"/>
      <ellipse cy="21" rx="18" ry="21" fill="#e85332" stroke="#ffb653"/>
      <ellipse cy="21" rx="8" ry="21" fill="#ee6040" stroke="#ffca6b"/>
      <path d="M-22 12Q0 9 22 12M-22 30Q0 33 22 30" fill="none" stroke="#ffda94"/>
      <path d="M-2 51H2L4 70H-4Z" fill="#c43424"/><circle cy="50" r="3" fill="#ffac36"/>
    </g>
  </g>;
}
export function Blossom({ x,y,scale }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    {[0,72,144,216,288].map(a=><ellipse key={a} cy="-5" rx="4" ry="5" fill="#da4f42" transform={`rotate(${a})`}/>)}
    <circle r="3" fill="#ffe09a"/>
  </g>;
}
export function Ornament({ id, side }) {
  if (id === 'default') return null;
  const left = side === 'left';
  return <svg className={'fest-art fest-' + side} aria-hidden="true" viewBox="0 0 160 140" fill="none">
    {id === 'christmas' && <>
      <path fill="#ffffff85" d="M0 118Q40 97 111 122L160 140H0Z"/>
      <Pine x={left?37:117} y={125} scale={1.55}/><Pine x={left?88:61} y={132} scale={1}/>
      <Pine x={left?3:152} y={140} scale={.92}/>
      <path fill="#fffef7" d="M0 128Q44 117 160 140H0Z"/>
      <Star x={left?99:56} y={32}/><Star x={left?122:28} y={72} size={.7}/>
    </>}
    {id === 'newYear' && <>
      <Rocket x={left?48:103} y={left?53:68} scale={1.16} color={left?'#ffcd77':'#adafff'}/>
      <Rocket x={left?111:46} y={left?94:38} scale={.62} color={left?'#feb2ad':'#ffd980'}/>
      <Star x={80} y={109}/><Star x={left?108:29} y={17} size={.8}/>
      <Star x={left?17:134} y={93} size={.6}/>
    </>}
    {id === 'spring' && (left ? <><Lantern x={33} length={21} scale={1.27}/><Lantern x={91} length={50} scale={.76}/></> :
      <><path stroke="#78392f" strokeWidth="3" d="M164 9Q129 38 99 39T36 76M118 37L95 14M74 45L57 36M128 31L120 61"/>
        <Blossom x={129} y={29} scale={1.5}/><Blossom x={94} y={16} scale={.92}/>
        <Blossom x={82} y={44} scale={1.16}/><Blossom x={51} y={59} scale={.82}/>
        <Blossom x={118} y={62} scale={.83}/><Blossom x={55} y={34} scale={.62}/>
        <Star x={92} y={87}/><Star x={27} y={47} size={.7}/></>)}
  </svg>;
}
export function Gift() {
  return <svg className="fest-gift" aria-hidden="true" viewBox="0 0 156 136" fill="none">
    <ellipse cx="79" cy="118" rx="62" ry="9" fill="#221739" opacity=".13"/>
    <path fill="var(--fest-box)" d="M21 52L76 39L135 53V104L80 123L21 105Z"/>
    <path fill="#14152f" opacity=".2" d="M80 67L135 53V104L80 123Z"/>
    <path fill="var(--fest-ribbon)" d="M42 57L55 61V115L42 111ZM102 61L115 57V111L102 115Z"/>
    <path fill="#1c1132" opacity=".14" d="M21 57L80 69L135 56V73L80 90L21 74Z"/>
    <path fill="var(--fest-box)" d="M16 48L78 31L140 48V66L80 83L16 65Z"/>
    <path fill="#fff" opacity=".3" d="M16 48L78 31L140 48L80 65Z"/>
    <path fill="#201830" opacity=".18" d="M80 65L140 48V66L80 83Z"/>
    <path fill="var(--fest-ribbon)" d="M40 72V54L101 37L116 41L54 58V76ZM104 76V58L41 41L54 37L118 54V72Z"/>
    <path d="M78 47C17-1 27 61 78 47C130 56 142-4 78 47Z" stroke="var(--fest-ribbon)" strokeWidth="9"/>
    <circle cx="79" cy="45" r="9" fill="var(--fest-ribbon)"/>
    <Star x={23} y={24}/><Star x={140} y={29} size={.72}/><Star x={9} y={87} size={.6}/>
  </svg>;
}
