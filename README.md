# MapBlood

A lightweight WebGL map engine designed for Earth observation: satellite imagery, scientific rasters and temporal geospatial data.

**Status: v0.3 EO adapters in development.** The Blood → WebAssembly projection core and WebGL renderer now include raster basemaps, GeoJSON overlays, pre-rendered raster layers, direct COG previews via HTTP range requests (including WGS84 UTM), raster PMTiles, STAC search, date-indexed COG series, swipe comparison, pixel inspection, approximate zonal statistics, URL state and image export. The renderer core remains small; COG and PMTiles adapters are optional package dependencies.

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

The public browser API is dependency-free. Load the Blood core, create a map and add GeoJSON:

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
- `addLayer(geojson)`, `addGeoJSON(geojson)`, `setGeoJSON(geojson)`.
- `addMarker(element, [lon, lat])`: attach a themeable HTML marker; returns a removable handle.
- `addRasterLayer(options)` / `addRasterSeries(options)`: display georeferenced scientific images, switch dates and inspect encoded pixel values.
- `addRasterCompare(options)`: compare two pre-rendered raster images with a swipe split.
- `addCOGLayer(options)` / `addCOGSeries(options)` / `addCOGCompare(options)`: read COG bands, switch dates and compare scenes.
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

The v0.3 adapters do not imply complete MapLibre parity. COG preview currently supports EPSG:4326/EPSG:3857 and bounded-resolution sampling; zonal statistics are approximate over that preview. PMTiles support is raster-only. Vector MVT decoding, advanced styling/labels, terrain, authenticated STAC asset refresh and a native Capillary cube adapter remain roadmap work. Benchmark claims must be reproduced from the current source before publication.

## Licence

MIT. See [LICENSE](LICENSE).
