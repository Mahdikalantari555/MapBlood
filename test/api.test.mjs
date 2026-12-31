import test from 'node:test';
import assert from 'node:assert/strict';
import { MapBlood, loadCore, utmToLonLat, buildWmsTileUrl, buildWmtsTileUrl,
  parseCapillaryCube, validateRgbBands, paintBand, paintRGB } from '../demo/mapblood.js';
import { readFileSync } from 'node:fs';

test('public module exports the map and core loader', () => {
  assert.equal(typeof MapBlood, 'function');
  assert.equal(typeof loadCore, 'function');
});

test('Earth-observation and data adapters are present', () => {
  for (const method of ['addRasterLayer','addRasterSeries','addRasterCompare','addCOGLayer',
    'addCOGSeries','addCOGCompare','addUncertaintyLayer','searchSTAC','addSTACItem','setPMTiles','exportImage',
    'restoreUrlState','zonalStats']) {
    if (method === 'zonalStats') continue; // exposed on a loaded COG layer handle
    assert.equal(typeof MapBlood.prototype[method], 'function', method);
  }
});

test('setTileUrl preserves scientific raster overlays', () => {
  const deleted = [];
  const overlay = { id: 'ndvi' };
  const oldTexture = { id: 'old-tile' };
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, {
    tileUrl: 'old/{z}/{x}/{y}.png',
    tiles: new Map([['1/0/0', { tex: oldTexture, image: null }]]),
    rasters: new Map([['ndvi', overlay]]),
    gl: { deleteTexture: texture => deleted.push(texture) },
    dirty: false,
    schedule() {}
  });
  map.setTileUrl('new/{z}/{x}/{y}.png', 'new attribution');
  assert.equal(map.tileUrl, 'new/{z}/{x}/{y}.png');
  assert.equal(map.attribution, 'new attribution');
  assert.equal(map.rasters.get('ndvi'), overlay);
  assert.equal(map.tiles.size, 0);
  assert.deepEqual(deleted, [oldTexture]);
});

test('setTileUrl rejects incomplete templates', () => {
  const map = Object.create(MapBlood.prototype);
  assert.throws(() => map.setTileUrl('https://example.com/{z}/{x}.png'), /must contain/);
});

test('setView clamps the map centre and zoom and emits move', () => {
  const events = [];
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, {
    minZoom: 2, maxZoom: 18, syncUrl: false,
    emit: (type, detail) => events.push([type, detail]),
    schedule() {}
  });
  map.setView([200, 90], 30);
  assert.deepEqual(map.center, [180, 85.05112878]);
  assert.equal(map.zoom, 18);
  assert.equal(events[0][0], 'move');
});

test('exportImage validates MIME type and returns a Blob', async () => {
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, {
    destroyed: false,
    canvas: { toBlob: callback => callback(new Blob(['map'], { type: 'image/png' })) },
    frame() {}
  });
  const blob = await map.exportImage();
  assert.equal(blob.type, 'image/png');
  assert.equal(await blob.text(), 'map');
  assert.throws(() => map.exportImage({ type: 'image/svg+xml' }), /unsupported export/);
});

test('destroy releases raster and tile textures', () => {
  const deleted = [];
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, {
    raf: null,
    gl: { canvas: { removeEventListener() {} }, deleteTexture: texture => deleted.push(texture) },
    tiles: new Map([['tile', { tex: 'tile-texture', image: null }]]),
    rasters: new Map([['raster', { texture: 'raster-texture', image: null }]]),
    markers: new Set(), listeners: new Map(),
    resizeObserver: { disconnect() {} }
  });
  map.destroy();
  assert.equal(map.destroyed, true);
  assert.equal(map.tiles.size, 0);
  assert.equal(map.rasters.size, 0);
  assert.deepEqual(deleted.sort(), ['raster-texture','tile-texture']);
});

test('WGS84 UTM inverse projection handles the central meridian', () => {
  const [lon, lat] = utmToLonLat(500000, 0, 39, true);
  assert.ok(Math.abs(lon - 51) < 1e-8);
  assert.ok(Math.abs(lat) < 1e-8);
});


test('new EO adapter methods are present', () => {
  for (const method of ['setWMS', 'setWMTS', 'addCOGRGB', 'addCapillaryCube'])
    assert.equal(typeof MapBlood.prototype[method], 'function', method);
});

test('WMS 1.3.0 tile URL uses CRS and the EPSG:3857 tile bbox', () => {
  const url = new URL(buildWmsTileUrl(
    { url: 'https://example.org/wms', layers: 'ndvi,water' }, 1, 1, 0));
  assert.equal(url.searchParams.get('SERVICE'), 'WMS');
  assert.equal(url.searchParams.get('REQUEST'), 'GetMap');
  assert.equal(url.searchParams.get('VERSION'), '1.3.0');
  assert.equal(url.searchParams.get('LAYERS'), 'ndvi,water');
  assert.equal(url.searchParams.get('CRS'), 'EPSG:3857');
  assert.equal(url.searchParams.get('SRS'), null);
  assert.equal(url.searchParams.get('BBOX'), '0.000000,0.000000,20037508.342789,20037508.342789');
  assert.equal(url.searchParams.get('WIDTH'), '256');
  assert.equal(url.searchParams.get('TRANSPARENT'), 'TRUE');
});

test('WMS 1.1.1 tile URL uses SRS and preserves an existing query string', () => {
  const url = new URL(buildWmsTileUrl(
    { url: 'https://example.org/wms?token=free', layers: 'osm', version: '1.1.1', transparent: false }, 0, 0, 0));
  assert.equal(url.searchParams.get('token'), 'free');
  assert.equal(url.searchParams.get('SRS'), 'EPSG:3857');
  assert.equal(url.searchParams.get('CRS'), null);
  assert.equal(url.searchParams.get('TRANSPARENT'), 'FALSE');
  assert.equal(url.searchParams.get('BBOX'),
    '-20037508.342789,-20037508.342789,20037508.342789,20037508.342789');
  assert.throws(() => buildWmsTileUrl({ url: 'https://e.org/wms', layers: 'x', version: '2.0' }, 0, 0, 0), /1\.3\.0/);
  assert.throws(() => buildWmsTileUrl({ url: 'https://e.org/wms' }, 0, 0, 0), /layers/);
  assert.throws(() => buildWmsTileUrl({ url: 'https://e.org/wms', layers: 'x' }, 1, 2, 0), /invalid tile/);
});

test('WMTS KVP and RESTful template tile URLs', () => {
  const kvp = new URL(buildWmtsTileUrl(
    { url: 'https://example.org/wmts', layer: 'imagery', tileMatrixSet: 'GoogleMapsCompatible' }, 11, 1300, 800));
  assert.equal(kvp.searchParams.get('SERVICE'), 'WMTS');
  assert.equal(kvp.searchParams.get('REQUEST'), 'GetTile');
  assert.equal(kvp.searchParams.get('LAYER'), 'imagery');
  assert.equal(kvp.searchParams.get('TILEMATRIXSET'), 'GoogleMapsCompatible');
  assert.equal(kvp.searchParams.get('TILEMATRIX'), '11');
  assert.equal(kvp.searchParams.get('TILECOL'), '1300');
  assert.equal(kvp.searchParams.get('TILEROW'), '800');
  assert.equal(
    buildWmtsTileUrl({ url: 'https://example.org/wmts/{z}/{y}/{x}.jpg' }, 11, 1300, 800),
    'https://example.org/wmts/11/800/1300.jpg');
  assert.equal(
    buildWmtsTileUrl({ url: 'https://example.org/{TileMatrix}/{TileRow}/{TileCol}.png' }, 3, 4, 5),
    'https://example.org/3/5/4.png');
  assert.throws(() => buildWmtsTileUrl({ url: 'https://e.org/wmts' }, 0, 0, 0), /layer/);
});

test('setWMS and setWMTS install a tile URL builder and clear cached tiles', () => {
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, {
    tiles: new Map([['1/0/0', { tex: 'old', image: null }]]),
    gl: { deleteTexture() {} }, schedule() {}
  });
  map.setWMS({ url: 'https://example.org/wms', layers: 'ndvi', attribution: 'WMS provider' });
  assert.equal(map.tiles.size, 0);
  assert.equal(map.attribution, 'WMS provider');
  assert.match(map.tileUrlBuilder(2, 1, 1), /LAYERS=ndvi/);
  map.setWMTS({ url: 'https://example.org/wmts/{z}/{x}/{y}.png' });
  assert.equal(map.tileUrlBuilder(2, 1, 3), 'https://example.org/wmts/2/1/3.png');
  map.setTileUrl('https://example.org/{z}/{x}/{y}.png');
  assert.equal(map.tileUrlBuilder, null);
  assert.throws(() => map.setWMS({ url: 'https://e.org/wms' }), /layers/);
});

test('CapillaryCube manifest parsing normalises frames, mask and uncertainty', () => {
  const cube = parseCapillaryCube({
    variable: 'cwc', units: 'kg/m2', band: 0, valueRange: [0, 1.5],
    mask: { band: 1, values: [4, 5] },
    uncertainty: { url: 'unc.tif', valueRange: [0, 0.4] },
    frames: [
      { date: '2026-06-01', url: 'june.tif' },
      { date: '2026-05-01', url: 'may.tif', uncertaintyUrl: 'may-unc.tif' }
    ]
  }, 'https://example.org/cube/manifest.json');
  assert.equal(cube.variable, 'cwc');
  assert.deepEqual(cube.frames.map(f => f.date), ['2026-05-01', '2026-06-01']);
  assert.equal(cube.frames[0].url, 'https://example.org/cube/may.tif');
  assert.equal(cube.frames[0].uncertaintyUrl, 'https://example.org/cube/may-unc.tif');
  assert.equal(cube.maskBand, 1);
  assert.deepEqual(cube.maskValues, [4, 5]);
  assert.equal(cube.uncertaintyUrl, 'https://example.org/cube/unc.tif');
  assert.deepEqual(cube.uncertaintyRange, [0, 0.4]);
});

test('CapillaryCube manifest parsing rejects invalid manifests', () => {
  assert.throws(() => parseCapillaryCube(null), /JSON object/);
  assert.throws(() => parseCapillaryCube({ frames: [{ date: '2026-01-01', url: 'a.tif' }] }), /variable/);
  assert.throws(() => parseCapillaryCube({ variable: 'cwc', frames: [] }), /frames/);
  assert.throws(() => parseCapillaryCube({ variable: 'cwc', frames: [
    { date: '2026-01-01', url: 'a.tif' }, { date: '2026-01-01', url: 'b.tif' }] }), /unique/);
  assert.throws(() => parseCapillaryCube({ variable: 'cwc', valueRange: [2, 1],
    frames: [{ date: '2026-01-01', url: 'a.tif' }] }), /valueRange/);
  assert.throws(() => parseCapillaryCube({ variable: 'cwc', band: 1, mask: { band: 1 },
    frames: [{ date: '2026-01-01', url: 'a.tif' }] }), /mask band/);
});

test('RGB composite band and range validation', () => {
  assert.deepEqual(validateRgbBands([3, 2, 1], [[0, 3000], null, [0, 3000]]),
    { bands: [3, 2, 1], ranges: [[0, 3000], null, [0, 3000]] });
  assert.deepEqual(validateRgbBands().bands, [0, 1, 2]);
  assert.throws(() => validateRgbBands([0, 1]), /three/);
  assert.throws(() => validateRgbBands([0, 0, 1]), /distinct/);
  assert.throws(() => validateRgbBands([0, 1, -1]), /non-negative/);
  assert.throws(() => validateRgbBands([0, 1, 2], [[0, 1], [0, 1]]), /one \[min, max\]/);
  assert.throws(() => validateRgbBands([0, 1, 2], [[1, 0], null, null]), /min < max/);
});

test('addCOGRGB and addCapillaryCube validate before loading adapters', async () => {
  const map = Object.create(MapBlood.prototype);
  await assert.rejects(() => map.addCOGRGB({ url: 'https://e.org/a.tif', bands: [0, 0, 1] }), /distinct/);
  await assert.rejects(() => map.addCOGRGB({ url: 'https://e.org/a.tif', ranges: [[5, 5], null, null] }), /min < max/);
  await assert.rejects(() => map.addCOGRGB({ bands: [0, 1, 2] }), /url is required/);
  await assert.rejects(() => map.addCapillaryCube({ variable: 'cwc', frames: [] }), /frames/);
});


test('3D globe is exposed as an optional lazy-loaded API', () => {
  assert.equal(typeof MapBlood.prototype.createGlobe, 'function');
  assert.equal(typeof MapBlood.prototype.create3DView, 'function');
});

import { GlobeView } from '../demo/globe.js';

test('3D elevation grid validates dimensions and values without a browser', () => {
  const globe = Object.create(GlobeView.prototype);
  globe.gl = { deleteBuffer() {} }; globe.elevationScale = 0.00002; globe.mode = 'globe';
  globe.upload = mesh => ({ p: mesh.p, c: mesh.c, i: mesh.i, lods: (mesh.lods ?? [mesh.i]).map(data => ({ buffer: data, count: data.length })), count: (mesh.lods?.[0] ?? mesh.i).length }); globe.render = () => {};
  const metadata = globe.setElevationGrid({ width: 2, height: 2, bounds: [48, 30, 49, 31], values: [10, 20, 30, 40] });
  assert.equal(metadata.mode, 'globe'); assert.equal(metadata.renderedCells, 1); assert.equal(metadata.validVertices, 4); assert.equal(metadata.hillshade, false);
  assert.deepEqual(metadata.lodLevels.map(level => level.step), [1, 2, 4, 8]);
  assert.equal(globe.terrain.count, 6);
  assert.equal(metadata.hillshade, false);
  const shaded = globe.setElevationGrid({ width: 2, height: 2, bounds: [48, 30, 49, 31], values: [10, 20, 30, 40], hillshade: true });
  assert.equal(shaded.hillshade, true);
  const masked = globe.setElevationGrid({ width: 2, height: 2, values: [10, 20, 30, 40], valid: [true, true, false, true] });
  assert.equal(masked.renderedCells, 0); assert.equal(globe.terrain.count, 0);
  assert.throws(() => globe.setElevationGrid({ width: 2, height: 2, values: [1, 2, 3, 4], valid: [true] }), /validity mask/);
  assert.throws(() => globe.setElevationGrid({ width: 2, height: 2, values: [1, 2, 3, 4], hillshade: true, lightAltitude: 100 }), /Hillshade azimuth/);
  assert.throws(() => globe.setElevationGrid({ width: 1, height: 2, values: [1, 2] }), /width\/height/);
  assert.throws(() => globe.setElevationGrid({ width: 2, height: 2, values: [1, 2, NaN, 4] }), /finite/);
  assert.throws(() => globe.setElevationGrid({ width: 257, height: 256, values: new Float32Array(257 * 256) }), /65,536/);
});


test('planar terrain maps geographic bounds to a flat local surface', () => {
  const view = Object.create(GlobeView.prototype); view.gl = { deleteBuffer() {} }; view.mode = 'planar'; view.elevationScale = 0.1; view.upload = mesh => ({ p: mesh.p, lods: mesh.lods.map(data => ({ buffer: data, count: data.length })), count: mesh.lods[0].length }); view.render = () => {};
  const metadata = view.setElevationGrid({ width: 3, height: 3, bounds: [10, 20, 12, 22], values: [0,1,2,3,4,5,6,7,8] });
  assert.equal(metadata.mode, 'planar'); assert.deepEqual(Array.from(view.terrain.p.slice(0,3)), [-1,1,0]); assert.deepEqual(Array.from(view.terrain.p.slice(-3,-1)), [1,-1]); assert.ok(Math.abs(view.terrain.p[view.terrain.p.length-1]-.1)<1e-6);
  assert.deepEqual(metadata.lodLevels.map(level => level.triangles), [8,2,2,2]);
  assert.equal(view.setMode('globe'), 'globe'); assert.equal(view.mode, 'globe');
});

test('terrain LOD builds progressively coarser meshes for a 9 by 9 grid', () => {
  const view = Object.create(GlobeView.prototype); view.gl = { deleteBuffer() {} }; view.mode = 'planar'; view.elevationScale = 0.1; view.upload = mesh => ({ p: mesh.p, lods: mesh.lods.map(data => ({ buffer: data, count: data.length })), count: mesh.lods[0].length }); view.render = () => {};
  const metadata = view.setElevationGrid({ width: 9, height: 9, values: Array.from({length:81},(_,i)=>i) });
  assert.deepEqual(metadata.lodLevels.map(level => level.triangles), [128,32,8,2]);
});

test('COG DEM adapter validates options before network or decoder work', async () => {
  const globe = Object.create(GlobeView.prototype);
  await assert.rejects(() => globe.loadCOGDEM({}), /url is required/);
  await assert.rejects(() => globe.loadCOGDEM({ url: 'https://example.org/dem.tif', band: -1 }), /non-negative/);
  await assert.rejects(() => globe.loadCOGDEM({ url: 'https://example.org/dem.tif', maxSize: 512 }), /2 to 256/);
  await assert.rejects(() => globe.loadCOGDEM({ url: 'https://example.org/dem.tif', scale: 0 }), /scale must be finite/);
});


test('3D view rejects unsupported modes before creating WebGL resources', () => {
  assert.throws(() => new GlobeView({ getContext() {} }, { mode: 'planet' }), /mode must be globe or planar/);
});

test('globe texture adapter validates its URL before image loading', async () => {
  const globe = Object.create(GlobeView.prototype);
  await assert.rejects(() => globe.loadTexture(''), /URL is required/);
});

test('Capillary terrain adapter validates and forwards the versioned hand-off', async () => {
  const view = Object.create(GlobeView.prototype);
  let received;
  view.loadCOGDEM = async options => {
    received = options;
    return { bounds:[0,0,1,1], sourceWidth:101, sourceHeight:101, min:5, max:25, renderedCells:100, validVertices:121, hillshade:true };
  };
  const manifest = {
    type:'CapillaryTerrain', schemaVersion:'1.0.0',
    asset:{ href:'dem.tif', mediaType:'image/tiff; application=geotiff; profile=cloud-optimized', role:'elevation' },
    grid:{ crs:'EPSG:4326', bounds:[0,0,1,1] },
    elevation:{ units:'m', verticalDatum:'EGM96', nodata:-9999, scale:0.1, offset:5 },
    provenance:{ producer:'Capillary', operation:'terrain-export' }
  };
  const result = await view.loadCapillaryTerrain(manifest,{baseUrl:'https://example.org/cube/manifest.json',maxSize:128});
  assert.equal(received.url,'https://example.org/cube/dem.tif');
  assert.equal(received.scale,0.1); assert.equal(received.offset,5);
  assert.equal(received.nodata,-9999); assert.equal(received.verticalDatum,'EGM96');
  assert.equal(received.maxSize,128); assert.deepEqual(received.expectedBounds,[0,0,1,1]); assert.equal(result.schemaVersion,'1.0.0');
  assert.equal(result.provenance.producer,'Capillary');
});

test('Capillary terrain adapter rejects missing vertical semantics and CRS', async () => {
  const view = Object.create(GlobeView.prototype);
  const manifest = {type:'CapillaryTerrain',schemaVersion:'1.0.0',asset:{href:'https://e.org/dem.tif',mediaType:'image/tiff',role:'elevation'},grid:{crs:'EPSG:3857',bounds:[0,0,1,1]},elevation:{units:'m'},provenance:{producer:'Capillary',operation:'terrain-export'}};
  await assert.rejects(() => view.loadCapillaryTerrain(manifest), /EPSG:4326 bounds/);
  manifest.grid.crs='EPSG:4326';
  await assert.rejects(() => view.loadCapillaryTerrain(manifest), /units and vertical datum/);
});

test('loadCore from bytes exposes batch projection', async () => {
  const core = await loadCore(readFileSync(new URL('../demo/core.wasm', import.meta.url)));
  const pairs = new Float64Array([51.3890, 35.6892, 48.28, 31.03]);
  const orig = Float64Array.from(pairs);
  core.projectBatch(pairs, 10);
  assert.deepEqual([pairs[0], pairs[1]], core.project(orig[0], orig[1], 10));
  core.unprojectBatch(pairs, 10);
  assert.ok(Math.abs(pairs[0] - orig[0]) < 1e-9 && Math.abs(pairs[1] - orig[1]) < 1e-9);
  const screen = Float64Array.from([48.28, 31.03]);
  core.toScreenBatch(screen, [48.28, 31.03], 10, 1, 1600, 900);
  assert.deepEqual([...screen], [800, 450]);
  assert.equal(typeof MapBlood.prototype.lonLatToScreenBatch, 'function');
});

test('paintBand/paintRGB stretch, mask, nodata and gamma', () => {
  const values = new Float32Array([0, 0.3, 0.6, NaN, -9999]);
  const mask = new Uint8Array([2, 3, 4, 2, 2]);
  const pixels = paintBand(values, { lo: 0, hi: 0.6, noData: -9999, mask, maskValues: [2, 4, 5, 6, 7] });
  assert.deepEqual([...pixels.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...pixels.slice(4, 8)], [128, 128, 128, 0]); // masked out
  assert.deepEqual([...pixels.slice(8, 12)], [255, 255, 255, 255]);
  assert.equal(pixels[15], 0); // NaN
  assert.equal(pixels[19], 0); // nodata
  const rgb = paintRGB(new Float32Array([0, 1500, 3000, NaN, 0, 0]),
    { stretches: [[0, 3000], [0, 3000], [0, 3000]], gamma: 2.2, mask: new Uint8Array([2, 2]), maskValues: [2] });
  assert.equal(rgb[0], 0);
  assert.ok(Math.abs(rgb[1] - Math.round(0.5 ** (1 / 2.2) * 255)) <= 1);
  assert.equal(rgb[2], 255);
  assert.equal(rgb[7], 0); // NaN channel invalidates pixel
  const linear = paintRGB(new Float32Array([1500, 1500, 1500]),
    { stretches: [[0, 3000], [0, 3000], [0, 3000]] });
  assert.deepEqual([...linear], [128, 128, 128, 255]);
});
