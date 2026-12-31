import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCALES, localeStrings, formatNumber, applyLocale, pointsFromGeoJSON,
  parseCSV, csvToGeoJSON, clusterPoints, heatmapIntensity, heatColor, heatRamp,
  haversine, pathLength, polygonArea, formatDistance, formatArea,
  DrawSession, spectralProfileFromLayers, spectralChartSVG,
  lonLatToTile, tilePackPlan, downloadTilePack, offlineTileProvider,
  validateMapSpec, applyMapSpec, auditAccessibility
} from '../demo/extras.js';
import { createMapBloodComponent as createReact } from '../demo/react.js';
import { createMapBloodComponent as createVue } from '../demo/vue.js';
import { MapBlood, loadCore } from '../demo/mapblood.js';
import { readFileSync } from 'node:fs';

const fc = coords => ({
  type: 'FeatureCollection',
  features: coords.map(([lon, lat], i) => ({
    type: 'Feature', properties: { id: i, weight: i + 1 },
    geometry: { type: 'Point', coordinates: [lon, lat] }
  }))
});
const project = (lon, lat) => [(lon - 51) * 1000, (36 - lat) * 1000];

test('core exposes locale/a11y/tile-provider hooks', () => {
  assert.equal(typeof MapBlood.prototype.setTileProvider, 'function');
  const map = Object.create(MapBlood.prototype);
  Object.assign(map, { tiles: new Map(), gl: { deleteTexture() {} },
    schedule() {}, dirty: false });
  assert.throws(() => map.setTileProvider('nope'), /must be a function/);
  const provider = async () => new Blob(['x']);
  map.setTileProvider(provider, 'offline');
  assert.equal(map.tileProvider, provider);
  assert.equal(map.attribution, 'offline');
});

test('Persian locale strings, digits and RTL application', () => {
  assert.equal(localeStrings('fa').dir, 'rtl');
  assert.equal(localeStrings('fa-IR').zoomIn, LOCALES.fa.zoomIn);
  assert.equal(localeStrings('xx').dir, 'ltr');
  assert.match(formatNumber(1234, 'fa'), /۱/);
  const el = { attrs: {}, textContent: '',
    getAttribute(k) { return k === 'data-i18n' ? 'zoomIn' : this.attrs[k]; },
    setAttribute(k, v) { this.attrs[k] = v; } };
  const root = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
    querySelectorAll: sel => sel === '[data-i18n]' ? [el] : [] };
  applyLocale(root, 'fa');
  assert.equal(root.attrs.dir, 'rtl');
  assert.equal(root.attrs.lang, 'fa');
  assert.equal(el.textContent, LOCALES.fa.zoomIn);
});

test('pointsFromGeoJSON handles Point, MultiPoint and junk', () => {
  const points = pointsFromGeoJSON({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [51, 35] } },
    { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: [[52, 36], [53, 37]] } },
    { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
    { type: 'Feature', properties: {}, geometry: null }
  ] });
  assert.equal(points.length, 3);
});

test('clustering groups nearby points and keeps loners single', () => {
  const points = pointsFromGeoJSON(fc(
    [[51.001, 35.999], [51.002, 35.998], [51.003, 35.997], [51.5, 35.5]]));
  const clusters = clusterPoints(points, project, { radius: 60 });
  const big = clusters.find(c => c.isCluster);
  assert.equal(big.count, 3);
  assert.ok(Math.abs(big.lon - 51.002) < 1e-9);
  assert.equal(clusters.filter(c => !c.isCluster).length, 1);
  assert.throws(() => clusterPoints(points, project, { radius: 0 }), /positive/);
  // A huge radius collapses everything into one cluster.
  assert.equal(clusterPoints(points, project, { radius: 1e6 }).length, 1);
});

test('heatmap intensity peaks at dense points and respects weights', () => {
  const points = pointsFromGeoJSON(fc([[51.1, 35.9], [51.101, 35.899], [51.4, 35.6]]));
  const { data, max, width } = heatmapIntensity(points, project,
    { width: 600, height: 600, radius: 20 });
  assert.ok(max > 1.5);
  const peak = data.indexOf(max);
  assert.ok(Math.abs(peak % width - 100) < 5);
  assert.deepEqual(heatColor(0).slice(0, 3), [0, 0, 255]);
  assert.deepEqual(heatColor(1).slice(0, 3), [255, 0, 0]);
  assert.equal(heatColor(0)[3], 0);
});

test('CSV parsing: quotes, semicolons, Persian headers, skipped rows', () => {
  const { headers, rows } = parseCSV('name;lon;lat\n"a;b";51.4;35.7\nc;52;36\n');
  assert.deepEqual(headers, ['name', 'lon', 'lat']);
  assert.equal(rows[0].name, 'a;b');
  const geojson = csvToGeoJSON(
    'نام,طول,عرض,ndvi\nمزرعه ۱,48.28,31.03,0.62\nبد,999,31,0.1\nمزرعه ۲,48.30,31.05,0.55\n');
  assert.equal(geojson.features.length, 2);
  assert.equal(geojson.skipped, 1);
  assert.deepEqual(geojson.features[0].geometry.coordinates, [48.28, 31.03]);
  assert.equal(geojson.features[0].properties.ndvi, 0.62);
  assert.throws(() => csvToGeoJSON('a,b\n1,2\n'), /longitude\/latitude/);
  const named = csvToGeoJSON('east,north\n51,35\n',
    { lonColumn: 'east', latColumn: 'north' });
  assert.equal(named.features.length, 1);
});

test('measurement: haversine, path, spherical area, fa formatting', () => {
  // One degree of latitude is ~111.19 km.
  assert.ok(Math.abs(haversine([51, 35], [51, 36]) - 111195) < 50);
  assert.ok(Math.abs(pathLength([[51, 35], [51, 36], [51, 37]]) - 222390) < 100);
  // 0.01° x 0.01° cell near Tehran ≈ 1.11 km x 0.91 km ≈ 1.01 km².
  const area = polygonArea([[51, 35], [51.01, 35], [51.01, 35.01], [51, 35.01]]);
  assert.ok(area > 0.95e6 && area < 1.07e6, String(area));
  assert.match(formatDistance(2500, 'fa'), /کیلومتر/);
  assert.match(formatDistance(250, 'en'), /250 m/);
  assert.match(formatArea(25000, 'fa'), /هکتار/);
  assert.match(formatArea(2.5e6, 'en'), /km²/);
});

test('DrawSession edit operations and GeoJSON output', () => {
  const s = new DrawSession('polygon');
  s.addPoint([51, 35]); s.addPoint([51.01, 35]); s.addPoint([51.01, 35.01]);
  assert.equal(s.valid, true);
  s.moveVertex(2, [51, 35.01]);
  const feature = s.finish();
  assert.equal(feature.geometry.type, 'Polygon');
  assert.deepEqual(feature.geometry.coordinates[0][0],
    feature.geometry.coordinates[0].at(-1)); // closed ring
  assert.ok(feature.properties.areaM2 > 0);
  s.removeVertex(0);
  assert.equal(s.valid, false);
  assert.equal(s.toGeoJSON(), null);
  s.undo();
  assert.equal(s.coords.length, 1);
  const line = new DrawSession('line');
  line.addPoint([51, 35]); line.addPoint([51, 36]);
  assert.ok(Math.abs(line.measurements().length - 111195) < 50);
  assert.throws(() => new DrawSession('circle'), /point, line or polygon/);
});

test('spectral profile merges handles and renders an SVG chart', () => {
  const rgb = { id: 'rgb', spectralProfile: () => ({ points: [
    { band: 3, value: 0.42 }, { band: 2, value: 0.08 }] }) };
  const single = { id: 'cwc', inspect: () => ({ value: 1.2, band: 0 }) };
  const empty = { id: 'x', inspect: () => null };
  const profile = spectralProfileFromLayers([rgb, single, empty], 48.28, 31.03,
    { locale: 'fa', labels: { 2: 'B04', 3: 'B08' } });
  assert.deepEqual(profile.points.map(p => p.band), [0, 2, 3]);
  assert.equal(profile.points[1].label, 'B04');
  const svg = spectralChartSVG(profile, { locale: 'fa' });
  assert.match(svg, /<svg/);
  assert.match(svg, /پروفایل طیفی/);
  assert.match(svg, /B08/);
  assert.match(spectralChartSVG({ points: [] }, { locale: 'fa' }), /داده‌ای نیست/);
  // Labels are escaped, not injected.
  const evil = spectralChartSVG({ points: [{ label: '<script>', value: 1 }] });
  assert.doesNotMatch(evil, /<script>/);
});

test('tile pack planning is bounded and correct', () => {
  assert.deepEqual(lonLatToTile(0, 0, 1), [1, 1]);
  const plan = tilePackPlan({ bounds: [51.3, 35.65, 51.45, 35.75],
    minZoom: 12, maxZoom: 13,
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' });
  assert.ok(plan.count > 0 && plan.count < 100);
  assert.match(plan.tiles[0].url, /\/12\/\d+\/\d+\.png$/);
  assert.throws(() => tilePackPlan({ bounds: [44, 25, 63, 40],
    minZoom: 10, maxZoom: 16, tileUrl: 'https://x/{z}/{x}/{y}.png' }),
    /exceeds maxTiles/);
  assert.throws(() => tilePackPlan({ bounds: [51, 35, 51, 36],
    minZoom: 1, maxZoom: 2, tileUrl: 'https://x/{z}/{x}/{y}' }), /bounds/);
});

test('offline pack download + provider round-trip with fake Cache Storage', async () => {
  const store = new Map();
  const cachesImpl = { open: async () => ({
      put: async (url, response) => store.set(url, await response.text()),
      match: async url => store.has(url)
        ? { blob: async () => new Blob([store.get(url)]) } : undefined
    }),
    delete: async () => { store.clear(); return true; } };
  const plan = tilePackPlan({ bounds: [51.38, 35.68, 51.40, 35.70],
    minZoom: 14, maxZoom: 14, tileUrl: 'https://tiles.example/{z}/{x}/{y}.png' });
  const fetchImpl = async url => url.includes('/14/')
    ? { ok: true, text: async () => `tile:${url}` } : { ok: false, status: 404 };
  const progress = [];
  const result = await downloadTilePack(plan,
    { cachesImpl, fetchImpl, onProgress: p => progress.push(p) });
  assert.equal(result.downloaded, plan.count);
  assert.equal(result.failed, 0);
  assert.equal(progress.at(-1).done, plan.count);
  const provider = offlineTileProvider(
    { tileUrl: 'https://tiles.example/{z}/{x}/{y}.png', cachesImpl });
  const tile = plan.tiles[0];
  const blob = await provider(tile.z, tile.x, tile.y);
  assert.match(await blob.text(), /tile:https/);
  await assert.rejects(() => provider(14, 0, 0), /not in pack/);
});

test('map spec validation rejects bad shapes with clear paths', () => {
  assert.throws(() => validateMapSpec(null), /JSON object/);
  assert.throws(() => validateMapSpec({ version: 2 }), /version must be 1/);
  assert.throws(() => validateMapSpec({ basemap: { type: 'globe' } }), /basemap\.type/);
  assert.throws(() => validateMapSpec({ layers: [{ type: 'mvt' }] }), /layers\[0\]\.type/);
  assert.throws(() => validateMapSpec({ layers: [
    { id: 'a', type: 'geojson', data: fc([]) },
    { id: 'a', type: 'geojson', data: fc([]) }] }), /duplicate/);
  assert.throws(() => validateMapSpec({ layers: [{ type: 'cog' }] }), /needs url/);
  const ok = validateMapSpec({ center: [51, 35], zoom: 9, locale: 'fa',
    layers: [{ type: 'csv', data: 'lon,lat\n51,35\n' }] });
  assert.equal(ok.layers[0].id, 'layer-1');
});

test('applyMapSpec renders basemap, view and layers from JSON', async () => {
  const calls = [];
  const fakeMap = {
    zoom: 5,
    setView: (c, z) => calls.push(['setView', c, z]),
    setTileUrl: (u, a) => calls.push(['setTileUrl', u, a]),
    addLayer: data => { calls.push(['addLayer', data.features.length]);
      return { remove: () => calls.push(['removeGeojson']) }; },
    addRasterLayer: o => { calls.push(['raster', o.id]);
      return { id: o.id, remove() {} }; },
    addCOGLayer: async o => { calls.push(['cog', o.id, o.band]);
      return { id: o.id, remove() {} }; }
  };
  // cluster/csv layers need a DOM overlay; stub them via geojson/raster/cog here
  // and cover cluster/csv DOM paths in the headless-browser check.
  const result = await applyMapSpec(fakeMap, {
    version: 1, center: [48.28, 31.03], zoom: 11, locale: 'fa',
    basemap: { type: 'tile', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '© OpenStreetMap contributors' },
    layers: [
      { id: 'fields', type: 'geojson', data: fc([[48.28, 31.03]]) },
      { id: 'ndvi', type: 'raster', url: 'https://x/ndvi.png',
        bounds: [48, 30.8, 48.6, 31.3], opacity: 0.8 },
      { id: 'cwc', type: 'cog', url: 'https://x/cwc.tif', band: 0,
        profileBands: [0, 1, 2] }
    ]
  });
  assert.deepEqual(calls[0], ['setView', [48.28, 31.03], 11]);
  assert.equal(calls[1][0], 'setTileUrl');
  assert.deepEqual([...result.layers.keys()], ['fields', 'ndvi', 'cwc']);
  result.remove();
  assert.ok(calls.some(c => c[0] === 'removeGeojson'));
});

test('accessibility audit flags unlabelled controls, passes clean ones', () => {
  const el = (tag, attrs = {}, text = '') => ({
    tagName: tag.toUpperCase(), id: attrs.id || '', textContent: text,
    tabIndex: attrs.tabindex ?? -1,
    getAttribute: k => attrs[k] ?? null,
    hasAttribute: k => k in attrs,
    closest: () => null
  });
  const bad = { querySelectorAll: sel => ({
    canvas: [el('canvas')], button: [el('button')],
    'input, select, textarea': [el('input')], img: [el('img')],
    '[tabindex]': [el('div', { tabindex: '3' })]
  }[sel] || []), querySelector: () => null };
  const rules = auditAccessibility(bad).map(i => i.rule);
  assert.deepEqual(rules.sort(), ['button-label', 'canvas-focusable',
    'canvas-label', 'canvas-role', 'img-alt', 'input-label', 'positive-tabindex']);
  const good = { querySelectorAll: sel => ({
    canvas: [el('canvas', { role: 'application', 'aria-label': 'map', tabindex: '0' })],
    button: [el('button', { 'aria-label': 'Zoom in' })],
    'input, select, textarea': [el('input', { 'aria-label': 'COG URL' })],
    img: [el('img', { alt: '' })], '[tabindex]': []
  }[sel] || []), querySelector: () => null };
  assert.deepEqual(auditAccessibility(good), []);
});

test('React wrapper mounts, forwards events and destroys on unmount', async () => {
  const effects = [];
  const fakeReact = {
    useRef: init => ({ current: init }),
    useEffect: (fn, deps) => effects.push({ fn, deps }),
    createElement: (type, props) => ({ type, props })
  };
  let destroyed = false, ready = null;
  class FakeMap {
    constructor(canvas, core, opts) { this.opts = opts; this.handlers = {}; }
    on(type, fn) { this.handlers[type] = fn; }
    setView() {}
    destroy() { destroyed = true; }
  }
  const Component = createReact(fakeReact,
    { MapBlood: FakeMap, loadCore: async () => ({}) });
  const element = Component({ coreUrl: './core.wasm', center: [51, 35],
    zoom: 9, locale: 'fa', onReady: m => { ready = m; } });
  assert.equal(element.type, 'canvas');
  assert.equal(element.props.role, 'application');
  // Simulate React: run mount effect with the canvas ref attached.
  element.props.ref.current = { tagName: 'CANVAS' };
  const cleanup = effects[0].fn();
  await new Promise(r => setImmediate(r));
  assert.ok(ready instanceof FakeMap);
  assert.equal(ready.opts.locale, 'fa');
  cleanup();
  assert.equal(destroyed, true);
});

test('Vue wrapper mounts, emits ready/move and destroys on unmount', async () => {
  let destroyed = false;
  class FakeMap {
    constructor(canvas, core, opts) { this.opts = opts; this.handlers = {}; }
    on(type, fn) { this.handlers[type] = fn; }
    setView() {} setZoom() {}
    destroy() { destroyed = true; }
  }
  const fakeVue = { h: (type, props) => ({ type, props }),
    defineComponent: c => c };
  const component = createVue(fakeVue,
    { MapBlood: FakeMap, loadCore: async () => ({}) });
  assert.equal(component.name, 'MapBloodMap');
  assert.equal(component.render().type, 'canvas');
  const emitted = [];
  const vm = { ...component.data(), coreUrl: './core.wasm',
    center: [51, 35], zoom: 9, locale: 'fa',
    $refs: { canvas: {} }, $emit: (name, arg) => emitted.push([name, arg]) };
  await component.mounted.call(vm);
  assert.equal(emitted[0][0], 'ready');
  assert.equal(vm.map.opts.locale, 'fa');
  vm.map.handlers.move({ center: [51, 35], zoom: 9 });
  assert.equal(emitted[1][0], 'move');
  component.beforeUnmount.call(vm);
  assert.equal(destroyed, true);
  assert.equal(vm.map, null);
});

test('capillaryPageHTML emits a standalone page with the manifest embedded', async () => {
  const { capillaryPageHTML } = await import('../demo/extras.js');
  const html = capillaryPageHTML({ variable: 'CWC', frames: [] }, { title: 'Cube <x>' });
  assert.match(html, /addCapillaryCube/);
  assert.match(html, /"variable":"CWC"/);
  assert.doesNotMatch(html, /Cube <x>/);
  assert.throws(() => capillaryPageHTML(null), TypeError);
});

test('cluster/heatmap Blood-core path matches JS fallback', async () => {
  const core = await loadCore(readFileSync(new URL('../demo/core.wasm', import.meta.url)));
  const points = [];
  for (let i = 0; i < 500; i++)
    points.push({ lon: 44 + (i * 37 % 100) / 10, lat: 29 + (i * 53 % 60) / 10,
      properties: { w: 1 + (i % 5) } });
  const batchProject = pairs => {
    for (let i = 0; i < pairs.length; i += 2) {
      const [x, y] = project(pairs[i], pairs[i + 1]);
      pairs[i] = x; pairs[i + 1] = y;
    }
    return pairs;
  };
  const sig = cs => cs.map(c => [c.isCluster, c.count, c.lon.toFixed(9), c.lat.toFixed(9),
    c.x.toFixed(6), c.y.toFixed(6)].join(',')).sort().join('|');
  assert.equal(
    sig(clusterPoints(points, project, { radius: 60, core, batchProject })),
    sig(clusterPoints(points, project, { radius: 60 })));
  // Older core without batch exports: JS fallback, same result.
  assert.equal(
    sig(clusterPoints(points, project, { radius: 60, core: {}, batchProject })),
    sig(clusterPoints(points, project, { radius: 60 })));
  const opts = { width: 200, height: 150, radius: 12, weight: 'w' };
  const js = heatmapIntensity(points, project, opts);
  const wasm = heatmapIntensity(points, project, { ...opts, core, batchProject });
  assert.ok(Math.abs(js.max - wasm.max) < 1e-5);
  let diff = 0;
  for (let i = 0; i < js.data.length; i++) diff = Math.max(diff, Math.abs(js.data[i] - wasm.data[i]));
  assert.ok(diff < 1e-5, `heat diff ${diff}`);
});

test('heatRamp LUT matches heatColor within quantization', () => {
  const grid = new Float32Array([0, 0.5, 1, 2, 3]);
  const image = heatRamp(grid, 3, 0.75);
  assert.equal(image.length, 20);
  assert.equal(image[3], 0);
  for (let i = 1; i < grid.length; i++) {
    const [r, g, b, a] = heatColor(grid[i] / 3);
    const expected = [r, g, b, Math.round(a * 0.75)];
    for (let k = 0; k < 4; k++)
      assert.ok(Math.abs(image[i * 4 + k] - expected[k]) <= 2, `cell ${i} channel ${k}`);
  }
  assert.deepEqual([...heatRamp(grid, 0)], new Array(20).fill(0));
});
