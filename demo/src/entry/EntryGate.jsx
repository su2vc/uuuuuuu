import { useEffect, useRef, useState } from 'react';
import { ArrowRight, LockKey } from '@phosphor-icons/react';
import { entryDecision } from './entryRules.js';
import { MAX_PASSWORD_LENGTH } from '../app/pageRegistry.js';
import { useKeepsakeAudio } from '../shared/audio/KeepsakeSound.jsx';
import { useTheme } from '../themes/Theme.jsx';
import { Scenery } from '../themes/Season.jsx';
import { Postcard } from './Postcard.jsx';
export function EntryGate({
  onUnlock
}) {
  const { id, palette } = useTheme();
  const audio = useKeepsakeAudio();
  const [password, setPassword] = useState(''),
    [error, setError] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const submit = e => {
    e.preventDefault();
    const result = entryDecision(password);
    if (!result.granted) {
      setError(true);
      input.current?.focus();
      input.current?.select();
      return;
    }
    // Prime the shared context in the trusted submit gesture, including pasted passwords.
    audio.prepare();
    onUnlock(result);
  };
  return <main className={`entry-gate ${error ? 'entry-error' : ''}`} data-typing={!!password}>
    <Scenery/>
    <form className="entry-form" onSubmit={submit} noValidate>
      <div className="entry-print" aria-hidden="true">
        <Postcard id={id}/>
        <span className="entry-tape"/>
      </div>
      <div className="entry-input-row">
        <LockKey size={22} aria-hidden="true"/>
        <input ref={input} id="entry-password" aria-label="密码" type="password" inputMode="numeric" enterKeyHint="go" autoComplete="off" maxLength={MAX_PASSWORD_LENGTH} value={password} onChange={e => {
          const next = e.target.value.replace(/\D/g, '').slice(0, MAX_PASSWORD_LENGTH);
          const { inputType, data } = e.nativeEvent;
          const insertion = inputType ? inputType.startsWith('insert') : next.length > password.length;
          if (insertion && (/\d/.test(data || '') || (next !== password && next.length >= password.length))) audio.play('key', 1, palette.notes);
          setPassword(next);
          setError(false);
        }} aria-invalid={error} aria-describedby="entry-feedback" />
        <button className="entry-submit" type="submit" aria-label="进入">
          <ArrowRight size={23} weight="bold" aria-hidden="true" />
        </button>
      </div>
      <span id="entry-feedback" className="entry-sr-only" role="status">{error ? '密码不正确，请重新输入。' : ''}</span>
    </form>
  </main>;
}
