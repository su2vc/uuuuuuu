import { Scenery } from '../../themes/Season.jsx';
import { useEffect, useRef, useState } from 'react';
import { LockKey, MapTrifold } from '@phosphor-icons/react';
import { createJournalClient, journalUser } from './cloud.js';

export function JournalGate({ endpoint, onOpen }) {
  const pending = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.close(), []);
  const login = async event => {
    event.preventDefault();
    if (pending.current) return;
    setBusy(true);
    setError('');
    const input = event.currentTarget.elements.password;
    try {
      const client = createJournalClient(endpoint, input.value);
      pending.current = client;
      input.value = '';
      // Fetch the public workspace bundle and its world outline during authentication.
      const [rows] = await Promise.all([client.list(), import('./JournalWorkspace.jsx')]);
      pending.current = null;
      onOpen({ client, rows });
    } catch (reason) {
      pending.current?.close();
      pending.current = null;
      setError(reason instanceof TypeError ? '连接失败，请检查网络后重试。' : reason.message);
      setBusy(false);
    }
  };
  return <div className="travel-page travel-lock">
    <Scenery/>
    <form className="travel-dialog travel-cloud" onSubmit={login}>
      <header className="travel-dialog-header">
        <div><span className="travel-eyebrow">私 人 手 帐</span><h2>打开我的旅程</h2></div>
        <MapTrifold size={46} weight="duotone" />
      </header>
      <div className="travel-cloud-content">
        <input type="hidden" name="username" autoComplete="username" value={journalUser} />
        <label>手帐管理密码<input name="password" type="password" required maxLength={128} autoComplete="current-password" disabled={busy} autoFocus /></label>
        <p>验证后读取云端日记。保存时，文字和影像一起存入私人手帐。</p>
        <button className="travel-primary" disabled={busy}><LockKey size={18} />{busy ? '正在读取云端…' : '打开手帐'}</button>
        {error && <p role="alert" className="travel-form-error">{error}</p>}
      </div>
    </form>
  </div>;
}
