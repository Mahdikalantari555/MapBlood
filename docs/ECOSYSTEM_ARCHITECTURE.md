# Capillary ↔ MapBlood Ecosystem Architecture

**Status:** Proposed architecture baseline  
**Date:** 2026-12-31  
**Scope:** MapBlood and Capillary integration; no runtime behaviour is claimed by this document.

## 1. Product boundary

The projects are complementary products with deliberately separate responsibilities.

- **Capillary is the geospatial data and computation engine.** It owns typed geospatial data, raster/vector I/O, CRS semantics, validity, provenance, Earth-observation semantics, spatial analysis, temporal reductions, terrain kernels, and data preparation.
- **MapBlood is the visualization and interaction engine.** It owns 2D/3D rendering, map and scene cameras, visual styling, layer composition, interaction, inspection UI, animation, and export of rendered scenes.
- **Applications and Studio compose both.** They orchestrate workflows and present controls; they must not duplicate core algorithms from either library.

Capillary's specification explicitly excludes cartographic rendering and styling. MapBlood's current role is browser rendering and interaction. Preserve this separation as both projects grow.

## 2. System context

```text
Data sources / STAC / local files / remote COG
                  |
                  v
        +---------------------+
        |      Capillary      |
        |---------------------|
        | Raster / Vector     |
        | Grid / Cube / CRS   |
        | Validity / Metadata |
        | EO / Spectral       |
        | Spatial / Temporal  |
        | Terrain / Analysis  |
        | I/O / Execution     |
        +----------+----------+
                   |
          versioned data contract
          COG / tiles / manifests
          metadata / validity /
          provenance / statistics
                   |
                   v
        +---------------------+
        |      MapBlood       |
        |---------------------|
        | 2D renderer         |
        | 3D scene renderer   |
        | Globe / Terrain     |
        | Raster / Vector     |
        | Point clouds        |
        | Timeline / Compare  |
        | Inspector / Shader  |
        +----------+----------+
                   |
                   v
        +---------------------+
        | Apps / MapBlood     |
        | Studio / Dashboards |
        +---------------------+
```

## 3. Non-negotiable design principles

1. **No circular dependency.** Capillary must not depend on MapBlood. MapBlood may consume Capillary-produced assets and contracts.
2. **Portable interchange first.** The primary integration contract must be serializable and usable outside the browser. Runtime-specific direct bindings are optional accelerators.
3. **Keep MapBlood Core small.** Preserve the current 30 KB gzip JS+WASM budget for the dependency-free 2D core. 3D, point-cloud, volume, advanced vector, and scientific visualization capabilities are optional, lazily loaded modules.
4. **Correctness before visual approximation.** Rendering may resample for display, but inspection and analysis must identify source resolution, resampling, validity, units, CRS, and approximation status.
5. **Validity and provenance survive visualization.** Nodata, masked, out-of-domain and valid values must remain distinguishable. Do not render invalid pixels as zero-valued observations.
6. **Explicit coordinate semantics.** CRS, axis order, units, vertical datum, coordinate epoch (when applicable), pixel alignment and bounds must never be silently guessed.
7. **Progressive capability.** A 2D map remains usable if optional 3D/WebGPU/format adapters fail to load.
8. **Upstream fixes stay upstream.** Shared algorithms belong in Capillary or the relevant Blood ecosystem package, not as quiet copies inside MapBlood.

## 4. Responsibility matrix

| Capability | Capillary | MapBlood |
|---|---|---|
| GeoTIFF/COG decoding, windowing and metadata | Owns | Optional adapter / consumes |
| Raster grids, arrays, named dimensions and validity | Owns | Maps to visual textures |
| CRS transforms and coordinate operations | Owns | Uses explicit transforms / view projection |
| GeoJSON, vector formats and geometry operations | Owns | Renders and styles |
| MVT/PMTiles data production and decoding primitives | Owns or composes upstream | Tile source and renderer integration |
| STAC search, scene metadata and asset selection | Owns data semantics / search clients | Search UI and visual selection |
| Sentinel-1/2, Landsat and spectral semantics | Owns | Band composition and visual controls |
| Spectral indices and calibration | Owns | Color ramps and legends |
| Zonal statistics, sampling and raster-vector operations | Owns | User selection and result presentation |
| Terrain derivatives, hydrology and viewshed computation | Owns | 2D/3D terrain display |
| 3D Globe, camera, scene graph and GPU rendering | — | Owns |
| Terrain mesh/LOD rendering | Supplies DEM/mesh-ready data | Owns rendering, LOD and camera |
| Raster extrusion and volume rendering | Supplies values/grids | Owns visual encoding and GPU draw |
| Point-cloud parsing/filters/tiling | Owns or composes format packages | Owns interactive rendering |
| Timeline, animation and scene composition | Supplies time-indexed data | Owns |
| Spectral profile / pixel inspector UI | Supplies band values and metadata | Owns UI and chart |
| Shader playground | — | Owns |
| Export of analysis data | Owns | — |
| Export of rendered map/scene | — | Owns |

## 5. Interoperability contract

### 5.1 Contract layers

Use three layers rather than one oversized manifest:

- **Dataset descriptor:** identity, version, variable/band semantics, units, CRS, spatial extent, temporal extent, vertical reference, provenance and source metadata.
- **Asset references:** COG/GeoTIFF, vector files, MVT/PMTiles, point-cloud tiles, DEM/mesh and thumbnails. Each asset declares media type, roles, byte-range requirements, CRS/transform or tile scheme, and optional integrity metadata.
- **Presentation hints:** suggested color map, display range, opacity, RGB band combination, default date and legend. These are hints, never replacements for data semantics.

### 5.2 Compatibility with CapillaryCube

MapBlood already has an `addCapillaryCube` adapter for a manifest containing a variable, date-indexed COG frames, optional SCL mask and uncertainty assets. Treat this as the first integration path, not the final universal contract.

The next contract revision should add, without breaking existing manifests:

- A schema identifier and semantic version.
- Explicit CRS and georeferencing per asset (or a declared shared grid).
- Units and value semantics (scale/offset, physical range, categorical classes).
- Validity/nodata/mask definitions with reason codes where available.
- Per-frame acquisition time and optional sensor/processing metadata.
- Provenance and processing history references.
- Asset media type, roles, band identity and optional checksums.
- Optional statistics and display hints, clearly distinguished from authoritative data.

MapBlood must continue accepting current manifests while a versioned contract is introduced. Unknown optional fields must be safely ignored; unsupported required features must fail with actionable typed errors.

### 5.3 Contract validation

Maintain shared JSON Schema fixtures in the Capillary repository (the producer/source of truth) and consume pinned fixtures in MapBlood tests. Include valid examples and negative cases: missing CRS, malformed dates, duplicate/out-of-order frames, incompatible grids, invalid ranges, unknown required schema version, absent assets, and invalid mask references.

Do not copy Capillary implementation code into MapBlood. A small generated or vendored schema artifact is acceptable if its source version and update process are documented.

## 6. MapBlood renderer architecture

Keep the existing 2D renderer stable and introduce optional renderer modules behind explicit interfaces.

- `Renderer2D`: existing WebGL map renderer; remains the default and size-budgeted core.
- `Renderer3D`: optional scene renderer with globe/planar camera modes, terrain, depth testing, lighting, and scene lifecycle.
- `ScientificRenderer`: optional visual layers for raster extrusion, point clouds, spectral profiles and volumes. It may use Renderer3D but must not own geospatial data semantics.
- `Layer adapters`: translate Capillary contracts/assets into renderer-neutral layer descriptors and streaming sources.

Renderer contract responsibilities: initialize, resize, render, set camera/view, add/update/remove layer, pick/inspect, export when supported, and destroy. Renderer selection must be explicit or feature-detected; it must never silently change visual semantics.

### 6.1 3D engine selection

Do not embed a large 3D engine in the base package. Prototype an optional adapter using a mature WebGL/WebGPU-capable renderer, then compare:
- bundle and startup cost;
- globe and terrain quality;
- COG/texture and custom shader integration;
- picking and depth precision;
- WebGL2 baseline and WebGPU fallback;
- mobile memory and context-loss behaviour;
- licence and maintenance risk.

A renderer choice requires a small proof-of-concept and benchmark before becoming a supported dependency. WebGPU is an enhancement, not a prerequisite; retain a WebGL2-compatible path where practical.

### 6.2 Coordinate and vertical model

- Keep source coordinates in their declared CRS.
- Use a documented local/world coordinate transform for GPU precision; do not pass large projected coordinates directly as low-precision float positions.
- Globe mode uses a documented geocentric/ECEF transform and geodetic ellipsoid.
- Terrain elevation must declare vertical units and datum. If unavailable, label it unknown and do not claim absolute vertical accuracy.
- Terrain exaggeration is a display parameter and must be visibly disclosed.
- Handle antimeridian crossing, poles, high latitudes, and degenerate extents explicitly.

## 7. Visualization capability families

### 7.1 3D geography
- Globe and planar-map transition.
- DEM terrain with level of detail, hillshade, slope/aspect overlays and vertical exaggeration.
- 3D buildings and vector extrusions where height attributes are present.
- Camera pitch, bearing, orbit, fly-to, bookmarks and cinematic tours.
- Distance, area, elevation profile and line-of-sight measurement.

### 7.2 Scientific rasters
- Single-band color ramps, RGB composites and band presets.
- 3D raster extrusion with a declared value-to-height mapping.
- Time-series playback, synchronized comparison and temporal change.
- Pixel inspector with coordinate, source value, units, date, validity, uncertainty and source resolution.
- Spectral profile across bands with wavelength and sensor metadata.
- Uncertainty and quality masks as independent, inspectable channels.
- Shader playground with safe presets, bounded inputs and resettable state.

### 7.3 Vector and point-cloud data
- MVT/PMTiles vector sources and a documented minimal style model.
- Labels/symbols, collision handling, clustering and heatmaps.
- Point-cloud rendering with spatial tiling/LOD, classification, intensity and elevation styling.
- 3D buildings and feature extrusion from explicit attributes.

### 7.4 Volumetric and subsurface data
- Multidimensional grid slices (horizontal, vertical and oblique).
- Isosurfaces and volume rendering as optional GPU modules.
- Vertical axis units, datum and exaggeration shown in the UI.
- No implied physical interpretation beyond supplied data and metadata.

### 7.5 Analysis and exploration
- Viewshed and terrain analysis computed by Capillary; MapBlood displays inputs and results.
- Cross-sections and elevation profiles.
- Draw/select geometries; delegate exact zonal statistics to Capillary.
- Map storytelling, scene presets and exportable views.

## 8. Performance, resilience and accessibility

- Stream visible windows/tiles; cancel obsolete requests when view/date changes.
- Bound GPU textures, decoded rasters, point buffers and worker memory independently.
- Use LOD and progressive rendering for terrain and point clouds.
- Avoid full-resolution raster downloads for display; preserve a route to source-resolution analysis.
- Recover from WebGL context loss and optional-module failure without breaking 2D.
- Expose keyboard alternatives, accessible controls, reduced-motion settings and readable legends.
- Test desktop and mobile, high-DPI displays, slow networks, CORS/range failures and low-memory devices.

## 9. Security and trust boundaries

- Treat remote manifests, STAC responses, style expressions and shader text as untrusted input.
- Validate URLs, MIME types, ranges, dimensions, numeric limits and resource budgets.
- Do not evaluate arbitrary shader or style code in the host page. A shader playground must compile in a constrained GPU pipeline with bounded inputs and clear failure handling.
- Never fetch arbitrary local/network resources through implicit side effects; callers provide explicit capabilities.
- Keep attribution and licence metadata attached to displayed assets.

## 10. Release and compatibility policy

- MapBlood's 2D core API remains independently usable and size-budgeted.
- New 3D/scientific APIs are versioned separately as optional modules until stable.
- Capillary manifest evolution is additive first; breaking schema changes require a new major schema version and migration notes.
- Every feature is marked experimental, beta or stable based on tests and documented limitations, not on whether a demo renders once.

## 11. Definition of done

A feature is complete only when it has:
1. Typed public API and documented coordinate/data semantics.
2. Unit tests for pure logic and edge cases.
3. Browser integration tests with deterministic fixtures.
4. Resource lifecycle tests (remove/destroy/context loss).
5. Performance and memory measurements appropriate to the feature.
6. Mobile/accessibility coverage where user interaction exists.
7. A working demo and truthful limitations.
8. Verified bundle impact and no regression to the 2D core budget.
9. Capillary contract fixtures and producer/consumer compatibility tests when applicable.
