import { bindImage } from '../remoteMedia.js';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Compass, MapTrifold, Minus, Plus, ArrowClockwise, X } from '@phosphor-icons/react';
import { Map as LibreMap, Marker, Popup, ScaleControl } from 'maplibre-gl';
import { WorldOutline } from './WorldOutline.jsx';
import { canRevealMap, createTravelMapStyle } from './style.js';
import { WorldArt } from './WorldArt.jsx';
import outline from 'virtual:travel-outline';
import { areaColors } from './areaColors.js';
import { LAND_COLORS, CITY_MAP_ZOOM, MAX_MAP_ZOOM, MIN_MAP_ZOOM, REGION_MAP_ZOOM, WORLD_BOUNDS, WORLD_PADDING, clampMapZoom } from './config.js';
import { groupMapRecords, mapStage, normalizeLongitude } from '../records.js';
import { cityFeatureCollection, regionBounds, regionLevelLabel, sameCity } from '../regions.js';

const STYLE = createTravelMapStyle();
const shortNames = { CHN: '中国', KOR: '韩国', PRK: '朝鲜' };

function coloredAreas(areas, countryColors) {
  const land = cityFeatureCollection(areas);
  const colors = countryColors ?? areaColors(land.features);
  for (const { properties } of land.features) {
    const key = countryColors ? properties.countryCode : properties.id;
    properties.tint = LAND_COLORS[colors[key]];
  }
  return land;
}

function areaCenters(areas) {
  return { type: 'FeatureCollection', features: areas.map(area => {
    const properties = { id: area.region.id, place: area.place };
    if (area.region.level === 'ADM0') {
      // Prefer larger countries when labels collide at world scale.
      const [[west, south], [east, north]] = regionBounds(area.region.geometry);
      const size = (east - west) * (north - south);
      properties.rank = -size;
      properties.place = shortNames[area.region.countryCode] || area.place;
      properties.minZoom = size >= 102 ? 0 : size >= 56 ? 1 : size >= 16 ? 2 : size >= 4 ? 3 : 4;
    }
    return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [area.longitude, area.latitude] } };
  }) };
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const TravelMap = forwardRef(function TravelMap({ records, cities, provinces, countries, selectedArea, selectedId, adding, onSelect, onPick, onCountryPick, onViewportChange, onWorld, onCancelPick }, ref) {
  const element = useRef(null), map = useRef(null), pins = useRef(new Map());
  const props = useRef(null);
  props.current = { records, cities, provinces, countries, selectedArea, selectedId, adding, onSelect, onPick, onCountryPick, onViewportChange };
  const syncPins = useRef(() => {});
  const syncAreas = useRef(() => {});
  const [hoveredCity, setHoveredCity] = useState('');
  const [stage, setStage] = useState('世界手帐');
  const [zoom, setZoom] = useState(MIN_MAP_ZOOM);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);

  useImperativeHandle(ref, () => ({
    world: () => map.current?.fitBounds(WORLD_BOUNDS, { padding: WORLD_PADDING, duration: reducedMotion() ? 0 : 1100 }),
    focus: (coordinates, zoom = CITY_MAP_ZOOM) => map.current?.flyTo({ center: coordinates, zoom: clampMapZoom(zoom), speed: 1.05, maxDuration: reducedMotion() ? 0 : 1800, animate: !reducedMotion(), padding: { top: 45, bottom: 20, left: 0, right: 0 } }),
    focusArea: area => { if (area?.region) map.current?.fitBounds(regionBounds(area.region.geometry), { padding: { top: 180, right: 45, bottom: 140, left: 45 }, maxZoom: MAX_MAP_ZOOM, duration: reducedMotion() ? 0 : 1000 }); },
  }), []);

  useEffect(() => {
    let current, disposed = false, timer, ready = false, hoverId = '', renderedCities, renderedProvinces, renderedCountries, renderedSelection;
    let painted = false, hoveredCountry;
    setLoading(true);
    setError('');
    try {
      current = new LibreMap({
        container: element.current, style: STYLE, bounds: WORLD_BOUNDS,
        fitBoundsOptions: { padding: WORLD_PADDING },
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
        if (!disposed && !painted) { setLoading(false); setError('地图加载有点慢，再试试吧。'); }
      }, 10000);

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

          if (clustered && chosen.id === selected) {
            if (!pin.popup) {
              const menu = document.createElement('div');
              menu.className = 'travel-stack-menu';
              menu.setAttribute('role', 'group');
              menu.setAttribute('aria-label', '堆叠的旅行地点');
              menu.addEventListener('click', event => event.stopPropagation());
              pin.options = new Map(group.records.map(record => {
                const option = document.createElement('button');
                option.type = 'button';
                option.onclick = () => props.current.onSelect(record.id, null);
                menu.append(option);
                return [record.id, option];
              }));
              pin.popup = new Popup({ className: 'travel-stack-popup', closeButton: false, closeOnClick: false, focusAfterOpen: false,
                offset: { bottom: [0, -88], 'bottom-left': [4, -80], 'bottom-right': [-4, -80], top: [0, 4], 'top-left': [4, 4], 'top-right': [-4, 4], left: [44, -36], right: [-44, -36], center: [0, 0] } })
                .setLngLat([longitude, latitude]).setDOMContent(menu).addTo(current);
            }
            for (const record of group.records) {
              const option = pin.options.get(record.id);
              option.textContent = group.records.some(other => other.id !== record.id && other.place === record.place) ? `${record.place} · ${record.title}` : record.place;
              option.setAttribute('aria-pressed', String(record.id === selected));
            }
          } else if (pin.popup) {
            pin.popup.remove();
            pin.popup = pin.options = null;
          }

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
            pin.popup?.setLngLat([longitude, latitude]);
            pin.marker.setLngLat([longitude, latitude]);
            pin.longitude = longitude;
            pin.latitude = latitude;
          }
        }
        for (const [key, pin] of pins.current) {
          if (!visibleKeys.has(key)) {
            pin.release?.();
            pin.popup?.remove(); pin.marker.remove();
            pins.current.delete(key);
          }
        }
      };
      syncPins.current = renderPins;
      const renderAreas = () => {
        if (disposed || !ready) return;
        const { cities: destinations, provinces: context, selectedArea: area } = props.current;
        if (renderedCities !== destinations || renderedProvinces !== context) {
          const land = coloredAreas(destinations);
          if (context) {
            // Paint the cached province layer under the cities, without adding hit targets or labels.
            const background = coloredAreas(context);
            for (const feature of background.features) feature.properties.backdrop = true;
            land.features.unshift(...background.features);
          }
          current.getSource('travel-cities').setData(land);
          renderedProvinces = context;
          current.getSource('travel-city-centers').setData(areaCenters(destinations));
          renderedCities = destinations;
        }
        if (renderedCountries !== props.current.countries) {
          current.getSource('travel-countries').setData(coloredAreas(props.current.countries, outline.colors));
          current.getSource('travel-country-centers').setData(areaCenters(props.current.countries));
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
      // A loaded style can still be an empty sea while GeoJSON is on its way.
      const revealMap = () => {
        if (disposed || !ready || !renderedCountries?.length || !canRevealMap(current)) return;
        painted = true;
        current.off('render', revealMap);
        clearTimeout(timer);
        setLoading(false);
        setError('');
      };
      current.on('render', revealMap);
      // MapLibre moves existing markers during panning. Regroup only after zooming.
      current.on('zoomend', renderPins);
      current.on('zoomend', updateZoom);
      current.on('moveend', reportViewport);
      current.on('error', event => {
        if (disposed || painted || !event.error) return;
        clearTimeout(timer);
        setLoading(false);
        setError('地图没打开，可以先从菜单选地点。');
      });
      const countryAt = point => current.queryRenderedFeatures(point, { layers: ['travel-country-areas'] })[0];
      const highlightCountry = id => {
        if (id === hoveredCountry) return;
        if (hoveredCountry) current.removeFeatureState({ source: 'travel-countries', id: hoveredCountry }, 'hover');
        if (id) current.setFeatureState({ source: 'travel-countries', id }, { hover: true });
        hoveredCountry = id;
      };
      const cityAt = point => {
        if (current.getZoom() < 2.5) return undefined;
        const labels = current.queryRenderedFeatures([[point.x - 6, point.y - 6], [point.x + 6, point.y + 6]], { layers: ['travel-city-labels', 'travel-city-dots'] });
        return labels[0] || current.queryRenderedFeatures(point, { layers: ['travel-city-areas'] }).find(item => !item.properties.backdrop);
      };
      current.on('mousemove', event => {
        if (!ready || current.isMoving()) return;
        const feature = cityAt(event.point);
        const city = feature && props.current.cities.find(item => item.region.id === feature.properties.id);
        const country = city ? undefined : countryAt(event.point);
        highlightCountry(current.getZoom() < 3 ? country?.properties.id : undefined);
        current.getCanvas().style.cursor = city || country ? 'pointer' : props.current.adding ? 'crosshair' : '';
        const nextId = city?.region.id || '';
        if (nextId === hoverId) return;
        hoverId = nextId;
        setHoveredCity(city ? `${city.place} · ${regionLevelLabel(city.region)}` : '');
        for (const layer of ['travel-city-hover-fill', 'travel-city-hover-outline']) {
          current.setFilter(layer, ['==', ['get', 'id'], city?.region.id || '']);
        }
      });
      const clearHover = () => {
        if (!ready) return;
        highlightCountry(undefined);
        current.getCanvas().style.cursor = props.current.adding ? 'crosshair' : '';
        if (!hoverId) return;
        hoverId = '';
        setHoveredCity('');
        for (const layer of ['travel-city-hover-fill', 'travel-city-hover-outline']) current.setFilter(layer, ['==', ['get', 'id'], '']);
      };
      current.on('mouseout', clearHover);
      current.on('movestart', clearHover);
      current.on('click', event => {
        if (!ready) return;
        const feature = cityAt(event.point);
        const city = props.current.cities.find(item => item.region.id === feature?.properties.id);
        if (city) { props.current.onPick(city); return; }
        const countryFeature = countryAt(event.point);
        const country = props.current.countries.find(item => item.region.id === countryFeature?.properties.id);
        if (country) props.current.onCountryPick(country);
      });
    } catch {
      setLoading(false);
      setError('地图打不开，试试开启浏览器的图形加速。');
    }
    const resize = new ResizeObserver(() => current?.resize());
    resize.observe(element.current);
    return () => {
      disposed = true;
      clearTimeout(timer);
      resize.disconnect();
      syncPins.current = () => {};
      syncAreas.current = () => {};
      pins.current.forEach(pin => { pin.release?.(); pin.popup?.remove(); pin.marker.remove(); });
      pins.current.clear();
      current?.remove();
      map.current = null;
    };
  }, [attempt]);

  // Measure illustration clearance only after the photo markers have been updated.
  useLayoutEffect(() => { syncPins.current(); }, [records, selectedId]);
  useEffect(() => { syncAreas.current(); }, [cities, provinces, countries, selectedArea?.region]);
  useEffect(() => { if (map.current) map.current.getCanvas().style.cursor = adding ? 'crosshair' : ''; }, [adding]);

  const selected = records.find(record => record.id === selectedId);
  return <div className={`travel-map-frame${adding ? ' is-picking' : ''}`}>
    <div className="travel-map-canvas" ref={element} />
    {loading || error ? <WorldOutline /> : !adding && <WorldArt mapRef={map} pins={pins} records={records} />}
    {loading && <div className="travel-map-status" role="status"><Compass size={20} /> 地图加载中…</div>}
    {error && <div className="travel-map-status is-error" role="alert"><span>{error}</span><button onClick={() => setAttempt(value => value + 1)}><ArrowClockwise size={16} /> 重试</button></div>}
    {adding && <div className="travel-pick-hint" role="status">{hoveredCity || '搜城市名，或在地图上选地点'}<button onClick={onCancelPick} aria-label="取消选地点"><X size={17} /></button></div>}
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
