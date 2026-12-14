import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, CloudArrowUp, Compass, DotsThree, DownloadSimple, MagnifyingGlass, MapPin, MapTrifold, PencilSimpleLine, Plus, UploadSimple, X } from '@phosphor-icons/react';
import { asset } from '../../shared/assets.js';
import { MapPanel } from './map/MapPanel.jsx';
import { CITY_MAP_ZOOM } from './map/config.js';
import { createTravelRepository } from './storage.js';
import { exportFile, importFile } from './archive.js';
import catalog from 'virtual:travel-catalog';
import { createBoundaryService, findArea, matchRecordArea } from './boundaries.js';
import { cleanRecord, formatTravelDates } from './records.js';
import { createDiaryDay, createDiaryEntry, nextDiaryDate } from './diary.js';
import { ConflictError } from './cloud.js';
import { TravelDiary } from './TravelDiary.jsx';
import { searchPlaces } from './geocoding.js';
import { regionContainsPoint, regionLevelLabel, sameCity } from './regions.js';
import { usePhotoURLs } from './usePhotoURLs.js';
import { RecordEditor, TravelList, PhotoViewer } from './TravelDialogs.jsx';


const dateText = () => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export function JournalWorkspace({ cloud, initialRows, onLock }) {
  const repository = useMemo(() => createTravelRepository(), []);
  const boundaries = useMemo(() => createBoundaryService({ catalog, baseURL: asset('pages/travel-journal/boundaries/'), repository }), [repository]);
  const [records, setRecords] = useState([]), [selectedId, setSelectedId] = useState('');
  const [countries, setCountries] = useState([]), [areas, setAreas] = useState([]);
  const [browseCountry, setBrowseCountry] = useState(''), [parentArea, setParentArea] = useState(null);
  const [boundaryLoading, setBoundaryLoading] = useState(true), [boundaryError, setBoundaryError] = useState(''), [boundaryAttempt, setBoundaryAttempt] = useState(0);
  const locatedRecords = useMemo(() => records.map(record => {
    const area = matchRecordArea(record, areas);
    return area ? { ...record, place: area.place, country: area.country, longitude: area.longitude, latitude: area.latitude, region: area.region } : record;
  }), [records, areas]);
  const visible = usePhotoURLs(locatedRecords);
  const [storageError, setStorageError] = useState(''), [ready, setReady] = useState(false);
  const [toast, setToast] = useState(''), [tab, setTab] = useState('map'), [mobileExpanded, setMobileExpanded] = useState(false);
  const [picking, setPicking] = useState(false), [draft, setDraft] = useState(null), [editing, setEditing] = useState(false), [saving, setSaving] = useState(false), [saveError, setSaveError] = useState('');
  const [query, setQuery] = useState(''), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState(''), [results, setResults] = useState([]), [candidate, setCandidate] = useState(null);
  const [progress, setProgress] = useState(''), [conflict, setConflict] = useState(false);
  const [legacy, setLegacy] = useState([]);
  const [viewer, setViewer] = useState(null), [backupBusy, setBackupBusy] = useState(false), [locating, setLocating] = useState(false);
  const [diaryDayId, setDiaryDayId] = useState(''), [editorTarget, setEditorTarget] = useState({ dayId: '', entryId: '' });
  const map = useRef(null), importInput = useRef(null), searchRequest = useRef(null), cityRequest = useRef(null), searchInput = useRef(null);
  const mounted = useRef(false), boundaryRequest = useRef(0), requestedDataset = useRef('');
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
  const hasCities = area => Boolean(catalog.countries.CHN.children?.[area?.region.id]);
  const datasetLabel = parentArea ? '市级' : browseCountry === 'CHN' ? '省级' : browseCountry === 'THA' ? '府级' : areas[0]?.region.level === 'ADM0' ? '国家 / 地区' : '一级行政区';

  const showWorld = () => {
    boundaryRequest.current += 1;
    requestedDataset.current = '';
    cityRequest.current?.abort();
    setLocating(false);
    setBoundaryLoading(false);
    setBoundaryError('');
    setBrowseCountry('');
    setParentArea(null);
    setAreas([]);
    setCandidate(null);
    setTab('map');
    map.current?.world();
  };

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    if (cloud) {
      setRecords(initialRows);
      setSelectedId(initialRows[0]?.id);
      setReady(true);
      repository.list().then(rows => {
        if (!cancelled) setLegacy(rows.filter(row => !row.isExample));
      }).catch(() => {}); // Cloud access is independent of optional browser storage.
    } else repository.initialize().then(() => repository.list()).then(rows => {
      if (!cancelled) { setRecords(rows); setSelectedId((rows.find(row => !row.isExample) || rows[0])?.id); setReady(true); }
    }).catch(() => { if (!cancelled) setStorageError('浏览器存储暂不可用，请使用普通浏览模式后刷新。'); });
    return () => {
      cancelled = true;
      mounted.current = false;
      searchRequest.current?.abort();
      cityRequest.current?.abort();
      setTimeout(() => {
        if (!mounted.current) { boundaries.dispose(); repository.close().catch(() => {}); }
      }, 0);
    };
  }, [repository, boundaries, cloud, initialRows]);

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
      map.current?.focusArea(parent || country);
    }
    try {
      const rows = parent ? await boundaries.province(parent) : await boundaries.country(countryCode);
      if (request === boundaryRequest.current && mounted.current) {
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
    cityRequest.current?.abort();
    setLocating(false);
    return loadAreas(...arguments_);
  };

  const select = useCallback((id, zoom = CITY_MAP_ZOOM) => {
    cityRequest.current?.abort();
    setLocating(false);
    setSelectedId(id);
    setDiaryDayId('');
    setMobileExpanded(false);
    const record = locatedRecords.find(item => item.id === id);
    if (record) map.current?.focus([record.longitude, record.latitude], zoom);
    setTab('map');
    setCandidate(null);
  }, [locatedRecords]);

  const beginRecord = point => {
    if (backupBusy) return;
    cityRequest.current?.abort();
    setLocating(false);
    setTab('map');
    setConflict(false);
    setSaveError('');
    setCandidate(null);
    setResults([]);
    const day = createDiaryDay();
    setDraft({ id: crypto.randomUUID(), title: '', place: point?.place || '', country: point?.country || '', longitude: point?.longitude ?? 0, latitude: point?.latitude ?? 0, ...(point?.region ? { region: point.region } : {}), startDate: '', endDate: '', note: '', photos: [], days: [day] });
    setEditorTarget({ dayId: day.id, entryId: '' });
    setEditing(Boolean(point?.region));
    setPicking(!point?.region);
    if (!point) searchInput.current?.focus({ preventScroll: true });
  };

  const pick = point => {
    setDraft(previous => ({ ...previous, place: point.place, country: point.country, longitude: point.longitude, latitude: point.latitude, region: point.region }));
    setPicking(false);
    setEditing(true);
  };

  const chooseCity = async point => {
    cityRequest.current?.abort();
    const controller = new AbortController();
    cityRequest.current = controller;
    setSearchError('');
    setLocating(true);
    try {
      let area = point.region ? point : findArea(areas, point.longitude, point.latitude);
      if (!area) {
        const country = findArea(countries, point.longitude, point.latitude);
        if (!country) throw new Error('请先选择国家，再选择旅行区域。');
        const rows = await loadAreas(country.region.countryCode);
        if (controller.signal.aborted) return;
        if (!rows) throw new Error('区域数据加载失败，请重试。');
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
      if (picking && !hasCities(area)) pick(area);
      else {
        const existing = visible.find(record => sameCity(record, area));
        if (existing) setSelectedId(existing.id);
      }
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) setSearchError(error.message || '区域选择失败，请重试。');
    } finally {
      if (cityRequest.current === controller && mounted.current) setLocating(false);
    }
  };

  const editSelected = (dayId = diaryDayId, entryId = '') => {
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
    setConflict(false);
    setSaveError('');
    setEditing(true);
    setPicking(false);
  };

  const save = async (dayId, asCopy = false) => {
    if (saving || (conflict && !asCopy)) return;
    setSaving(true);
    setSaveError('');
    setProgress('');
    try {
      const record = cleanRecord({
        ...draft, isExample: false, updatedAt: new Date().toISOString(),
        ...(asCopy ? { id: crypto.randomUUID(), title: draft.title.slice(0, 113) + '（副本）' } : {}),
      });
      if (cloud) {
        if (asCopy) await cloud.list();
        const rows = await cloud.write([record], setProgress);
        if (!mounted.current) return;
        setRecords(rows);
      } else {
        await repository.save(record);
        if (!mounted.current) return;
        setRecords(previous => [record, ...previous.filter(item => item.id !== record.id)]);
      }
      setSelectedId(record.id);
      setDiaryDayId(dayId || '');
      setEditing(false);
      setDraft(null);
      setToast(cloud ? '这段回忆已保存到云端。' : '已保存在此浏览器，尚未连接云端。');
      map.current?.focus([record.longitude, record.latitude], CITY_MAP_ZOOM);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ConflictError) setConflict(true);
      setSaveError(error.name === 'QuotaExceededError' ? '浏览器空间不足，请先导出备份。'
        : error instanceof TypeError ? '无法确认保存结果，请检查网络。草稿仍在本页。' : error.message || '保存失败，请重试。');
    } finally { if (mounted.current) { setSaving(false); setProgress(''); } }
  };

  const search = async event => {
    event.preventDefault();
    const text = query.trim();
    if (!text || searching) return;
    cityRequest.current?.abort();
    setLocating(false);
    setSearchError('');
    setCandidate(null);
    const local = [...countries, ...areas].filter(area => `${area.place} ${catalog.countries[area.region.countryCode]?.english || ''}`.toLowerCase().includes(text.toLowerCase()));
    if (local.length) {
      setResults(local.map(area => ({ ...area, id: area.region.id, label: `${area.country} · ${regionLevelLabel(area.region)}` })));
      return;
    }
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(true);
    const timer = setTimeout(() => controller.abort(new Error('搜索等待时间较长，请使用区域选择菜单。')), 12000);
    try {
      const rows = await searchPlaces(text, { signal: controller.signal });
      if (!controller.signal.aborted) { setResults(rows); if (!rows.length) setSearchError('暂时没找到，可以从国家和区域菜单中选择。'); }
    } catch (error) { if (searchRequest.current === controller) setSearchError(error.message || '搜索未完成，请使用区域选择菜单。'); }
    finally { clearTimeout(timer); if (searchRequest.current === controller) setSearching(false); }
  };

  const chooseSearch = async result => {
    cityRequest.current?.abort();
    const controller = new AbortController();
    cityRequest.current = controller;
    setResults([]);
    setQuery(result.place);
    if (result.region?.level === 'ADM0') { browseAreas(result.region.countryCode, null, true); return; }
    if (result.region?.level) { chooseCity(result); map.current?.focusArea(result); return; }
    const country = findArea(countries, result.longitude, result.latitude);
    if (result.type === 'country' && country) { browseAreas(country.region.countryCode, null, true); return; }
    if (country) {
      const rows = await loadAreas(country.region.countryCode);
      if (controller.signal.aborted || !mounted.current) return;
      const parent = findArea(rows || [], result.longitude, result.latitude);
      if (parent && hasCities(parent) && result.type === 'city') {
        const children = await loadAreas('CHN', parent);
        if (controller.signal.aborted || !mounted.current) return;
        const area = findArea(children || [], result.longitude, result.latitude);
        if (area) { chooseCity(area); map.current?.focusArea(area); return; }
      }
      if (parent) { chooseCity(parent); map.current?.focusArea(parent); return; }
    }
    setSearchError('该位置的区域数据暂不可用，请从区域菜单中选择。');
  };

  const exportBackup = async () => {
    setBackupBusy(true);
    try {
      const { file: blob, extension } = await exportFile(cloud ? await cloud.materialize() : records);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `旅行手帐-${dateText()}.${extension}`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast('备份已准备好，请收好下载的文件。');
    } catch (error) { setToast(error.message || '备份导出失败，请稍后重试。'); }
    finally { setBackupBusy(false); setProgress(''); }
  };

  const restoreRecords = async rows => {
    if (!mounted.current) return;
    const imported = cloud ? rows.map(row => ({ ...row, id: crypto.randomUUID(), isExample: false })) : await repository.importRecords(rows);
    if (cloud) setRecords(await cloud.write(imported, setProgress));
    else setRecords(previous => [...imported, ...previous]);
    if (!mounted.current) return;
    if (imported[0]) {
      setCandidate(null);
      setDiaryDayId('');
      setSelectedId(imported[0].id);
      map.current?.focus([imported[0].longitude, imported[0].latitude], CITY_MAP_ZOOM);
    }
    setToast(`已收好 ${imported.length} 条回忆，原有记录仍保留。`);
  };

  const pendingLocal = legacy.filter(row => !records.some(item => item.id === row.id));
  const migrate = async () => {
    setBackupBusy(true);
    try {
      const rows = await cloud.write(pendingLocal, setProgress);
      setRecords(rows);
      setSelectedId(rows[0].id);
      setCandidate(null);
      setToast('已将本机旅程存入云端，原件仍保留。');
    } catch (error) { setToast(error instanceof ConflictError ? '云端有更新，请重新打开手帐后再导入。' : '导入失败，本机原件已保留。'); }
    finally { setProgress(''); setBackupBusy(false); }
  };

  const importBackup = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    try {
      await restoreRecords(await importFile(file));
    } catch (error) { setToast(error.message || '备份导入失败，请检查文件。'); }
    finally { setBackupBusy(false); setProgress(''); }
  };

  return <div className="travel-page" style={{ '--travel-paper-texture': `url("${asset('assets/travel/paper-grain.webp')}")`, '--travel-tape-image': `url("${asset('assets/travel/peach-tape.png')}")` }}>
    <header className="travel-header">
      <button className="travel-brand" onClick={showWorld} aria-label="旅行手帐，回到世界地图"><MapTrifold size={38} weight="duotone" /><span>旅行手帐</span></button>
      <nav aria-label="旅行导航"><button className={tab === 'map' ? 'is-active' : ''} onClick={showWorld}>世界地图</button><button className={tab === 'list' ? 'is-active' : ''} onClick={() => setTab('list')}>我的旅程</button><button onClick={() => { if (allPhotos.length) setViewer({ photos: allPhotos, index: 0 }); else setToast('还没有可以翻看的照片或视频。'); }}>旅行回忆</button></nav>
      <div className="travel-header-end">
        <span className="travel-sync-status">{cloud ? '云端手帐' : '仅本机'}</span>
        <details className="travel-backup-menu">
          <summary aria-label="备份与保存选项"><DotsThree size={28} /></summary>
          <div onClick={event => {
            if (event.target.closest('button')) event.currentTarget.parentElement.open = false;
          }}>
            <strong>{cloud ? '我的云端手帐' : '本机预览 · 未连接云端'}</strong>
            {cloud && pendingLocal.length > 0 && <button disabled={backupBusy} onClick={migrate}><CloudArrowUp size={17} /> 导入本机的 {pendingLocal.length} 趟旅行</button>}
            <button disabled={!ready || backupBusy} onClick={exportBackup}><DownloadSimple size={17} /> 导出备份</button>
            <button disabled={!ready || backupBusy} onClick={() => importInput.current?.click()}><UploadSimple size={17} /> 导入备份</button>
            {cloud && <button disabled={backupBusy} onClick={onLock}>锁定手帐</button>}
            <small>{cloud ? '记录与影像保存在私有 OSS' : '记录仅保存在此浏览器'}<br />备份含文字、照片与视频</small>
          </div>
        </details>
        <input type="file" accept="application/json,.json,.travel" hidden ref={importInput} onChange={importBackup} />
      </div>
    </header>

    {cloud && pendingLocal.length > 0 && <div className="travel-storage-error">发现 {pendingLocal.length} 趟未导入的本机旅行。<button disabled={backupBusy} onClick={migrate}>导入云端</button></div>}
    {storageError && <div className="travel-storage-error" role="alert">{storageError}</div>}
    <div className="travel-workspace">
      <section className="travel-map-section" aria-label="我的旅行地图">
        <MapPanel ref={map} records={visible} cities={areas} countries={countries} selectedArea={selectedArea} selectedId={selected?.id} adding={picking} onSelect={select} onPick={chooseCity} onCountryPick={country => browseAreas(country.region.countryCode, null, true)} onViewportChange={viewportChanged} onWorld={showWorld} onCancelPick={() => { cityRequest.current?.abort(); setLocating(false); setPicking(false); setCandidate(null); if (draft?.place) setEditing(true); else setDraft(null); }} />
        <div className="travel-toolbar">
          <div className="travel-search-group"><form className="travel-search" onSubmit={search}><button type="submit" disabled={searching} aria-label="搜索城市或地区"><MagnifyingGlass size={25} /></button><input ref={searchInput} value={query} onChange={event => { setQuery(event.target.value); setResults([]); setSearchError(''); }} placeholder="搜索国家、省份或城市" aria-label="搜索国家、省份或城市" autoComplete="off" /><button className="travel-search-go" type="submit" aria-label="提交城市搜索" disabled={searching}>{searching ? <Compass size={18} /> : <ArrowRight size={18} />}</button></form>
            {!!results.length && <div className="travel-search-results" aria-label="地点搜索结果">{results.map(result => <button key={result.id} onClick={() => chooseSearch(result)}><MapPin size={18} /><span><strong>{result.place}</strong><small>{result.label}</small></span><ArrowRight size={16} /></button>)}</div>}
            {searchError && <div className="travel-search-message" role="status">{searchError}</div>}
          </div>
          <button className="travel-primary travel-add-button" disabled={!ready || locating || backupBusy} onClick={() => beginRecord(candidate?.region ? candidate : undefined)}><Plus size={24} weight="bold" /><span>记录旅行</span></button>
        </div>
        <div className="travel-region-browser" aria-label="行政区域选择">
          <div className="travel-region-path"><button onClick={showWorld}>世界</button><span>/</span><select aria-label="选择国家或地区" value={browseCountry} disabled={!countries.length} onChange={event => browseAreas(event.target.value, null, true)}><option value="" disabled>选择国家 / 地区</option>{countryOptions.map(country => <option key={country.region.id} value={country.region.countryCode}>{country.place}</option>)}</select>{parentArea && <><span>/</span><button onClick={() => browseAreas(browseCountry, null, true)}>{parentArea.place} ↑</button></>}</div>
          {boundaryError ? <button className="travel-region-retry" onClick={() => countries.length ? browseAreas(browseCountry, parentArea) : setBoundaryAttempt(value => value + 1)}>加载失败，点击重试</button> : boundaryLoading ? <span role="status">正在展开区域…</span> : !!areas.length && <select aria-label="选择旅行行政区域" value="" onChange={event => { const area = areas.find(item => item.region.id === event.target.value); if (area) chooseCity(area); }}><option value="" disabled>{datasetLabel} · {areas.length} 个区域</option>{areas.map(area => <option key={area.region.id} value={area.region.id}>{area.place}</option>)}</select>}
        </div>
        {locating && <div className="travel-candidate" role="status"><Compass size={20} /><span>正在确认旅行区域…</span></div>}
        {!locating && candidate && !editing && (!picking || hasCities(candidate)) && <div className="travel-candidate"><MapPin size={20} /><span>{candidate.place}<small>{regionLevelLabel(candidate.region)}</small></span><button disabled={!ready || backupBusy} onClick={() => picking ? pick(candidate) : beginRecord(candidate)}>记录这里</button>{hasCities(candidate) && <button onClick={() => { setCandidate(null); browseAreas('CHN', candidate, true); }}>查看城市</button>}<button className="travel-icon-button" aria-label="关闭地点" onClick={() => setCandidate(null)}><X size={17} /></button></div>}
        <div className="travel-map-caption">把去过的地方，慢慢变成回忆。<span>拖动探索 · 点击区域记录旅行</span></div>
      </section>

      <aside className={`travel-journal-panel${mobileExpanded ? ' is-expanded' : ''}`} aria-label="旅行记录">
        <button className="travel-mobile-sheet-handle" onClick={() => setMobileExpanded(value => !value)} aria-label={mobileExpanded ? '收起旅行记录' : '展开旅行记录'}>{mobileExpanded ? <ArrowDown size={20} /> : <ArrowUp size={20} />}</button>
        {selected ? <>
          <div className="travel-place-heading"><div><h1>{selected.place}</h1><p>{selected.country}{selected.region?.level && <><span>·</span>{regionLevelLabel(selected.region)}</>}<span>·</span>{formatTravelDates(selected)}</p></div>{selected.isExample && <span className="travel-example-label">示例旅程</span>}</div>
          {cityRecords.length > 1 && <nav className="travel-city-trips" aria-label={`${selected.place}的旅行记录`}>{cityRecords.map(record => <button key={record.id} className={record.id === selected.id ? 'is-active' : ''} onClick={() => select(record.id)} aria-current={record.id === selected.id ? 'true' : undefined}><span>{record.title}</span><small>{formatTravelDates(record)}</small></button>)}</nav>}
          <TravelDiary key={selected.id} record={selected} activeDayId={diaryDayId} onSelectDay={setDiaryDayId} onEdit={editSelected} disabled={!ready || backupBusy} onViewPhotos={(photos, index, label) => setViewer({ photos, index, label })} />
          <footer className="travel-journal-footer"><button className="travel-outline-button" onClick={() => editSelected()} disabled={!ready || backupBusy}><PencilSimpleLine size={20} /> 编辑日记</button><span><Check size={19} />{selected.isExample ? '示例记录' : cloud ? '已存云端' : '已存本机'}</span></footer>
          <button className="travel-city-add" onClick={() => beginRecord(selected.region ? selected : undefined)} disabled={!ready || backupBusy}><Plus size={17} /> 在{selected.place}再记一段</button>
        </> : <div className="travel-empty-journal"><MapTrifold size={42} weight="duotone" /><h1>{candidate?.place || (ready ? '世界很大，慢慢走' : '正在翻开手帐…')}</h1><p>{candidate ? `${candidate.country} · ${regionLevelLabel(candidate.region)}` : '选一片地方，留下一段回忆。'}</p>{candidate && <button className="travel-primary" disabled={!ready || backupBusy} onClick={() => picking ? pick(candidate) : beginRecord(candidate)}><Plus size={18} /> 记录这里的旅行</button>}</div>}
      </aside>
    </div>
    {backupBusy && <div className="travel-toast" role="status">{progress || '正在整理手帐备份…'}</div>}
    {!backupBusy && toast && <div className="travel-toast" role="status"><Check size={19} />{toast}</div>}
    {editing && draft && <RecordEditor cloud={!!cloud} conflict={conflict} progress={progress} draft={draft} initialDayId={editorTarget.dayId} initialEntryId={editorTarget.entryId} onChange={setDraft} onSave={save} onClose={() => { setEditing(false); setDraft(null); }} onPickPosition={dayId => { setEditorTarget({ dayId, entryId: '' }); setEditing(false); setPicking(true); }} busy={saving} error={saveError} />}
    {tab === 'list' && <TravelList records={visible} onClose={() => setTab('map')} onSelect={select} onAdd={() => beginRecord()} />}
    {viewer && <PhotoViewer photos={viewer.photos} initialIndex={viewer.index} label={viewer.label} onClose={() => setViewer(null)} />}
  </div>;
}
