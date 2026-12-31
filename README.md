# MapBlood

A lightweight WebGL map engine designed for Earth observation: satellite imagery, scientific rasters and temporal geospatial data.

**Status: v0.3 EO adapters.** Live demo: https://mapblood.bloodpkgs.org (GitHub Pages from `docs/`). The Blood → WebAssembly projection core and WebGL renderer include an optional lazy-loaded 3D globe and planar DEM terrain view with four distance-selected mesh LODs and a versioned CapillaryTerrain manifest consumer, raster basemaps (XYZ, WMS 1.3.0/1.1.1, WMTS, raster PMTiles), GeoJSON overlays, pre-rendered raster layers, direct COG previews via HTTP range requests (including WGS84 UTM), three-band RGB composites with per-band stretches, STAC search, date-indexed COG series, CapillaryCube manifests with an uncertainty layer, swipe comparison, pixel inspection, approximate zonal statistics, URL state and image export. The core renderer is dependency-free; the COG and PMTiles adapters lazily load the optional `geotiff` / `pmtiles` packages. Measured core payload (JS + WASM, gzip, `npm run check:size`): **27,479 bytes** against a 30 KB CI budget.
**Status: v0.3 EO adapters.** Live demo: https://mapblood.bloodpkgs.org (GitHub Pages from `docs/`). The Blood → WebAssembly projection core and WebGL renderer include raster basemaps (XYZ, WMS 1.3.0/1.1.1, WMTS, raster PMTiles), GeoJSON overlays, pre-rendered raster layers, direct COG previews via HTTP range requests (including WGS84 UTM), three-band RGB composites with per-band stretches, STAC search, date-indexed COG series, CapillaryCube manifests with an uncertainty layer, swipe comparison, pixel inspection, approximate zonal statistics, URL state and image export. The core renderer is dependency-free; the COG and PMTiles adapters lazily load the optional `geotiff` / `pmtiles` packages. Measured core payload (JS + WASM, gzip, `npm run check:size`): **28,244 bytes** against a 30 KB CI budget. Optional extras (`mapblood/extras`, ~12.7 KB gzip, loaded only when imported) add GeoJSON clustering/heatmap, CSV points, a declarative JSON map spec, Persian/RTL controls, spectral profiles, draw/edit + measurement, offline tile packs and accessibility helpers; `mapblood/react` and `mapblood/vue` are separate wrapper entry points. Further optional entry points: `mapblood/webgpu` (WebGPU raster-tile renderer with WebGL fallback, demo toggle) and `mapblood/bloodgeo` (routes blood-geo/duckblood GeoJSON/GeoJSONSeq/COG/raster-PMTiles outputs into the map; see `docs/BLOODGEO.md`). The demo links an interactive benchmark page (`docs/benchmark.html`) that measures sizes, core-math timing and render fps live in the visitor's browser.

## Why MapBlood

Leaflet is compact and approachable; MapLibre is a powerful general-purpose WebGL renderer. MapBlood targets the space between them: a small map engine where Earth-observation rasters and time series are first-class concepts.

Its intended ecosystem pairing is [Capillary](https://capillary.bloodpkgs.org): Capillary prepares and discovers geospatial data; MapBlood displays it.

## Quick start

Serve the repository over HTTP (WASM and raster requests cannot be loaded reliably from a `file://` URL):

```sh
cd demo
python3 -m http.server 8000
```

Open http://localhost:8000.

The core browser API is dependency-free. In a plain browser page, the optional COG/PMTiles adapters resolve through an import map (the demo ships one, pinned to the `package.json` versions on a free CDN); with npm/a bundler, `npm install geotiff pmtiles` instead. Load the Blood core, create a map and add GeoJSON:

```js
import { loadCore, MapBlood } from './mapblood.js';

const core = await loadCore('./core.wasm');
const map = new MapBlood(document.querySelector('canvas'), core, {
  center: [48.28, 31.03],
  zoom: 10,
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
  syncUrl: true
});

map.addLayer({
  type: 'Feature',
  properties: { name: 'Sample' },
  geometry: { type: 'Point', coordinates: [48.28, 31.03] }
});
```

## API

- `loadCore(url)`: fetch and instantiate the compiled Blood WebAssembly core.
- `new MapBlood(canvas, core, options)`: create a map.
- `setView([lon, lat], zoom)`, `setZoom(zoom)`, `zoomIn()`, `zoomOut()`, `resetView()`.
- `setTileUrl(template, attribution)`: replace the raster tile source. Templates use `{z}`, `{x}`, and `{y}`.
- `setWMS(options)` / `setWMTS(options)`: WMS 1.3.0/1.1.1 GetMap and WMTS (RESTful template or KVP GetTile) basemaps.
- `addLayer(geojson)`, `addGeoJSON(geojson)`, `setGeoJSON(geojson)`.
- `addMarker(element, [lon, lat])`: attach a themeable HTML marker; returns a removable handle.
- `addRasterLayer(options)` / `addRasterSeries(options)`: display georeferenced scientific images, switch dates and inspect encoded pixel values.
- `addRasterCompare(options)`: compare two pre-rendered raster images with a swipe split.
- `addCOGLayer(options)` / `addCOGSeries(options)` / `addCOGCompare(options)`: read COG bands, switch dates and compare scenes.
- `addCOGRGB(options)`: three-band RGB composite from one COG, per-band display ranges and gamma.
- `addCapillaryCube(manifest)`: CapillaryCube manifest (variable, date-indexed COG frames, optional SCL mask + uncertainty COG).
- `createGlobe(canvas, options)`: lazy-load an optional 3D globe renderer; its handle supports `setElevationGrid()`, `loadCOGDEM()` for geographic EPSG:4326 COG DEMs, and `dispose()`; COG DEMs support NoData masking and optional hillshade.
- `setPMTiles(url)`: use a raster PMTiles archive as the basemap.
- `searchSTAC(endpoint, query)` / `addSTACItem(item)`: discover STAC scenes and load a GeoTIFF asset.
- `exportImage()` / `restoreUrlState()`: export the canvas and restore a shareable view.
- `on(event, callback)`: subscribe to `move`, `zoom`, and `tileerror`; returns an unsubscribe function.
- `destroy()`: release WebGL textures, markers and resize observation.

See [API documentation](docs/API.md) and [feature roadmap](FEATURES.md).

## Architecture

```
pkg/core/core.blood   Blood projection and visible-tile math
        │
        ▼ wasm32-unknown-unknown
demo/core.wasm        Compiled WebAssembly core
        │
        ▼
demo/mapblood.js      Browser host, WebGL renderer, tile cache and input
        │
        ▼
demo/index.html       Interactive demo and controls
docs/                 GitHub Pages site, generated from demo/ by scripts/build-docs.mjs
```

Blood owns reusable projection and tile mathematics. JavaScript owns browser APIs, tile loading, WebGL, input and HTML integration.

## Development

Requirements: Node.js 20+ for tests and package scripts. Install the package dependencies with `npm install`. COG and PMTiles adapters use `geotiff` and `pmtiles`; the base renderer itself does not import them until those APIs are called. Rebuilding the WASM core additionally requires the Blood 0.0.23 toolchain.

```sh
npm test
npm run check:size
npm run check
```

Rebuild the core:

```sh
blood build core --target wasm32-unknown-unknown --release --opt 2 --emit cdylib -o demo/core.wasm
```

The GitHub Actions workflow runs syntax checks, core tests and the compressed-size budget on pushes and pull requests.

## Scope and honest limits

The v0.3 adapters do not imply complete MapLibre parity. COG preview supports EPSG:4326, EPSG:3857 and WGS84 UTM at bounded resolution; zonal statistics are approximate over that preview. PMTiles support is raster-only, WMS tiling is EPSG:3857 only, and WMTS assumes Web-Mercator matrix ids equal to zoom levels. Vector MVT decoding, advanced styling/labels, terrain and authenticated STAC asset refresh remain roadmap work. Benchmark claims must be reproduced from the current source before publication.

## Licence

MIT. See [LICENSE](LICENSE).
