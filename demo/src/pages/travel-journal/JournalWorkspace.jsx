import { useTheme } from '../../themes/Theme.jsx';
import { Ornament } from '../../themes/Illustrations.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Compass, GlobeHemisphereEast, Images, SuitcaseSimple, MagnifyingGlass, MapPin, MapTrifold, PencilSimpleLine, Plus, X } from '@phosphor-icons/react';
import { asset } from '../../shared/assets.js';
import { MapPanel } from './map/MapPanel.jsx';
import { CITY_MAP_ZOOM } from './map/config.js';
import { JournalCover } from './JournalCover.jsx';
import { bindSheetDrag } from './bindSheetDrag.js';
import { JournalMenu } from './JournalMenu.jsx';
import { useJournalStorage } from './useJournalStorage.js';
import catalog from 'virtual:travel-catalog';
import { createBoundaryService, findArea, matchRecordArea } from './boundaries.js';
import { cleanRecord, formatTravelDates } from './records.js';
import { createDiaryDay, createDiaryEntry, nextDiaryDate } from './diary.js';
import { TravelDiary } from './TravelDiary.jsx';
import { searchPlaces } from './geocoding.js';
import { regionBounds, regionContainsPoint, sameCity } from './regions.js';
import { usePhotoURLs } from './usePhotoURLs.js';
import { RecordEditor, TravelList, PhotoViewer } from './TravelDialogs.jsx';

export default function JournalWorkspace({ cloud, initialRows }) {
  const { id: season } = useTheme();
  const boundaries = useMemo(() => createBoundaryService({ catalog, baseURL: asset('pages/travel-journal/boundaries/') }), []);
  const [selectedId, setSelectedId] = useState(initialRows?.[0]?.id || '');
  const [countries, setCountries] = useState([]), [areas, setAreas] = useState([]);
  const [provinces, setProvinces] = useState(null);
  const [browseCountry, setBrowseCountry] = useState(''), [parentArea, setParentArea] = useState(null);
  const [boundaryLoading, setBoundaryLoading] = useState(true), [boundaryError, setBoundaryError] = useState(''), [boundaryAttempt, setBoundaryAttempt] = useState(0);
  const [toast, setToast] = useState(''), [tab, setTab] = useState('map'), [mobileExpanded, setMobileExpanded] = useState(false);
  const sheet = useRef(null), sheetContent = useRef(null);
  useEffect(() => bindSheetDrag(sheet.current, setMobileExpanded), []);
  useEffect(() => { if (!mobileExpanded) sheetContent.current.scrollTop = 0; }, [mobileExpanded]);
  const [picking, setPicking] = useState(false), [draft, setDraft] = useState(null), [editing, setEditing] = useState(false);
  const [query, setQuery] = useState(''), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState(''), [results, setResults] = useState([]), [candidate, setCandidate] = useState(null);
  const [viewer, setViewer] = useState(null), [locating, setLocating] = useState(false);
  const [diaryDayId, setDiaryDayId] = useState(''), [editorTarget, setEditorTarget] = useState({ dayId: '', entryId: '' });
  const map = useRef(null), searchRequest = useRef(null), cityRequest = useRef(null), searchInput = useRef(null);
  const mounted = useRef(false), boundaryRequest = useRef(0), requestedDataset = useRef('');
  const { records, saving, progress, conflict, saveError, resetError,
    saveDraft, backupBusy, exportBackup, importBackup, usage } = useJournalStorage({
    cloud, initialRows, setToast, mounted,
  });
  const locatedRecords = useMemo(() => records.map(record => {
    const area = record.region && matchRecordArea(record, areas);
    return area ? { ...record, region: area.region } : record;
  }), [records, areas]);
  const visible = usePhotoURLs(locatedRecords);
  const allPhotos = useMemo(() => visible.flatMap(record => record.days.flatMap(day =>
    day.entries.flatMap(entry => entry.photos.map(photo => ({
      ...photo, context: [record.place, day.date, entry.time].filter(Boolean).join(' · '),
    }))))), [visible]);
  const selected = candidate
    ? visible.find(record => record.id === selectedId && sameCity(record, candidate)) || visible.find(record => sameCity(record, candidate))
    : visible.find(record => record.id === selectedId) || visible[0];
  const selectedArea = candidate || (picking ? null : draft || selected);
  const cityRecords = selected ? visible.filter(record => sameCity(record, selected)) : [];
  const countryOptions = useMemo(() => countries.toSorted((a, b) => a.place.localeCompare(b.place, 'zh-CN')), [countries]);
  const hasCities = area => Boolean(catalog.countries.CHN.children?.[area?.region?.id]);

  const [nearby, setNearby] = useState(null);
  const stopSearch = useCallback(() => {
    searchRequest.current?.abort();
    searchRequest.current = null;
    setSearching(false);
    setResults([]);
    setSearchError('');
  }, []);
  const showWorld = () => {
    stopSearch();
    setNearby(null);
    boundaryRequest.current += 1;
    requestedDataset.current = '';
    cityRequest.current?.abort();
    setLocating(false);
    setBoundaryLoading(false);
    setBoundaryError('');
    setBrowseCountry('');
    setQuery('');
    setParentArea(null);
    setAreas([]);
    setCandidate(null);
    setTab('map');
    map.current?.world();
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      searchRequest.current?.abort();
      cityRequest.current?.abort();
      setTimeout(() => {
        if (!mounted.current) boundaries.dispose();
      }, 0);
    };
  }, [boundaries]);

  useEffect(() => {
    let cancelled = false;
    setBoundaryLoading(true);
    boundaries.world().then(world => {
      if (cancelled) return;
      setCountries(world);
      setBoundaryLoading(false);
      setBoundaryError('');
    }).catch(error => { if (!cancelled) { setBoundaryLoading(false); setBoundaryError(error.message); } });
    return () => { cancelled = true; };
  }, [boundaries, boundaryAttempt]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadAreas = async (countryCode, parent = null, focus = false) => {
    const request = ++boundaryRequest.current;
    requestedDataset.current = parent ? parent.region.id : `country:${countryCode}`;
    setBrowseCountry(countryCode);
    setParentArea(parent);
    setBoundaryLoading(true);
    setBoundaryError('');
    setAreas([]);
    const country = countries.find(item => item.region.countryCode === countryCode);
    if (focus) {
      setCandidate(null);
      setQuery(parent?.place || '');
      map.current?.focusArea(parent || country);
    }
    try {
      const rows = parent ? await boundaries.province(parent) : await boundaries.country(countryCode);
      if (request === boundaryRequest.current && mounted.current) {
        if (!parent && countryCode === 'CHN') setProvinces(rows);
        setAreas(rows.length ? rows : country ? [country] : []);
        setBoundaryLoading(false);
      }
      return rows;
    } catch (error) {
      if (request === boundaryRequest.current && mounted.current) { setBoundaryLoading(false); setBoundaryError(error.message); }
      return null;
    }
  };

  const viewportChanged = ({ longitude, latitude, zoom }) => {
    if (zoom < 3 || !countries.length) return;
    if (findArea(areas, longitude, latitude) || (parentArea && regionContainsPoint(parentArea.region.geometry, longitude, latitude))) return;
    const country = findArea(countries, longitude, latitude);
    const code = country?.region.countryCode;
    if (code && code !== browseCountry && requestedDataset.current !== `country:${code}`) browseAreas(code);
  };

  const browseAreas = (...arguments_) => {
    if (arguments_[2]) { stopSearch(); setNearby(null); }
    cityRequest.current?.abort();
    setLocating(false);
    return loadAreas(...arguments_);
  };

  const select = useCallback((id, zoom = CITY_MAP_ZOOM) => {
    stopSearch(); setNearby(null);
    cityRequest.current?.abort();
    setLocating(false);
    setSelectedId(id);
    setDiaryDayId('');
    setMobileExpanded(false);
    const record = locatedRecords.find(item => item.id === id);
    if (record) map.current?.focus([record.longitude, record.latitude], zoom);
    setTab('map');
    setCandidate(null);
  }, [locatedRecords, stopSearch]);

  const beginRecord = point => {
    if (backupBusy) return;
    stopSearch(); setNearby(null);
    cityRequest.current?.abort();
    setLocating(false);
    setTab('map');
    resetError();
    setCandidate(null);
    setResults([]);
    const day = createDiaryDay();
    setDraft({ id: crypto.randomUUID(), title: '', place: point?.place || '', country: point?.country || '', longitude: point?.longitude ?? 0, latitude: point?.latitude ?? 0, ...(point?.region ? { region: point.region } : {}), startDate: '', endDate: '', note: '', photos: [], days: [day] });
    setEditorTarget({ dayId: day.id, entryId: '' });
    setEditing(Boolean(point));
    setPicking(!point);
    if (!point) setMobileExpanded(false);
    if (!point) searchInput.current?.focus({ preventScroll: true });
  };

  const pick = point => {
    setDraft(previous => ({ ...previous, place: point.place, country: point.country, longitude: point.longitude, latitude: point.latitude, region: point.region }));
    setPicking(false);
    setEditing(true);
  };

  const chooseCity = async (point, fromMap = false) => {
    stopSearch(); setNearby(null);
    cityRequest.current?.abort();
    const controller = new AbortController();
    cityRequest.current = controller;
    setSearchError('');
    setLocating(true);
    try {
      let area = point.region ? point : findArea(areas, point.longitude, point.latitude);
      if (!area) {
        const country = findArea(countries, point.longitude, point.latitude);
        if (!country) throw new Error('先选国家，再选想去的地方。');
        const rows = await loadAreas(country.region.countryCode);
        if (controller.signal.aborted) return;
        if (!rows) throw new Error('地图没加载出来，再试试吧。');
        area = findArea(rows, point.longitude, point.latitude) || country;
        if (hasCities(area)) {
          const children = await loadAreas('CHN', area);
          area = findArea(children || [], point.longitude, point.latitude) || area;
        }
      }
      if (controller.signal.aborted || !mounted.current) return;
      setCandidate(area);
      setQuery(area.place);
      setResults([]);
      if (picking && !fromMap && !hasCities(area)) pick(area);
      else {
        const existing = visible.find(record => sameCity(record, area));
        if (existing) setSelectedId(existing.id);
      }
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) setSearchError(error.message || '没选成功，再试试吧。');
    } finally {
      if (cityRequest.current === controller && mounted.current) setLocating(false);
    }
  };

  const editSelected = (dayId = diaryDayId, entryId = '') => {
    stopSearch(); setNearby(null);
    const record = cleanRecord(selected);
    let day = record.days.find(item => item.id === dayId) || record.days[0];
    let entry;
    if (entryId === 'new-day' || (entryId === 'new' && !day)) {
      day = createDiaryDay(nextDiaryDate(record.days));
      record.days.push(day);
      entry = day.entries[0];
    } else if (entryId === 'new') {
      entry = createDiaryEntry(day.date);
      day.entries.push(entry);
    }
    setDraft(record);
    setEditorTarget({ dayId: day?.id || '', entryId: entry?.id || entryId });
    resetError();
    setEditing(true);
    setPicking(false);
  };

  const save = async (dayId, asCopy = false) => {
    const record = await saveDraft(draft, asCopy);
    if (!record || !mounted.current) return;
    setSelectedId(record.id);
    setDiaryDayId(dayId || '');
    setEditing(false);
    setDraft(null);
    map.current?.focus([record.longitude, record.latitude], CITY_MAP_ZOOM);
  };

  const chooseSearch = result => {
    stopSearch();
    setNearby(null);
    setQuery(result.place);
    searchInput.current?.blur();
    map.current?.focus([result.longitude, result.latitude], result.zoom);
    if (picking) pick(result);
    else beginRecord(result);
  };

  const search = async event => {
    event.preventDefault();
    const text = query.trim();
    if (!text || searching || backupBusy) return;
    stopSearch();
    cityRequest.current?.abort();
    setLocating(false);
    setCandidate(null);
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(true);
    const timer = setTimeout(() => controller.abort(new Error('搜索有点慢，可以直接在地图上选。')), 12000);
    try {
      // Search the place index, not just the administrative areas currently visible on the map.
      const rows = await searchPlaces(text, { signal: controller.signal, bounds: nearby && regionBounds(nearby.region.geometry) });
      if (searchRequest.current !== controller || controller.signal.aborted || !mounted.current) return;
      if (rows.length === 1) chooseSearch(rows[0]);
      else if (rows.length) setResults(rows);
      else setSearchError(nearby ? '附近没找到这个城市，可以清除范围再搜。' : '没找到这个地方，试试其他名字吧。');
    } catch (error) {
      if (mounted.current && searchRequest.current === controller) setSearchError(error.message || '搜索没成功，也可以用「浏览地图」选地点。');
    } finally {
      clearTimeout(timer);
      if (searchRequest.current === controller && mounted.current) { searchRequest.current = null; setSearching(false); }
    }
  };

  const restore = async file => {
    const first = await importBackup(file);
    if (!first || !mounted.current) return;
    setCandidate(null);
    setDiaryDayId('');
    setSelectedId(first.id);
    map.current?.focus([first.longitude, first.latitude], CITY_MAP_ZOOM);
  };

  return <div className="travel-page" style={{ '--travel-paper-texture': `url("${asset('assets/travel/paper-grain.webp')}")`, '--travel-tape-image': `url("${asset('assets/travel/peach-tape.png')}")` }}>
    <header className="travel-header">
      <button className="travel-brand" onClick={showWorld} aria-label="旅行手帐，回到世界地图"><MapTrifold size={38} weight="duotone" /><span>旅行手帐</span>
        <Ornament id={season} side="right"/>
      </button>
      <nav aria-label="旅行导航">
        <button aria-current={tab === 'map' ? 'page' : undefined} onClick={showWorld}>
          <GlobeHemisphereEast size={21} weight="duotone" />世界地图
        </button>
        <button aria-current={tab === 'list' ? 'page' : undefined} onClick={() => { stopSearch(); setTab('list'); }}>
          <SuitcaseSimple size={21} weight="duotone" />我的旅程
        </button>
        <button onClick={() => { stopSearch(); if (allPhotos.length) setViewer({ photos: allPhotos, index: 0 }); else setToast('还没有照片和视频哦。'); }}>
          <Images size={21} weight="duotone" />旅行回忆
        </button>
      </nav>
      <JournalMenu usage={usage} busy={backupBusy} onExport={exportBackup} onImport={restore} />
    </header>

    <div className="travel-workspace">
      <section className="travel-map-section" aria-label="我的旅行地图">
        <MapPanel ref={map} records={visible} cities={areas} provinces={parentArea ? provinces : null} countries={countries} selectedArea={selectedArea} selectedId={selected?.id} adding={picking} onSelect={select} onPick={point => chooseCity(point, true)} onCountryPick={country => browseAreas(country.region.countryCode, null, true)} onViewportChange={viewportChanged} onWorld={showWorld} onCancelPick={() => { stopSearch(); setNearby(null); cityRequest.current?.abort(); setLocating(false); setPicking(false); setCandidate(null); if (draft?.place) setEditing(true); else setDraft(null); }} />
        <div className="travel-toolbar">
          <div className="travel-search-group"><form className="travel-search" onSubmit={search}><button type="submit" disabled={searching} aria-label="搜索城市或地区"><MagnifyingGlass size={25} /></button><input ref={searchInput} value={query} onChange={event => { stopSearch(); setQuery(event.target.value); }} placeholder={nearby ? `在${nearby.place}附近搜城市` : '搜城市名，如芭提雅'} aria-label="搜索旅行地名" enterKeyHint="search" autoComplete="off" /><button className="travel-search-go" type="submit" aria-label="提交城市搜索" disabled={searching}>{searching ? <Compass size={18} /> : <ArrowRight size={18} />}</button></form>
            {nearby && <button className="travel-nearby-scope" onClick={() => { stopSearch(); setNearby(null); searchInput.current?.focus(); }} aria-label="清除附近搜索范围">{nearby.place}附近 ×</button>}
            {!!results.length && <div className="travel-search-results" aria-label="地点搜索结果">{results.map(result => <button key={result.id} onClick={() => chooseSearch(result)}><MapPin size={18} /><span><strong>{result.place}</strong><small>{results.some(other => other.id !== result.id && other.place === result.place) ? result.label : result.country}</small></span><ArrowRight size={16} /></button>)}</div>}
            {searchError && <div className="travel-search-message" role="status">{searchError}</div>}
          </div>
          <button className="travel-primary travel-add-button" disabled={locating || backupBusy || (picking && !candidate)} onClick={() => picking ? pick(candidate) : beginRecord(candidate)}><Plus size={21} weight="bold" /><span>{picking && !candidate ? '选地点' : '记录旅行'}</span></button>
        </div>
        <details className="travel-region-browser"><summary>浏览地图</summary>
          <div className="travel-region-options">
          <div className="travel-region-path"><Compass size={17} weight="duotone" /><button onClick={showWorld}>世界</button><span>/</span><select aria-label="选择国家或地区" value={browseCountry} disabled={!countries.length} onChange={event => browseAreas(event.target.value, null, true)}><option value="" disabled>选择国家 / 地区</option>{countryOptions.map(country => <option key={country.region.id} value={country.region.countryCode}>{country.place}</option>)}</select>{parentArea && <><span>/</span><button onClick={() => browseAreas(browseCountry, null, true)}>{parentArea.place} ↑</button></>}</div>
          {boundaryError ? <button className="travel-region-retry" onClick={() => countries.length ? browseAreas(browseCountry, parentArea) : setBoundaryAttempt(value => value + 1)}>加载失败，点击重试</button> : boundaryLoading ? <span role="status">加载地点中…</span> : !!areas.length && <select aria-label="选择旅行地点" value="" onChange={event => { const area = areas.find(item => item.region.id === event.target.value); if (area) chooseCity(area); }}><option value="" disabled>选择地点</option>{areas.map(area => <option key={area.region.id} value={area.region.id}>{area.place}</option>)}</select>}
          </div>
        </details>
        {locating && <div className="travel-candidate" role="status"><Compass size={20} /><span>找地点中…</span></div>}
        {!locating && candidate && !editing && <div className="travel-candidate"><MapPin size={20} /><span>{candidate.place}<small>{candidate.country}</small></span><button disabled={backupBusy} onClick={() => picking ? pick(candidate) : beginRecord(candidate)}>记录这里</button>{candidate.region && <button onClick={() => { stopSearch(); setNearby(candidate); setCandidate(null); setQuery(''); searchInput.current?.focus(); }}>搜附近城市</button>}{hasCities(candidate) && <button onClick={() => { setCandidate(null); browseAreas('CHN', candidate, true); }}>查看城市</button>}<button className="travel-icon-button" aria-label="关闭地点" onClick={() => setCandidate(null)}><X size={17} /></button></div>}
      </section>

      <aside ref={sheet} className={`travel-journal-panel${mobileExpanded ? ' is-expanded' : ''}`} aria-label="旅行记录">
        <button className="travel-mobile-sheet-handle" aria-expanded={mobileExpanded} onClick={() => setMobileExpanded(value => !value)} aria-label={mobileExpanded ? '收起旅行记录' : '展开旅行记录'}>{mobileExpanded ? <ArrowDown size={20} /> : <ArrowUp size={20} />}</button>
        <div className="travel-sheet-content" ref={sheetContent}>
        {selected ? <>
          <div className="travel-place-heading"><div><h1>{selected.place}</h1><p>{selected.country}<span>·</span>{formatTravelDates(selected)}</p></div>{selected.isExample && <span className="travel-example-label">示例旅程</span>}</div>
          {cityRecords.length > 1 && <nav className="travel-city-trips" aria-label={`${selected.place}的旅行记录`}>{cityRecords.map(record => <button key={record.id} className={record.id === selected.id ? 'is-active' : ''} onClick={() => select(record.id)} aria-current={record.id === selected.id ? 'true' : undefined}><span>{record.title}</span><small>{formatTravelDates(record)}</small></button>)}</nav>}
          <TravelDiary key={selected.id} record={selected} activeDayId={diaryDayId} onSelectDay={setDiaryDayId} onEdit={editSelected} disabled={backupBusy} onViewPhotos={(photos, index, label) => setViewer({ photos, index, label })} />
          <footer className="travel-journal-footer"><button className="travel-outline-button" onClick={() => editSelected()} disabled={backupBusy}><PencilSimpleLine size={20} /> 编辑日记</button><span><Check size={19} />{selected.isExample ? '示例记录' : cloud ? '已保存' : '仅本次预览'}</span></footer>
          <button className="travel-city-add" onClick={() => beginRecord(selected)} disabled={backupBusy}><Plus size={17} /> 在{selected.place}再记一段</button>
        </> : <JournalCover candidate={candidate} picking={picking} disabled={backupBusy || locating}
          onStart={() => picking ? pick(candidate) : beginRecord(candidate)} />}
        </div>
      </aside>
    </div>
    {backupBusy && <div className="travel-toast" role="status">{progress || '正在整理备份…'}</div>}
    {!backupBusy && toast && <div className="travel-toast" role="status"><Check size={19} />{toast}</div>}
    {editing && draft && <RecordEditor cloud={cloud} conflict={conflict} progress={progress} draft={draft} initialDayId={editorTarget.dayId} initialEntryId={editorTarget.entryId} onChange={setDraft} onSave={save} onClose={() => { setEditing(false); setDraft(null); }} onPickPosition={dayId => { setEditorTarget({ dayId, entryId: '' }); setEditing(false); setPicking(true); }} busy={saving} error={saveError} />}
    {tab === 'list' && <TravelList records={visible} onClose={() => setTab('map')} onSelect={select} onAdd={() => beginRecord()} />}
    {viewer && <PhotoViewer photos={viewer.photos} initialIndex={viewer.index} label={viewer.label} onClose={() => setViewer(null)} />}
  </div>;
}
