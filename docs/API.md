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
| `setTileUrl(template, attribution?)` | Change raster source and clear cached textures without removing overlays. |
| `setPMTiles(url, options?)` | Read raster tiles from a remote PMTiles archive using HTTP range requests. |
| `addCOGLayer(options)` | Read a COG band over HTTP range requests and render a bounded preview. |
| `addUncertaintyLayer(options)` | Render a COG uncertainty band with a low-to-high green/yellow/red ramp. |
| `addCOGSeries(options)` | Load date-indexed COG scenes and switch the active date asynchronously. |
| `addCOGCompare(options)` | Compare two COG scenes with a swipe divider. |
| `addCOGSeries(options)` | Load date-indexed COG scenes and switch the active date asynchronously. |
| `addCOGCompare(options)` | Compare two COG scenes with a swipe divider. |
| `addCOGSeries(options)` | Load date-indexed COG scenes and switch the active date asynchronously. |
| `addCOGCompare(options)` | Compare two COG scenes with a swipe divider. |
| `searchSTAC(endpoint, query)` / `addSTACItem(item)` | Search a STAC API and display a GeoTIFF asset. |
| `restoreUrlState()` | Restore centre and zoom from the URL query string. |
| `exportImage(options?)` | Export the current canvas as PNG, JPEG or WebP. |
| `addLayer(geojson)` | Add a GeoJSON Feature or FeatureCollection; returns `remove()`. |
| `addGeoJSON(geojson)` | Append GeoJSON features. |
| `setGeoJSON(geojson)` | Replace all GeoJSON features. |
| `addMarker(element, lngLat)` | Add a positioned HTML marker; returns `remove()`. |
| `addRasterLayer(options)` | Add a georeferenced PNG/WebP raster with bounds, opacity and a three-stop colour ramp. Returns `setOpacity()`, `setUrl()`, `inspect()` and `remove()`. |
| `addRasterSeries(options)` | Add date-indexed raster images; returns `dates`, `setDate()` and raster-layer methods. |
| `addRasterCompare(options)` | Compare two georeferenced raster images with a vertical swipe position; returns `setPosition()` and `remove()`. |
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

## Earth-observation raster overlays

Raster images are georeferenced by `bounds: [west, south, east, north]`. The image's red channel is interpreted as a normalized sample from 0 to 1; `valueRange: [min, max]` maps that normalized sample to a physical or scientific value. Fully transparent pixels are nodata. A three-stop RGB colour ramp is supplied as normalized RGB triples.

```js
const ndvi = map.addRasterLayer({
  id: 'ndvi',
  url: '/data/ndvi-2026-06-01.png',
  bounds: [48.1, 30.8, 48.5, 31.2],
  valueRange: [-1, 1],
  opacity: 0.8,
  colors: [[0.55,0.25,0.12], [0.95,0.88,0.35], [0.08,0.48,0.20]]
});
const sample = ndvi.inspect(48.28, 31.03);
// { id, lon, lat, normalized, value, pixel }
ndvi.setOpacity(0.65);
```

A before/after comparison clips two raster overlays to opposite sides of a draggable split position. The application can connect a range input to `setPosition(0..1)`:

```js
const comparison = map.addRasterCompare({
  id: 'seasonal-change',
  bounds: [48.1, 30.8, 48.5, 31.2],
  before: { url: '/data/before.png' },
  after: { url: '/data/after.png' },
  position: 0.5
});
comparison.setPosition(0.62);
```

A time series is a set of date-to-image references sharing one extent and rendering configuration:

```js
const series = map.addRasterSeries({
  id: 'ndvi-series',
  bounds: [48.1, 30.8, 48.5, 31.2],
  valueRange: [-1, 1],
  frames: [
    { date: '2026-05-01', url: '/data/ndvi-may.png' },
    { date: '2026-06-01', url: '/data/ndvi-june.png' }
  ]
});
series.setDate('2026-06-01');
```

This is an image-overlay interface, not a GeoTIFF/COG decoder. Input images must already be rendered to PNG/WebP with a known extent and a single-channel value encoding. Cross-origin images need CORS permission. Pixel inspection returns `null` until image pixels are readable or when the coordinate is outside the extent/nodata.

## Interaction

Mouse drag and wheel zoom are supported. Pointer Events provide touch dragging, two-pointer pinch zoom and double-tap zoom. Zoom is anchored around the pointer or pinch centroid.

## Styling

MapBlood does not impose marker visuals. HTML markers are ordinary DOM elements and can be styled with CSS. The demo controls are also ordinary HTML and can be replaced or themed by an embedding application.

## Direct Cloud Optimized GeoTIFF (COG)

`addCOGLayer` uses the optional `geotiff` package and HTTP range requests. The first image is read at a bounded preview size (default maximum dimension 2048) to control browser memory; the source file is not downloaded in full when the server supports byte ranges. Current support includes EPSG:4326, EPSG:3857 and WGS84 UTM zones (EPSG:32601–32660 / 32701–32760). Other projected CRSs must be reprojected before loading. Reproject other CRSs before loading. An optional `maskBand` and `maskValues` apply a categorical validity mask (default clear SCL classes: 2, 4, 5, 6, 7); `setMaskEnabled()` toggles that mask without rereading the COG. Band values are sampled from the preview-resolution raster; the returned handle's `inspect` reports source band values rather than the 8-bit display encoding. `zonalStats` computes approximate polygon statistics from that same preview grid (outer ring and holes supported), not from full native-resolution pixels. `zonalStats` computes approximate polygon statistics from that same preview grid (outer ring and holes supported), not from full native-resolution pixels. `zonalStats` computes approximate polygon statistics from that same preview grid (outer ring and holes supported), not from full native-resolution pixels.

```js
const cwc = await map.addCOGLayer({
  id: 'cwc', url: 'https://example.org/cwc-cog.tif',
  band: 0, maskBand: 1, maskValues: [2,4,5,6,7], valueRange: [0, 1.5], maxSize: 2048, opacity: 0.85
});
console.log(cwc.metadata, cwc.inspect(48.28, 31.03));
await cwc.setMaskEnabled(false);
await cwc.setMaskEnabled(true);
const stats = cwc.zonalStats({ type: 'Polygon', coordinates: [[[48.2,31.1],[48.3,31.1],[48.3,31.0],[48.2,31.0],[48.2,31.1]]] });
// { count, min, max, mean, standardDeviation, band, approximate: true }
const stats = cwc.zonalStats({ type: 'Polygon', coordinates: [[[48.2,31.1],[48.3,31.1],[48.3,31.0],[48.2,31.0],[48.2,31.1]]] });
// { count, min, max, mean, standardDeviation, band, approximate: true }
const stats = cwc.zonalStats({ type: 'Polygon', coordinates: [[[48.2,31.1],[48.3,31.1],[48.3,31.0],[48.2,31.0],[48.2,31.1]]] });
// { count, min, max, mean, standardDeviation, band, approximate: true }
```

## PMTiles

Install the package dependency and point MapBlood at a raster PMTiles archive. The archive server must support HTTP byte-range requests and CORS when cross-origin.

```js
await map.setPMTiles('https://example.org/imagery.pmtiles', {
  attribution: 'Imagery provider'
});
```

Only raster PNG/JPEG/WebP PMTiles are accepted by this adapter; vector MVT archives are not decoded by this renderer.

## STAC

```js
const items = await map.searchSTAC('https://earth-search.aws.element84.com/v1', {
  collections: ['sentinel-2-l2a'],
  bbox: [48.1, 30.8, 48.5, 31.2],
  datetime: '2024-06-01/2024-06-30',
  limit: 10
});
const layer = await map.addSTACItem(items[0], { assetKey: 'visual' });
```

STAC discovery uses the API's `/search` endpoint. Asset loading requires a GeoTIFF asset with a supported CRS and accessible CORS/range responses. Authentication headers and signed-URL refresh are not yet built into the adapter.

## URL state and export

Set `syncUrl: true` to keep centre and zoom in a `mapblood` query parameter. Call `restoreUrlState()` after constructing the map to restore it. `exportImage()` resolves to a Blob and supports PNG, JPEG and WebP.

## Current limitations

- GeoJSON rendering currently draws points, lines and polygon outer rings with a fixed renderer style.
- Feature hit-testing currently targets point geometries.
- Tile requests are cached in memory; this is not an offline cache.
- Parent-tile fallback is a visual loading fallback, not a substitute for failed source coverage at every zoom.
- COG previews currently support EPSG:4326 and EPSG:3857; tiled multiresolution streaming and authenticated signed-URL refresh are pending.
- PMTiles currently supports raster PNG/JPEG/WebP archives only; MVT decoding is pending.
- Zonal statistics are approximate over the bounded preview grid.
- Vector styling, labels, terrain and full browser integration tests are not implemented yet.
