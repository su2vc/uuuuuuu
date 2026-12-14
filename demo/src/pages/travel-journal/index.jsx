import { useEffect, useState } from 'react';
import { asset } from '../../shared/assets.js';
import { JournalGate } from './JournalGate.jsx';
import { JournalWorkspace } from './JournalWorkspace.jsx';
import './travel.css';
import './diary.css';

const endpoint = import.meta.env.VITE_TRAVEL_API ||
  (import.meta.env.PROD ? 'https://travel-journal-cpzgkstamb.cn-hongkong.fcapp.run' : '');
const paper = { '--travel-paper-texture': 'url("' + asset('assets/travel/paper-grain.webp') + '")' };

export default function TravelJournalPage() {
  const [session, setSession] = useState(null);
  useEffect(() => () => session?.client.close(), [session]);
  if (endpoint && !session) return <div style={paper}><JournalGate endpoint={endpoint} onOpen={setSession} /></div>;
  return <JournalWorkspace cloud={session?.client} initialRows={session?.rows} onLock={() => setSession(null)} />;
}
