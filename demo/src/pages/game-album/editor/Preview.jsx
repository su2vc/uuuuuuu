import { createPortal } from 'react-dom';
import { lazy, Suspense, useRef, useState } from 'react';
import { ErrorBoundary } from '../../../shared/components/ErrorBoundary.jsx';
import { useModalDialog } from '../../../shared/hooks/useModalDialog.js';
import { Theme } from '../../../themes/Theme.jsx';
import { KeepsakeSoundToggle, ThemeMusic } from '../../../shared/audio/KeepsakeSound.jsx';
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
const JournalPreview = lazy(() => import('../../travel-journal/index.jsx').then(m => ({ default: m.JournalPreview })));
const stages = { entry:'密码页', box:'礼盒', album:'纪念册', travel:'旅行手帐' };
export default function Preview({ content, game, birthday, close, tour, theme, override }) {
  const button = useRef(null);
  const dialog = useModalDialog(button);
  const [stage, setStage] = useState(tour ? 'entry' : 'album');
  return createPortal(<dialog ref={dialog} data-view={stage} aria-label={tour ? '全站主题预览' : '纪念册预览'} className={s.preview + (stage === 'travel' ? '' : ' game-album-page')}
    onCancel={e => { e.preventDefault(); close(); }}>
    <Theme config={theme} override={override}>
      {tour && stage !== 'entry' && <ThemeMusic/>}
      <ErrorBoundary key={stage}>
        {birthday ? <BirthdayCelebration title={content.birthdayTitle} onComplete={close}/> :
          stage === 'entry' ? <EntryGate onUnlock={({pageId})=>setStage(pageId === 'travel-journal' ? 'travel' : 'box')}/> :
          stage === 'travel' ? <Suspense fallback={<div className="loading">…</div>}><JournalPreview/></Suspense> :
          stage === 'box' ? <Suspense fallback={<div className="loading">…</div>}>
            <Box previewGreeting onComplete={()=>setStage('album')}/>
          </Suspense> : <Album content={content} previewGame={game} syncRoute={false}/>}
      </ErrorBoundary>
      {tour && (stage === 'box' || stage === 'album') && <KeepsakeSoundToggle/>}
    </Theme>
    {tour && <div className={s.themeControls}>{Object.entries(stages).map(([id,name])=>
      <button key={id} aria-pressed={id===stage} onClick={()=>setStage(id)}>{name}</button>)}</div>}
    <button className={s.close + ' ' + s.themeClose} ref={button} onClick={close}>返回编辑</button>
  </dialog>, document.body);
}
