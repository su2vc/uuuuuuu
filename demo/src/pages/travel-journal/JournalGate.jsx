import { Scenery } from '../../themes/Season.jsx';
import { LockKey, MapTrifold } from '@phosphor-icons/react';
import { journalUser } from './cloud.js';

export function JournalGate({ submit, busy, error }) {
  return <div className="travel-page travel-lock">
    <Scenery/>
    <form className="travel-dialog travel-cloud" onSubmit={submit}>
      <header className="travel-dialog-header">
        <div><span className="travel-eyebrow">私 人 手 帐</span><h2>打开我的旅程</h2></div>
        <MapTrifold size={46} weight="duotone" />
      </header>
      <div className="travel-cloud-content">
        <input type="hidden" name="username" autoComplete="username" value={journalUser} />
        <label>手帐管理密码<input name="password" type="password" required maxLength={128} autoComplete="current-password" disabled={busy} autoFocus /></label>
        <p>验证后读取云端日记。保存时，文字和影像一起存入私人手帐。</p>
        <button className="travel-primary" disabled={busy}><LockKey size={18} />{busy ? '正在读取云端…' : '打开手帐'}</button>
        {error && <p role="alert" className="travel-form-error">{error instanceof TypeError ? '连接失败，请检查网络后重试。' : error.message}</p>}
      </div>
    </form>
  </div>;
}
