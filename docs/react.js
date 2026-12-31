// MapBlood React wrapper — optional entry point (`mapblood/react`).
// No JSX and no hard React dependency: pass your React (18+) in, or
// import the default component in a bundler that resolves `react`.
//
//   import { MapBloodMap } from 'mapblood/react';
//   <MapBloodMap coreUrl="./core.wasm" center={[51.39, 35.69]} zoom={10}
//     locale="fa" onReady={map => { ... }} style={{ height: 480 }} />
//
// Props: coreUrl (required), center, zoom, tileUrl, attribution,
// locale, dir, className, style, ariaLabel, onReady(map), onMove,
// onClick, onError. Changing center/zoom moves the map; the instance
// is destroyed on unmount.
import { MapBlood, loadCore } from './mapblood.js';

export function createMapBloodComponent(React, deps = {}) {
  const MapClass = deps.MapBlood || MapBlood;
  const load = deps.loadCore || loadCore;
  const { useRef, useEffect } = React;

  function MapBloodMap(props) {
    const canvasRef = useRef(null);
    const mapRef = useRef(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    useEffect(() => {
      let cancelled = false;
      const p = propsRef.current;
      load(p.coreUrl).then(core => {
        if (cancelled || !canvasRef.current) return;
        const map = new MapClass(canvasRef.current, core, {
          center: p.center, zoom: p.zoom, tileUrl: p.tileUrl,
          attribution: p.attribution, locale: p.locale, dir: p.dir,
          ariaLabel: p.ariaLabel, minZoom: p.minZoom, maxZoom: p.maxZoom
        });
        mapRef.current = map;
        if (p.onMove) map.on('move', detail => propsRef.current.onMove?.(detail));
        if (p.onClick) map.on('click', detail => propsRef.current.onClick?.(detail));
        p.onReady?.(map);
      }).catch(error => { if (!cancelled) propsRef.current.onError?.(error); });
      return () => {
        cancelled = true;
        mapRef.current?.destroy();
        mapRef.current = null;
      };
      // Mount once; view changes are handled by the effect below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const map = mapRef.current;
      if (map && props.center) map.setView(props.center, props.zoom ?? map.zoom);
    }, [props.center?.[0], props.center?.[1], props.zoom]);

    return React.createElement('canvas', {
      ref: canvasRef,
      className: props.className,
      style: { width: '100%', height: '100%', display: 'block', ...props.style },
      role: 'application',
      'aria-label': props.ariaLabel || 'MapBlood map'
    });
  }
  return MapBloodMap;
}

let cached = null;
// Default component for bundlers: lazily resolves `react`.
export async function loadMapBloodReactComponent() {
  if (!cached) {
    const React = await import('react');
    cached = createMapBloodComponent(React.default || React);
  }
  return cached;
}
