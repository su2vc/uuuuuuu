import { KeepsakeSoundToggle } from '../../shared/audio/KeepsakeSound.jsx';
import { useRef } from 'react';
import { CloudCheck, Eye, DotsThree, DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import { formatBytes } from './usage.js';

export function JournalMenu({ usage, busy, onExport, onImport }) {
  const input = useRef(null);
  const cloud = Boolean(usage);
  return <div className="travel-header-end">
    <span className="travel-sync-status" title={cloud ? '云端手帐' : '临时预览'}>{cloud ? <CloudCheck size={17} /> : <Eye size={17} />}{cloud ? '云端手帐' : '临时预览'}</span>
    <KeepsakeSoundToggle/>
    <details className="travel-backup-menu">
      <summary aria-label="备份与保存选项"><DotsThree size={28} /></summary>
      <div onClick={event => {
        if (event.target.closest('button')) event.currentTarget.parentElement.open = false;
      }}>
        <strong>{cloud ? '我的云端手帐' : '临时预览 · 未连接云端'}</strong>
        <button disabled={busy} onClick={onExport}><DownloadSimple size={17} /> 导出备份</button>
        <button disabled={busy} onClick={() => input.current.click()}><UploadSimple size={17} /> 导入备份</button>
        <small>{cloud ? <>
          影像和封面 {usage.files} 份 · {formatBytes(usage.bytes)}<br />
          仅计当前手帐，历史文件另占空间。导出会下载全部影像，产生公网流量。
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
