// Node tests for the blood-geo/duckblood adapter routing layer.
// A fake map records calls; no browser or network is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBloodGeoKind, normalizeGeoJSON, addBloodGeo } from '../demo/bloodgeo.js';

function fakeMap() {
  const calls = [];
  return {
    calls,
    addGeoJSON(fc) { calls.push(['addGeoJSON', fc]); return this; },
    async addCOGLayer(opts) { calls.push(['addCOGLayer', opts]); return { layer: 'cog' }; },
    async addCOGRGB(opts) { calls.push(['addCOGRGB', opts]); return { layer: 'rgb' }; },
    async setPMTiles(url, opts) {
      calls.push(['setPMTiles', url, opts]);
      if (url.includes('vector')) throw new Error('PMTiles format pbf is not a raster image archive');
      return { metadata: { name: 'raster' } };
    },
  };
}

test('detectBloodGeoKind classifies blood-geo output files', () => {
  assert.equal(detectBloodGeoKind('https://x/fields.geojson').kind, 'geojson');
  assert.equal(detectBloodGeoKind('fields.geojsonseq').kind, 'geojsonseq');
  assert.equal(detectBloodGeoKind('https://x/cwc.tif?sig=1').kind, 'cog');
  assert.equal(detectBloodGeoKind('tiles.pmtiles').supported, true);
  for (const name of ['a.fgb', 'a.gpkg', 'a.shp.zip', 'a.mbtiles', 'a.parquet'])
    assert.equal(detectBloodGeoKind(name).supported, false, name);
  assert.equal(detectBloodGeoKind('mystery.bin').kind, 'unknown');
  assert.equal(detectBloodGeoKind({ type: 'FeatureCollection', features: [] }).kind, 'geojson');
});

test('normalizeGeoJSON accepts collections, features, geometries and GeoJSONSeq', () => {
  const feature = { type: 'Feature', properties: { name: 'A' },
    geometry: { type: 'Point', coordinates: [48.27, 31.04] } };
  assert.equal(normalizeGeoJSON({ type: 'FeatureCollection', features: [feature] }).features.length, 1);
  assert.equal(normalizeGeoJSON(feature).features.length, 1);
  assert.equal(normalizeGeoJSON(feature.geometry).features[0].geometry.type, 'Point');
  const seq = '\x1e' + JSON.stringify(feature) + '\n' + JSON.stringify(feature) + '\n';
  assert.equal(normalizeGeoJSON(seq).features.length, 2);
  assert.throws(() => normalizeGeoJSON('not json'), TypeError);
  assert.throws(() => normalizeGeoJSON({ type: 'Topology' }), TypeError);
});

test('addBloodGeo routes GeoJSON objects and fetched GeoJSONSeq', async () => {
  const map = fakeMap();
  const feature = { type: 'Feature', properties: {},
    geometry: { type: 'Point', coordinates: [48.27, 31.04] } };
  const direct = await addBloodGeo(map, { type: 'FeatureCollection', features: [feature] });
  assert.equal(direct.result.features, 1);
  const fetched = await addBloodGeo(map, 'https://x/fields.geojsonseq', {
    fetch: async () => ({ ok: true, text: async () => JSON.stringify(feature) + '\n' }),
  });
  assert.equal(fetched.kind, 'geojsonseq');
  assert.equal(map.calls.filter(c => c[0] === 'addGeoJSON').length, 2);
});

test('addBloodGeo routes COG and raster PMTiles with options passed through', async () => {
  const map = fakeMap();
  const cog = await addBloodGeo(map, 'https://x/cwc.tif', { band: 0, opacity: 0.8 });
  assert.equal(cog.kind, 'cog');
  assert.deepEqual(map.calls[0], ['addCOGLayer', { url: 'https://x/cwc.tif', band: 0, opacity: 0.8 }]);
  await addBloodGeo(map, 'https://x/scene.tif', { rgb: true, bands: [3, 2, 1] });
  assert.equal(map.calls[1][0], 'addCOGRGB');
  const pm = await addBloodGeo(map, 'https://x/imagery.pmtiles', { attribution: 'blood-geo' });
  assert.equal(pm.result.metadata.name, 'raster');
});

test('addBloodGeo explains vector PMTiles and unsupported formats exactly', async () => {
  const map = fakeMap();
  await assert.rejects(addBloodGeo(map, 'https://x/vector.pmtiles'),
    /vector \(MVT\) tiles; MapBlood has no MVT decoder yet/);
  await assert.rejects(addBloodGeo(map, 'https://x/fields.fgb'),
    /flatgeobuf output cannot be rendered.*export GeoJSON/);
  await assert.rejects(addBloodGeo(map, 'https://x/tiles.mbtiles'),
    /export PMTiles v3 \(raster\)/);
});
