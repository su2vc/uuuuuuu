import { useEffect, useRef, useState } from 'react';
import { FilmStrip, ArrowUp, ArrowDown, UploadSimple, Trash, SignOut, CloudArrowDown, Check } from '@phosphor-icons/react';
import { asset } from '../../shared/assets.js';
import { isClip, loadVideoCatalog, videoApi, videoRequest } from '../../shared/videoCatalog.js';
import { uploadClip } from './upload.js';
import s from './editor.module.css';

const two = n => String(n).padStart(2, '0');
const clips = game => game.memories.filter(isClip);
const titleFromKey = name => name.replace(/(-[a-f0-9-]{36})?\.mp4$/i, '');
const message = err => err instanceof TypeError ? '连接失败，请检查网络和上传权限' : err.message;

export default function AlbumEditor() {
  const [session, setSession] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [pending, setPending] = useState(false);
  const login = useRef(null);
  useEffect(() => () => login.current?.abort(), []);
  if (!videoApi && !import.meta.env.DEV) return <main className={s.room}>
    <div className={s.login}><h1>视频编辑室</h1><p>云端编辑尚未连接。</p><a href="#/">返回入口</a></div>
  </main>;
  async function enter(event) {
    event.preventDefault();
    const token = new FormData(event.currentTarget).get('token')?.trim();
    if (videoApi && !token) return;
    const controller = new AbortController();
    login.current = controller;
    setPending(true);
    setFeedback('');
    try {
      const catalog = await loadVideoCatalog(asset('content.json'), token, controller.signal);
      setSession({ ...catalog, token });
    } catch (error) {
      if (!controller.signal.aborted) setFeedback(message(error));
    } finally { setPending(false); }
  }
  return <main className={s.room}>
    {session ? <Desk initial={session} exit={() => setSession(null)} /> :
      <form className={s.login} onSubmit={enter}>
        <p className={s.label}><FilmStrip size={21} /> GAME ALBUM</p>
        <h1>视频编辑室</h1>
        {videoApi ? <label>管理口令<input required name="token" type="password" autoComplete="current-password" /></label>
          : <p>云端编辑尚未连接，可以先浏览已有视频和试改文案。预览中的改动不会保存。</p>}
        <button className={s.primary} disabled={pending}>{pending ? '读取中…' : videoApi ? '进入编辑室' : '预览视频清单'}</button>
        {feedback && <p role="alert">{feedback}</p>}
        <a href="#/">返回入口</a>
      </form>}
  </main>;
}

function Desk({ initial, exit }) {
  const [games, setGames] = useState(initial.content.games);
  const [revision, setRevision] = useState(initial.revision);
  const [gameId, setGameId] = useState(games.find(g => clips(g).length)?.id ?? games[0].id);
  const game = games.find(g => g.id === gameId);
  const [videos, setVideos] = useState(() => clips(game));
  const [index, setIndex] = useState(0);
  const active = videos[index];
  const [feedback, setFeedback] = useState('');
  const [library, setLibrary] = useState(null);
  const [busy, setBusy] = useState('');
  const [percent, setPercent] = useState(0);
  const task = useRef(null);
  const picker = useRef(null);
  const dirty = JSON.stringify(videos) !== JSON.stringify(clips(game));
  const locked = Boolean(busy);
  const call = (body, signal) => videoRequest(initial.token, body, signal);

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (!dirty && !locked) return;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, locked]);

  function discardOK() {
    return !dirty || window.confirm('放弃还没保存的改动？已上传的原片仍留在 OSS。');
  }
  function switchGame(id) {
    if (!discardOK()) return;
    setGameId(id);
    setVideos(clips(games.find(g => g.id === id)));
    setIndex(0);
    setLibrary(null);
    setFeedback('');
  }
  function change(next, position = index) {
    setVideos(next);
    setIndex(position);
    setFeedback('');
  }
  function update(fields) {
    change(videos.map((v, i) => i === index ? { ...v, ...fields } : v));
  }
  function move(delta) {
    const next = [...videos];
    next.splice(index, 1);
    next.splice(index + delta, 0, active);
    change(next, index + delta);
  }
  function remove() {
    if (!window.confirm('从清单移除「' + active.title + '」？OSS 原片会保留。')) return;
    change(videos.filter(v => v !== active), Math.max(0, Math.min(index, videos.length - 2)));
  }
  async function perform(label, operation) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(label);
    setFeedback('');
    try { await operation(controller.signal); }
    catch (error) { setFeedback(controller.signal.aborted ? '已取消上传' : message(error)); }
    finally { task.current = null; setBusy(''); }
  }
  function add(clip) {
    change([...videos, clip], videos.length);
    setLibrary(null);
  }
  function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPercent(0);
    perform('上传中', async signal => {
      add(await uploadClip(file, game.id, call, setPercent, signal));
      setFeedback('已上传，保存后加入清单');
    });
  }
  function browse() {
    if (library) return setLibrary(null);
    perform('读取中', async signal => {
      const { files } = await call({ action: 'list', game: game.id }, signal);
      setLibrary(files);
    });
  }
  function save() {
    const invalid = videos.findIndex(v => !v.title.trim() || v.title.length > 150);
    if (invalid >= 0) { setIndex(invalid); setFeedback('请填写标题，最多 150 字'); return; }
    perform('保存中', async signal => {
      const next = await call({ action: 'save', game: game.id, revision, videos }, signal);
      setRevision(next.revision);
      setGames(games.map(g => g.id === gameId ? { ...g, memories: [...g.memories.filter(m => !isClip(m)), ...next.videos] } : g));
      setVideos(next.videos);
      setLibrary(null);
      setFeedback('已保存到云端');
    });
  }
  const available = library?.filter(f => !videos.some(v => v.src === f.src));
  return <div className={s.desk}>
    <header className={s.top}>
      <div><p className={s.label}><FilmStrip size={18} /> GAME ALBUM</p><h1>视频编辑室</h1></div>
      <button disabled={locked} onClick={() => discardOK() && exit()}><SignOut size={19} />退出</button>
    </header>
    <section className={s.toolbar}>
      <select aria-label="选择游戏" disabled={locked} value={gameId} onChange={e => switchGame(e.target.value)}>
        {games.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
      </select>
      <input hidden ref={picker} type="file" accept="video/mp4,.mp4" onChange={upload} />
      <button disabled={locked || !videoApi} onClick={browse} aria-expanded={!!library}><CloudArrowDown size={20}/>从 OSS 选取</button>
      <button disabled={locked || !videoApi} onClick={() => picker.current.click()}><UploadSimple size={20}/>上传视频</button>
    </section>
    {available && <div className={s.inventory}>
      {available.length ? available.map(f => <button key={f.src} disabled={locked}
        onClick={() => add({ src: f.src, title: titleFromKey(f.name), description: '', type: 'video' })}>＋ {f.name}</button>)
        : <p>当前游戏没有未收录的 MP4。</p>}
    </div>}
    <div className={s.work}>
      <section className={s.roll}>
        <p className={s.label}>片单 · {two(videos.length)}</p>
        <div className={s.items}>
          {videos.map((v, i) => <button key={v.src} aria-current={i === index} disabled={locked}
            onClick={() => setIndex(i)}><small>{two(i + 1)}</small><span>{v.title || '未命名'}</span></button>)}
          {!videos.length && <p>还没有视频</p>}
        </div>
      </section>
      {active ? <section className={s.paper}>
        <video key={active.src} controls playsInline preload="metadata" src={active.src} aria-label={active.title} />
        <div className={s.actions}>
          <span>{two(index + 1)} / {two(videos.length)}</span>
          <button disabled={locked || !index} onClick={() => move(-1)}><ArrowUp/>上移</button>
          <button disabled={locked || index === videos.length - 1} onClick={() => move(1)}><ArrowDown/>下移</button>
          <button className={s.remove} disabled={locked} onClick={remove}><Trash/>移除</button>
        </div>
        <label>标题<input disabled={locked} maxLength={150} value={active.title} onChange={e => update({ title: e.target.value })}/></label>
        <label>描述<textarea disabled={locked} rows={3} maxLength={3000} value={active.description ?? ''} onChange={e => update({ description: e.target.value })} /></label>
      </section> : <div className={s.empty}><FilmStrip size={48} /><p>为这款游戏添加第一段视频</p></div>}
    </div>
    <footer className={s.status}>
      <span role="status">{busy === '上传中' ? '上传中 ' + percent + '%' : busy || feedback ||
        (!videoApi ? '仅预览 · 改动不会保存' : dirty ? '有未保存的改动' : '已同步')}</span>
      {busy === '上传中' ? <button onClick={() => task.current?.abort()}>取消上传</button> :
        <button className={s.primary} disabled={!dirty || locked || !videoApi} onClick={save}><Check size={18}/>保存片单</button>}
    </footer>
  </div>;
}
