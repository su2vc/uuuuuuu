import { createPortal } from 'react-dom';
import { lazy, Suspense, useRef, useState } from 'react';
import { useModalDialog } from '../../../shared/hooks/useModalDialog.js';
import { Theme } from '../../../themes/Theme.jsx';
import { EntryGate } from '../../../entry/EntryGate.jsx';
import { Album } from '../Album.jsx';
import { BirthdayCelebration } from '../BirthdayCelebration.jsx';
import '../birthday.css';
import '../memories.css';
import '../keepsakes.css';
import '../styles.css';
import '../opening.css';
import s from './editor.module.css';

const Box = lazy(() => import('../Opening.jsx').then(m => ({ default: m.Opening })));
const stages = { entry:'密码页', box:'礼盒', album:'纪念册' };
export default function Preview({ content, game, birthday, close, tour, theme, override, rehearse }) {
  const button = useRef(null);
  const dialog = useModalDialog(button);
  const [stage, setStage] = useState(tour ? 'box' : 'album');
  return createPortal(<dialog ref={dialog} aria-label="纪念册预览" className={s.preview + ' game-album-page'}
    onCancel={e => { e.preventDefault(); close(); }}>
    <Theme config={theme} override={override}>
      {birthday ? <BirthdayCelebration title={content.birthdayTitle} onComplete={close}/> :
        stage === 'entry' ? <EntryGate onUnlock={()=>setStage('box')}/> :
        stage === 'box' ? <Suspense fallback={<div className="loading">…</div>}>
          <Box rehearse={rehearse} onComplete={()=>setStage('album')}/>
        </Suspense> : <Album content={content} previewGame={game}/>}
    </Theme>
    {tour && <div className={s.themeControls}>{Object.entries(stages).map(([id,name])=>
      <button key={id} aria-pressed={id===stage} onClick={()=>setStage(id)}>{name}</button>)}</div>}
    <button className={s.close + ' ' + s.themeClose} ref={button} onClick={close}>返回编辑</button>
  </dialog>, document.body);
}
