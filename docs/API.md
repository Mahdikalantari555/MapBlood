# MapBlood browser API

## Loading the Blood core

`loadCore(url)` fetches and instantiates the WebAssembly module and returns an object implementing `project`, `unproject`, and `visibleTiles`. The URL must be reachable from the page origin and the server must serve the WASM file with a compatible MIME type.

## Optional adapter dependencies

The core renderer is dependency-free. The COG adapters lazily import the
optional `geotiff` package and `setPMTiles` lazily imports `pmtiles`.
With npm/a bundler, install them (`npm install geotiff pmtiles`). In a
plain browser page, resolve the bare specifiers with an import map
before the module script (pinned, free, keyless CDN builds):

```html
<script type="importmap">
{"imports":{
  "geotiff":"https://cdn.jsdelivr.net/npm/geotiff@2.1.3/+esm",
  "pmtiles":"https://cdn.jsdelivr.net/npm/pmtiles@4.3.0/+esm"
}}
</script>
```

If an adapter dependency cannot be loaded, the call rejects with an
error naming the missing package and both ways to provide it; the base
map keeps working.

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
| `setWMS(options)` | Use a WMS 1.3.0/1.1.1 GetMap service (EPSG:3857) as the basemap. |
| `setWMTS(options)` | Use a WMTS RESTful template or KVP GetTile service as the basemap. |
| `addCOGRGB(options)` | Render a three-band RGB composite from one COG, with per-band display stretches. |
| `addCapillaryCube(manifest, options?)` | Load a CapillaryCube manifest: date-indexed COG frames, optional SCL mask and uncertainty layer. |
| `addCOGLayer(options)` | Read a COG band over HTTP range requests and render a bounded preview. |
| `addUncertaintyLayer(options)` | Render a COG uncertainty band with a low-to-high green/yellow/red ramp. |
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

`addCOGLayer` uses the optional `geotiff` package and HTTP range requests. The first image is read at a bounded preview size (default maximum dimension 2048) to control browser memory; the source file is not downloaded in full when the server supports byte ranges. Current support includes EPSG:4326, EPSG:3857 and WGS84 UTM zones (EPSG:32601–32660 / 32701–32760). Other projected CRSs must be reprojected before loading. An optional `maskBand` and `maskValues` apply a categorical validity mask (default clear SCL classes: 2, 4, 5, 6, 7); `setMaskEnabled()` toggles that mask without rereading the COG. Band values are sampled from the preview-resolution raster; the returned handle's `inspect` reports source band values rather than the 8-bit display encoding. `zonalStats` computes approximate polygon statistics from that same preview grid (outer ring and holes supported), not from full native-resolution pixels.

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
```

## RGB band composites

`addCOGRGB` renders three bands of one COG as an RGB composite (true
colour, false-colour NIR/red/green, SWIR combinations, …). Each band
gets its own display stretch: pass `ranges: [[min,max], …]` per band
(`null` entries auto-stretch from the preview data), plus an optional
`gamma`. An SCL-style `maskBand`/`maskValues` pair works as in
`addCOGLayer`, including `setMaskEnabled()`. `inspect(lon, lat)`
returns the three source band values at a point.

```js
const falseColour = await map.addCOGRGB({
  id: 'false-colour', url: 'https://example.org/scene.tif',
  bands: [3, 2, 1],                       // NIR, red, green (0-based)
  ranges: [[0, 4000], [0, 3000], [0, 3000]],
  gamma: 1.1, maskBand: 4, maskValues: [4, 5], opacity: 0.95
});
console.log(falseColour.metadata, falseColour.inspect(48.28, 31.03));
```

`addRasterLayer` also accepts `rgb: true` to display a pre-rendered
image's own RGB channels instead of interpreting its red channel as a
single-band value.

## CapillaryCube manifests

`addCapillaryCube` consumes the manifest Capillary emits for one
variable: date-indexed COG frames, an optional SCL mask band and an
optional uncertainty COG rendered beside the value layer. Pass the
parsed object or a manifest URL; relative frame URLs resolve against
the manifest URL. The returned handle exposes `variable`, `units`,
`dates`, `date`, `setDate()`, `setOpacity()`, `setMaskEnabled()`,
`inspect()` (value plus uncertainty at a point) and `remove()`.

```json
{
  "variable": "cwc", "units": "kg/m2", "band": 0, "valueRange": [0, 1.5],
  "mask": { "band": 1, "values": [4, 5] },
  "uncertainty": { "url": "cwc-uncertainty.tif", "valueRange": [0, 0.4] },
  "frames": [
    { "date": "2026-05-01", "url": "cwc-2026-05-01.tif" },
    { "date": "2026-06-01", "url": "cwc-2026-06-01.tif",
      "uncertaintyUrl": "cwc-uncertainty-2026-06-01.tif" }
  ]
}
```

```js
const cube = await map.addCapillaryCube('https://example.org/cube/cwc.json');
await cube.setDate('2026-06-01');
console.log(cube.inspect(48.28, 31.03)); // { value, uncertainty, variable, units, … }
```

Per-frame `uncertaintyUrl` wins over the manifest-level uncertainty
COG; pass `{ uncertainty: false }` to hide the uncertainty layer.
`parseCapillaryCube(manifest, baseUrl?)` validates and normalises a
manifest without loading anything.

## WMS and WMTS basemaps

`setWMS` tiles a WMS GetMap service in EPSG:3857. Both WMS 1.3.0
(`CRS=`) and 1.1.1 (`SRS=`) are supported; extra vendor parameters go
in `params`. `setWMTS` accepts either a RESTful template containing
`{z}/{x}/{y}` (or `{TileMatrix}/{TileCol}/{TileRow}`) placeholders, or
a KVP endpoint with `layer` and `tileMatrixSet`. The pure URL builders
`buildWmsTileUrl(options, z, x, y)` and `buildWmtsTileUrl(...)` are
exported for testing and custom tile pipelines.

```js
map.setWMS({ url: 'https://ows.terrestris.de/osm/service', layers: 'OSM-WMS',
             version: '1.3.0', attribution: '© OpenStreetMap contributors' });
map.setWMTS({ url: 'https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/WMTS/tile/1.0.0/World_Imagery/default/default028mm/{z}/{y}/{x}.jpg',
              attribution: 'Esri World Imagery' });
map.setWMTS({ url: 'https://example.org/wmts', layer: 'imagery',
              tileMatrixSet: 'WebMercatorQuad' });
```

Cross-origin WMS/WMTS servers must allow CORS for WebGL texture use.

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
- COG previews support EPSG:4326, EPSG:3857 and WGS84 UTM at bounded resolution; tiled multiresolution streaming and authenticated signed-URL refresh are pending.
- WMS tiling is EPSG:3857 only; WMTS assumes a Web-Mercator tile matrix set whose matrix ids are the zoom levels.
- PMTiles currently supports raster PNG/JPEG/WebP archives only; MVT decoding is pending.
- Zonal statistics are approximate over the bounded preview grid.
- Vector styling, labels, terrain and full browser integration tests are not implemented yet.


## Optional 3D globe and elevation surface

The optional 3D renderer is loaded only when requested and uses a separate canvas. `createGlobe(canvas, { mode: 'globe' })` creates a rotatable globe; `create3DView(canvas, { mode: 'planar' })` creates a planar terrain scene. Both support pointer rotation and wheel zoom. `setMode('globe'|'planar')` switches the current view. Globe imagery accepts a CORS-accessible 2:1 equirectangular image via `loadTexture(url)`; `clearTexture()` restores the stylised surface. Planar terrain uses a local normalized XY extent with display-only vertical exaggeration.

```js
const globe = await map.createGlobe(document.querySelector('#globe'), { mode: 'globe', elevationScale: 0.00002 });
globe.setElevationGrid({ width: 3, height: 3, bounds: [48.0, 30.7, 48.5, 31.2], values: [12,18,10,20,45,22,9,16,11] });
// Or load an EPSG:4326 COG DEM (HTTP range/CORS access required):
await globe.loadTexture('https://example.org/equirectangular-earth.jpg'); // 2:1 image, CORS required
const dem = await globe.loadCOGDEM({ url: 'https://example.org/dem.tif', maxSize: 256 });
// Or consume a CapillaryTerrain v1 manifest (units, vertical datum, scale/offset, provenance):
const terrain = await globe.loadCapillaryTerrain(manifest, { baseUrl: 'https://example.org/terrain/manifest.json' });
console.log(dem.min, dem.max, dem.renderedCells, dem.lodLevels);\n// Switch to planar 3D terrain using the same loaded DEM:\nglobe.setMode('planar');\n// Or create a dedicated planar scene:\n// const terrain = await map.create3DView(terrainCanvas, { mode: 'planar', elevationScale: 0.18 });
// Remove the imagery layer when no longer needed:
// globe.clearTexture();
// Later: globe.dispose();
```

`globe.loadCOGDEM({ url, band?, maxSize?, nodata?, scale?, offset?, verticalUnits?, verticalDatum? })` loads a geographic EPSG:4326 COG, downsamples it to at most 256×256, and returns source/preview dimensions and the elevation range. `globe.loadCapillaryTerrain(manifest, { baseUrl? })` validates a `CapillaryTerrain` v1 manifest, requires explicit EPSG:4326 bounds, elevation units, vertical datum and provenance, resolves the asset URL, applies declared NoData/scale/offset, and checks manifest bounds against the COG. NoData cells are excluded from terrain triangles rather than interpolated; metadata reports valid vertices and rendered cells. COG DEMs enable a CPU-generated hillshade by default (45° light altitude, 315° azimuth); pass `hillshade: false` or override `lightAzimuth` / `lightAltitude`. Projected DEM reprojection and tiled terrain streaming are not supported yet. DEMs are bounded to 256×256 by default and produce four mesh LOD levels (grid strides 1, 2, 4 and 8), selected by camera distance. NoData regions are excluded from every LOD mesh. In planar mode, height is normalized to the loaded data range before applying `elevationScale`; this is visual exaggeration, not a physical vertical unit. In globe mode, elevation values use the input DEM's linear units and `elevationScale` controls radial exaggeration. `map.destroy()` also disposes all 3D views created by that map.
