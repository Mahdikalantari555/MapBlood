import test from 'node:test';
import assert from 'node:assert/strict';
import { MapBlood, loadCore, utmToLonLat } from '../demo/mapblood.js';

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
  await assert.rejects(map.exportImage({ type: 'image/svg+xml' }), /unsupported export/);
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
