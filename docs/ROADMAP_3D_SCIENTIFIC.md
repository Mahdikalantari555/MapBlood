# MapBlood 3D & Scientific Visualization Roadmap

**Status:** Partially implemented. The first Globe/DEM foundation is in MapBlood PR #2; milestone acceptance criteria remain open until browser and geospatial integration verification.  
**Companion:** [ECOSYSTEM_ARCHITECTURE.md](./ECOSYSTEM_ARCHITECTURE.md)

This roadmap includes the full requested capability set. It is intentionally staged so each increment is independently useful and can be tested without destabilizing the existing 2D Earth-observation engine.

## Guiding constraints

- Preserve the dependency-free 2D core and its current 30 KB gzip JS+WASM budget.
- Put 3D, point-cloud, volume and advanced rendering in optional, lazy-loaded modules.
- Capillary owns geospatial data semantics and analytical computation; MapBlood owns visualization and interaction.
- Do not label a capability complete until tests, browser verification, performance measurements and documentation pass.
- Use real fixtures with provenance; synthetic fixtures are allowed for deterministic edge-case tests and must be labelled synthetic.

## Milestone 0 — Architecture and contracts

- [x] Record the Capillary ↔ MapBlood responsibility boundary.
- [x] Record renderer separation and 2D core size constraint.
- [x] Record versioned interoperability contract requirements.
- [x] Draft the CapillaryTerrain v1 JSON Schema and example fixture in Capillary; this remains a proposed, unreleased contract.
- [x] Add initial MapBlood consumer-side validation for the terrain manifest and COG metadata.
- [ ] Add Capillary producer-side validation, shared schema CI validation and cross-repository compatibility tests.
- [ ] Add a reproducible end-to-end Capillary DEM export → MapBlood 3D terrain example.

**Acceptance:** Existing CapillaryCube manifests remain valid; new schema fixtures validate both accepted and rejected cases; no circular dependency.

## Milestone 1 — 2D scientific foundations

- [ ] Full raster/vector layer lifecycle and ordering API.
- [ ] Click/hover pixel inspector UI: source value, units, date, validity, uncertainty and coordinate.
- [ ] Spectral profile chart with wavelength metadata and sensor-aware band labels.
- [ ] Named Sentinel-2/Landsat band-combination presets and per-band stretch controls.
- [ ] Temporal timeline with playback, frame preloading/cancellation and synchronized compare.
- [ ] Draw/edit points, lines and polygons; selection and keyboard support.
- [ ] Exact zonal-statistics request/response adapter to Capillary, with preview estimates explicitly labelled approximate.
- [ ] Legend, scale, measurement and export controls with accessible defaults.
- [ ] Declarative map/scene specification with validation and versioning.
- [ ] Vector styling, labels, clustering and heatmap as optional modules.

**Acceptance:** Deterministic browser tests cover layer add/update/remove, inspection, date switching, comparison, draw/edit and accessibility. Analysis results distinguish exact Capillary results from display-preview estimates.

## Milestone 2 — 3D renderer foundation

- [ ] Benchmark candidate 3D renderers in a separate proof-of-concept.
- [x] Add optional lazy-loaded 3D module and isolated WebGL canvas/context.
- [x] Add initial globe scene lifecycle, interactive camera, depth testing and basic lighting.
- [ ] Define and test a stable renderer interface across globe and planar modes.
- [ ] Add 3D picking and browser-level context-loss/resilience tests.
- [x] Add planar 3D camera and globe camera modes with runtime mode switching.
- [ ] Add 2D ↔ 3D transition, camera bookmarks, fly-to and cinematic tour path.
- [ ] Add measurement and coordinate readout in 3D.
- [ ] Handle WebGL context loss, resize, high-DPI and mobile memory limits.

**Acceptance:** 2D remains fully functional when the 3D module is absent or fails. Camera and picking tests cover known coordinates; renderer selection and cleanup are deterministic. Candidate engine and licence decision are documented.

## Milestone 3 — Terrain and 3D layers

- [x] Initial EPSG:4326 COG DEM preview adapter with bounded 256×256 mesh and explicit CRS requirement; vertical datum/units metadata contract remains pending.
- [x] Initial four-level distance-selected mesh LOD for bounded regular DEM grids (strides 1/2/4/8).\n- [ ] Projected DEM reprojection, streamed terrain tiles, skirts/seam handling and bounded cache.
- [x] Globe DEM surface patch and planar terrain surface with NoData masking.
- [x] Initial CPU hillshade with configurable light azimuth/altitude; slope/aspect products and Capillary-side analytical integration remain pending.
- [x] Equirectangular (2:1) globe imagery texture loading with CORS requirements.
- [ ] Raster extrusion with explicit value-to-height transform and legend.
- [ ] 3D buildings and vector extrusion from explicit height attributes.
- [ ] Terrain cross-section and elevation profile.
- [ ] Viewshed display using Capillary-produced analysis output.

**Acceptance:** Tests cover nodata edges, missing vertical datum, antimeridian/high-latitude geometry, tile seams and LOD transitions. Exaggeration is a display-only parameter and is disclosed.

## Milestone 4 — Advanced Earth-observation visualization

- [ ] Multi-band spectral cube viewer (band, wavelength, date and variable dimensions).
- [ ] Interactive spectral profile at a selected pixel/geometry.
- [ ] Time animation with synchronized multi-layer date state.
- [ ] Before/after and multi-panel comparison.
- [ ] Cloud/quality/validity masks with reason-aware inspection.
- [ ] Uncertainty visualization and linked value/uncertainty inspection.
- [ ] Scientific color maps, histogram stretch and transparent nodata.
- [ ] Shader playground with safe, parameterized presets.

**Acceptance:** Source values and metadata are preserved through visualization. Tests verify band identity, units, scaling, masks, nodata and uncertainty alignment. Shader inputs are bounded and untrusted shader text is not evaluated in the page context.

## Milestone 5 — Point clouds and vector ecosystem

- [ ] Point-cloud reader/adapter and spatially tiled streaming.
- [ ] Point-cloud LOD, classification, intensity, elevation and time styling.
- [ ] MVT decoding and vector PMTiles adapter.
- [ ] Style expressions, labels, collision placement and symbol layers.
- [ ] Clustering and heatmaps.
- [ ] 3D point/line/polygon and building extrusion.

**Acceptance:** Large fixtures stream by visible bounds; memory remains bounded during pan/zoom; feature picking returns source attributes; MVT/PMTiles conformance fixtures pass.

## Milestone 6 — Volumetric and subsurface visualization

- [ ] 3D grid data adapter with explicit x/y/z/time dimensions and vertical reference.
- [ ] Horizontal, vertical and oblique slice planes.
- [ ] Isosurface extraction adapter.
- [ ] Optional volume rendering with transfer functions.
- [ ] Subsurface camera/navigation and depth/elevation readout.
- [ ] Linked slice, point and profile inspection.

**Acceptance:** Synthetic analytic volumes have known slice/isosurface results. Axis orientation, units, nodata and vertical exaggeration are tested. Large volumes use bounded GPU memory and progressive loading.

## Milestone 7 — MapBlood Studio and storytelling

- [ ] Scene editor and layer manager.
- [ ] Timeline, inspector and style panels.
- [ ] Camera/scene bookmarks and cinematic flyover editor.
- [ ] Presets for EO, terrain, point cloud and subsurface workflows.
- [ ] Reproducible scene specification import/export.
- [ ] Image/video-frame and map-story export where browser capabilities permit.
- [ ] Responsive and accessible Studio shell.

**Acceptance:** A saved scene reloads to the same layer state, camera, date and style. Exports include attribution, legend, units, scale/date and provenance references.

## Milestone 8 — Release hardening

- [ ] Full unit, integration, browser, mobile and accessibility suites.
- [ ] Bundle-size reports for core and each optional module.
- [ ] Performance baselines for pan/zoom, COG, terrain, point cloud and volume.
- [ ] Memory/resource lifecycle and context-loss tests.
- [ ] API/schema compatibility tests across supported Capillary versions.
- [ ] Examples gallery using public, attributed datasets.
- [ ] Stable/experimental feature labels and migration notes.

**Acceptance:** All advertised features have passing acceptance tests and reproducible demos. Any unsupported data/CRS/authentication path is documented. No performance claim is published without a reproducible benchmark.

## Dependency graph

```text
Contract + 2D scientific UI
          |
          v
  Renderer interface -----> 2D layer/style completion
          |
          v
   3D scene + camera
          |
          v
   Terrain + extrusion
          |
          +------> Spectral / temporal visualization
          |
          +------> Point clouds / vector tiles
          |
          +------> Volumes / subsurface
          |
          v
      MapBlood Studio
          |
          v
    Release hardening
```

## Feature inventory

The roadmap explicitly includes all capabilities agreed for the project:

- Globe, terrain, 3D raster extrusion and 3D buildings.
- Animated particles and temporal map playback.
- Point-cloud rendering and LOD.
- Spectral cube and pixel spectral profile.
- Terrain cross-section, elevation profile and viewshed.
- Subsurface/volumetric visualization.
- Shader playground and scientific color ramps.
- Cinematic camera/flyover, 3D measurement and bookmarks.
- Layer compositing, clipping, swipe and multi-panel comparison.
- Map storytelling, live dashboards, scene editor and export.
- Vector tiles, styling, labels, clustering and heatmaps.
- Full Capillary interoperability, validity, uncertainty and provenance.

Items are planned, not implemented, until their acceptance criteria are verified.
