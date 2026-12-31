# MapBlood benchmark — honest comparison vs Leaflet and MapLibre GL JS

Measured **2026-12-31** (snapshot `2026-12-31T10:41:45Z`). Reproduce with
`scripts/benchmark.py` in the MapBlood repo.

> **Snapshot warning.** MapBlood was under active development while this was
> measured (`demo/mapblood.js` grew during the measurement session). The
> MapBlood numbers below are a timestamped snapshot with SHA-256 hashes in
> `results.json`, **not** a publishable claim. Re-run the script on the
> frozen build before quoting any number publicly. Leaflet/MapLibre numbers
> are pinned to exact CDN versions and will not drift.

## TL;DR (gzip-9, core payload only)

| Library | Version | What was counted | Raw | **Gzip-9** | vs MapBlood |
|---|---|---|---:|---:|---:|
| **MapBlood** | v0.3.0-dev (local) | `mapblood.js` (unminified) + `core.wasm` | 83,423 B | **26,993 B** (26.4 KiB) | 1.0× |
| Leaflet | 1.9.4 | `leaflet.js` + `leaflet.css` | 162,358 B | **45,956 B** (44.9 KiB) | 1.7× |
| MapLibre GL JS | 6.23.1 | `maplibre-gl.mjs` + `maplibre-gl.css` | 1,112,133 B | **280,474 B** (273.9 KiB) | 10.4× |
| MapLibre GL JS | 6.23.1 | main + **worker** + CSS (full runtime payload) | 1,618,969 B | **424,668 B** (414.7 KiB) | 15.7× |

MapBlood's core is about **60% of Leaflet's** gzip size and about **1/10 of
MapLibre's main+CSS** (1/16 counting MapLibre's worker). That is the whole
size story — and it buys far less general-purpose mapping (see the feature
table). Size is not a like-for-like capability comparison.

## Method

- **Versions** are the npm `latest` dist-tags on 2026-12-31, checked against
  `https://registry.npmjs.org/leaflet` (`latest: 1.9.4`; 2.0 is still beta)
  and `https://registry.npmjs.org/maplibre-gl` (`latest: 6.23.1`;
  `latest-5: 5.24.2` for the previous major). The script re-checks dist-tags
  on every run and pins the versions it measures.
- **Files** are the official CDN builds from unpkg (the same files jsDelivr
  serves from the npm package), downloaded and measured locally. Gzip is
  Python `gzip.compress(..., compresslevel=9, mtime=0)` applied per file,
  then summed — the same convention as MapBlood's own `scripts/check-size.mjs`
  (Node `gzipSync` level 9). Real CDN transfer size will differ slightly
  (CDNs may use Brotli, and gzip levels vary); the comparison is consistent
  because every file went through the identical compressor.
- **MapLibre v6 note:** v6 dropped the UMD build (`dist/maplibre-gl.js` in
  ≤5). The CDN entry is now the ES module `dist/maplibre-gl.mjs` — the exact
  URL MapLibre's own examples import
  (`https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl.mjs`) — and it
  spawns a separate worker file, `dist/maplibre-gl-worker.mjs` (verified:
  the main module constructs `new Worker(new URL('./maplibre-gl-worker.mjs',
  import.meta.url))`). Both totals are reported so the worker is neither
  hidden nor double-counted: **main+CSS** is the like-for-like "JS+CSS"
  figure; **main+worker+CSS** is what a browser actually downloads to run it.
- **Excluded for everyone:** source maps, tiles/data, and (MapLibre) style
  JSON, glyphs and sprites; (Leaflet) the marker/layer PNG images in
  `dist/images/`; (MapBlood) the demo page's HTML/CSS — MapBlood ships no
  CSS file, host pages style their own controls/markers.
- **Excluded, and it matters:** optional adapter/plugin code. MapBlood's
  COG/PMTiles adapters lazily import the `geotiff` and `pmtiles` packages
  (declared in its `package.json`; bare specifiers resolved via import map
  or a bundler) — **that code is not in the 26,993 B**, so "COG support in
  27 KB" would be a false claim. Symmetrically, Leaflet/MapLibre plugin code
  (clustering, COG/PMTiles protocols, …) is not in their totals either.
  This is a core-vs-core comparison.
- **Minification asymmetry:** Leaflet's and MapLibre's dist files are
  minified production builds; MapBlood's `mapblood.js` is unminified
  source. If anything this understates MapBlood's size advantage — but no
  minified MapBlood build exists yet, so none is claimed.
- Free/keyless only: unpkg, the npm registry, and local files. No API keys.

## Per-file numbers

| File | Source | Raw | Gzip-9 |
|---|---|---:|---:|
| Leaflet JS | https://unpkg.com/leaflet@1.9.4/dist/leaflet.js | 147,552 B | 42,434 B |
| Leaflet CSS | https://unpkg.com/leaflet@1.9.4/dist/leaflet.css | 14,806 B | 3,522 B |
| MapLibre main | https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl.mjs | 1,040,808 B | 270,339 B |
| MapLibre worker | https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl-worker.mjs | 506,836 B | 144,194 B |
| MapLibre CSS | https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl.css | 71,325 B | 10,135 B |
| MapBlood JS | `../mapblood/demo/mapblood.js` (local, unminified) | 67,399 B | 17,866 B |
| MapBlood WASM | `../mapblood/demo/core.wasm` (local, Blood core) | 16,024 B | 9,127 B |

Context: MapBlood's own CI budget is 30 KiB gzip for JS+WASM
(`scripts/check-size.mjs`); this snapshot is inside it. The earlier
"12.8 KB" prototype figure in MapBlood's FEATURES.md predates the v0.2/v0.3
feature work and should not be quoted for the current build.

## Core-math timing (MapBlood only)

Existing test bench, run read-only: `node test/core.test.mjs` in
`../mapblood` (Node v24.22.1, this VM). Each of 200,000 iterations calls the
WASM core's `visible_tiles` (1600×900 viewport at zoom 12) plus one
`project` — i.e. the per-frame projection/tile-enumeration math.

| Run | 1 | 2 | 3 | 4 | 5 | Median |
|---|---:|---:|---:|---:|---:|---:|
| µs/frame | 0.58 | 0.59 | 0.57 | 0.57 | 0.66 | **0.58** |

What this proves: the Blood/WASM projection core is not a frame-time
bottleneck (0.58 µs against a 16,700 µs frame budget at 60 fps).
What it does **not** prove: anything about rendering speed, tile decode,
network, or how Leaflet/MapLibre perform — no equivalent micro-benchmark
was run for them, and their per-frame work (DOM/SVG layout; GPU vector
rendering in workers) is not the same operation. Do not turn this into a
"faster than X" claim. A fair rendering comparison needs a browser harness
with identical tiles/viewport/pan script, which does not exist yet.

## Feature-gap table (as of 2026-12-31)

✅ in core · ◐ partial / basic · 🔌 plugin or optional adapter (extra code,
not in the size totals above) · ❌ not available · 🛠 application code on top

| Capability | MapBlood v0.3-dev | Leaflet 1.9.4 | MapLibre GL JS 6.23.1 |
|---|---|---|---|
| Renderer | WebGL (v1) canvas + WASM math core | DOM / SVG / Canvas, no WebGL | WebGL, worker-based tile processing |
| Raster XYZ tiles | ✅ (+ parent-tile fallback, fade-in) | ✅ | ✅ |
| WMS / WMTS | ◐ tile-URL builders (WMS GetMap EPSG:3857, WMTS GetTile/template) | ✅ WMS core; WMTS via tile template/plugin | ◐ via raster source tile URL (WMS as XYZ template) |
| Vector tiles (MVT) | ❌ (roadmap; PMTiles adapter rejects vector archives) | 🔌 plugin (e.g. VectorGrid) | ✅ core |
| Labels / symbols | ❌ no label engine (HTML markers only) | ◐ tooltips/markers; labels usually baked into raster tiles or plugins | ✅ symbol layers, glyphs, collision/placement |
| Styling | ◐ fixed GeoJSON style; raster colour ramps; host CSS for markers/controls | ◐ per-layer JS style options/functions | ✅ full style spec: expressions, data-driven paint/layout |
| GeoJSON | ◐ points/lines/polygon outer rings, point hit-testing | ✅ full, styled, interactive | ✅ GeoJSON source + layers |
| Clustering / heatmap | ❌ | 🔌 markercluster / heat plugins | ✅ clustering core; heatmap layer core |
| Terrain / 3D / pitch / globe | ❌ | 🔌 plugins only | ✅ raster-DEM terrain, hillshade, pitch/bearing, globe |
| COG (direct, range requests) | 🔌 adapter via `geotiff`; bounded preview (≤2048 px), EPSG:4326/3857/WGS84-UTM, mask band | 🔌 plugins | 🔌 `maplibre-cog-protocol` (EPSG:3857 only) |
| PMTiles | 🔌 adapter via `pmtiles`; **raster archives only** | 🔌 plugin | 🔌 `pmtiles` protocol; vector + raster |
| STAC search / asset load | ✅ `searchSTAC`/`addSTACItem` (no auth/signed-URL refresh) | 🛠 app code | 🛠 app code / plugins |
| Time series / swipe compare | ✅ raster & COG date series, swipe compare, Capillary-cube manifest (in progress) | 🔌/🛠 plugins + app code | 🛠 app code (swap source/filter) |
| Pixel inspector / zonal stats | ✅ inspect value; ◐ zonal stats approximate over preview grid | 🔌/🛠 | 🛠 app code |
| Uncertainty layer | ✅ COG uncertainty band w/ ramp; series uncertainty (in progress) | 🛠 app code | 🛠 data-driven styling, app code |
| Controls / markers / popups | ◐ zoom/reset, scale, attribution, HTML markers; fullscreen/geolocate in demo | ✅ mature control/marker/popup system | ✅ mature controls/markers/popups |
| Runtime dependencies | Core: none. Adapters: `geotiff`, `pmtiles` (lazy) | None | Bundled into dist (npm install pulls ~18 deps, already inside the measured files) |
| Maturity | Prototype; no browser integration tests yet; API still moving | Very mature, huge plugin ecosystem | Very mature, large ecosystem, native counterparts |

Sources for the Leaflet/MapLibre columns: Leaflet 1.9.4 API reference
(https://leafletjs.com/reference-1.9.4.html), Leaflet plugins database
(https://leafletjs.com/plugins.html), MapLibre GL JS docs/examples incl.
clustering (https://maplibre.org/maplibre-gl-js/docs/examples/create-and-style-clusters/)
and plugins page (https://maplibre.org/maplibre-gl-js/docs/plugins/, which
lists `maplibre-cog-protocol` and PMTiles-for-MapLibre as plugins), and the
`maplibre-cog-protocol` README (EPSG:3857-only COG;
https://github.com/geomatico/maplibre-cog-protocol/blob/HEAD/README.md).
MapBlood column: its `README.md`, `docs/API.md`, `FEATURES.md` and
`demo/mapblood.js` as read on 2026-12-31 — several rows (WMS/WMTS builders,
Capillary-cube manifest, series uncertainty) landed the same day and are
marked in-progress where the code/docs say so.

## Honest conclusions

1. **Size:** MapBlood's core is genuinely small — ~27 KB gzip snapshot,
   ~2× smaller than Leaflet JS+CSS and ~12× smaller than MapLibre main+CSS
   (~18× with MapLibre's worker). The advantage survives honest counting,
   provided the optional `geotiff`/`pmtiles` adapter code is disclosed as
   extra whenever COG/PMTiles features are claimed.
2. **Capability:** MapLibre is in a different league for general-purpose
   maps (vector tiles, labels, style spec, terrain, clustering). Leaflet
   is far more mature and extensible than MapBlood for conventional maps.
   MapBlood does not compete there and shouldn't claim to.
3. **Where MapBlood actually differs:** EO rasters as first-class citizens —
   index/uncertainty layers, date series, swipe compare, pixel inspection,
   STAC search — in the core API rather than as plugins/app glue, at a
   fraction of MapLibre's payload. That, plus the Blood/WASM core, is the
   defensible pitch.
4. **Unproven:** rendering performance vs either library, browser/mobile
   behaviour, COG range behaviour across real servers, and the final
   bundle size once v0.3 freezes. The 0.58 µs/frame core-math number is
   real but narrow.

## Reproduce

```sh
cd mapblood-benchmark
python3 measure.py --runs 5 --json results.json
# newer competitor versions:
python3 measure.py --leaflet-version X.Y.Z --maplibre-version X.Y.Z
```

The script downloads only from unpkg/npm registry (free, keyless), reads
`../mapblood/demo/` without writing to it, and runs MapBlood's existing
`node test/core.test.mjs` for the timing.
