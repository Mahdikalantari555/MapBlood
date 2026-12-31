# MapBlood — Implementation TODO

A box is checked only when the item is implemented and verified.

## v0.1 — prototype
- [x] Blood core: Web-Mercator projection and inverse projection
- [x] Visible tile enumeration and antimeridian wrap
- [x] WASM build and browser renderer
- [x] Raster tiles and basic GeoJSON overlay
- [x] Node core tests

## v0.2 — production foundations
- [x] Touch drag, pinch zoom and double-tap zoom
- [x] Tile fade-in
- [x] Parent-tile fallback while child tiles load
- [x] Tile request error callback and visible demo status
- [x] HTML markers and removable layer handles
- [x] Zoom in/out and reset controls
- [x] Scale indicator and attribution display
- [x] ResizeObserver-based canvas sizing
- [x] Public API events and TypeScript declarations
- [x] npm package metadata and quick start
- [x] CI syntax, core-test and gzip-size checks
- [ ] Browser integration tests on desktop and mobile
- [x] WebGL context-loss recovery (programs/textures rebuilt on restore)
- [x] Fullscreen and geolocation controls
- [ ] Benchmark page with reproducible comparison harness
- [ ] Publish npm package and CDN build

## v0.3 — Earth-observation differentiator
- [x] Raster index layers (NDVI/CWC/CCC) with colour ramps and opacity
- [x] Time slider over a multi-date cube (COG series + CapillaryCube manifest)
- [x] Before/after swipe comparison
- [x] Pixel inspector: value, date and coordinates (COG/RGB/cube handle `inspect`)
- [x] Uncertainty layer (standalone + inside CapillaryCube manifests)
- [x] URL map state and view export
- [ ] GeoJSON clustering and heatmap
- [ ] Capillary-ready page export
- [ ] Persian/RTL interface and live examples
- [ ] Dogfood personal-site map replacement

## v0.4 — deeper data
- [x] Direct COG reading using HTTP range requests
- [x] PMTiles (raster archives)
- [x] STAC search from the map
- [x] Zonal statistics integration (approximate, preview grid)
- [x] Cloud-mask toggle and three-band RGB composite controls (named presets still open)
- [ ] Declarative JSON map specification
- [x] WMS 1.3.0/1.1.1 and WMTS basemaps
- [ ] CSV point layers
- [ ] blood-geo / duckblood adapter
- [ ] MVT and minimal style specification

## Later
- [ ] WebGPU, terrain and 3D
- [ ] Offline tile packs
- [ ] Spectral profile chart
- [ ] Draw/edit and measurement tools
- [ ] React/Vue wrappers
- [ ] Accessibility audit

## Standing rules
- Keep the core renderer dependency-free; optional adapter dependencies (`geotiff`, `pmtiles`) load lazily and are documented in FEATURES.md.
- Enforce the compressed bundle budget in CI.
- Use free, keyless demo data only.
- Publish only reproducible benchmark results.


## 2026-12-31 — v0.3 EO integration follow-up

Implemented in the current work:
- [x] Direct COG loading through HTTP range-capable GeoTIFF reader (EPSG:4326/3857).
- [x] COG band preview, value inspection, date series and before/after compare.
- [x] Approximate polygon zonal statistics over the preview grid.
- [x] Raster PMTiles basemap adapter.
- [x] STAC Item search and GeoTIFF asset loading.
- [x] URL view state, canvas export, geolocation and fullscreen demo controls.
- [x] Regression coverage for tile-source switching and public API.

Still open:
- [ ] Verify COG range behaviour against multiple real public COGs and servers (including CORS/206 responses).
- [ ] Browser integration tests for WebGL, touch, context-loss recovery and raster rendering.
- [ ] Vector MVT decoding and styling; current PMTiles adapter intentionally rejects vector archives.
- [x] CapillaryCube manifest adapter and uncertainty-layer conventions (`addCapillaryCube`).
- [ ] Full mobile/accessibility audit, clustering/heatmap and Persian/RTL controls.
- [ ] Personal-site integration and live deployment (requires a separate review of that repository; do not publish the site without approval).

## 2026-12-31 — plain-browser adapters, WMS/WMTS, RGB, CapillaryCube, Pages

- [x] Import map in the demo/Pages page pinning `geotiff@2.1.3` and
  `pmtiles@4.3.0` (free, keyless CDN); library rejects with a clear
  missing-dependency error when an adapter package cannot load.
- [x] `setWMS` (1.3.0 `CRS=` / 1.1.1 `SRS=`, EPSG:3857 GetMap tiles) and
  `setWMTS` (RESTful template or KVP GetTile), with exported URL
  builders and unit tests.
- [x] `addCOGRGB` three-band composite with per-band ranges, gamma and
  SCL mask toggle; demo controls wired.
- [x] `addCapillaryCube` manifest adapter (variable, date-indexed COG
  frames, optional SCL mask, optional uncertainty COG); demo controls
  wired; manifest validation unit-tested.
- [x] GitHub Pages site generated into `docs/` from `demo/` by
  `scripts/build-docs.mjs` (`npm run build:docs`), with
  `docs/CNAME` = mapblood.bloodpkgs.org; `npm run check` fails if the
  generated copy drifts.
- [x] Demo size text corrected: dependency-free core, optional adapter
  packages. Measured core payload 27,286 bytes gzip (budget 30 KB).
- [x] Headless-Chromium smoke verification (2026-12-31): Pages build in
  `docs/` renders fixture tiles and real Esri tiles (36/36); import map
  resolves `geotiff`/`pmtiles` from the pinned CDN; WMS/WMTS tile
  requests, COG single-band + RGB composite with SCL mask toggle, and a
  CapillaryCube manifest with uncertainty verified against locally
  generated GeoTIFF fixtures served with HTTP range support. Full
  desktop/mobile interaction coverage remains open above.
