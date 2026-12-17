import { useEffect, useId, useRef, useState } from 'react';
import { CaretDown, Check, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { asset } from '../assets.js';
import s from './editor.module.css';

export function GamePicker({ games, current, disabled, choose, create }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const root = useRef(null);
  const button = useRef(null);
  const list = useRef(null);
  const id = useId();
  const matches = games.filter(g => [g.title, g.englishTitle, g.id].some(
    text => text?.toLowerCase().includes(query.trim().toLowerCase())
  ));
  const active = matches[cursor];

  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!root.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const view = list.current;
    const item = view.children[cursor];
    if (!item) return;
    const offset = item.getBoundingClientRect().top - view.getBoundingClientRect().top;
    if (offset < 0) view.scrollTop += offset;
    else if (offset + item.offsetHeight > view.clientHeight) view.scrollTop += offset + item.offsetHeight - view.clientHeight;
  }, [open, cursor, query]);

  function show() {
    setQuery('');
    setCursor(Math.max(0, games.findIndex(g => g.id === current.id)));
    setOpen(true);
  }
  function close() {
    setOpen(false);
    button.current.focus({ preventScroll: true });
  }
  function pick(game) {
    close();
    if (game.id !== current.id) choose(game.id);
  }
  function navigate(event) {
    if (event.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && matches.length) {
      event.preventDefault();
      setCursor((cursor + step + matches.length) % matches.length);
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      pick(active);
    }
  }
  return <div ref={root} className={s.picker}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (open && e.key === 'Escape') { e.preventDefault(); close(); } }}>
    <button ref={button} className={s.trigger} disabled={disabled} aria-expanded={open}
      aria-label={'选择游戏，' + current.title} aria-haspopup="dialog"
      onClick={() => open ? close() : show()}
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); show(); } }}>
      <img alt="" src={asset(current.character)}/><span>{current.title}</span><CaretDown/>
    </button>
    {open && <div className={s.menu} role="dialog" aria-label="选择游戏">
      <div className={s.search}><MagnifyingGlass size={18}/>
        <input autoFocus={window.matchMedia?.('(pointer: fine)').matches ?? true} role="combobox" aria-label="搜索游戏" placeholder="搜索游戏" autoComplete="off"
          aria-expanded="true" aria-controls={id} aria-activedescendant={active ? id + cursor : undefined}
          value={query} onChange={e => { setQuery(e.target.value); setCursor(0); }} onKeyDown={navigate}/>
      </div>
      <div id={id} role="listbox" aria-label="游戏" className={s.choices} ref={list}>
        {matches.map((g, i) => <button key={g.id} id={id + i} role="option" aria-selected={g.id === current.id}
          data-active={i === cursor} tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => pick(g)}>
          <img alt="" src={asset(g.character)} loading="lazy"/><span>{g.title}</span>
          {g.id === current.id && <Check weight="bold"/>}
        </button>)}
      </div>
      {!matches.length && <p role="status">没有匹配的游戏</p>}
      {create && <button className={s.newGame} onClick={() => { close(); create(); }}>
        <Plus weight="bold"/>新增游戏
      </button>}
    </div>}
  </div>;
}
