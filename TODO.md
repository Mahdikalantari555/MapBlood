# MapBlood — Implementation TODO

Working checklist derived from [FEATURES.md](FEATURES.md). Order inside a
release is the intended build order. A box is checked only when the item
is implemented, tested, and visible in the demo.

## v0.1 — prototype (done, local)

- [x] Blood core: Web-Mercator projection + inverse projection
- [x] Blood core: visible-tile enumeration with antimeridian wrap
- [x] Compile core to WebAssembly (`wasm32-unknown-unknown`, cdylib)
- [x] JS host: canvas + WebGL tile renderer, tile cache
- [x] Pan/zoom with inertia
- [x] GeoJSON points/lines/polygons overlay
- [x] Click popups
- [x] Satellite/streets layer switch
- [x] Core tests in Node (known tile, round-trip, wrap, benchmark)
- [x] Measured size: 12.8 KB gzip, zero dependencies

## v0.2 — entry tickets

Goal: usable on a phone, installable, and honest about its size.

- [ ] Touch pinch zoom + double-tap zoom
- [ ] Tile fade-in on load
- [ ] Parent-tile fallback while child tiles load (no blank map)
- [ ] Clean fallback state when tile servers are unreachable
- [ ] HTML markers
- [ ] Standard controls: zoom buttons, reset camera, scale, attribution,
      fullscreen, geolocate
- [ ] Fully themeable controls/markers (CSS variables, no baked-in look)
      — required for the personal-site dogfooding use case
- [ ] Package as npm module + CDN build; three-line quick start
- [ ] Leaflet-familiar API surface (`addLayer`, events, popups)
- [ ] Size-budget check in CI (fail above ~30 KB gzip)
- [ ] Public benchmark page vs Leaflet/MapLibre, including where they win
- [ ] Publish: bloodpkgs listing, awesome-blood entry, live demo page

## v0.3 — Earth-observation differentiator

Goal: the release that makes MapBlood the obvious choice for EO data.

- [ ] Raster index layer from Capillary (NDVI/CWC/CCC) with colour ramp
      and adjustable opacity
- [ ] Time slider over a multi-date Capillary cube
- [ ] Before/after swipe comparison
- [ ] Pixel inspector: real value + date + coordinates on click
- [ ] Uncertainty layer beside the value layer
- [ ] Map state in the URL (centre, zoom, layer, date)
- [ ] Export current view as image/report (scale + date included)
- [ ] GeoJSON point clustering and heatmap
- [ ] One Capillary command that emits a ready MapBlood page
- [ ] TypeScript types
- [ ] Docs with live editable examples; gallery of real examples
      (sugarcane fields, land-cover change, water stress)
- [ ] Persian/RTL interface and correct Persian labels
- [ ] Predictive tile prefetch in the direction of movement
- [ ] Dogfood: replace MapLibre in the author's personal-site map
      section (see FEATURES.md use case; terrain button decision first)

## v0.4 — deeper data

- [ ] Direct COG reading via HTTP range requests (windowed, no tile server)
- [ ] PMTiles support (whole map in one file)
- [ ] STAC search from inside the map (draw box → find scenes)
- [ ] Zonal statistics over a drawn polygon via Capillary
- [ ] Cloud-mask toggle; band-combination presets (false colour, SWIR)
- [ ] Declarative JSON map specification (agent-friendly)
- [ ] WMS/WMTS layers; CSV points
- [ ] blood-geo / duckblood adapter
- [ ] First vector tiles (MVT) + minimal style spec + labels — only if
      the EO core above is solid

## Later / exploratory

- [ ] WebGPU renderer (optional)
- [ ] Terrain / 3D (also unblocks full personal-site parity)
- [ ] Offline tile packs / PWA cache
- [ ] Spectral profile chart for the clicked pixel
- [ ] Draw/edit shapes; distance and area measurement
- [ ] React / Vue wrappers (after API stabilises)
- [ ] Keyboard and screen-reader accessibility pass (incremental)

## Standing rules

- [ ] Every release: size measured and published; budget breach needs an
      explicit decision recorded in FEATURES.md
- [ ] Zero runtime dependencies unless explicitly decided otherwise
- [ ] Demo data: free, keyless APIs only; never private farm data
- [ ] Honest claims only: benchmark numbers reproducible from the repo
