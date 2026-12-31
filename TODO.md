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
