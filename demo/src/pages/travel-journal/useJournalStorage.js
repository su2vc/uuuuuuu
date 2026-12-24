import { useMemo, useState } from 'react';
import { exportFile, importFile } from './archive.js';
import { ConflictError } from './cloud.js';
import { localDiaryDate } from './diary.js';
import { cleanRecord } from './records.js';
import { prepareImport } from './storage.js';

export function useJournalStorage({ cloud, initialRows, setToast, mounted }) {
  const [records, setRecords] = useState(initialRows ?? []);
  const [progress, setProgress] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const usage = useMemo(() => cloud?.usage(), [cloud, records]);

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
        setRecords(previous => [record, ...previous.filter(item => item.id !== record.id)]);
      }
      setToast(cloud ? '记下啦！' : '已加入预览，退出或刷新后清空。');
      return record;
    } catch (error) {
      if (error instanceof ConflictError) setConflict(true);
      setSaveError(error.name === 'TimeoutError' ? '保存等太久了，内容还在，点保存再试一次。'
        : error instanceof TypeError ? '没能确认是否保存成功，先别关闭，重试一下吧。' : error.message || '保存失败，请重试。');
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
      setToast('备份好啦！');
    } catch (error) {
      setToast(error.message || '备份导出失败，请稍后重试。');
    } finally { setBackupBusy(false); }
  }

  async function importBackup(file) {
    setBackupBusy(true);
    try {
      const rows = await importFile(file);
      if (!mounted.current) return;
      const imported = prepareImport(rows);
      if (cloud && imported.length) setRecords(await cloud.write(imported, setProgress));
      else setRecords(previous => [...imported, ...previous]);
      setToast(cloud ? '已导入 ' + imported.length + ' 条回忆。' : '已导入本次预览，刷新或退出后清空。');
      return imported[0];
    } catch (error) {
      setToast(error instanceof ConflictError ? '手帐有新内容，重新打开后再导入吧。' : error.message || '备份导入失败，请检查文件。');
    } finally {
      setBackupBusy(false);
      setProgress('');
    }
  }

  return { records, saving, progress, conflict, saveError, resetError,
    saveDraft, backupBusy, exportBackup, importBackup, usage };
}
