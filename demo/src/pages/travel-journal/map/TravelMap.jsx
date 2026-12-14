import { bindImage } from '../remoteMedia.js';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Compass, MapTrifold, Minus, Plus, ArrowClockwise, X } from '@phosphor-icons/react';
import { addProtocol, removeProtocol, Map as LibreMap, Marker, ScaleControl } from 'maplibre-gl';
import { installTileCache, mapRequest } from './tileCache.js';
import baseStyle from './liberty.json';
import { createTravelMapStyle } from './style.js';
import { CITY_MAP_ZOOM, MAX_MAP_ZOOM, MIN_MAP_ZOOM, REGION_MAP_ZOOM, clampMapZoom } from './config.js';
import { groupMapRecords, mapStage, normalizeLongitude } from '../records.js';
import { cityFeatureCollection, regionBounds, regionLevelLabel, sameCity } from '../regions.js';

const STYLE = createTravelMapStyle(baseStyle);
const WORLD_BOUNDS = [[-177, -57], [179, 79]];
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const TravelMap = forwardRef(function TravelMap({ records, cities, countries, selectedArea, selectedId, adding, onSelect, onPick, onCountryPick, onViewportChange, onWorld, onCancelPick }, ref) {
  const element = useRef(null), map = useRef(null), pins = useRef(new Map());
  const props = useRef(null);
  props.current = { records, cities, countries, selectedArea, selectedId, adding, onSelect, onPick, onCountryPick, onViewportChange };
  const syncPins = useRef(() => {});
  const syncAreas = useRef(() => {});
  const [hoveredCity, setHoveredCity] = useState('');
  const [stage, setStage] = useState('世界手帐');
  const [zoom, setZoom] = useState(MIN_MAP_ZOOM);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);

  useImperativeHandle(ref, () => ({
    world: () => map.current?.fitBounds(WORLD_BOUNDS, { padding: { top: 98, right: 40, bottom: 100, left: 40 }, duration: reducedMotion() ? 0 : 1100 }),
    focus: (coordinates, zoom = CITY_MAP_ZOOM) => map.current?.flyTo({ center: coordinates, zoom: clampMapZoom(zoom), speed: 1.05, maxDuration: reducedMotion() ? 0 : 1800, animate: !reducedMotion(), padding: { top: 45, bottom: 20, left: 0, right: 0 } }),
    focusArea: area => { if (area?.region) map.current?.fitBounds(regionBounds(area.region.geometry), { padding: { top: 180, right: 45, bottom: 140, left: 45 }, maxZoom: MAX_MAP_ZOOM, duration: reducedMotion() ? 0 : 1000 }); },
  }), []);

  useEffect(() => {
    let current, disposed = false, timer, ready = false, hoverId = '', renderedCities, renderedCountries, renderedSelection;
    const uninstallCache = installTileCache({ addProtocol, removeProtocol });
    let basemapFailed = false;
    setLoading(true);
    setError('');
    try {
      current = new LibreMap({
        container: element.current, style: STYLE, bounds: WORLD_BOUNDS, transformRequest: mapRequest,
        fitBoundsOptions: { padding: { top: 98, right: 40, bottom: 100, left: 40 } },
        minZoom: MIN_MAP_ZOOM, maxZoom: MAX_MAP_ZOOM, maxPitch: 0, dragRotate: false, touchPitch: false,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
        renderWorldCopies: false, attributionControl: { compact: false },
        localIdeographFontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
      });
      map.current = current;
      current.touchZoomRotate.disableRotation();
      current.addControl(new ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left');
      current.getCanvas().setAttribute('aria-label', '旅行地图，使用方向键移动，加减键缩放');
      current.getCanvas().setAttribute('tabindex', '0');
      timer = window.setTimeout(() => {
        if (!disposed && !current.isStyleLoaded()) { setLoading(false); setError('地图加载较慢，请检查网络后重试。'); }
      }, 18000);

      const renderPins = () => {
        if (disposed) return;
        const { records: rows, selectedId: selected } = props.current;
        const groups = groupMapRecords(rows, coordinates => current.project(coordinates), current.getZoom());
        const visibleKeys = new Set();
        for (const group of groups) {
          const key = JSON.stringify(group.records.map(record => record.id).sort());
          visibleKeys.add(key);
          const chosen = group.records.find(record => record.id === selected) || group.records[0];
          const clustered = group.records.length > 1;
          const oneCity = group.records.every(record => sameCity(record, chosen));
          const longitude = group.records.reduce((sum, record) => sum + record.longitude, 0) / group.records.length;
          const latitude = group.records.reduce((sum, record) => sum + record.latitude, 0) / group.records.length;
          let pin = pins.current.get(key);

          if (!pin) {
            const button = document.createElement('button');
            button.type = 'button';
            button.classList.add('travel-pin');
            const photo = document.createElement('span');
            photo.className = 'travel-pin-photo';
            const label = document.createElement('span');
            label.className = 'travel-pin-label';
            button.append(photo, label);

            pin = {
              button,
              photo,
              label,
              marker: new Marker({ element: button, anchor: 'bottom', offset: [0, 0] })
                .setLngLat([longitude, latitude])
                .addTo(current),
              longitude,
              latitude,
            };
            button.addEventListener('click', event => {
              event.stopPropagation();
              if (pin.records.length > 1 && !pin.oneCity) {
                const longitudes = pin.records.map(record => record.longitude);
                const latitudes = pin.records.map(record => record.latitude);
                const bounds = [
                  [Math.min(...longitudes), Math.min(...latitudes)],
                  [Math.max(...longitudes), Math.max(...latitudes)],
                ];
                current.fitBounds(bounds, { padding: 110, maxZoom: MAX_MAP_ZOOM, duration: reducedMotion() ? 0 : 1000 });
              } else {
                props.current.onSelect(pin.chosen.id);
              }
            });
            pins.current.set(key, pin);
          }

          pin.records = group.records;
          pin.chosen = chosen;
          pin.oneCity = oneCity;
          // Preserve MapLibre's positioning and anchor classes on every update.
          pin.button.classList.toggle('is-selected', chosen.id === selected);
          pin.button.classList.toggle('is-cluster', clustered);
          pin.button.setAttribute('aria-label', clustered ? `查看${chosen.place}${oneCity ? '的' : '附近的'} ${group.records.length} 段旅行` : `查看${chosen.place}：${chosen.title}`);
          pin.label.textContent = clustered ? `${chosen.place}${oneCity ? '' : '附近'} · ${group.records.length}` : chosen.place;

          const imageSource = chosen.photos[0]?.displaySrc || '';
          if (pin.imageSource !== imageSource || pin.place !== chosen.place) {
            pin.release?.();
            const preview = document.createElement(imageSource ? 'img' : 'span');
            if (imageSource) {
              pin.release = bindImage(preview, imageSource);
              preview.alt = '';
              preview.draggable = false;
              preview.decoding = 'async';
            } else {
              preview.textContent = chosen.place.slice(0, 2);
            }
            pin.photo.replaceChildren(preview);
            pin.imageSource = imageSource;
            pin.place = chosen.place;
          }

          if (pin.longitude !== longitude || pin.latitude !== latitude) {
            pin.marker.setLngLat([longitude, latitude]);
            pin.longitude = longitude;
            pin.latitude = latitude;
          }
        }
        for (const [key, pin] of pins.current) {
          if (!visibleKeys.has(key)) {
            pin.release?.();
            pin.marker.remove();
            pins.current.delete(key);
          }
        }
      };
      syncPins.current = renderPins;
      const renderAreas = () => {
        if (disposed || !ready) return;
        const { cities: destinations, selectedArea: area } = props.current;
        if (renderedCities !== destinations) {
          current.getSource('travel-cities').setData(cityFeatureCollection(destinations));
          current.getSource('travel-city-centers').setData({ type: 'FeatureCollection', features: destinations.map(city => ({
            type: 'Feature', properties: { id: city.region.id, place: city.place, country: city.country },
            geometry: { type: 'Point', coordinates: [city.longitude, city.latitude] },
          })) });
          renderedCities = destinations;
          current.setLayoutProperty('label_state', 'visibility', destinations.length ? 'none' : 'visible');
          current.setLayoutProperty('boundary_3', 'visibility', destinations.length ? 'none' : 'visible');
        }
        if (renderedCountries !== props.current.countries) {
          current.getSource('travel-countries').setData(cityFeatureCollection(props.current.countries));
          renderedCountries = props.current.countries;
        }
        if (renderedSelection !== area?.region) {
          current.getSource('travel-selection').setData(cityFeatureCollection(area ? [area] : []));
          renderedSelection = area?.region;
        }
      };
      syncAreas.current = renderAreas;
      const updateZoom = () => {
        if (disposed) return;
        const nextZoom = current.getZoom();
        setZoom(nextZoom);
        setStage(mapStage(nextZoom));
      };
      const reportViewport = () => {
        if (!ready || disposed) return;
        const center = current.getCenter();
        props.current.onViewportChange({ longitude: normalizeLongitude(center.lng), latitude: center.lat, zoom: current.getZoom() });
      };
      current.on('style.load', () => {
        if (disposed) return;
        ready = true;
        updateZoom();
        renderAreas();
        renderPins();
        reportViewport();
      });
      current.on('sourcedata', event => {
        if (!disposed && event.sourceId === 'travel-countries' && event.isSourceLoaded && props.current.countries.length) {
          setLoading(false);
        }
      });
      current.on('load', () => {
        if (disposed) return;
        clearTimeout(timer);
        setLoading(false);
        if (!basemapFailed) {
          setError('');
          for (const id of ['travel-local-sea', 'travel-local-land', 'travel-local-ink']) {
            current.setLayoutProperty(id, 'visibility', 'none');
          }
        }
      });
      // MapLibre moves existing markers during panning. Regroup only after zooming.
      current.on('zoomend', renderPins);
      current.on('zoomend', updateZoom);
      current.on('moveend', reportViewport);
      current.on('error', event => {
        if (!disposed && event.error && !current.loaded()) {
          if (event.sourceId === 'openmaptiles') basemapFailed = true;
          setLoading(false);
          setError('部分地图数据未能加载。请检查网络，或重新加载地图。');
        }
      });
      current.on('idle', () => { if (!disposed && !basemapFailed && current.areTilesLoaded()) { setError(''); setLoading(false); } });
      const cityAt = point => {
        if (!ready) return undefined;
        const labels = current.queryRenderedFeatures([[point.x - 6, point.y - 6], [point.x + 6, point.y + 6]], { layers: ['travel-city-labels', 'travel-city-dots'] });
        return labels[0] || current.queryRenderedFeatures(point, { layers: ['travel-city-areas'] })[0];
      };
      current.on('mousemove', event => {
        if (!ready) return;
        const feature = cityAt(event.point);
        const city = props.current.cities.find(item => item.region.id === feature?.properties.id);
        current.getCanvas().style.cursor = 'pointer';
        const nextId = city?.region.id || '';
        if (nextId === hoverId) return;
        hoverId = nextId;
        setHoveredCity(city ? `${city.place} · ${regionLevelLabel(city.region)}` : '');
        for (const layer of ['travel-city-hover-fill', 'travel-city-hover-outline']) {
          current.setFilter(layer, ['==', ['get', 'id'], city?.region.id || '']);
        }
      });
      current.on('mouseout', () => {
        if (!ready || !hoverId) return;
        hoverId = '';
        setHoveredCity('');
        for (const layer of ['travel-city-hover-fill', 'travel-city-hover-outline']) current.setFilter(layer, ['==', ['get', 'id'], '']);
      });
      current.on('click', event => {
        if (!ready) return;
        const feature = cityAt(event.point);
        const city = props.current.cities.find(item => item.region.id === feature?.properties.id);
        if (city) { props.current.onPick(city); return; }
        const countryFeature = current.queryRenderedFeatures(event.point, { layers: ['travel-country-areas'] })[0];
        const country = props.current.countries.find(item => item.region.id === countryFeature?.properties.id);
        if (country) props.current.onCountryPick(country);
      });
    } catch {
      setLoading(false);
      setError('当前浏览器无法打开地图，请启用图形加速后重试。');
    }
    const resize = new ResizeObserver(() => current?.resize());
    resize.observe(element.current);
    return () => {
      disposed = true;
      clearTimeout(timer);
      resize.disconnect();
      syncPins.current = () => {};
      syncAreas.current = () => {};
      pins.current.forEach(pin => { pin.release?.(); pin.marker.remove(); });
      pins.current.clear();
      current?.remove();
      uninstallCache();
      map.current = null;
    };
  }, [attempt]);

  useEffect(() => { syncPins.current(); }, [records, selectedId]);
  useEffect(() => { syncAreas.current(); }, [cities, countries, selectedArea?.region]);
  useEffect(() => { if (map.current) map.current.getCanvas().style.cursor = adding ? 'crosshair' : ''; }, [adding]);

  const selected = records.find(record => record.id === selectedId);
  return <div className={`travel-map-frame${adding ? ' is-picking' : ''}`}>
    <div className="travel-map-canvas" ref={element} />
    {loading && <div className="travel-map-status" role="status"><Compass size={20} /> 正在展开世界地图…</div>}
    {error && <div className="travel-map-status is-error" role="alert"><span>{error}</span><button onClick={() => setAttempt(value => value + 1)}><ArrowClockwise size={16} /> 重试</button></div>}
    {adding && <div className="travel-pick-hint" role="status">{hoveredCity || '选择国家，再点击想记录的区域'}<button onClick={onCancelPick} aria-label="取消区域选择"><X size={17} /></button></div>}
    {!adding && hoveredCity && <div className="travel-hover-region" aria-live="polite">{hoveredCity}</div>}
    <div className="travel-map-bottom">
      <div className="travel-map-tools">
        <div className="travel-zoom"><button aria-label="放大地图" disabled={zoom >= MAX_MAP_ZOOM - 0.01} onClick={() => map.current?.zoomIn({ duration: reducedMotion() ? 0 : 250 })}><Plus size={20} /></button><button aria-label="缩小地图" disabled={zoom <= MIN_MAP_ZOOM + 0.01} onClick={() => map.current?.zoomOut({ duration: reducedMotion() ? 0 : 250 })}><Minus size={20} /></button></div>
        <button className="travel-world-button" onClick={onWorld}><MapTrifold size={18} /> 回到世界</button>
      </div>
      <div className="travel-map-stage"><span>{stage}</span>{selected && <button onClick={() => ref?.current?.focus([selected.longitude, selected.latitude], stage === '城市足迹' ? REGION_MAP_ZOOM : CITY_MAP_ZOOM)}>{stage === '城市足迹' ? '看看周边' : `查看${selected.place}`}</button>}</div>
    </div>
  </div>;
});
