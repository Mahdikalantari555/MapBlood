# MapBlood — Feature Specification

The complete feature set MapBlood aims for, why each feature earns its
place, what it costs to build, and which release it belongs to.

**Positioning.** MapBlood does not win by being a better street map —
MapLibre is a decade ahead there. It wins as *the lightest web map built
from the start for satellite imagery, raster data and time series*, with
a Blood core compiled to WebAssembly and Capillary preparing the data it
displays. Every feature below is judged against that sentence.

**Legend**

- ⭐ **Differentiator** — a reason to choose MapBlood over Leaflet/MapLibre.
- ○ **Parity** — expected by every map user; necessary, but nobody switches for it.
- **Effort** — S: hours to a day · M: a few days · L: a week or more.
- **Status** — ✅ shipped · 🔨 planned · 💭 later / exploratory.

**Current state (v0.3 EO adapters, 2026-12-31):** raster basemap tiles,
smooth pan/zoom, touch pinch/double-tap, parent-tile fallback, tile fade-in,
bounded ready-texture cache, GeoJSON overlays, HTML markers, controls,
TypeScript declarations, npm metadata and CI size checks. The Blood core
remains responsible for Web-Mercator projection and visible-tile math.
The JS host also exposes pre-rendered raster overlays, direct COG band
previews via HTTP range requests (EPSG:4326, EPSG:3857 and WGS84 UTM),
date-indexed COG series, swipe comparison, pixel inspection, approximate
zonal statistics, raster PMTiles, STAC search/asset loading, WMS
1.3.0/1.1.1 and WMTS basemaps, three-band RGB composites with per-band
stretches, and a CapillaryCube manifest adapter (variable, date-indexed
frames, SCL mask, uncertainty layer). The demo resolves the optional
`geotiff`/`pmtiles` adapter dependencies through a pinned CDN import
map; the core renderer stays dependency-free. The first optional 3D
foundation is now implemented on a separate canvas: a stylised globe,
pointer rotation, wheel zoom, regular-grid elevation surfaces, globe/planar mode switching, and
EPSG:4326 COG DEM preview loading (max 256×256, NoData cells masked, CPU hillshade).
Four distance-selected terrain mesh LODs are generated for every DEM; projected
DEM reprojection, tiled streaming, and 2D/3D camera synchronisation remain planned; equirectangular globe imagery textures and hillshade are
implemented in the current 3D foundation. A vector MVT renderer
remains outstanding. The CI-enforced gzip budget is **30 KB**; the
measured JS + WASM payload is **27,479 bytes gzip**
measured JS + WASM payload is **28,244 bytes gzip** (extras module
12,680 bytes gzip, optional and outside the core budget)
(`npm run check:size`, 2026-12-31). Headless-browser smoke verification
of the demo/Pages build is recorded in TODO.md; full browser
interaction coverage remains outstanding.

---

## 1. Earth-observation differentiators ⭐

The heart of the project. Neither Leaflet nor MapLibre does these natively;
every EO project currently hand-rolls them.

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| Raster index layer with colour ramp (NDVI/CWC/CCC, adjustable opacity) | The single most-wanted EO map layer, missing from both incumbents | ⭐ | M | v0.3 | ✅ |
| Time slider over a multi-date Capillary cube | Drag the date, watch the field change; the demo that introduces the project by itself | ⭐ | M | v0.3 | ✅ (`addCapillaryCube` manifest adapter + demo slider) |
| Before/after swipe comparison | Most legible way to show land-cover change and crop stress | ⭐ | S | v0.3 | ✅ |
| Pixel inspector (real index value + date + coordinates on click) | Shows data, not just colours; researchers trust what they can read | ⭐ | S–M | v0.3 | ✅ (COG handle API; click UI pending) |
| Uncertainty layer beside the value layer | Calibrated uncertainty as a map product; no map library has it | ⭐ | S (data from Capillary) | v0.3–v0.4 | ✅ (uncertainty COG in CapillaryCube manifests + standalone layer) |
| Cloud-mask toggle; band-combination presets (false colour, SWIR, …) | The shared language of remote-sensing users | ⭐ | M | v0.4 | ✅ mask toggle + `addCOGRGB` three-band composite with per-band ranges; named presets pending |
| Spectral profile of the clicked pixel (small band-reflectance chart) | Delights researchers; irrelevant to general users | ⭐ | M | later | ✅ extras (`profileBands` + SVG chart) |
| STAC search from inside the map (draw a box, find scenes) | Direct bridge from Capillary discovery to MapBlood display | ⭐ | M | v0.4 | 🔨 (bbox/date search + COG asset load implemented; draw-box UI pending) |

## 2. Speed and lightness

The measured size advantage only matters if it survives every release.

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| Hard size budget enforced in CI (stay under ~30 KB gzip) | "12.8 KB" is a claim; a CI gate makes it a guarantee | ⭐ | S | v0.2 | 🔨 |
| Public, honest benchmark page vs Leaflet/MapLibre (including where they win) | Credibility with the Blood and GIS communities | ⭐ | S | v0.2 | 🔨 `docs/benchmark.html` measures live in-browser; Leaflet/MapLibre only as published size snapshot |
| Parent-tile fallback + tile fade-in while loading | No blank or popping map during zoom | ○ | S | v0.2 | 🔨 |
| Predictive tile prefetch in the direction of movement | The "instant" feeling | ○ | M | v0.3 | 🔨 |
| Offline / PWA tile cache | Real differentiator for field work and poor connectivity; large scope | ⭐ | L | later | ✅ extras (bounded Cache Storage packs; no service worker) |
| Optional WebGPU renderer | Good headline, little real benefit for us today; do not rush | ○ | L | later | 🔨 optional module `demo/webgpu.js` + demo toggle with WebGL fallback; real-GPU verification pending |

## 3. Developer experience

The reason anyone actually installs it.

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| npm package + CDN, running in three lines | Without this it never enters anyone's shortlist | ○ | S | v0.2 | 🔨 |
| Leaflet-familiar API (`addLayer`, events, popups) | Migration cost near zero for the largest existing user base | ○ | S–M | v0.2–v0.3 | 🔨 |
| TypeScript types; docs with live editable examples | Today's baseline; absence means elimination | ○ | M | v0.3 | 🔨 |
| Declarative JSON map specification | Describe a map as data, not code — exactly what agents and LLMs generate well | ⭐ | M | v0.4 | ✅ extras (`applyMapSpec`, schema in docs/API.md) |
| Tiny official plugins (controls, measure, draw) instead of a fat core | Keeps the core light while covering the long tail | ○ | M | incremental | 🔨 |
| React / Vue wrappers | Large audience, separate maintenance; only after the API stabilises | ○ | M | later | ✅ separate entry points, no hard dependency |

## 4. Data and layers

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| Direct COG reading via HTTP range requests (no tile server) | Cloud raster straight onto the map; changes the game for EO data. Hardest and most valuable technical piece | ⭐ | L | v0.3–v0.4 | 🔨 |
| PMTiles (whole map in one file, no server) | Matches Blood's single-file philosophy | ⭐ | M | v0.4 | 🔨 (raster archive adapter implemented; vector MVT pending) |
| Vector tiles (MVT) + minimal style spec + labels | Biggest cost in the project and MapLibre's home ground; rushing it abandons the differentiator, skipping it forever caps the claim | ○ | L | v0.4+ | 🔨 |
| GeoJSON point clustering and heatmap | Baseline expectation of every Leaflet user | ○ | M | v0.3 | ✅ extras (grid clustering, Gaussian heatmap) |
| WMS/WMTS layers; CSV points on the map | Matters for institutional and research data, especially Iranian agencies | ○ | S–M | v0.3–v0.4 | ✅ WMS/WMTS basemaps; CSV points in extras (fa/en headers) |
| Draw/edit shapes; distance and area measurement | Standard fieldwork tooling | ○ | M | later | ✅ extras (vertex edit, fa/en measurement) |
| Zonal statistics over a drawn polygon via Capillary | Draw on a field, get its NDVI time series — no longer a map, a decision tool | ⭐ | M–L | v0.4 | 🔨 |

## 5. Interaction and mobile

Mostly entry tickets, not differentiators — but missing ones are fatal.

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| Touch pinch zoom + double-tap zoom | Without it the map is effectively broken on phones; most urgent single item | ○ | S | v0.2 | 🔨 |
| Standard controls (scale, attribution, fullscreen, geolocate); HTML markers | Expected furniture | ○ | S | v0.2 | 🔨 |
| Map state in the URL (centre, zoom, layer, date) | Share "this field on this date" as one link; ⭐ in combination with the time slider | ⭐ | S | v0.3 | 🔨 |
| Persian / RTL interface and correct Persian labels | MapLibre still struggles here; real advantage for Iranian users | ⭐ | S–M | v0.3 | ✅ locale/dir option + extras `applyLocale` |
| Keyboard and screen-reader accessibility | Project credibility; cheap if done incrementally | ○ | S | incremental | ✅ keyboard nav, ARIA labels, `auditAccessibility`; full mobile audit open |
| Export current view as image/report (with scale and date) | Directly useful for reports and presentations | ○ | S | v0.3 | 🔨 |

## 6. Blood and Capillary ecosystem ⭐

The moat: nobody else can offer this pair.

| Feature | Why it attracts | Type | Effort | Release | Status |
|---|---|---|---|---|---|
| One Capillary command that emits a ready MapBlood page | Data prepared and displayed with zero user glue code | ⭐ | M | v0.3 | 🔨 |
| One Blood core, native and web | Same projection/index math in the CLI and the browser; "one core, everywhere" is the Blood-community story. Half exists already | ⭐ | M | v0.3–v0.4 | 🔨 |
| Publish on bloodpkgs + awesome-blood; live Khuzestan demo | Visibility, not a feature — but everything else is wasted without it | ⭐ | S | after v0.2 | 🔨 |
| blood-geo / duckblood adapter | Collaborate rather than duplicate, same as Capillary's path | ⭐ | M | v0.4 | 🔨 routing adapter `demo/bloodgeo.js` (GeoJSON/GeoJSONSeq/COG/raster PMTiles); vector MVT blocked on MVT decoder, see docs/BLOODGEO.md |
| Gallery of real examples (sugarcane fields, land-cover change, water stress) | People decide from examples, not feature lists | ⭐ | S–M | every release | 🔨 |
| Personal-site showcase (replace MapLibre on the author's own site) | The map you are looking at *is* the demo; no better advertisement for a map library | ⭐ | S | v0.2–v0.3 | 🔨 |

---

## Honest summary

**Five real differentiators:** (1) index layer + time slider,
(2) direct COG with no tile server, (3) guaranteed lightness with a
published number, (4) agent-friendly declarative JSON spec, and
(5) the Capillary ↔ MapBlood pair.

**Entry tickets** (do early, expect no applause): pinch zoom, npm/CDN,
standard controls, parent-tile fallback.

**Traps if started too early:** vector tiles + labels, terrain/3D,
WebGPU. Each is a large surface where MapLibre is strongest and
MapBlood's EO story gains nothing.

## Use case: dogfooding on the author's personal site

Requirement recorded 2026-12-31. The author's personal site
(https://mahdikalantari555.github.io) has an interactive map section
currently built on MapLibre GL: OpenFreeMap tiles, Mapterhorn 3D
terrain, Esri satellite switch, Terrain/Satellite/Reset buttons, overlay
chip and legend. MapBlood must be able to replace MapLibre in that
section, as its own live showcase — "this map is built with MapBlood" —
so a visitor uses the project instead of only reading about it.

Minimum capabilities for the replacement, with current status:

| # | Requirement | Status |
|---|---|---|
| 1 | Raster tiles (basemap + Esri satellite imagery) with layer switch | ✅ v0.1 (satellite/streets switch; Esri is a tile-source config) |
| 2 | Smooth pan/zoom with inertia | ✅ v0.1 |
| 3 | GeoJSON layer with markers/popups | ✅ popups in v0.1; HTML markers in v0.2 |
| 4 | Reset-camera button and zoom controls | 🔨 v0.2 (standard controls) |
| 5 | Full theming to match the site's dark glass/mint design language | 🔨 v0.2 (controls/markers must be styleable, no baked-in look) |
| 6 | Dependency-free core, light (28,244 B gzip JS+WASM measured 2026-12-31; COG/PMTiles adapters optional) | ✅ measured; guarded by the size-budget CI |
| 7 | All external APIs free and keyless, working on any network | ✅ by tile-source choice; keep it a hard rule for the demo |
| 8 | Clean fallback when tiles are unavailable | 🔨 v0.2 (parent-tile fallback + fade-in; no broken/blank panel) |

Known gap, stated honestly: the site's 3D terrain (Mapterhorn) has no
MapBlood equivalent until the later terrain work. The replacement either
drops the Terrain button at first or waits; that is a product decision,
not a blocker for the rest.

Expected benefits: faster page load (especially on weak connections), a
live demo of the project inside the resume itself, and — as a later
phase on the site — the raster-first capabilities MapLibre is weak at:
live band combinations, NDVI layer, time-series slider.

Acceptance: the site map section runs on MapBlood with no MapLibre
loaded, visually indistinguishable in quality from the current section,
and the page's total map payload drops from ~269 KB to the MapBlood
budget. Nothing is published to the site until the author approves the
swap.

## Release sequence

- **v0.1 (now, local prototype):** raster tiles, pan/zoom/inertia,
  GeoJSON overlay, popups, satellite/streets switch. 12.8 KB gzip.
- **v0.2 — entry tickets:** implemented core touch navigation, tile fade-in
  and parent fallback, HTML markers, zoom/reset controls, scale/attribution,
  API types, package metadata and size-budget CI. Browser integration tests,
  fullscreen/geolocation, benchmark page and actual npm publication remain.
- **v0.3 — EO differentiator:** pre-rendered overlays, direct COG preview/range loading, raster PMTiles,
  STAC search, COG time series, swipe comparison, pixel inspection,
  approximate zonal stats, URL state and canvas export are implemented.
  Remaining: tiled multiresolution COG streaming, MVT/vector styling,
  clustering/heatmap, RTL and full browser integration coverage.
  (CapillaryCube manifest adapter, WMS/WMTS and RGB composites landed
  in the same v0.3 line; see decision log.)
- **v0.4 — deeper data:** direct COG windows, declarative JSON spec,
  blood-geo adapter, first MVT + labels if the EO core is solid.
  (PMTiles, STAC-in-map, zonal statistics and WMS/WMTS landed in v0.3.)
- **Later:** WebGPU renderer, terrain/3D, offline tile packs, spectral
  profiles, draw/edit, framework wrappers.

## Non-goals

- Beating MapLibre at street-map styling, labels or 3D.
- A plugin ecosystem before the core API is stable.
- Any feature that breaks the size budget or adds a core runtime
  dependency without an explicit decision recorded here. (Recorded
  decision: COG/PMTiles adapters lazily load optional `geotiff` /
  `pmtiles` packages; the core renderer imports neither.)

## Decision log

- 2026-12-31 — Project started as a separate project from Capillary;
  v0.1 prototype built and committed locally (839c3ae), nothing
  published or pushed.
- 2026-12-31 — Full feature set above adopted as the target scope
  ("all of them"); sequencing stays v0.2 entry tickets → v0.3 EO
  differentiator → v0.4 deeper data.
- 2026-12-31 — Personal-site dogfooding requirement added (replace
  MapLibre in the site's map section as a live showcase); see the use
  case section above. Terrain parity explicitly deferred.
- 2026-12-31 — v0.2 foundations and initial EO raster primitives committed
  to main; CI passes syntax, Blood core regression tests and compressed-size
  budget. Browser-level verification and full v0.3/v0.4 scope remain open.
- 2026-12-31 — v0.3 COG/PMTiles/STAC adapters, temporal COG series, COG
  comparison, approximate zonal statistics, URL state, export and demo
  controls added. Browser integration, Capillary adapter and vector MVT
  support remain unverified or incomplete.
- 2026-12-31 — Plain-browser adapter loading fixed with a pinned CDN
  import map (`geotiff@2.1.3`, `pmtiles@4.3.0`) and a clear
  missing-dependency error; WMS 1.3.0/1.1.1 + WMTS basemaps,
  `addCOGRGB` three-band composites and the `addCapillaryCube` manifest
  adapter implemented with demo controls and unit tests. GitHub Pages
  site generated into `docs/` (`scripts/build-docs.mjs`, CNAME
  mapblood.bloodpkgs.org). Measured core payload 27,286 bytes gzip.

- 2026-12-31 — Extras phases on branch `phases-bcd` (local, unpushed):
  clustering, heatmap, CSV, declarative JSON spec, Persian/RTL,
  spectral profile, draw/edit + measurement, offline tile packs,
  React/Vue wrappers and accessibility fixes shipped as optional
  modules so the core stays under the 30 KB gzip budget
  (28,244 bytes). COG range/CORS verified against real Sentinel-2 L2A
  and Mapzen terrain COGs (docs/API.md). MVT/vector styling
  deliberately skipped: too large to verify honestly in this pass.
