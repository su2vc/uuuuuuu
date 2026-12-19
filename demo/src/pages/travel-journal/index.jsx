import { ThemeMusic } from '../../shared/audio/KeepsakeSound.jsx';
import { lazy } from 'react';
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

const journalCache = managementCache(endpoint, journalUser);
async function openJournal(password, signal) {
  const client = createJournalClient(endpoint, password);
  signal.addEventListener('abort', client.close, { once: true });
  try {
    const [rows] = await Promise.all([client.list(), import('./JournalWorkspace.jsx')]);
    return { client, rows };
  } catch (error) {
    signal.removeEventListener('abort', client.close);
    client.close();
    throw error;
  }
}

export default function TravelJournalPage() {
  const { session, restoring, pending, error, submit } = useManagementLogin(journalCache, openJournal);
  if (restoring) return <div style={paper} className="travel-page travel-lock" role="status">正在读取云端…</div>;
  if (endpoint && !session) return <div style={paper}><JournalGate submit={submit} busy={pending} error={error} /></div>;
  return <>
    <ThemeMusic/>
    <JournalWorkspace cloud={session?.client} initialRows={session?.rows} />
  </>;
}

// Theme previews never create a journal client, receive credentials or fetch private entries.
export function JournalPreview() {
  return <JournalWorkspace initialRows={[]}/>;
}
