import { isClip, mergeCatalog } from '../../shared/videoCatalog.js';

export function draftFor(content, game) {
  const { title, englishTitle, hours, platform, playPeriod, memories } = game;
  return {
    info: { title, englishTitle: englishTitle || title, platform: platform || 'Steam', hours, playPeriod },
    settings: { avatarMessage: content.avatarMessage ?? '', birthdayTitle: content.birthdayTitle ?? '生日快乐u' },
    notes: memories.filter(m => m.type === 'text').map(n => ({ ...n, body: n.paragraphs?.join('\n') || '' })),
    photos: memories.filter(m => m.type === 'gallery').flatMap(m => m.images),
    videos: memories.filter(isClip)
  };
}

export function diffDraft(base, draft) {
  const changes = {};
  const result = {};
  for (const section of Object.keys(draft)) {
    if (JSON.stringify(base[section]) === JSON.stringify(draft[section])) continue;
    if (section === 'settings' || section === 'videos') result[section] = draft[section];
    else if (section === 'notes') changes.notes = draft.notes.map(({ body, ...note }) => ({
      ...note, paragraphs: body.split('\n').map(p => p.trim()).filter(Boolean)
    }));
    else changes[section] = draft[section];
  }
  if (Object.keys(changes).length) result.changes = changes;
  return result;
}

export function applyEdit(content, id, { changes, videos, settings }) {
  return mergeCatalog(content, {
    sections: changes ? { [id]: changes } : {},
    games: videos ? { [id]: videos } : {},
    settings
  });
}
