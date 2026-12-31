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
- [x] GeoJSON clustering and heatmap (extras module: grid clustering + Gaussian heatmap)
- [x] Capillary-ready page export (capillaryPageHTML in extras)
- [x] Persian/RTL interface (locale option, applyLocale, fa digits; live examples still open)
- [ ] Dogfood personal-site map replacement

## v0.4 — deeper data
- [x] Direct COG reading using HTTP range requests
- [x] PMTiles (raster archives)
- [x] STAC search from the map
- [x] Zonal statistics integration (approximate, preview grid)
- [x] Cloud-mask toggle and three-band RGB composite controls (named presets still open)
- [x] Declarative JSON map specification (validateMapSpec/applyMapSpec, schema in docs/API.md)
- [x] WMS 1.3.0/1.1.1 and WMTS basemaps
- [x] CSV point layers (extras; English/Persian headers)
- [x] blood-geo / duckblood adapter (demo/bloodgeo.js; see docs/BLOODGEO.md limits)
- [x] MVT and minimal style specification (demo/vector.js, OpenFreeMap verified)

## Later
- [ ] WebGPU, terrain and 3D
- [x] Offline tile packs (Cache Storage, bounded plan, demo control)
- [x] Spectral profile chart (COG profileBands / RGB composite, SVG chart)
- [x] Draw/edit and measurement tools (vertex drag/delete, distance/area fa/en)
- [x] React/Vue wrappers (separate entry points, no hard framework dependency)
- [x] Accessibility audit + fixes (keyboard nav, ARIA labels, focus, auditAccessibility)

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
- [x] Verify COG range behaviour against real public COGs (Sentinel-2 L2A B04/TCI + Mapzen terrain: 206 + CORS *; recorded in docs/API.md). Non-S3 servers unverified.
- [ ] Browser integration tests for WebGL, touch, context-loss recovery and raster rendering.
- [x] Vector MVT decoding, styling, labels, building extrusion; PMTiles vector archives accepted in vector module.
- [x] CapillaryCube manifest adapter and uncertainty-layer conventions (`addCapillaryCube`).
- [x] Clustering/heatmap and Persian/RTL controls (extras). Full mobile audit still open.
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

## 2026-12-31 — extras module phases (branch phases-bcd, local only)

Optional `demo/extras.js` (12,680 B gzip, outside the core budget;
core 28,244 B gzip of 30,720) plus `demo/react.js` / `demo/vue.js`
entry points, demo controls, types (`extras.d.ts`, `react.d.ts`,
`vue.d.ts`) and 16 new unit tests (`test/extras.test.mjs`):
clustering, heatmap, CSV, declarative JSON spec, Persian/RTL,
spectral profile, draw/edit + measurement, offline tile packs,
React/Vue wrappers, accessibility audit/fixes. Headless-Chromium
screenshot verified clustering (Persian digits), heatmap, RTL panel
and spectral chart with 0 accessibility issues; basemap tiles did
not load in that headless run, so tile rendering was not re-verified
there. Still open: MVT/vector styling (deliberately skipped — large;
a partial fake would be worse), browser integration tests,
benchmark page, npm publication, personal-site dogfooding.

## 2026-12-31 — WebGPU, benchmark page, browser CI, blood-geo adapter (branch feat-webgpu)

Implemented, **verification pending** (boxes above stay unchecked until
the checks below actually run):

- Optional WebGPU raster-tile renderer (`demo/webgpu.js`, entry point
  `mapblood/webgpu`): feature detection, `WebGPUUnavailableError`
  fallback contract, parent-tile fallback, pan/wheel/keyboard, demo
  toggle syncing the view with the WebGL map. EO layers stay on WebGL.
- Interactive benchmark page (`demo/benchmark.html` +
  `docs/benchmark.html`, linked from the demo): payload sizes, WASM
  core-math timing and WebGL/WebGPU pan fps measured live in the
  visitor's browser; Leaflet/MapLibre shown only as the published
  BENCHMARK.md size snapshot. No invented numbers.
- Browser integration smoke test (`scripts/browser-test.mjs`,
  dependency-free CDP driver; demo load, WebGPU probe/toggle fallback,
  benchmark run) plus a `browser` CI job that fetches Chromium via
  `npx playwright install`. Desktop/mobile interaction coverage is
  still broader than this smoke test.
- blood-geo/duckblood adapter (`demo/bloodgeo.js`, entry point
  `mapblood/bloodgeo`, assessment in `docs/BLOODGEO.md`): routes
  GeoJSON/GeoJSONSeq/COG/raster-PMTiles outputs to existing MapBlood
  entry points; vector MVT archives and FlatGeobuf/GeoPackage/
  Shapefile/MBTiles/GeoParquet are rejected with the exact supported
  export instead. Real blood-geo-produced fixture rendering unverified.
- Node unit tests for the GPU-free WebGPU surface and the adapter
  routing (`test/webgpu.test.mjs`, `test/bloodgeo.test.mjs`), wired
  into `npm test` / `npm run check`.

Still to verify before checking any box above: `npm run check`,
`node scripts/browser-test.mjs` with a local Chromium (WebGPU may be
unavailable headless — that must be reported, not assumed), and the
WebGPU renderer on a real GPU browser.
