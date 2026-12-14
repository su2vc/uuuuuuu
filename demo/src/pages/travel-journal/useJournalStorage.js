import { useEffect, useMemo, useState } from 'react';
import { exportFile, importFile } from './archive.js';
import { ConflictError } from './cloud.js';
import { localDiaryDate } from './diary.js';
import { cleanRecord } from './records.js';
import { prepareImport } from './storage.js';

export function useJournalStorage({ cloud, initialRows, repository, setSelectedId, setToast, mounted }) {
  const [records, setRecords] = useState(initialRows ?? []);
  const [ready, setReady] = useState(Boolean(cloud));
  const [storageError, setStorageError] = useState('');
  const [progress, setProgress] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const usage = useMemo(() => cloud?.usage(), [cloud, records]);

  useEffect(() => {
    if (cloud) {
      setSelectedId(initialRows[0]?.id);
      return;
    }
    let cancelled = false;
    repository.initialize().then(() => repository.list()).then(rows => {
      if (cancelled) return;
      setRecords(rows);
      setSelectedId((rows.find(row => !row.isExample) || rows[0])?.id);
      setReady(true);
    }).catch(() => {
      if (!cancelled) setStorageError('浏览器存储暂不可用，请使用普通浏览模式后刷新。');
    });
    return () => { cancelled = true; };
  }, [cloud, initialRows, repository, setSelectedId]);

  function resetError() {
    setConflict(false);
    setSaveError('');
  }

  async function saveDraft(draft, asCopy) {
    if (saving || backupBusy || (conflict && !asCopy)) return;
    setSaving(true);
    setSaveError('');
    try {
      const record = cleanRecord({
        ...draft, isExample: false, updatedAt: new Date().toISOString(),
        ...(asCopy ? { id: crypto.randomUUID(), title: draft.title.slice(0, 113) + '（副本）' } : {}),
      });
      if (cloud) {
        if (asCopy) setRecords(await cloud.list());
        setRecords(await cloud.write([record], setProgress));
      } else {
        await repository.save(record);
        setRecords(previous => [record, ...previous.filter(item => item.id !== record.id)]);
      }
      setToast(cloud ? '这段回忆已保存到云端。' : '已保存在此浏览器，尚未连接云端。');
      return record;
    } catch (error) {
      if (error instanceof ConflictError) setConflict(true);
      setSaveError(error.name === 'QuotaExceededError' ? '浏览器空间不足，请先导出备份。'
        : error instanceof TypeError ? '无法确认保存结果，请检查网络。草稿仍在本页。' : error.message || '保存失败，请重试。');
    } finally {
      setSaving(false);
      setProgress('');
    }
  }

  async function exportBackup() {
    setBackupBusy(true);
    try {
      const { file, extension } = await exportFile(cloud ? await cloud.materialize() : records);
      if (!mounted.current) return;
      const anchor = document.createElement('a');
      const url = URL.createObjectURL(file);
      anchor.href = url;
      anchor.download = '旅行手帐-' + localDiaryDate() + '.' + extension;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast('备份已准备好，请收好下载的文件。');
    } catch (error) {
      setToast(error.message || '备份导出失败，请稍后重试。');
    } finally { setBackupBusy(false); }
  }

  async function importBackup(file) {
    setBackupBusy(true);
    try {
      const rows = await importFile(file);
      if (!mounted.current) return;
      const imported = cloud ? prepareImport(rows) : await repository.importRecords(rows);
      if (cloud && imported.length) setRecords(await cloud.write(imported, setProgress));
      else setRecords(previous => [...imported, ...previous]);
      setToast('已收好 ' + imported.length + ' 条回忆，原有记录仍保留。');
      return imported[0];
    } catch (error) {
      setToast(error instanceof ConflictError ? '云端已有更新，请重新打开手帐后导入。' : error.message || '备份导入失败，请检查文件。');
    } finally {
      setBackupBusy(false);
      setProgress('');
    }
  }

  return { records, ready, storageError, saving, progress, conflict, saveError, resetError,
    saveDraft, backupBusy, exportBackup, importBackup, usage };
}
