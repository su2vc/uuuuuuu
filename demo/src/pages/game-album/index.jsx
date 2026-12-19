import { useEffect } from 'react';
import AlbumExperience from './AlbumExperience.jsx';
import { shouldCelebrateBirthday } from './birthdayRules.js';
import { ThemeMusic, useKeepsakeAudio } from '../../shared/audio/KeepsakeSound.jsx';
// Preserve the established album cascade.
import './opening.css';
import './birthday.css';
import './memories.css';
import './keepsakes.css';
import './styles.css';

export default function GameAlbumPage({ entry }) {
  const { stopEffects } = useKeepsakeAudio();
  useEffect(() => () => {
    stopEffects();
  }, [stopEffects]);
  return <div className="game-album-page">
    <ThemeMusic/>
    <AlbumExperience birthday={shouldCelebrateBirthday(entry.enteredAt)} />
  </div>;
}
