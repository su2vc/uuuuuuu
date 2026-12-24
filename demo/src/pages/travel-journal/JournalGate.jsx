import { Scenery } from '../../themes/Season.jsx';
import { MapTrifold } from '@phosphor-icons/react';
import { journalUser } from './cloud.js';

export function JournalGate({ submit, busy, stage, cancel, error }) {
  return <div className="travel-page travel-lock">
    <Scenery/>
    <form className="travel-dialog travel-cloud" onSubmit={submit}>
      <header className="travel-dialog-header">
        <h2>旅行手帐</h2>
        <MapTrifold size={46} weight="duotone" />
      </header>
      <div className="travel-cloud-content">
        <input type="hidden" name="username" autoComplete="username" value={journalUser} />
        <label><input aria-label="暗号" name="password" type="password" required maxLength={128} autoComplete="current-password" disabled={busy} autoFocus /></label>
        <button className="travel-primary" disabled={busy}>{busy ? '打开中…' : '打开手帐'}</button>
        {busy && <div role="status">{stage} <button type="button" className="travel-inline-button" onClick={cancel}>取消，重新登录</button></div>}
        {error && <p role="alert" className="travel-form-error">{error instanceof TypeError || error.name === 'TimeoutError' ? '加载有点慢，再试一次吧。' : error.message}</p>}
      </div>
    </form>
  </div>;
}
