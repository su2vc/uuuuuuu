import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { WorldOutline } from './WorldOutline.jsx';
import 'maplibre-gl/dist/maplibre-gl.css';

// Let the diary and the local area selector open independently of MapLibre.
// Keep just the last requested destination while the map bundle is in flight.
export const MapPanel = forwardRef(function MapPanel(props, ref) {
  const [MapView, setMapView] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const map = useRef(null);
  const pending = useRef(null);
  useImperativeHandle(ref, () => {
    const move = action => (...args) => {
      if (map.current) map.current[action](...args);
      else pending.current = { action, args };
    };
    return { world: move('world'), focus: move('focus'), focusArea: move('focusArea') };
  }, []);
  useEffect(() => {
    let active = true;
    import('./TravelMap.jsx').then(module => {
      if (active) setMapView(() => module.TravelMap);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (map.current && pending.current) {
      const { action, args } = pending.current;
      pending.current = null;
      map.current[action](...args);
    }
  }, [MapView]);

  if (MapView) return <MapView {...props} ref={map} />;
  return <div className="travel-map-frame">
    <WorldOutline />
    {failed ? <div className="travel-map-status is-error" role="alert">
      地图暂时无法打开，可用区域菜单记录。
      <button onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>重试</button>
    </div> : <div className="travel-map-status" role="status">正在展开世界地图…</div>}
    {props.adding && <div className="travel-pick-hint"><button onClick={props.onCancelPick} aria-label="取消区域选择">×</button>取消区域选择</div>}
  </div>;
});
