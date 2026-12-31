# MapBlood

A light, fast web map built for Earth observation — not just streets.

**Status: v0.1 prototype.** Raster tiles, smooth pan/zoom with inertia,
GeoJSON points/lines/polygons and click popups work today. Vector tiles,
styling, labels and terrain do not exist yet. This is not a MapLibre
replacement yet; it is the measured first step toward one.

![MapBlood demo over Khuzestan sugarcane fields](demo/screenshot.png)

## Why

Leaflet is light but renders with DOM/SVG and slows down under heavy data.
MapLibre is fast WebGL but large and street-map first. The gap between
them — a small, fast engine designed for satellite imagery, raster data
and time series — is where MapBlood sits.

MapBlood is the display half of a pair: [Capillary](https://capillary.bloodpkgs.org)
prepares geospatial data (STAC search, multi-date cubes, indices, cloud
masks); MapBlood shows it. Capillary stays infrastructure; MapBlood is
the product people embed in a page.

## Measured, not claimed

| | MapBlood v0.1 | Leaflet 1.9 | MapLibre GL JS 6 |
|---|---|---|---|
| Library size (gzip) | **12.8 KB** (3.6 KB JS + 9.1 KB Wasm) | ~42 KB | ~270 KB |
| Dependencies | 0 | 0 | 0 |
| Rendering | WebGL | DOM/SVG | WebGL |
| Core map math | Blood → WebAssembly | JS | JS |

Core math benchmark (Node, this machine): visible-tile enumeration +
projection = **0.60 µs per frame**. Rendering is one textured quad per
tile; the frame budget is spent on tile loading, not math.

Honest limits of the comparison: Leaflet and MapLibre do far more today
(vector tiles, styling, labels, controls, plugins, a decade of edge
cases). The size gap is real; the feature gap is also real.

## Architecture

```
pkg/core/core.blood   Blood core: Web-Mercator projection, inverse
                      projection, visible-tile enumeration.
                      Compiled to WebAssembly (wasm32-unknown-unknown,
                      --emit cdylib). No imports, no syscalls.
demo/mapblood.js      JS host: canvas, tile cache, WebGL renderer,
                      pan/zoom/inertia, GeoJSON overlay, popups.
demo/index.html       Demo page (satellite + streets, Khuzestan).
test/core.test.mjs    Node tests for the core: known tile, round-trip,
                      antimeridian wrap, benchmark.
```

The split is deliberate. Blood owns the math that must be identical
everywhere and can later run natively beside Capillary; JS owns the
browser. The boundary is one shared Float64 buffer — no string
marshalling, no per-frame allocation in the core.

Blood-to-Wasm facts this relies on, verified locally with Blood 0.0.23
and `wasm-ld`: `--target wasm32-unknown-unknown --emit cdylib` produces
a module with `@export`ed functions callable from JS; `blood_alloc`
provides the shared buffer. Blood is pre-alpha and will change; the
core is small enough to port if it does.

## Run the demo

```sh
cd demo && python3 -m http.server 8000
# open http://localhost:8000
```

Rebuild the core:

```sh
blood build core --target wasm32-unknown-unknown --release --opt 2 \
  --emit cdylib -o demo/core.wasm
node test/core.test.mjs
```

## Roadmap

- **v0.1 (now):** raster tiles, pan/zoom/inertia, GeoJSON overlay,
  popups, satellite/streets switch. Under 100 KB total — measured 26.8 KB.
- **v0.2:** tile fade-in and parent-tile fallback while loading, touch
  pinch zoom, markers with HTML, scale/attribution controls, npm package.
- **v0.3:** raster data layers from Capillary — COG windows, index
  rasters (NDVI/CWC) with colour ramps and opacity, time slider over a
  multi-date cube. This is the Earth-observation differentiator.
- **v0.4:** vector tiles (MVT) with a minimal style spec, labels.
- **Later:** WebGPU renderer, terrain, 3D, offline tile packs.

## Licence

MIT.
