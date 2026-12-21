import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MemoryBoard, ImageViewer } from './MemoryBlocks.jsx';
import { AvatarKeepsake } from './AvatarKeepsake.jsx';
import { GameNavigation } from './GameNavigation.jsx';
import { GameIndex } from './GameIndex.jsx';
import { formatPlayPeriod } from './playPeriod.js';
import { useKeepsakeAudio } from '../../shared/audio/KeepsakeSound.jsx';
import { pageHash, parsePageHash } from '../../shared/navigation.js';
export function Album({
  content, previewGame, initialGame, syncRoute = !previewGame
}) {
  const games = content.games;
  const audio = useKeepsakeAudio();
  const initial = Math.max(0, games.findIndex(g => g.id === (previewGame || initialGame)));
  const [{ gameId, direction }, setPage] = useState({ gameId: initialGame || games[initial].id, direction: 0 }),
    [viewer, setViewer] = useState(null),
    [indexOpen, setIndexOpen] = useState(false),
    [visitedIds, setVisitedIds] = useState(() => new Set([games[initial].id])),
    [expandedVideoIds, setExpandedVideoIds] = useState(() => new Set());
  const panel = useRef(null),
    indexButton = useRef(null),
    navigation = useRef(null);
  const selected = Math.max(0, games.findIndex(game => game.id === gameId));
  const selectedRef = useRef(selected),
    soundedSelection = useRef(initial),
    scrolls = useRef({});
  const game = games[selected];
  selectedRef.current = selected;
  const choose = index => {
    index = Math.max(0, Math.min(games.length - 1, index));
    if (index === selectedRef.current) return;
    if (panel.current) scrolls.current[games[selectedRef.current].id] = panel.current.scrollTop;
    setPage({ gameId: games[index].id, direction: Math.sign(index - selectedRef.current) });
    selectedRef.current = index;
    setVisitedIds(previous => new Set(previous).add(games[index].id));
    if (syncRoute) history.replaceState(null, '', pageHash('game-album', [games[index].id]));
  };
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = scrolls.current[game.id] || 0;
  }, [game.id]);
  useEffect(() => {
    // Selection changes only after navigation settles. Skip mount and same-game commits.
    if (soundedSelection.current === selected) return;
    soundedSelection.current = selected;
    audio.play('page');
  }, [selected, audio.play]);
  useEffect(() => {
    if (!syncRoute) return;
    // A bundled backup may not yet contain a newly published game.
    if (games.some(game => game.id === gameId)) {
      history.replaceState(null, '', pageHash('game-album', [gameId]));
    }
    const hash = () => {
      const { pageId, segments } = parsePageHash(location.hash);
      if (pageId !== 'game-album') return;
      const i = games.findIndex(g => g.id === segments[0]);
      if (i >= 0) navigation.current?.select(i);
    };
    window.addEventListener('hashchange', hash);
    return () => window.removeEventListener('hashchange', hash);
  }, [games, gameId, syncRoute]);
  const toggleVideos = () => setExpandedVideoIds(previous => {
    const next = new Set(previous);
    if (next.has(game.id)) next.delete(game.id);
    else next.add(game.id);
    return next;
  });
  const closeIndex = () => setIndexOpen(false);
  const openIndex = () => setIndexOpen(true);
  return <main className={`album theme-${game.id}`} style={{
    '--paper': game.paper,
    '--ink': game.ink
  }}>
    <svg width="0" height="0" aria-hidden="true" style={{
      position: 'absolute'
    }}><filter id="solid-alpha" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="discrete" tableValues="0 0 0 1" /></feComponentTransfer></filter></svg>
    <AvatarKeepsake avatars={content.avatars} message={content.avatarMessage} />
    <GameNavigation games={games} selected={selected} visitedIds={visitedIds} onSelect={choose} onOpenIndex={openIndex} indexButton={indexButton} navigationControl={navigation} />
    <section ref={panel} id="memories" className="memories" role="tabpanel" aria-labelledby={`tab-${game.id}`} tabIndex="-1">
      <div key={game.id} className="memory-content" style={{ '--page-direction': direction }}>
        <header className="game-heading"><h1 id="current-game-title" tabIndex={-1} className={`wordmark wordmark-${game.id}`}>{game.title}</h1><p><span className="game-period">{formatPlayPeriod(game.playPeriod, { includeYear: true })}</span>{game.hours !== null && <><span>·</span><span title="截图所示周记录的累计时长">{game.hours} h</span></>}<span className="platform-label">{game.platform}</span></p></header>
        <MemoryBoard game={game} videosExpanded={expandedVideoIds.has(game.id)} onToggleVideos={toggleVideos} onExpand={(images, index) => setViewer({
          images,
          index
        })} />
        {content.demoMode && <footer>周期与时长以各游戏已录入记录为准<br />回忆文字和部分宣传素材仍为演示内容</footer>}
      </div>
    </section>
    {viewer && <ImageViewer value={viewer} onClose={() => setViewer(null)} />}
    {indexOpen && <GameIndex games={games} selected={selected} visitedIds={visitedIds} onClose={closeIndex} onSelect={index => {
      navigation.current?.select(index);
      closeIndex();
    }} />}
  </main>;
}
