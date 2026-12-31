// Reproducible before/after benchmark for the Blood-core batch
// migration. "Before" is the pre-change implementation, embedded
// verbatim in spirit (per-vertex WASM calls, naive splat, Math.pow
// gamma, push-based terrain); "after" calls the shipped code paths
// (loadCore batch methods, extras helpers, painters, terrain mesh).
// Deterministic seeded data, interleaved reps, median reported.
//
//   node scripts/bench-core.mjs
//
// Numbers are machine-dependent; docs/BENCHMARK.md records the run
// that shipped with the change. Do not quote without re-running.
import { readFileSync } from 'node:fs';
import { loadCore, paintBand, paintRGB } from '../demo/mapblood.js';
import { clusterPoints, heatmapIntensity, heatColor, heatRamp, pathLength, polygonArea }
  from '../demo/extras.js';
import { buildTerrainMesh } from '../demo/globe.js';

const core = await loadCore(readFileSync(new URL('../demo/core.wasm', import.meta.url)));

let seed = 123456789;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

function bench(name, before, after, reps = 9) {
  const cases = [['before', before], ['after', after]];
  for (const [, fn] of cases) fn();
  const times = cases.map(() => []);
  for (let r = 0; r < reps; r++)
    for (let i = 0; i < cases.length; i++) {
      const t0 = performance.now();
      if (cases[i][1]() === undefined) throw new Error(name);
      times[i].push(performance.now() - t0);
    }
  const med = t => t.sort((a, b) => a - b)[t.length >> 1];
  const b = med(times[0]), a = med(times[1]);
  console.log(`| ${name} | ${b.toFixed(2)} | ${a.toFixed(2)} | ${(b / a).toFixed(1)}× |`);
  return [b, a];
}

console.log(`Node ${process.version}, ${process.platform}/${process.arch}`);
console.log('| Case | Before (ms) | After (ms) | Speedup |');
console.log('|---|---:|---:|---:|');

const CENTER = [48.28, 31.03], ZOOM = 10, SCALE = 1.3, VW = 1600, VH = 900;
// Pre-change lonLatToScreen: two WASM project calls per vertex
// (centre recomputed every time), array allocation per call.
const lonLatToScreenOld = (lon, lat) => {
  const [cx, cy] = core.project(CENTER[0], CENTER[1], ZOOM);
  const [x, y] = core.project(lon, lat, ZOOM);
  return [VW / 2 + (x - cx) * SCALE, VH / 2 + (y - cy) * SCALE];
};

// --- batch projection: 50k GeoJSON vertices ---
const NV = 50000, lonlat = new Float64Array(NV * 2);
for (let i = 0; i < NV; i++) { lonlat[i * 2] = 44 + rnd() * 10; lonlat[i * 2 + 1] = 29 + rnd() * 6; }
bench('toScreen 50k vertices (frame GeoJSON path)',
  () => {
    const pts = new Float32Array(NV * 2);
    for (let i = 0; i < NV; i++) {
      const [sx, sy] = lonLatToScreenOld(lonlat[i * 2], lonlat[i * 2 + 1]);
      pts[i * 2] = sx; pts[i * 2 + 1] = sy;
    }
    return pts[0];
  },
  () => {
    const pairs = Float64Array.from(lonlat);
    core.toScreenBatch(pairs, CENTER, ZOOM, SCALE, VW, VH);
    return new Float32Array(pairs)[0];
  }, 11);
bench('project+unproject 50k pairs',
  () => {
    let s = 0;
    for (let i = 0; i < NV; i++) {
      const [x, y] = core.project(lonlat[i * 2], lonlat[i * 2 + 1], ZOOM);
      s += core.unproject(x, y, ZOOM)[0];
    }
    return s;
  },
  () => {
    const pairs = Float64Array.from(lonlat);
    core.projectBatch(pairs, ZOOM);
    core.unprojectBatch(pairs, ZOOM);
    return pairs[0];
  }, 11);

// --- clustering: 20k points ---
const NC = 20000, cpts = [];
for (let i = 0; i < NC; i++) cpts.push({ lon: 44 + rnd() * 10, lat: 29 + rnd() * 6, properties: {} });
bench('cluster 20k points (per-frame overlay redraw)',
  () => { // pre-change clusterPoints: string keys, spreads, 4 reduces
    const radius = 60, cells = new Map();
    for (const point of cpts) {
      const [x, y] = lonLatToScreenOld(point.lon, point.lat);
      const key = `${Math.floor(x / radius)},${Math.floor(y / radius)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ ...point, x, y });
    }
    const clusters = [];
    for (const members of cells.values()) {
      if (members.length >= 2) clusters.push({
        isCluster: true, count: members.length, points: members,
        lon: members.reduce((s, p) => s + p.lon, 0) / members.length,
        lat: members.reduce((s, p) => s + p.lat, 0) / members.length,
        x: members.reduce((s, p) => s + p.x, 0) / members.length,
        y: members.reduce((s, p) => s + p.y, 0) / members.length });
      else for (const p of members) clusters.push({ isCluster: false, count: 1, points: [p], ...p });
    }
    return clusters.length;
  },
  () => clusterPoints(cpts, lonLatToScreenOld, { radius: 60, core,
    batchProject: pairs => core.toScreenBatch(pairs, CENTER, ZOOM, SCALE, VW, VH) }).length, 11);

// --- heatmap splat + ramp: 5k points, 800x450 half-res grid ---
const NP = 5000, GW = 800, GH = 450, HR = 14, hpts = [];
for (let i = 0; i < NP; i++)
  hpts.push({ lon: 44 + rnd() * 10, lat: 29 + rnd() * 6, properties: { w: 0.5 + rnd() } });
const heatProject = (lon, lat) => [(lon - 44) / 10 * GW, (35 - lat) / 6 * GH];
bench('heat splat 5k pts -> 800×450 grid',
  () => { // pre-change naive splat: exp per cell
    const data = new Float32Array(GW * GH);
    const sigma = HR / 2, reach = Math.ceil(HR * 1.5);
    let max = 0;
    for (const point of hpts) {
      const [cx, cy] = heatProject(point.lon, point.lat);
      const w = point.properties.w;
      for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(GH - 1, cy + reach); y++)
        for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(GW - 1, cx + reach); x++) {
          const v = w * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sigma * sigma));
          if (v < 0.001) continue;
          const i = y * GW + x; data[i] += v; if (data[i] > max) max = data[i];
        }
    }
    return max;
  },
  () => heatmapIntensity(hpts, heatProject, { width: GW, height: GH, radius: HR, weight: 'w', core,
    batchProject: pairs => {
      for (let i = 0; i < pairs.length; i += 2) {
        const [x, y] = heatProject(pairs[i], pairs[i + 1]);
        pairs[i] = x; pairs[i + 1] = y;
      }
      return pairs;
    } }).max, 7);
bench('heat splat JS fallback only (separable, no core)',
  () => heatmapIntensity(hpts, heatProject, { width: GW, height: GH, radius: HR, weight: 'w' }).max,
  () => heatmapIntensity(hpts, heatProject, { width: GW, height: GH, radius: HR, weight: 'w', core,
    batchProject: pairs => {
      for (let i = 0; i < pairs.length; i += 2) {
        const [x, y] = heatProject(pairs[i], pairs[i + 1]);
        pairs[i] = x; pairs[i + 1] = y;
      }
      return pairs;
    } }).max, 7);
const grid = new Float32Array(GW * GH);
for (let i = 0; i < grid.length; i++) grid[i] = rnd() * 3;
bench('heat ramp 800×450 grid -> RGBA',
  () => {
    const image = new Uint8ClampedArray(GW * GH * 4);
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue;
      const [r, g, b, a] = heatColor(grid[i] / 3);
      image.set([r, g, b, Math.round(a * 0.75)], i * 4);
    }
    return image[0];
  },
  () => heatRamp(grid, 3, 0.75)[0], 9);

// --- COG paint: 2048x2048 preview ---
const PN = 2048 * 2048;
const bandVals = new Float32Array(PN), maskVals = new Uint8Array(PN);
for (let i = 0; i < PN; i++) { bandVals[i] = rnd() * 0.6; maskVals[i] = 2 + (i % 7); }
const MASK_OK = [2, 4, 5, 6, 7];
bench('paint single band 2048² masked (JS, optimized)',
  () => {
    const pixels = new Uint8ClampedArray(PN * 4);
    for (let i = 0; i < PN; i++) {
      const v = bandVals[i], p = i * 4;
      if (!Number.isFinite(v)) { pixels[p + 3] = 0; continue; }
      pixels[p] = Math.round(Math.max(0, Math.min(1, v / 0.6)) * 255);
      pixels[p + 1] = pixels[p]; pixels[p + 2] = pixels[p];
      pixels[p + 3] = MASK_OK.includes(maskVals[i]) ? 255 : 0;
    }
    return pixels[0];
  },
  () => paintBand(bandVals, { lo: 0, hi: 0.6, mask: maskVals, maskValues: MASK_OK })[0], 5);
bench('range scan 2048² (auto-stretch)',
  () => {
    let lo = Infinity, hi = -Infinity;
    for (const v of bandVals) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return lo + hi;
  },
  () => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < PN; i++) { const v = bandVals[i]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    return lo + hi;
  }, 5);
const rgbVals = new Float32Array(PN * 3);
for (let i = 0; i < PN * 3; i++) rgbVals[i] = rnd() * 3000;
bench('paint RGB 2048² gamma=2.2 masked (JS LUT)',
  () => {
    const pixels = new Uint8ClampedArray(PN * 4);
    for (let i = 0; i < PN; i++) {
      const p = i * 4;
      let valid = MASK_OK.includes(maskVals[i]);
      for (let c = 0; c < 3; c++) {
        const v = rgbVals[i * 3 + c];
        if (!Number.isFinite(v)) valid = false;
        const q = Math.max(0, Math.min(1, v / 3000));
        pixels[p + c] = Math.round(q ** (1 / 2.2) * 255);
      }
      pixels[p + 3] = valid ? 255 : 0;
    }
    return pixels[0];
  },
  () => paintRGB(rgbVals, { stretches: [[0, 3000], [0, 3000], [0, 3000]], gamma: 2.2,
    mask: maskVals, maskValues: MASK_OK })[0], 5);

// --- terrain mesh: 256x256 DEM, hillshade, 4 LODs ---
const TW = 256, TH = 256, TN = TW * TH, elev = new Float32Array(TN);
for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++)
  elev[y * TW + x] = 1000 + 800 * Math.sin(x / 30) * Math.cos(y / 25) + rnd() * 20;
let obsMin = Infinity, obsMax = -Infinity;
for (const v of elev) { if (v < obsMin) obsMin = v; if (v > obsMax) obsMax = v; }
bench('terrain mesh+LOD 256² hillshade (JS, preallocated)',
  () => { // pre-change: push() into plain arrays, trig per vertex
    const [w, s, e, n] = [44, 29, 54, 35], min = obsMin, max = obsMax, escale = 0.00002;
    const az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180;
    const dLon = (e - w) * Math.PI / 180 / (TW - 1), dLat = (n - s) * Math.PI / 180 / (TH - 1);
    const p = [], c = [];
    const elevation = (x, y) => elev[Math.max(0, Math.min(TH - 1, y)) * TW + Math.max(0, Math.min(TW - 1, x))];
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const lon = w + (e - w) * x / (TW - 1), lat = n - (n - s) * y / (TH - 1);
      const lo = lon * Math.PI / 180, la = lat * Math.PI / 180, v = elev[y * TW + x];
      const t = (v - min) / (max - min), r = 1.001 + (v - obsMin) * escale, k = Math.cos(la);
      const dx = Math.max(1, 6371008.8 * Math.max(1e-6, Math.abs(k)) * Math.abs(dLon));
      const dy = Math.max(1, 6371008.8 * Math.abs(dLat));
      const dzdx = (elevation(x + 1, y) - elevation(x - 1, y)) / (2 * dx);
      const dzdy = (elevation(x, y - 1) - elevation(x, y + 1)) / (2 * dy);
      const slope = Math.atan(Math.hypot(dzdx, dzdy)), aspect = Math.atan2(dzdy, -dzdx);
      const illum = Math.sin(alt) * Math.cos(slope) + Math.cos(alt) * Math.sin(slope) * Math.cos(az - aspect);
      const shade = 0.25 + 0.75 * Math.max(0, illum);
      p.push(r * k * Math.sin(lo), r * Math.sin(la), r * k * Math.cos(lo));
      c.push((0.18 + 0.68 * t) * shade, (0.34 + 0.42 * (1 - t)) * shade, (0.16 + 0.12 * (1 - t)) * shade);
    }
    const lods = [];
    for (const step of [1, 2, 4, 8]) {
      const indices = [];
      for (let y = 0; y < TH - 1; y += step) for (let x = 0; x < TW - 1; x += step) {
        const x2 = Math.min(TW - 1, x + step), y2 = Math.min(TH - 1, y + step);
        const a = y * TW + x, b = y2 * TW + x, cc = y * TW + x2, d = y2 * TW + x2;
        indices.push(a, b, cc, b, d, cc);
      }
      lods.push(new Uint16Array(indices));
    }
    return p[0] + lods[0].length + new Float32Array(p).length + new Float32Array(c).length;
  },
  () => {
    const m = buildTerrainMesh({ values: elev, valid: null, width: TW, height: TH,
      bounds: [44, 29, 54, 35], min: obsMin, max: obsMax, observedMin: obsMin,
      mode: 'globe', elevationScale: 0.00002, hillshade: true });
    return m.p[0] + m.lods[0].length;
  }, 7);

// --- unchanged JS (WASM prototype was not faster; see BENCHMARK.md) ---
const NG = 10000, path = [];
for (let i = 0; i < NG; i++) path.push([44 + i * 0.001, 31 + Math.sin(i / 100)]);
bench('geodesic path+area 10k vertices (unchanged JS)',
  () => pathLength(path) + polygonArea(path),
  () => pathLength(path) + polygonArea(path), 9);

// --- per-frame core math (existing micro-bench) ---
{
  const N = 200000, t0 = performance.now();
  for (let i = 0; i < N; i++) {
    core.visibleTiles(51.3890 + (i % 100) * 0.001, 35.6892, 12, 1600, 900);
    core.project(51.3890, 35.6892, 12);
  }
  console.log(`\nvisible_tiles+project: ${((performance.now() - t0) / N * 1000).toFixed(2)} µs/frame (${N} iterations)`);
}
