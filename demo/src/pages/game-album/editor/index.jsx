import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { FilmStrip, ArrowUp, ArrowDown, UploadSimple, Trash, SignOut, CloudArrowDown, Check } from '@phosphor-icons/react';
import { asset } from '../assets.js';
import { checkEdition, editorUser, loadVideoCatalog, videoApi, videoRequest } from '../videoCatalog.js';
import { prepareContent } from '../content.js';
import { Details } from './Fields.jsx';
import { ThemePanel, useThemeEditor } from './ThemePanel.jsx';
import { GamePicker } from './GamePicker.jsx';
import { blankGame, mediaKey } from '../catalogModel.mjs';
import { applyEdit, gamePatch, draftFor } from './draft.js';
import { uploadClip, uploadPhoto } from './upload.js';
import s from './editor.module.css';

const two = n => String(n).padStart(2, '0');
const Preview = lazy(() => import('./Preview.jsx'));
const tabs = { info: '资料', notes: '笔记', photos: '相片', videos: '视频', settings: '彩蛋', theme: '主题' };
const libraryKey = src => mediaKey(asset(src));
const titleFromKey = name => name.replace(/(-[a-f0-9-]{36})?\.mp4$/i, '');
const message = err => err instanceof TypeError ? '连接失败，请检查网络和上传权限' : err.message;

export default function AlbumEditor() {
  const [session, setSession] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [pending, setPending] = useState(false);
  const login = useRef(null);
  useEffect(() => () => login.current?.abort(), []);
  if (!videoApi && !import.meta.env.DEV) return <main className={s.room}>
    <div className={s.login}><h1>纪念册编辑室</h1><p>云端编辑尚未连接。</p><a href="#/">返回入口</a></div>
  </main>;
  async function enter(event) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    if (videoApi && !password) return;
    const controller = new AbortController();
    login.current = controller;
    setPending(true);
    setFeedback('');
    try {
      const catalog = await loadVideoCatalog(asset('content.json'), password, controller.signal);
      setSession({ ...catalog, password });
    } catch (error) {
      if (!controller.signal.aborted) setFeedback(message(error));
    } finally { setPending(false); }
  }
  return <main className={s.room}>
    {session ? <Desk initial={session} exit={() => setSession(null)} /> :
      <form className={s.login} onSubmit={enter}>
        <p className={s.label}><FilmStrip size={21} /> GAME ALBUM</p>
        <h1>纪念册编辑室</h1>
        {videoApi ? <label>管理密码
          <input hidden readOnly name="username" autoComplete="username" value={editorUser}/>
          <input autoFocus maxLength={128} required name="password" type="password" autoComplete="current-password" />
        </label>
          : <p>云端编辑尚未连接，可以先试改内容。预览中的改动不会保存。</p>}
        <button className={s.primary} disabled={pending}>{pending ? '读取中…' : videoApi ? '进入编辑室' : '试用编辑室'}</button>
        {feedback && <p role="alert">{feedback}</p>}
        <a href="#/">返回入口</a>
      </form>}
  </main>;
}

function Desk({ initial, exit }) {
  const [content, setContent] = useState(initial.content);
  const [revision, setRevision] = useState(initial.revision);
  const [gameId, setGameId] = useState(content.games[0].id);
  const lastGame = useRef(gameId);
  const selected = content.games.find(g => g.id === gameId);
  const creating = !selected;
  const game = selected ?? blankGame(gameId);
  const working = creating ? { ...content, games: [...content.games, game] } : content;
  const base = draftFor(content, game);
  const [draft, setDraft] = useState(base);
  const [section, setSection] = useState('info');
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [library, setLibrary] = useState(null);
  const [busy, setBusy] = useState('');
  const [percent, setPercent] = useState(0);
  const task = useRef(null);
  const picker = useRef(null);
  const patch = gamePatch(base, draft, creating);
  const theme = useThemeEditor(initial.password);
  const inTheme = section === 'theme';
  const albumDirty = creating ? JSON.stringify(draft) !== JSON.stringify(base) : Object.keys(patch).length > 0;
  const dirty = inTheme ? theme.dirty : albumDirty;
  const pendingEdits = albumDirty || theme.dirty;
  const locked = Boolean(busy);
  const call = (body, signal) => videoRequest(initial.password, body, signal);
  const items = Array.isArray(draft[section]) ? draft[section] : null;
  const active = items ? items[index] : draft[section];
  const photos = section === 'photos';
  const original = draftFor(initial.original, initial.original.games.find(g => g.id === gameId) ?? game);
  const current = { ...game, ...draft.info, title: draft.info.title.trim() || '新游戏' };
  const canCreate = !videoApi || initial.createGame;
  const canUploadImage = videoApi && initial.photoUpload;

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (!pendingEdits && !locked) return;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pendingEdits, locked]);

  function discardOK() {
    return !albumDirty || window.confirm('放弃当前游戏和彩蛋的改动？上传的文件仍留在 OSS。');
  }
  function select(tab, position = 0) {
    setSection(tab);
    setIndex(position);
    setLibrary(null);
    setFeedback('');
  }
  function switchGame(id) {
    if (!discardOK()) return;
    setGameId(id);
    setDraft(draftFor(content, content.games.find(g => g.id === id)));
    select(section);
  }
  function createGame() {
    if (!discardOK()) return;
    if (!creating) lastGame.current = gameId;
    const game = blankGame('game-' + crypto.randomUUID());
    setGameId(game.id);
    setDraft(draftFor(content, game));
    select('info');
  }
  function change(next, position = index) {
    setDraft({ ...draft, [section]: next });
    setIndex(position);
    setFeedback('');
  }
  function update(fields) {
    const next = { ...active, ...fields };
    change(items ? items.map((v, i) => i === index ? next : v) : next);
  }
  function move(delta) {
    const next = [...items];
    next.splice(index, 1);
    next.splice(index + delta, 0, active);
    change(next, index + delta);
  }
  function remove() {
    if (!window.confirm('从纪念册移除这条内容？' + (active.src ? 'OSS 原文件会保留。' : ''))) return;
    change(items.filter(v => v !== active), Math.max(0, Math.min(index, items.length - 2)));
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
  function add(item) {
    const entry = section === 'videos' && !item.id ? { ...item, id: gameId + '-' + crypto.randomUUID() } : item;
    change([...items, entry], items.length);
    setLibrary(null);
  }
  function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPercent(0);
    perform('上传中', async signal => {
      if (section === 'info') {
        const { src } = await uploadPhoto(file, gameId, call, signal, fetch, 'signCharacter');
        update({ character: src });
      } else {
        add(photos ? await uploadPhoto(file, gameId, call, signal) : await uploadClip(file, gameId, call, setPercent, signal));
      }
      setFeedback('文件已上传，保存后访客可见');
    });
  }
  function browse() {
    if (library) return setLibrary(null);
    perform('读取中', async signal => {
      const pool = new Map();
      if (videoApi && (!photos || initial.photoUpload)) {
        const { files } = await call({ action: photos ? 'photos' : 'list', game: gameId }, signal);
        for (const file of files) pool.set(libraryKey(file.src), photos ? { src: file.src } :
          { src: file.src, type: 'video', title: titleFromKey(file.name), description: '' });
      }
      for (const entry of [...original[section], ...base[section]]) pool.set(libraryKey(entry.src), entry);
      setLibrary([...pool.values()]);
    });
  }
  function checked() {
    const { title, platform, playPeriod } = draft.info;
    const duplicate = content.games.some(g => g.id !== gameId && g.title.trim().toLowerCase() === title.trim().toLowerCase());
    const invalidPeriod = playPeriod && (!playPeriod.start || !playPeriod.end || playPeriod.start > playPeriod.end);
    const problem = !title.trim() || !platform.trim() ? '请填写游戏名和平台'
      : duplicate ? '游戏名已存在' : invalidPeriod ? '请检查游玩起止日期' : '';
    if (problem) {
      select('info');
      setFeedback(problem);
      return;
    }
    for (const tab of ['notes', 'videos']) {
      const i = draft[tab].findIndex(v => !v.title.trim() || (tab === 'notes' && !v.excerpt.trim()));
      if (i >= 0) {
        select(tab, i);
        setFeedback(tab === 'notes' ? '请填写笔记标题和摘要' : '请填写视频标题');
        return;
      }
    }
    if (!draft.settings.birthdayTitle.trim()) {
      select('settings');
      setFeedback('请填写生日祝福');
      return;
    }
    try { return prepareContent(applyEdit(working, gameId, patch)); }
    catch (error) { select('info'); setFeedback('请检查游戏资料和日期 · ' + error.message); }
  }
  function showTheme(override, rehearse = false) {
    if (!theme.draft) return;
    setPreview({ content: prepareContent(content), theme: theme.draft, override, rehearse, tour: true });
  }
  function show(birthday = false) {
    if (inTheme) return showTheme();
    const result = checked();
    if (result) setPreview({ content: result, birthday, theme: theme.draft ?? undefined });
  }
  function save() {
    if (inTheme) return perform('保存中', async signal => {
      await theme.save(signal);
      setFeedback('全站主题已保存，刷新后生效');
    });
    if (!checked()) return;
    perform('保存中', async signal => {
      const next = checkEdition(await call({ action: 'saveAlbum', game: gameId, revision, ...patch }, signal));
      const saved = next.content;
      setRevision(next.revision);
      setContent(saved);
      setDraft(draftFor(saved, saved.games.find(g => g.id === gameId)));
      setLibrary(null);
      setFeedback('已保存，刷新纪念册即可查看');
    });
  }
  const collected = library && new Set(items.map(v => libraryKey(v.src)));
  const available = library?.filter(f => !collected.has(libraryKey(f.src)));
  return <div className={s.desk}>
    <header className={s.top}>
      <div><p className={s.label}><FilmStrip size={18}/> GAME ALBUM</p><h1>纪念册编辑室</h1></div>
      <button disabled={locked || (inTheme && !theme.draft)} onClick={() => show()}>预览</button>
      <button disabled={locked} onClick={() => (!pendingEdits || window.confirm('放弃所有未保存的改动并退出？')) && exit()}><SignOut size={19}/>退出</button>
    </header>
    <nav className={s.tabs} aria-label="编辑内容">
      {Object.entries(tabs).map(([key, name]) => <button key={key} disabled={locked}
        aria-pressed={section === key} onClick={() => select(key)}>{name}
        {(key === 'theme' ? theme.dirty : JSON.stringify(base[key]) !== JSON.stringify(draft[key])) && <sup aria-label="已修改">•</sup>}</button>)}
    </nav>
    {inTheme ? <ThemePanel editor={theme} preview={showTheme} locked={locked} update={fields => {
      theme.setDraft(prev => ({ ...prev, ...fields }));
      setFeedback('');
    }}/> : <>
    <section className={s.toolbar}>
      {section === 'settings' ? <><strong>整本纪念册共用</strong>
        <button disabled={locked} onClick={() => show(true)}>播放生日祝福</button></> :
        <GamePicker games={working.games.map(g => g.id === gameId ? current : g)} current={current}
          disabled={locked} choose={switchGame} create={canCreate && !creating ? createGame : null}/>}
      {creating && section !== 'settings' && <button disabled={locked} onClick={() => switchGame(lastGame.current)}>取消新增</button>}
      {section === 'notes' && <button disabled={locked} onClick={() => add({
        type: 'text', id: 'note-' + crypto.randomUUID(), title: '', excerpt: '', body: ''
      })}>＋ 添加笔记</button>}
      {(photos || section === 'videos') && <>
        <input hidden ref={picker} type="file" accept={photos ? 'image/jpeg,image/png,image/webp' : 'video/mp4,.mp4'} onChange={upload}/>
        <button disabled={locked} onClick={browse} aria-expanded={!!library}><CloudArrowDown size={20}/>素材库</button>
        <button disabled={locked || !videoApi || (photos && !canUploadImage)} onClick={() => picker.current.click()}>
          <UploadSimple size={20}/>{photos && !canUploadImage ? '相片上传未开通' : '上传' + tabs[section]}</button>
      </>}
    </section>
    {available && <div className={s.inventory}>
      {available.length ? available.map(f => <button key={f.src} disabled={locked} onClick={() => add(f)}>
        {photos && <img className={s.thumb} src={asset(f.src)} loading="lazy" alt=""/>}
        ＋ {f.title || f.caption || f.src.split('/').pop()}</button>) : <p>当前游戏的素材都已收录。</p>}
    </div>}
    <div className={items ? s.work : undefined}>
      {items && <section className={s.roll}>
        <p className={s.label}>{tabs[section]} · {two(items.length)}</p>
        <div className={s.items} key={gameId + section}>
          {items.map((v, i) => <button key={v.src || v.id} aria-current={i === index} disabled={locked}
            onClick={() => setIndex(i)}><small>{two(i + 1)}</small>
            {photos && <img className={s.thumb} src={asset(v.src)} loading="lazy" alt=""/>}
            <span>{photos ? v.caption || v.note || '相片 ' + two(i + 1) : v.title || '未命名'}</span></button>)}
        </div>
      </section>}
      {active ? <fieldset disabled={locked} className={s.paper}>
        {items && <div className={s.actions}>
          <span>{two(index + 1)} / {two(items.length)}</span>
          <button disabled={!index} onClick={() => move(-1)}><ArrowUp/>上移</button>
          <button disabled={index === items.length - 1} onClick={() => move(1)}><ArrowDown/>下移</button>
          <button className={s.remove} onClick={remove}><Trash/>移除</button>
        </div>}
        {section === 'info' && <div className={s.logo}>
          <img src={asset(draft.info.character)} alt="游戏角色图"/>
          {canUploadImage && initial.createGame && <>
            <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={upload}/>
            <button onClick={() => picker.current.click()}><UploadSimple size={18}/>更换角色图</button>
          </>}
        </div>}
        {!preview && <Details section={section} value={active} update={update}/>}
      </fieldset> : <div className={s.empty}>还没有{tabs[section]}</div>}
    </div>
    </>}
    <footer className={s.status}>
      <span role="status">{busy === '上传中' && section === 'videos' ? '上传中 ' + percent + '%' : busy || feedback ||
        (!videoApi ? '仅预览 · 改动不会保存' : dirty ? (inTheme ? '仅更新主题' : '有未保存的改动') : '保存后访客可见')}</span>
      {busy === '上传中' ? <button onClick={() => task.current?.abort()}>取消上传</button> :
        <button className={s.primary} disabled={!dirty || locked || !videoApi || (inTheme && Boolean(theme.error || theme.invalid))} onClick={save}><Check size={18}/>保存并更新</button>}
    </footer>
    {preview && <Suspense fallback={<p role="status">载入预览…</p>}>
      <Preview {...preview} game={preview.tour && creating ? lastGame.current : gameId} close={() => setPreview(null)}/>
    </Suspense>}
  </div>;
}
