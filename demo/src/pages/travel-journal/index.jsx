import { ThemeMusic } from '../../shared/audio/KeepsakeSound.jsx';
import { lazy, useCallback, useState } from 'react';
import { asset } from '../../shared/assets.js';
import { managementCache } from '../../shared/managementSession.js';
import { useManagementLogin } from '../../shared/hooks/useManagementLogin.js';
import { createJournalClient, journalUser } from './cloud.js';
import { JournalGate } from './JournalGate.jsx';
import './travel.css';
import './diary.css';
import './season.css';

const JournalWorkspace = lazy(() => import('./JournalWorkspace.jsx'));
const endpoint = import.meta.env.VITE_TRAVEL_API ||
  (import.meta.env.PROD ? 'https://travel-journal-cpzgkstamb.cn-hongkong.fcapp.run' : '');
const paper = { '--travel-paper-texture': 'url("' + asset('assets/travel/paper-grain.webp') + '")' };

const journalCache = managementCache(endpoint, journalUser, 7 * 24 * 60 * 60 * 1000);
async function openJournal(password, signal, report) {
  const client = createJournalClient(endpoint, password);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  let stop;
  const interrupted = new Promise((_, reject) => {
    stop = () => {
      client.close();
      reject(signal.aborted ? signal.reason : new Error('打开超时，未修改手帐。请检查网络后重试。'));
    };
    deadline.addEventListener('abort', stop, { once: true });
    if (deadline.aborted) stop();
  });
  try {
    const rows = await Promise.race([client.list(report), interrupted]);
    signal.addEventListener('abort', client.close, { once: true });
    return { client, rows };
  } catch (error) { client.close(); throw error; }
  finally { deadline.removeEventListener('abort', stop); }
}

export default function TravelJournalPage() {
  const [stage, setStage] = useState('正在恢复登录…');
  const open = useCallback((password, signal) => openJournal(password, signal, message => {
    if (!signal.aborted) setStage(message);
  }), []);
  const { session, restoring, pending, error, submit, cancel } = useManagementLogin(journalCache, open);
  if (endpoint && !session) return <div style={paper}><JournalGate submit={submit} busy={restoring || pending} stage={stage} cancel={cancel} error={error} /></div>;
  return <>
    <ThemeMusic/>
    <JournalWorkspace cloud={session?.client} initialRows={session?.rows} />
  </>;
}

// Theme previews never create a journal client, receive credentials or fetch private entries.
export function JournalPreview() {
  return <JournalWorkspace initialRows={[]}/>;
}
