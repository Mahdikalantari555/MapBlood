# Changelog

## 0.4.0 — 2026-12-31

- Blood core migration: batch projection/screen transform, cluster
  keys and heat splat in Blood/Wasm; JS LUT optimizations where WASM
  did not beat V8. Measured speedups 1.7×–35× on hot paths
  (docs/BENCHMARK.md). Core bundle 30,685 B gzip (budget 30,720).
- Vector tiles: own MVT decoder, minimal style spec, labels, PMTiles
  vector archives, 3D building extrusion (`mapblood/vector`),
  verified against real OpenFreeMap tiles.
- WebGPU optional renderer with WebGL fallback (`mapblood/webgpu`),
  interactive benchmark page, headless browser tests in CI.
- blood-geo/duckblood routing adapter (`mapblood/bloodgeo`).
- Globe + planar terrain LOD, CapillaryTerrain producer/consumer,
  clustering/heatmap, CSV, JSON spec, Persian RTL, spectral profile,
  draw/measure, offline packs, React/Vue wrappers, accessibility.

## 0.3.0 — 2026-12-31

- EO adapters: COG, RGB composites, CapillaryCube, uncertainty,
  temporal series, PMTiles raster, STAC, WMS/WMTS.
