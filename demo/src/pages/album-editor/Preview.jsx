import { createPortal } from 'react-dom';
import { useRef } from 'react';
import { useModalDialog } from '../../shared/hooks/useModalDialog.js';
import { Album } from '../game-album/Album.jsx';
import { BirthdayCelebration } from '../game-album/BirthdayCelebration.jsx';
import '../game-album/birthday.css';
import '../game-album/memories.css';
import '../game-album/keepsakes.css';
import '../game-album/styles.css';
import s from './editor.module.css';

export default function Preview({ content, game, birthday, close }) {
  const button = useRef(null);
  const dialog = useModalDialog(button);
  return createPortal(<dialog ref={dialog} aria-label="纪念册预览" className={s.preview + ' game-album-page'}
    onCancel={e => { e.preventDefault(); close(); }}>
    {birthday ? <BirthdayCelebration title={content.birthdayTitle} onComplete={close}/> :
      <Album content={content} previewGame={game}/>}
    <button className={s.close} ref={button} onClick={close}>返回编辑</button>
  </dialog>, document.body);
}
