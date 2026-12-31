import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeMVT, tileToLonLat, validateStyle, extrudeRing, DEFAULT_VECTOR_STYLE } from '../demo/vector.js';

// Minimal MVT encoder for fixtures.
const varint = n => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; };
const tag = (field, type) => varint(field * 8 + type);
const lenField = (field, bytes) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const strField = (field, s) => lenField(field, [...new TextEncoder().encode(s)]);
const zz = n => n >= 0 ? n * 2 : -n * 2 - 1;

function fixtureTile() {
  // building polygon 100,100 -> 200,100 -> 200,200 -> 100,200 close, height=25
  const geom = [9, zz(100), zz(100), 26, zz(100), zz(0), zz(0), zz(100), zz(-100), zz(0), 15];
  const value = strField(1, 'ignored'); // placeholder replaced below
  const heightValue = [...tag(4, 0), ...varint(25)]; // uint_value
  const feature = [
    ...lenField(2, [0, 0]), // tags: key0 -> value0
    ...tag(3, 0), ...varint(3), // polygon
    ...lenField(4, geom.flatMap(varint)),
  ];
  const layer = [
    ...tag(15, 0), ...varint(2), // version
    ...strField(1, 'building'),
    ...lenField(2, feature),
    ...strField(3, 'render_height'),
    ...lenField(4, heightValue),
    ...tag(5, 0), ...varint(4096),
  ];
  return new Uint8Array(lenField(3, layer));
}

test('decodeMVT decodes layer, properties and geometry', () => {
  const layers = decodeMVT(fixtureTile());
  assert.equal(layers.building.extent, 4096);
  assert.equal(layers.building.features.length, 1);
  const f = layers.building.features[0];
  assert.equal(f.type, 'polygon');
  assert.equal(f.properties.render_height, 25);
  assert.deepEqual(f.paths[0], [[100, 100], [200, 100], [200, 200], [100, 200], [100, 100]]);
});

test('tileToLonLat centre of world tile', () => {
  const [lon, lat] = tileToLonLat(2048, 2048, 0, 0, 0);
  assert.ok(Math.abs(lon) < 1e-9 && Math.abs(lat) < 1e-9);
});

test('validateStyle accepts default and rejects bad type', () => {
  assert.equal(validateStyle(DEFAULT_VECTOR_STYLE), DEFAULT_VECTOR_STYLE);
  assert.throws(() => validateStyle({ layers: [{ id: 'x', source: 'y', type: 'nope' }] }), TypeError);
});

test('extrudeRing raises roof and builds walls', () => {
  const { roof, walls } = extrudeRing([[0, 10], [10, 10], [10, 20], [0, 10]], 5);
  assert.deepEqual(roof[0], [0, 5]);
  assert.equal(walls.length, 3);
});
