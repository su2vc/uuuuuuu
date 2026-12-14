import { useRef } from 'react';
import { DotsThree, DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import { formatBytes } from './usage.js';

export function JournalMenu({ usage, busy, ready, onExport, onImport, onLock }) {
  const input = useRef(null);
  const cloud = Boolean(usage);
  return <div className="travel-header-end">
    <span className="travel-sync-status">{cloud ? '云端手帐' : '仅本机'}</span>
    <details className="travel-backup-menu">
      <summary aria-label="备份与保存选项"><DotsThree size={28} /></summary>
      <div onClick={event => {
        if (event.target.closest('button')) event.currentTarget.parentElement.open = false;
      }}>
        <strong>{cloud ? '我的云端手帐' : '本机预览 · 未连接云端'}</strong>
        <button disabled={!ready || busy} onClick={onExport}><DownloadSimple size={17} /> 导出备份</button>
        <button disabled={!ready || busy} onClick={() => input.current.click()}><UploadSimple size={17} /> 导入备份</button>
        {cloud && <button disabled={busy} onClick={onLock}>锁定手帐</button>}
        <small>{cloud ? <>
          影像和封面 {usage.files} 份 · {formatBytes(usage.bytes)}<br />
          仅计当前手帐，历史文件另占空间。导出会下载全部影像，产生公网流量。
        </> : <>记录仅保存在此浏览器<br />备份含文字、照片与视频</>}</small>
      </div>
    </details>
    <input type="file" accept="application/json,.json,.travel" hidden ref={input} onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) onImport(file);
    }} />
  </div>;
}
