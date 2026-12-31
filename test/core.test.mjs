// Node test for the Blood core: projection round-trip, known tile,
// visible-tile enumeration, and a micro-benchmark.
import { readFileSync } from 'node:fs';

const bytes = readFileSync(new URL('../demo/core.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes, {});
const ex = instance.exports;
if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
const ptr = ex.blood_alloc(4096 * 8, 16) >>> 0;
if (!ptr) throw new Error('blood_alloc failed');
const buf = () => new Float64Array(ex.memory.buffer, ptr, 4096);

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'ok' : 'FAIL'}  ${name} ${extra}`);
  if (!cond) fails++;
};

// Tehran, zoom 10: known slippy tile x=658, y=403 (OSM scheme).
ex.project(51.3890, 35.6892, 10, ptr, 4096);
let [x, y] = buf();
check('tehran tile', Math.floor(x / 256) === 658 && Math.floor(y / 256) === 403,
  `px=${x.toFixed(1)},${y.toFixed(1)} tile=${Math.floor(x / 256)},${Math.floor(y / 256)}`);

// Round-trip project -> unproject.
ex.unproject(x, y, 10, ptr, 4096);
let [lon, lat] = buf();
check('round-trip', Math.abs(lon - 51.3890) < 1e-9 && Math.abs(lat - 35.6892) < 1e-9,
  `lon=${lon} lat=${lat}`);

// Origin at zoom 0 is the centre of the single world tile.
ex.project(0, 0, 0, ptr, 4096);
[x, y] = buf();
check('origin z0', x === 128 && y === 128, `${x},${y}`);

// 1024x768 viewport at z10 needs 5x4 or 6x5 tiles, all in range.
const n = ex.visible_tiles(51.3890, 35.6892, 10, 1024, 768, ptr, 4096);
const b = buf();
let inRange = n > 0;
for (let i = 0; i < n; i++) {
  const [tx, ty, px, py] = [b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]];
  if (!(tx >= 0 && tx < 1024 && ty >= 0 && ty < 1024)) inRange = false;
  if (!(px > -256 && px < 1024 && py > -256 && py < 768)) inRange = false;
}
check('visible tiles', inRange, `count=${n}`);

// Antimeridian wrap: centre lon 179.9 must wrap x, never exceed range.
const n2 = ex.visible_tiles(179.9, 0, 3, 1024, 512, ptr, 4096);
const b2 = buf();
let wrapped = false, bad = false;
for (let i = 0; i < n2; i++) {
  if (b2[i * 4] === 0) wrapped = true;
  if (b2[i * 4] < 0 || b2[i * 4] >= 8) bad = true;
}
check('antimeridian wrap', wrapped && !bad, `count=${n2}`);

// Buffer contracts must reject undersized output buffers.
check('project rejects short buffer', ex.project(0, 0, 1, ptr, 1) === -1);
check('visible_tiles rejects short buffer', ex.visible_tiles(0, 0, 4, 1024, 768, ptr, 1) === -1);

// Batch exports must match the single-point exports exactly.
const pairs = new Float64Array([51.3890, 35.6892, 48.28, 31.03, -179.9, -80, 0, 85.05112878]);
const orig = Float64Array.from(pairs);
const bigPtr = ex.blood_alloc(pairs.byteLength + 65536, 16) >>> 0;
const view = () => new Float64Array(ex.memory.buffer, bigPtr, pairs.length);
view().set(pairs);
check('project_batch count', ex.project_batch(bigPtr, pairs.length, 10) === 4);
let batchOk = true;
for (let i = 0; i < 4; i++) {
  ex.project(orig[i * 2], orig[i * 2 + 1], 10, ptr, 4096);
  const b = buf();
  if (view()[i * 2] !== b[0] || view()[i * 2 + 1] !== b[1]) batchOk = false;
}
check('project_batch matches project', batchOk);
ex.unproject_batch(bigPtr, pairs.length, 10);
let roundTrip = 0;
for (let i = 0; i < pairs.length; i++) roundTrip = Math.max(roundTrip, Math.abs(view()[i] - orig[i]));
check('unproject_batch round-trip', roundTrip < 1e-9, `diff=${roundTrip}`);

// to_screen: centre maps to viewport centre; matches manual math.
view().set([48.28, 31.03, 51.3890, 35.6892]);
ex.to_screen(bigPtr, 4, 48.28, 31.03, 10, 1.3, 1600, 900);
check('to_screen centre', view()[0] === 800 && view()[1] === 450, `${view()[0]},${view()[1]}`);
ex.project(48.28, 31.03, 10, ptr, 4096); const [ccx, ccy] = buf();
ex.project(51.3890, 35.6892, 10, ptr, 4096); const [ppx, ppy] = buf();
check('to_screen matches manual',
  Math.abs(view()[2] - (800 + (ppx - ccx) * 1.3)) < 1e-9 &&
  Math.abs(view()[3] - (450 + (ppy - ccy) * 1.3)) < 1e-9);

// cluster_keys: same cell -> same key, neighbouring cell -> different.
const xy = new Float64Array([10, 10, 59.9, 59.9, 60, 10, -1, -1, -61, -60]);
const xyPtr = bigPtr, keyPtr = bigPtr + 4096;
new Float64Array(ex.memory.buffer, xyPtr, xy.length).set(xy);
check('cluster_keys count', ex.cluster_keys(xyPtr, xy.length, 60, keyPtr, 5) === 5);
const keys = new Float64Array(ex.memory.buffer, keyPtr, 5);
check('cluster_keys grouping', keys[0] === keys[1] && keys[0] !== keys[2] &&
  keys[3] !== keys[0] && keys[3] !== keys[4]);
check('cluster_keys rejects short buffer', ex.cluster_keys(xyPtr, xy.length, 60, keyPtr, 2) === -1);

// heat_splat vs naive JS Gaussian reference on a small grid.
const gw = 40, gh = 30, radius = 6;
const pts = new Float64Array([10, 10, 2, 30, 20, 1, -5, -5, 5, 39, 29, 0]);
const gridPtr = bigPtr + 8192, wtsPtr = gridPtr + gw * gh * 4 + 64;
new Float64Array(ex.memory.buffer, bigPtr, pts.length).set(pts);
new Float32Array(ex.memory.buffer, gridPtr, gw * gh).fill(0);
const heatMax = ex.heat_splat(bigPtr, pts.length, gridPtr, gw * gh, gw, gh, radius, wtsPtr, 64);
const grid = new Float32Array(ex.memory.buffer, gridPtr, gw * gh);
const ref = new Float32Array(gw * gh);
let refMax = 0;
for (let p = 0; p < pts.length; p += 3) {
  const [cx, cy, w] = [pts[p], pts[p + 1], pts[p + 2]];
  if (!(w > 0)) continue;
  const sigma = radius / 2, reach = Math.ceil(radius * 1.5);
  for (let yy = Math.max(0, Math.floor(cy - reach)); yy <= Math.min(gh - 1, cy + reach); yy++)
    for (let xx = Math.max(0, Math.floor(cx - reach)); xx <= Math.min(gw - 1, cx + reach); xx++) {
      const v = w * Math.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * sigma * sigma));
      if (v < 0.001) continue;
      ref[yy * gw + xx] += v;
      if (ref[yy * gw + xx] > refMax) refMax = ref[yy * gw + xx];
    }
}
let heatDiff = 0;
for (let i = 0; i < gw * gh; i++) heatDiff = Math.max(heatDiff, Math.abs(grid[i] - ref[i]));
check('heat_splat matches naive reference', heatDiff < 1e-6 && Math.abs(heatMax - refMax) < 1e-6,
  `diff=${heatDiff} max=${heatMax}/${refMax}`);
check('heat_splat rejects short scratch',
  ex.heat_splat(bigPtr, pts.length, gridPtr, gw * gh, gw, gh, radius, wtsPtr, 2) === -1);

// Benchmark: visible_tiles + project, the per-frame core work.
const t0 = performance.now();
const N = 200000;
for (let i = 0; i < N; i++) {
  ex.visible_tiles(51.3890 + (i % 100) * 0.001, 35.6892, 12, 1600, 900, ptr, 4096);
  ex.project(51.3890, 35.6892, 12, ptr, 4096);
}
const dt = performance.now() - t0;
console.log(`bench: ${N} frames of core math in ${dt.toFixed(1)} ms = ${(dt / N * 1000).toFixed(2)} us/frame`);

console.log(fails === 0 ? 'ALL PASS' : `${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
