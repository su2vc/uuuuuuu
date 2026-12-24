import { KeepsakeSoundToggle } from '../../shared/audio/KeepsakeSound.jsx';
import { useRef, useState } from 'react';
import { Eye, DotsThree, DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import { formatBytes } from './usage.js';

export function JournalMenu({ cache, usage, busy, onExport, onImport }) {
  const input = useRef(null);
  const [cached, setCached] = useState(Boolean(cache?.enabled));
  const [changing, setChanging] = useState(false);
  const [cacheError, setCacheError] = useState('');
  const cloud = Boolean(usage);
  return <div className="travel-header-end">
    {!cloud && <span className="travel-sync-status" title="临时预览"><Eye size={17} />临时预览</span>}
    <KeepsakeSoundToggle/>
    <details className="travel-backup-menu">
      <summary aria-label="备份与保存选项"><DotsThree size={28} /></summary>
      <div onClick={event => {
        if (event.target.closest('button')) event.currentTarget.parentElement.open = false;
      }}>
        <strong>{cloud ? '手帐备份' : '临时预览'}</strong>
        <button disabled={busy} onClick={onExport}><DownloadSimple size={17} /> 导出备份</button>
        <button disabled={busy} onClick={() => input.current.click()}><UploadSimple size={17} /> 导入备份</button>
        {cache && <label><input type="checkbox" checked={cached} disabled={changing} onChange={async event => {
          const on = event.target.checked;
          setChanging(true); setCacheError('');
          try { await cache.toggle(on); } catch { setCacheError('设备缓存设置未完成，请重试。'); }
          finally { setCached(cache.enabled); setChanging(false); }
        }} /> 缓存在此设备（关闭并清除）</label>}
        {cacheError && <small role="alert">{cacheError}</small>}
        <small>{cloud ? <>
          照片、视频及封面 {usage.files} 份 · {formatBytes(usage.bytes)}<br />
          导出包含全部照片和视频。
        </> : <>刷新或退出后清空记录<br />备份含文字、照片与视频</>}</small>
      </div>
    </details>
    <input type="file" accept="application/json,.json,.travel" hidden ref={input} onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) onImport(file);
    }} />
  </div>;
}
