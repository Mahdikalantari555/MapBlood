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
