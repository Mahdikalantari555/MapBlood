# MapBlood browser API

## Loading the Blood core

`loadCore(url)` fetches and instantiates the WebAssembly module and returns an object implementing `project`, `unproject`, and `visibleTiles`. The URL must be reachable from the page origin and the server must serve the WASM file with a compatible MIME type.

## Creating a map

```js
const core = await loadCore('./core.wasm');
const map = new MapBlood(canvas, core, {
  center: [48.28, 31.03],
  zoom: 10,
  minZoom: 2,
  maxZoom: 19,
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
  maxTiles: 256,
  tileFadeDuration: 180,
  onTileError: ({ z, x, y, url }) => console.warn('Tile failed', z, x, y, url),
  onClickFeature: (feature, x, y) => {}
});
```

The tile URL template must contain `{z}`, `{x}`, and `{y}`. Cross-origin tile servers must allow CORS for WebGL texture use.

## Methods

| Method | Description |
|---|---|
| `setView(center, zoom)` | Set map centre and zoom. |
| `setZoom(zoom, anchor?)` | Zoom around a screen-pixel anchor. |
| `zoomIn()` / `zoomOut()` | Change zoom by one level. |
| `resetView()` | Restore the initial centre and zoom. |
| `setTileUrl(template, attribution?)` | Change raster source and clear cached textures. |
| `addLayer(geojson)` | Add a GeoJSON Feature or FeatureCollection; returns `remove()`. |
| `addGeoJSON(geojson)` | Append GeoJSON features. |
| `setGeoJSON(geojson)` | Replace all GeoJSON features. |
| `addMarker(element, lngLat)` | Add a positioned HTML marker; returns `remove()`. |
| `on(event, callback)` | Subscribe to `move`, `zoom`, or `tileerror`; returns unsubscribe. |
| `destroy()` | Release map resources. |

## Options

| Option | Default | Meaning |
|---|---:|---|
| `center` | `[51.389, 35.6892]` | Initial longitude, latitude. |
| `zoom` | `10` | Initial zoom. |
| `minZoom` / `maxZoom` | `2` / `19` | Zoom limits. |
| `tileUrl` | OSM standard tile URL | Raster tile URL template. |
| `attribution` | OSM attribution | Attribution text for the host UI. |
| `maxTiles` | `256` | Approximate upper bound for retained ready textures. |
| `tileFadeDuration` | `180` | Tile fade-in duration in milliseconds; set 0 to disable. |
| `onTileError` | `null` | Called when a tile request fails. |
| `onClickFeature` | `null` | Called when a GeoJSON point is clicked. |

## Interaction

Mouse drag and wheel zoom are supported. Pointer Events provide touch dragging, two-pointer pinch zoom and double-tap zoom. Zoom is anchored around the pointer or pinch centroid.

## Styling

MapBlood does not impose marker visuals. HTML markers are ordinary DOM elements and can be styled with CSS. The demo controls are also ordinary HTML and can be replaced or themed by an embedding application.

## Current limitations

- GeoJSON rendering currently draws points, lines and polygon outer rings with a fixed renderer style.
- Feature hit-testing currently targets point geometries.
- Tile requests are cached in memory; this is not an offline cache.
- Parent-tile fallback is a visual loading fallback, not a substitute for failed source coverage at every zoom.
- WebGL context-loss recovery, vector tiles, labels, terrain and COG support are not implemented yet.
