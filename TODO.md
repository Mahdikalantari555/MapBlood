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
- [ ] WebGL context-loss recovery
- [ ] Fullscreen and geolocation controls
- [ ] Benchmark page with reproducible comparison harness
- [ ] Publish npm package and CDN build

## v0.3 — Earth-observation differentiator
- [ ] Raster index layers (NDVI/CWC/CCC) with colour ramps and opacity
- [ ] Time slider over a multi-date cube
- [ ] Before/after swipe comparison
- [ ] Pixel inspector: value, date and coordinates
- [ ] Uncertainty layer
- [ ] URL map state and view export
- [ ] GeoJSON clustering and heatmap
- [ ] Capillary-ready page export
- [ ] Persian/RTL interface and live examples
- [ ] Dogfood personal-site map replacement

## v0.4 — deeper data
- [ ] Direct COG reading using HTTP range requests
- [ ] PMTiles
- [ ] STAC search from the map
- [ ] Zonal statistics integration
- [ ] Cloud-mask and band-combination controls
- [ ] Declarative JSON map specification
- [ ] WMS/WMTS and CSV layers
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
- Keep runtime dependencies at zero unless a decision is documented.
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
- [ ] Capillary cube protocol adapter and uncertainty-layer conventions.
- [ ] Full mobile/accessibility audit, clustering/heatmap and Persian/RTL controls.
- [ ] Personal-site integration and live deployment (requires a separate review of that repository; do not publish the site without approval).
