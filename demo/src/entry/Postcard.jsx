import { memo } from 'react';
import { Blossom, Lantern, Pine, Rocket, Star } from '../themes/Illustrations.jsx';

function Cloud({ x, y, scale = 1 }) {
  return <path transform={`translate(${x} ${y}) scale(${scale})`} fill="#fffef1"
    d="M0 0C1-7 6-11 15-12Q22-27 40-22C46-48 87-51 94-21Q114-26 122-9Q137-11 140 0Z"/>;
}
function Birds({ x,y }) {
  return <path transform={`translate(${x} ${y})`} stroke="#554340" strokeWidth="2.5" fill="none" strokeLinecap="round"
    d="M0 0Q9-2 15 6Q17-4 28-6 M37 15Q42 12 48 17Q50 10 58 9 M45-15Q50-18 55-13Q58-20 64-20"/>;
}
function Coast() {
  return <>
    <circle cx="143" cy="90" r="45" fill="#fff0ad"/>
    <g className="post-drift"><Cloud x={-24} y={88} scale={1.04}/><Cloud x={405} y={78}/><Cloud x={110} y={120} scale={.62}/></g>
    <Birds x={221} y={84}/>
    <path fill="#86bec4" d="M0 169Q113 127 160 158Q212 151 245 168H500V202H0Z"/>
    <path fill="#5ba7b5" d="M0 176Q43 158 96 163T243 180H0Z"/>
    <path fill="#67bdc9" d="M0 178H500V290H0Z"/>
    <path stroke="#fff8ce" strokeWidth="3" strokeLinecap="round" fill="none" d="M89 180H197M116 187H169M90 195H133M149 195H180M118 206H156M16 215H74M0 221H25M208 232h53M290 203h47M175 257h49"/>
    <g className="post-boat">
      <path fill="#fffdf1" d="M187 213L218 162V213Z"/><path fill="#ffc46a" d="M223 178L240 213H223Z"/>
      <path fill="#b7553c" d="M181 216H245L235 225H192Z"/><path stroke="#fff9cf" strokeWidth="2" d="M173 227H252"/>
    </g>
    <path fill="#497f73" d="M267 192L316 165L379 146L500 141V227L375 203Z"/>
    <path fill="#a1b871" d="M268 191Q354 130 500 133V172Q416 158 268 191"/>
    <path fill="#fff6dd" d="M332 163L343 79H368L379 159Z"/>
    <path fill="#e05c46" d="M340 104H371L374 126H337Z M342 80V62H369V80Z M334 62L355 45L377 62Z"/>
    <path fill="#513e4a" d="M335 79H376V84H335Z M354 46V38H357V46Z M351 139H360V157H351Z M353 89H358V99H353Z"/>
    <path fill="#fff4ac" d="M346 65H354V76H346Z M357 65H365V76H357Z"/>
    <path fill="#fff5df" d="M378 123H437V156H378Z"/><path fill="#da5940" d="M369 127L389 107H429L446 127Z"/>
    <path fill="#51555a" d="M386 132h9v11h-9ZM408 132h11v21h-11Z"/>
    <path fill="#e3ce84" d="M300 177Q362 149 427 153Q440 153 500 141V163Q475 147 300 177Z"/>
    <path fill="#2d756a" d="M0 198Q86 201 170 290H0Z M500 177Q450 184 306 290H500Z"/>
    <path fill="#62965c" d="M0 233Q88 221 253 290H0Z M500 208Q397 211 285 290H500Z"/>
    {Array.from({length:24},(_,i)=><circle key={i} cx={i%2? 8+i*5 : 496-i*6}
      cy={222+i*2+(i*13)%19} r={3+i%4} fill={['#fff8e4','#ffd354','#f38c53'][i%3]}/>)}
  </>;
}

function Cabin() {
  return <>
    <circle cx="355" cy="82" r="38" fill="#fff1c4"/>
    <path fill="#528787" d="M0 155L88 60L166 142L216 100L293 168L428 79L500 146V236H0Z"/>
    <path fill="#c7e4df" d="M47 104L88 60L127 101L99 91L85 111L75 95Z M380 111L428 79L464 113L434 103L413 119L407 105Z"/>
    <path fill="#d4e7e5" d="M0 141Q208 204 500 147V290H0Z"/>
    <Pine x={394} y={203} scale={1.92}/><Pine x={140} y={204} scale={1.62}/>
    <path fill="#c3523e" d="M185 206V154L235 108L286 153V206Z M286 154H343V206H286Z M289 125V87H309V132Z"/>
    <path fill="#733f3a" d="M286 154H343V206H286Z M222 161H247V206H222Z"/>
    <path fill="#3a5355" d="M164 159L235 94H299L360 159H283L235 114L187 159Z"/>
    <path stroke="#fffef7" strokeWidth="10" strokeLinejoin="round" strokeLinecap="round" fill="none" d="M167 154L235 94H299L356 153M235 95L289 154M288 86H309"/>
    <path fill="#ffda7f" d="M224 135h21v14h-21Z M295 167h17v17h-17Z M319 167h15v17h-15Z M226 167h17v16h-17Z"/>
    <path fill="#fffcf2" d="M0 192Q103 167 250 203T500 178V290H0Z"/>
    <path fill="#bedad6" d="M231 201Q292 221 233 232T231 290H363Q222 257 269 240T231 201"/>
    <Pine x={53} y={247} scale={2.66}/><Pine x={119} y={265} scale={1.43}/><Pine x={470} y={257} scale={2.48}/>
    {Array.from({length:48},(_,i)=><circle fill="white" opacity=".8" key={i} cx={i*131%500} cy={i*37%223} r={1+i%3}/>)}
  </>;
}

function Skyline() {
  return <>
    <path fill="#fff2b7" d="M261 29A30 30 0 1 0 294 69A31 31 0 0 1 261 29Z"/>
    <g className="post-flare"><Rocket x={112} y={98} scale={1.83} color="#ffca78"/><Rocket x={403} y={81} scale={1.44} color="#d6cbff"/></g>
    <Rocket x={330} y={129} scale={.86} color="#ffb7ac"/>
    {Array.from({length:28},(_,i)=><Star key={i} x={i*113%500} y={i*43%155} size={.23+i%3*.23}/>)}
    <path fill="#373d76" d="M0 127L47 166L98 154L181 182L308 157L392 175L500 145V224H0Z"/>
    {Array.from({length:23},(_,i)=><g key={i} transform={`translate(${i*22} ${136+i*41%50})`}>
      <rect width="23" height="90" fill={i%3===0?'#383570':'#212950'}/>
      <path stroke="#ffd581" strokeWidth="4" strokeDasharray="3 5" d="M6 8V47M14 16V35"/>
    </g>)}
    <path fill="#222249" d="M193 208L204 98L211 72L217 98L232 208Z"/>
    <path stroke="#ffd981" strokeWidth="3" d="M205 103H218M202 118H220M200 138H222M211 96V49"/>
    <path fill="#3c4a8d" d="M0 209H500V290H0Z"/>
    {Array.from({length:32},(_,i)=><path key={i} stroke={['#e9ac82','#aaa5ff','#fae4ac'][i%3]} strokeWidth="3" strokeLinecap="round" opacity=".88" d={`M${i*67%494} ${213+i*19%65}h${7+i%6*4}`}/>)}
  </>;
}

function Spring() {
  return <>
    <circle cx="329" cy="111" r="60" fill="#ed7353"/>
    <path fill="#e7b886" d="M0 122Q40 90 94 130L159 80Q192 58 267 145T441 94L500 119V232H0Z"/>
    <path fill="#bb7770" d="M0 91Q33 101 100 163Q130 170 169 146Q224 111 256 135T342 166L441 119L500 146V244H0Z"/>
    <path fill="#744a55" d="M0 190Q61 143 154 172T322 185Q408 159 500 198V249H0Z"/>
    <path fill="#ffc292" d="M0 206H500V290H0Z"/>
    <path stroke="#fff0c6" strokeWidth="3" fill="none" strokeLinecap="round" d="M276 215H412M303 224H360M265 239H352M371 240H406M108 251H219M77 262H121"/>
    <Birds x={206} y={69}/>
    <g transform="translate(341 181)">
      <path stroke="#8c302c" strokeWidth="7" d="M-42 0V-42M42 0V-42M0 0V-46M-24-42V-74M24-42V-74"/>
      {[-39,-71].map((y,i)=><g key={i} transform={`translate(0 ${y}) scale(${1-i*.26})`}>
        <path fill="#552f40" d="M-72-17Q-41-4 0-42Q41-4 72-17Q61-4 45 0H-45Q-61-4-72-17"/>
        <path stroke="#f5c96e" strokeWidth="3" fill="none" d="M-72-17Q-41-4 0-42Q41-4 72-17"/>
      </g>)}
      <path stroke="#8c302c" strokeWidth="5" d="M-53-8H53M-50-35H50"/>
    </g>
    <path fill="#a3342b" d="M0 224Q148 104 297 213L284 215Q148 141 16 225Z"/>
    <path stroke="#ab392f" fill="none" strokeWidth="4" d="M0 209Q148 90 297 200M62 163V200M110 148V178M164 140V174M226 155V187"/>
    <path fill="#74414a" d="M248 223Q300 151 500 187V228Z"/>
    <path stroke="#653340" strokeWidth="5" fill="none" d="M0 0Q40 63 137 59L193 43M52 42L97 103L140 116M106 60L159 94M500 245L429 216L416 189M493 226L478 184L452 169"/>
    {[[42,33],[101,58],[133,60],[171,46],[85,91],[139,115],[158,92],[429,213],[453,169],[483,192],[413,186]].map(([x,y],i)=><Blossom key={i} x={x} y={y} scale={1+i%3*.48}/>)}
    <Lantern x={39} length={51} scale={1.34}/>
  </>;
}

const views = { default:Coast, christmas:Cabin, newYear:Skyline, spring:Spring };
export const Postcard = memo(function Postcard({ id }) {
  const View = views[id] ?? Coast;
  return <svg className="entry-view" viewBox="0 0 500 280" aria-hidden="true">
    <View/>
  </svg>;
});
