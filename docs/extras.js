// MapBlood extras — optional, lazily imported features that must not
// grow the dependency-free core (30 KB gzip budget). Import what you
// need: `import { addClusterLayer } from 'mapblood/extras'`.
//
// Everything here is framework-free. Pure helpers (clustering, CSV,
// measurement, spec validation, tile-pack planning, spectral charts)
// run in Node and are unit-tested; DOM helpers attach a 2D overlay
// canvas synced to the map through its `onFrame` hook.

// ---------------------------------------------------------------- i18n
export const LOCALES = {
  en: {
    dir: 'ltr', zoomIn: 'Zoom in', zoomOut: 'Zoom out', reset: 'Reset view',
    locate: 'Locate me', fullscreen: 'Fullscreen', export: 'Export map',
    map: 'Interactive map; arrow keys pan, + and - zoom, Home resets',
    cluster: 'points', distance: 'Distance', area: 'Area', perimeter: 'Perimeter',
    drawPoint: 'Draw point', drawLine: 'Measure distance', drawPolygon: 'Measure area',
    finish: 'Finish (Enter or double-click)', cancel: 'Cancel (Esc)',
    offline: 'Download offline tiles', spectral: 'Spectral profile',
    band: 'Band', value: 'Value', noData: 'No data at this pixel',
    attribution: 'Attribution'
  },
  fa: {
    dir: 'rtl', zoomIn: 'بزرگ‌نمایی', zoomOut: 'کوچک‌نمایی', reset: 'بازنشانی نما',
    locate: 'موقعیت من', fullscreen: 'تمام‌صفحه', export: 'خروجی گرفتن از نقشه',
    map: 'نقشه تعاملی؛ با کلیدهای جهت‌دار حرکت کنید، با + و - بزرگ‌نمایی، Home بازنشانی',
    cluster: 'نقطه', distance: 'فاصله', area: 'مساحت', perimeter: 'محیط',
    drawPoint: 'ترسیم نقطه', drawLine: 'اندازه‌گیری فاصله', drawPolygon: 'اندازه‌گیری مساحت',
    finish: 'پایان (Enter یا دوبار کلیک)', cancel: 'لغو (Esc)',
    offline: 'دانلود کاشی‌های آفلاین', spectral: 'پروفایل طیفی',
    band: 'باند', value: 'مقدار', noData: 'در این پیکسل داده‌ای نیست',
    attribution: 'منبع داده'
  }
};

export function localeStrings(locale = 'en') {
  return LOCALES[locale] || LOCALES[String(locale).split('-')[0]] || LOCALES.en;
}

export function formatNumber(value, locale = 'en', options = {}) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : locale, options).format(value);
}

// Apply a locale to a controls container: sets dir/lang and translates
// elements carrying data-i18n (text) or data-i18n-aria (aria-label).
export function applyLocale(root, locale = 'en') {
  const strings = localeStrings(locale);
  if (root?.setAttribute) {
    root.setAttribute('dir', strings.dir);
    root.setAttribute('lang', locale);
  }
  for (const el of root?.querySelectorAll?.('[data-i18n]') || []) {
    const key = el.getAttribute('data-i18n');
    if (strings[key]) el.textContent = strings[key];
  }
  for (const el of root?.querySelectorAll?.('[data-i18n-aria]') || []) {
    const key = el.getAttribute('data-i18n-aria');
    if (strings[key]) el.setAttribute('aria-label', strings[key]);
  }
  return strings;
}

// ------------------------------------------------------- points / CSV
export function pointsFromGeoJSON(data) {
  const features = data?.type === 'FeatureCollection' ? data.features
    : data?.type === 'Feature' ? [data] : [];
  const points = [];
  for (const feature of features) {
    const g = feature?.geometry;
    if (g?.type === 'Point' && g.coordinates?.length >= 2) {
      const [lon, lat] = g.coordinates;
      if (Number.isFinite(lon) && Number.isFinite(lat))
        points.push({ lon, lat, properties: feature.properties || {}, feature });
    } else if (g?.type === 'MultiPoint') {
      for (const [lon, lat] of g.coordinates || [])
        if (Number.isFinite(lon) && Number.isFinite(lat))
          points.push({ lon, lat, properties: feature.properties || {}, feature });
    }
  }
  return points;
}

// Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF,
// and delimiter auto-detection (comma, semicolon or tab).
export function parseCSV(text, options = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new TypeError('CSV text is required');
  const firstLine = text.slice(0, text.search(/\r?\n/) === -1 ? text.length : text.search(/\r?\n/));
  const delimiter = options.delimiter ||
    [';', '\t', ','].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some(cell => cell.trim() !== '')) rows.push(row);
  if (rows.length < 2) throw new Error('CSV needs a header row and at least one data row');
  const headers = rows[0].map(h => h.trim());
  return {
    headers,
    rows: rows.slice(1).map(cells =>
      Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? '').trim()])))
  };
}

const LON_COLUMNS = ['lon', 'lng', 'long', 'longitude', 'x', 'طول', 'طول جغرافیایی'];
const LAT_COLUMNS = ['lat', 'latitude', 'y', 'عرض', 'عرض جغرافیایی'];

// CSV text -> GeoJSON FeatureCollection of points. Coordinate columns
// are auto-detected (English and Persian headers) or named explicitly.
// Rows with invalid coordinates are skipped and counted in `skipped`.
export function csvToGeoJSON(text, options = {}) {
  const { headers, rows } = parseCSV(text, options);
  const find = (wanted, candidates) => wanted ||
    headers.find(h => candidates.includes(h.toLowerCase()));
  const lonColumn = find(options.lonColumn, LON_COLUMNS);
  const latColumn = find(options.latColumn, LAT_COLUMNS);
  if (!lonColumn || !latColumn)
    throw new Error(`CSV needs longitude/latitude columns (found: ${headers.join(', ')}); ` +
      'pass lonColumn/latColumn to name them');
  const features = [];
  let skipped = 0;
  for (const row of rows) {
    const lon = Number(row[lonColumn]), lat = Number(row[latColumn]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
        lon < -180 || lon > 180 || lat < -90 || lat > 90) { skipped++; continue; }
    const properties = { ...row };
    for (const key of Object.keys(properties)) {
      const n = Number(properties[key]);
      if (properties[key] !== '' && Number.isFinite(n)) properties[key] = n;
    }
    features.push({ type: 'Feature', properties,
      geometry: { type: 'Point', coordinates: [lon, lat] } });
  }
  return { type: 'FeatureCollection', features, skipped,
    lonColumn, latColumn };
}

// ------------------------------------------------- clustering / heat
// Blood-core batch helpers. `core` is the object from loadCore();
// older core.wasm builds lack cluster_keys/heat_splat, in which case
// these return null and the JS implementations below are used.
function coreClusterKeys(core, xy, radius) {
  const ex = core?.exports;
  if (typeof ex?.cluster_keys !== 'function' || !core.scratch) return null;
  const n = xy.length / 2, keys = new Float64Array(n);
  const p = core.scratch(xy.byteLength + keys.byteLength + 64);
  new Float64Array(ex.memory.buffer, p, xy.length).set(xy);
  const kPtr = p + xy.byteLength + 64;
  ex.cluster_keys(p, xy.length, radius, kPtr, n);
  keys.set(new Float64Array(ex.memory.buffer, kPtr, n));
  return keys;
}

function coreHeatSplat(core, pts, gw, gh, radius) {
  const ex = core?.exports;
  if (typeof ex?.heat_splat !== 'function' || !core.scratch) return null;
  const gridBytes = gw * gh * 4;
  const wts = 2 * (2 * Math.ceil(radius * 1.5) + 1);
  const align8 = n => (n + 7) & ~7;
  const gOff = align8(pts.byteLength + 64), wOff = align8(gOff + gridBytes + 64);
  const p = core.scratch(wOff + wts * 8);
  new Float64Array(ex.memory.buffer, p, pts.length).set(pts);
  new Float32Array(ex.memory.buffer, p + gOff, gw * gh).fill(0);
  const max = ex.heat_splat(p, pts.length, p + gOff, gw * gh, gw, gh, radius, p + wOff, wts);
  return { data: new Float32Array(ex.memory.buffer, p + gOff, gw * gh).slice(), max };
}

// Packed grid-cell key, identical to the Blood core's cluster_keys.
const cellKey = (x, y, radius) =>
  (Math.floor(x / radius) + 33554432) * 67108864 + Math.floor(y / radius) + 33554432;

// Grid clustering in screen space. `project(lon, lat)` returns screen
// pixels (map.lonLatToScreen). Points falling in the same `radius`
// cell become one cluster at their centroid; cells with fewer than
// `minPoints` points stay individual. Re-run on view change (the
// layer helper below does that automatically). Pass
// options.batchProject (Float64Array pairs -> screen pairs, in
// place) and options.core to project/bin in the Blood core instead
// of one JS call per point.
export function clusterPoints(points, project, options = {}) {
  const radius = options.radius ?? 60;
  const minPoints = options.minPoints ?? 2;
  if (!Number.isFinite(radius) || radius <= 0) throw new TypeError('radius must be positive');
  const cells = new Map();
  const add = (point, x, y, key) => {
    const member = { ...point, x, y };
    const arr = cells.get(key);
    if (arr) arr.push(member); else cells.set(key, [member]);
  };
  if (options.batchProject) {
    const pairs = new Float64Array(points.length * 2);
    points.forEach((p, i) => { pairs[i * 2] = p.lon; pairs[i * 2 + 1] = p.lat; });
    options.batchProject(pairs);
    const keys = coreClusterKeys(options.core, pairs, radius);
    points.forEach((p, i) => add(p, pairs[i * 2], pairs[i * 2 + 1],
      keys ? keys[i] : cellKey(pairs[i * 2], pairs[i * 2 + 1], radius)));
  } else {
    for (const point of points) {
      const [x, y] = project(point.lon, point.lat);
      add(point, x, y, cellKey(x, y, radius));
    }
  }
  const clusters = [];
  for (const members of cells.values()) {
    if (members.length >= minPoints) {
      let lon = 0, lat = 0, x = 0, y = 0;
      for (const p of members) { lon += p.lon; lat += p.lat; x += p.x; y += p.y; }
      const n = members.length;
      clusters.push({ isCluster: true, count: n, points: members,
        lon: lon / n, lat: lat / n, x: x / n, y: y / n });
    } else {
      for (const p of members)
        clusters.push({ isCluster: false, count: 1, points: [p], ...p });
    }
  }
  return clusters;
}

// Gaussian-splat heat intensity grid in screen space. Separable:
// exp is evaluated only for row/column weights. Pass
// options.batchProject + options.core to splat in the Blood core.
export function heatmapIntensity(points, project, options = {}) {
  const { width, height } = options;
  const radius = Math.min(80, Math.max(2, options.radius ?? 25));
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
    throw new TypeError('heatmap width/height must be positive integers');
  const weightOf = typeof options.weight === 'function' ? options.weight
    : p => Number(p.properties?.[options.weight]) || 1;
  // Screen-space (x, y, weight) triples, projected in batch if possible.
  const pts = new Float64Array(points.length * 3);
  if (options.batchProject) {
    const pairs = new Float64Array(points.length * 2);
    points.forEach((p, i) => { pairs[i * 2] = p.lon; pairs[i * 2 + 1] = p.lat; });
    options.batchProject(pairs);
    points.forEach((p, i) => {
      pts[i * 3] = pairs[i * 2]; pts[i * 3 + 1] = pairs[i * 2 + 1]; pts[i * 3 + 2] = weightOf(p);
    });
  } else {
    points.forEach((p, i) => {
      const [x, y] = project(p.lon, p.lat);
      pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = weightOf(p);
    });
  }
  const coreResult = coreHeatSplat(options.core, pts, width, height, radius);
  if (coreResult) return { ...coreResult, width, height };
  const data = new Float32Array(width * height);
  const sigma = radius / 2, reach = Math.ceil(radius * 1.5), denom = 2 * sigma * sigma;
  const wy = new Float64Array(2 * reach + 1), wx = new Float64Array(2 * reach + 1);
  let max = 0;
  for (let p = 0; p < points.length; p++) {
    const cx = pts[p * 3], cy = pts[p * 3 + 1], w = pts[p * 3 + 2];
    if (!(w > 0)) continue;
    const y0 = Math.max(0, Math.floor(cy - reach)), y1 = Math.min(height - 1, Math.floor(cy + reach));
    const x0 = Math.max(0, Math.floor(cx - reach)), x1 = Math.min(width - 1, Math.floor(cx + reach));
    if (x1 < x0 || y1 < y0) continue;
    for (let y = y0; y <= y1; y++) wy[y - y0] = Math.exp(-((y - cy) ** 2) / denom);
    for (let x = x0; x <= x1; x++) wx[x - x0] = Math.exp(-((x - cx) ** 2) / denom);
    for (let y = y0; y <= y1; y++) {
      const rowW = w * wy[y - y0], row = y * width;
      for (let x = x0; x <= x1; x++) {
        const v = rowW * wx[x - x0];
        if (v < 0.001) continue;
        const i = row + x;
        data[i] += v;
        if (data[i] > max) max = data[i];
      }
    }
  }
  return { data, max, width, height };
}

// Blue -> cyan -> green -> yellow -> red heat ramp; q in [0, 1].
export function heatColor(q) {
  const stops = [[0, 0, 255], [0, 255, 255], [0, 200, 0], [255, 255, 0], [255, 0, 0]];
  const t = Math.max(0, Math.min(1, q)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t)), f = t - i;
  const rgb = stops[i].map((c, k) => Math.round(c + (stops[i + 1][k] - c) * f));
  return [...rgb, Math.round(255 * Math.min(1, q * 1.6))];
}

// Whole-grid heat ramp to RGBA bytes via a 256-entry LUT (measured
// faster than a WASM ramp once copy-in/out is counted).
export function heatRamp(grid, max, opacity = 0.75) {
  const image = new Uint8ClampedArray(grid.length * 4);
  if (!max) return image;
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const [r, g, b, a] = heatColor(i / 255);
    lut.set([r, g, b, Math.round(a * opacity)], i * 4);
  }
  const scale = 255 / max;
  for (let i = 0; i < grid.length; i++) {
    const g = grid[i];
    if (!g) continue;
    let q = (g * scale + 0.5) | 0; if (q > 255) q = 255;
    const src = q * 4, dst = i * 4;
    image[dst] = lut[src]; image[dst + 1] = lut[src + 1];
    image[dst + 2] = lut[src + 2]; image[dst + 3] = lut[src + 3];
  }
  return image;
}

// ------------------------------------------------------ measurement
const EARTH_R = 6371008.8;
const rad = deg => deg * Math.PI / 180;

export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += haversine(coords[i - 1], coords[i]);
  return total;
}

// Spherical polygon area (Chamberlain–Duquette), ring need not close.
export function polygonArea(coords) {
  if (coords.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < coords.length; i++) {
    const [lon1, lat1] = coords[i];
    const [lon2, lat2] = coords[(i + 1) % coords.length];
    total += rad(lon2 - lon1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs(total * EARTH_R * EARTH_R / 2);
}

export function formatDistance(metres, locale = 'en') {
  if (!Number.isFinite(metres)) return '—';
  const fa = locale === 'fa';
  if (metres < 1000)
    return `${formatNumber(Math.round(metres), locale)} ${fa ? 'متر' : 'm'}`;
  return `${formatNumber(metres / 1000, locale, { maximumFractionDigits: 2 })} ${fa ? 'کیلومتر' : 'km'}`;
}

export function formatArea(m2, locale = 'en') {
  if (!Number.isFinite(m2)) return '—';
  const fa = locale === 'fa';
  if (m2 < 10000)
    return `${formatNumber(Math.round(m2), locale)} ${fa ? 'متر مربع' : 'm²'}`;
  if (m2 < 1e6)
    return `${formatNumber(m2 / 10000, locale, { maximumFractionDigits: 2 })} ${fa ? 'هکتار' : 'ha'}`;
  return `${formatNumber(m2 / 1e6, locale, { maximumFractionDigits: 2 })} ${fa ? 'کیلومتر مربع' : 'km²'}`;
}

// Pure draw/edit state machine (DOM tool below drives it).
export class DrawSession {
  constructor(mode = 'line') {
    if (!['point', 'line', 'polygon'].includes(mode))
      throw new TypeError('draw mode must be point, line or polygon');
    this.mode = mode;
    this.coords = [];
    this.finished = false;
  }
  addPoint(coord) {
    if (!Array.isArray(coord) || coord.length !== 2 || !coord.every(Number.isFinite))
      throw new TypeError('coord must be [lon, lat]');
    if (this.mode === 'point') this.coords = [[...coord]];
    else this.coords.push([...coord]);
    return this.coords.length;
  }
  moveVertex(index, coord) {
    if (!this.coords[index]) throw new RangeError(`no vertex ${index}`);
    this.coords[index] = [...coord];
  }
  removeVertex(index) {
    if (!this.coords[index]) throw new RangeError(`no vertex ${index}`);
    this.coords.splice(index, 1);
  }
  undo() { return this.coords.pop() ?? null; }
  clear() { this.coords = []; this.finished = false; }
  get valid() {
    return this.mode === 'point' ? this.coords.length === 1
      : this.mode === 'line' ? this.coords.length >= 2
      : this.coords.length >= 3;
  }
  measurements() {
    const length = this.mode === 'polygon' && this.coords.length > 2
      ? pathLength([...this.coords, this.coords[0]]) : pathLength(this.coords);
    return {
      length,
      area: this.mode === 'polygon' ? polygonArea(this.coords) : 0,
      vertices: this.coords.length
    };
  }
  toGeoJSON(properties = {}) {
    if (!this.valid) return null;
    const geometry = this.mode === 'point'
      ? { type: 'Point', coordinates: [...this.coords[0]] }
      : this.mode === 'line'
        ? { type: 'LineString', coordinates: this.coords.map(c => [...c]) }
        : { type: 'Polygon',
            coordinates: [[...this.coords.map(c => [...c]), [...this.coords[0]]]] };
    const m = this.measurements();
    return { type: 'Feature', geometry,
      properties: { ...properties, lengthMetres: m.length, areaM2: m.area } };
  }
  finish(properties) {
    const feature = this.toGeoJSON(properties);
    if (feature) this.finished = true;
    return feature;
  }
}

// -------------------------------------------------- spectral profile
// Merge band values from any layer handles exposing spectralProfile()
// (COG with profileBands, RGB composite) or inspect() (single band).
export function spectralProfileFromLayers(handles, lon, lat, options = {}) {
  const points = [];
  for (const handle of handles || []) {
    if (!handle) continue;
    const profile = handle.spectralProfile?.(lon, lat);
    if (profile?.points?.length) {
      for (const p of profile.points)
        points.push({ label: options.labels?.[p.band] ?? `${localeStrings(options.locale).band} ${p.band}`,
          band: p.band, value: p.value, layer: handle.id });
      continue;
    }
    const sample = handle.inspect?.(lon, lat);
    if (sample && Number.isFinite(sample.value))
      points.push({ label: handle.id || 'value', band: sample.band ?? null,
        value: sample.value, layer: handle.id });
  }
  points.sort((a, b) => (a.band ?? 1e9) - (b.band ?? 1e9));
  return { lon, lat, points };
}

const escapeXml = s => String(s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// Small dependency-free SVG bar/line chart of a spectral profile.
export function spectralChartSVG(profile, options = {}) {
  const width = options.width ?? 280, height = options.height ?? 140;
  const locale = options.locale ?? 'en';
  const strings = localeStrings(locale);
  const pts = (profile?.points || []).filter(p => Number.isFinite(p.value));
  if (!pts.length)
    return `<svg width="${width}" height="${height}" role="img" aria-label="${escapeXml(strings.noData)}">` +
      `<text x="50%" y="50%" text-anchor="middle" fill="currentColor">${escapeXml(strings.noData)}</text></svg>`;
  const pad = { l: 38, r: 8, t: 18, b: 26 };
  const values = pts.map(p => p.value);
  let lo = Math.min(0, ...values), hi = Math.max(...values);
  if (lo === hi) hi = lo + 1;
  const x = i => pad.l + (pts.length === 1 ? (width - pad.l - pad.r) / 2
    : i * (width - pad.l - pad.r) / (pts.length - 1));
  const y = v => height - pad.b - (v - lo) / (hi - lo) * (height - pad.t - pad.b);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const title = options.title || strings.spectral;
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" ` +
    `aria-label="${escapeXml(title)}" dir="${strings.dir}">` +
    `<text x="${pad.l}" y="12" fill="currentColor" font-size="11">${escapeXml(title)}</text>` +
    `<line x1="${pad.l}" y1="${y(lo)}" x2="${width - pad.r}" y2="${y(lo)}" stroke="currentColor" opacity=".4"/>` +
    `<text x="2" y="${y(hi) + 3}" fill="currentColor" font-size="9">${escapeXml(formatNumber(hi, locale, { maximumFractionDigits: 3 }))}</text>` +
    `<text x="2" y="${y(lo) + 3}" fill="currentColor" font-size="9">${escapeXml(formatNumber(lo, locale, { maximumFractionDigits: 3 }))}</text>` +
    (pts.length > 1 ? `<polyline points="${line}" fill="none" stroke="#2f9e6e" stroke-width="2"/>` : '') +
    pts.map((p, i) =>
      `<circle cx="${x(i)}" cy="${y(p.value)}" r="3.5" fill="#2f9e6e"><title>${escapeXml(p.label)}: ${escapeXml(formatNumber(p.value, locale, { maximumFractionDigits: 4 }))}</title></circle>` +
      `<text x="${x(i)}" y="${height - 8}" text-anchor="middle" fill="currentColor" font-size="9">${escapeXml(p.label)}</text>`
    ).join('') + '</svg>';
}

export function renderSpectralProfile(element, profile, options = {}) {
  element.innerHTML = spectralChartSVG(profile, options);
  return profile;
}

// ----------------------------------------------------- offline packs
export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor((lon + 180) / 360 * n);
  const latRad = rad(Math.max(-85.05112878, Math.min(85.05112878, lat)));
  const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

// Enumerate a bounded tile pack. Refuses plans over `maxTiles` so a
// typo cannot try to download a continent.
export function tilePackPlan(options = {}) {
  const { bounds, minZoom, maxZoom, tileUrl, maxTiles = 2000 } = options;
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
      bounds[0] >= bounds[2] || bounds[1] >= bounds[3])
    throw new TypeError('bounds must be [west, south, east, north]');
  if (!Number.isInteger(minZoom) || !Number.isInteger(maxZoom) ||
      minZoom < 0 || maxZoom > 19 || minZoom > maxZoom)
    throw new TypeError('zoom range must satisfy 0 <= minZoom <= maxZoom <= 19');
  if (typeof tileUrl !== 'string' || !tileUrl.includes('{z}'))
    throw new TypeError('tileUrl template with {z}/{x}/{y} is required');
  const tiles = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const [x0, y0] = lonLatToTile(bounds[0], bounds[3], z);
    const [x1, y1] = lonLatToTile(bounds[2], bounds[1], z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      tiles.push({ z, x, y,
        url: tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y) });
      if (tiles.length > maxTiles)
        throw new RangeError(`tile pack exceeds maxTiles=${maxTiles}; shrink bounds or zoom range`);
    }
  }
  return { tiles, count: tiles.length, bounds: [...bounds], minZoom, maxZoom, tileUrl };
}

const defaultCaches = () => {
  if (typeof caches === 'undefined')
    throw new Error('Cache Storage is unavailable (needs a secure context)');
  return caches;
};

// Download a planned pack into Cache Storage. `cachesImpl`/`fetchImpl`
// are injectable for tests. Returns per-tile success/failure counts.
export async function downloadTilePack(plan, options = {}) {
  const cacheName = options.cacheName || 'mapblood-offline';
  const cache = await (options.cachesImpl || defaultCaches()).open(cacheName);
  const fetchImpl = options.fetchImpl || fetch;
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 4));
  let done = 0, failed = 0, index = 0;
  const worker = async () => {
    while (index < plan.tiles.length) {
      const tile = plan.tiles[index++];
      try {
        const response = await fetchImpl(tile.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await cache.put(tile.url, response);
        done++;
      } catch { failed++; }
      options.onProgress?.({ done, failed, total: plan.tiles.length });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { cacheName, downloaded: done, failed, total: plan.tiles.length };
}

// Tile provider for map.setTileProvider(): serves the cached pack,
// optionally falling back to the network template when online.
export function offlineTileProvider(options = {}) {
  const cacheName = options.cacheName || 'mapblood-offline';
  const { tileUrl, fallbackToNetwork = false } = options;
  if (typeof tileUrl !== 'string' || !tileUrl.includes('{z}'))
    throw new TypeError('tileUrl template with {z}/{x}/{y} is required');
  return async (z, x, y) => {
    const url = tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const cache = await (options.cachesImpl || defaultCaches()).open(cacheName);
    const hit = await cache.match(url);
    if (hit) return hit.blob();
    if (!fallbackToNetwork) throw new Error(`offline tile not in pack: ${z}/${x}/${y}`);
    const response = await (options.fetchImpl || fetch)(url);
    if (!response.ok) throw new Error(`tile request failed: HTTP ${response.status}`);
    return response.blob();
  };
}

export async function deleteTilePack(cacheName = 'mapblood-offline', options = {}) {
  return (options.cachesImpl || defaultCaches()).delete(cacheName);
}

// -------------------------------------------------- declarative spec
const SPEC_LAYER_TYPES = ['geojson', 'cluster', 'heatmap', 'csv', 'raster',
  'cog', 'cog-rgb', 'capillary', 'uncertainty'];
const SPEC_BASEMAP_TYPES = ['tile', 'wms', 'wmts', 'pmtiles'];

// Validate + normalise a declarative JSON map specification.
// Schema is documented in docs/API.md ("Declarative JSON spec").
export function validateMapSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec))
    throw new TypeError('map spec must be a JSON object');
  if (spec.version !== undefined && spec.version !== 1)
    throw new TypeError('map spec version must be 1');
  const out = { version: 1, layers: [] };
  if (spec.center !== undefined) {
    if (!Array.isArray(spec.center) || spec.center.length !== 2 ||
        !spec.center.every(Number.isFinite))
      throw new TypeError('spec.center must be [lon, lat]');
    out.center = [...spec.center];
  }
  if (spec.zoom !== undefined) {
    if (!Number.isFinite(spec.zoom)) throw new TypeError('spec.zoom must be a number');
    out.zoom = spec.zoom;
  }
  if (spec.locale !== undefined) out.locale = String(spec.locale);
  if (spec.dir !== undefined) {
    if (!['ltr', 'rtl'].includes(spec.dir)) throw new TypeError('spec.dir must be ltr or rtl');
    out.dir = spec.dir;
  }
  if (spec.basemap !== undefined) {
    const b = spec.basemap;
    if (!b || !SPEC_BASEMAP_TYPES.includes(b.type))
      throw new TypeError(`spec.basemap.type must be one of ${SPEC_BASEMAP_TYPES.join(', ')}`);
    if (b.type === 'tile' && !(b.url || '').includes('{z}'))
      throw new TypeError('spec.basemap.url must be a {z}/{x}/{y} template');
    if (b.type !== 'tile' && typeof b.url !== 'string')
      throw new TypeError('spec.basemap.url is required');
    out.basemap = { ...b };
  }
  if (spec.layers !== undefined && !Array.isArray(spec.layers))
    throw new TypeError('spec.layers must be an array');
  const ids = new Set();
  for (const [i, layer] of (spec.layers || []).entries()) {
    if (!layer || !SPEC_LAYER_TYPES.includes(layer.type))
      throw new TypeError(`spec.layers[${i}].type must be one of ${SPEC_LAYER_TYPES.join(', ')}`);
    const id = layer.id || `layer-${i + 1}`;
    if (ids.has(id)) throw new TypeError(`duplicate spec layer id: ${id}`);
    ids.add(id);
    if (['geojson', 'cluster', 'heatmap'].includes(layer.type) &&
        !layer.data && !layer.url)
      throw new TypeError(`spec.layers[${i}] (${layer.type}) needs data or url`);
    if (layer.type === 'csv' && !layer.data && !layer.url)
      throw new TypeError(`spec.layers[${i}] (csv) needs data (CSV text) or url`);
    if (['raster', 'cog', 'cog-rgb', 'uncertainty'].includes(layer.type) &&
        typeof layer.url !== 'string')
      throw new TypeError(`spec.layers[${i}] (${layer.type}) needs url`);
    if (layer.type === 'raster' && !Array.isArray(layer.bounds))
      throw new TypeError(`spec.layers[${i}] (raster) needs bounds`);
    if (layer.type === 'capillary' && !layer.manifest && !layer.url)
      throw new TypeError(`spec.layers[${i}] (capillary) needs manifest or url`);
    out.layers.push({ ...layer, id });
  }
  return out;
}

// Render a full map from a validated spec. Returns layer handles by id
// plus remove() that tears every spec layer down.
export async function applyMapSpec(map, spec, options = {}) {
  const normalized = validateMapSpec(spec);
  const fetchImpl = options.fetchImpl || fetch;
  const fetchJson = async url => {
    const r = await fetchImpl(url);
    if (!r.ok) throw new Error(`spec data request failed: ${r.status} ${url}`);
    return r.json();
  };
  const fetchText = async url => {
    const r = await fetchImpl(url);
    if (!r.ok) throw new Error(`spec data request failed: ${r.status} ${url}`);
    return r.text();
  };
  if (normalized.center) map.setView(normalized.center, normalized.zoom ?? map.zoom);
  else if (normalized.zoom !== undefined) map.setZoom(normalized.zoom);
  const b = normalized.basemap;
  if (b?.type === 'tile') map.setTileUrl(b.url, b.attribution);
  else if (b?.type === 'wms') map.setWMS(b);
  else if (b?.type === 'wmts') map.setWMTS(b);
  else if (b?.type === 'pmtiles') await map.setPMTiles(b.url, b);

  const handles = new Map();
  for (const layer of normalized.layers) {
    const { type, id, data, url, ...rest } = layer;
    let handle;
    if (type === 'geojson') handle = map.addLayer(data || await fetchJson(url));
    else if (type === 'cluster')
      handle = addClusterLayer(map, data || await fetchJson(url), { id, ...rest });
    else if (type === 'heatmap')
      handle = addHeatmapLayer(map, data || await fetchJson(url), { id, ...rest });
    else if (type === 'csv')
      handle = addCSVLayer(map, data || await fetchText(url), { id, ...rest });
    else if (type === 'raster') handle = map.addRasterLayer({ id, url, ...rest });
    else if (type === 'cog') handle = await map.addCOGLayer({ id, url, ...rest });
    else if (type === 'cog-rgb') handle = await map.addCOGRGB({ id, url, ...rest });
    else if (type === 'uncertainty')
      handle = await map.addUncertaintyLayer({ id, url, ...rest });
    else if (type === 'capillary')
      handle = await map.addCapillaryCube(layer.manifest || url, { id, ...rest });
    handles.set(id, handle);
  }
  return {
    spec: normalized, layers: handles,
    remove() { for (const h of handles.values()) h?.remove?.(); handles.clear(); }
  };
}

// ------------------------------------------------------ DOM overlays
// One shared 2D overlay canvas per map, redrawn after every frame.
const overlays = new WeakMap();
export function attachOverlay(map) {
  if (overlays.has(map)) return overlays.get(map);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0',
    width: '100%', height: '100%', pointerEvents: 'none' });
  map.canvas.parentElement.append(canvas);
  const drawers = new Set();
  const overlay = {
    canvas, ctx: canvas.getContext('2d'),
    add(drawer) { drawers.add(drawer); overlay.redraw(); return () => drawers.delete(drawer); },
    redraw() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = map.canvas.clientWidth, h = map.canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      const ctx = overlay.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const drawer of drawers) drawer(ctx, w, h);
    },
    remove() { canvas.remove(); overlays.delete(map); }
  };
  const previous = map.onFrame;
  map.onFrame = () => { previous?.(); overlay.redraw(); };
  overlays.set(map, overlay);
  return overlay;
}

function pointLayer(map, data, options, draw) {
  const points = Array.isArray(data) ? data : pointsFromGeoJSON(data);
  const overlay = attachOverlay(map);
  const state = { points, visible: true };
  const detach = overlay.add((ctx, w, h) => { if (state.visible) draw(ctx, w, h, state); });
  return {
    id: options.id, points,
    get visible() { return state.visible; },
    setVisible(v) { state.visible = Boolean(v); overlay.redraw(); },
    setData(next) {
      state.points = Array.isArray(next) ? next : pointsFromGeoJSON(next);
      overlay.redraw();
    },
    remove() { detach(); overlay.redraw(); }
  };
}

// GeoJSON point clustering layer. Clicking a cluster zooms into it;
// clicking a single point calls options.onPoint(point).
export function addClusterLayer(map, data, options = {}) {
  let current = [];
  const handle = pointLayer(map, data, options, (ctx, w, h, state) => {
    current = clusterPoints(state.points,
      (lon, lat) => map.lonLatToScreen(lon, lat),
      { ...options, core: map.core,
        batchProject: map.lonLatToScreenBatch ? pairs => map.lonLatToScreenBatch(pairs) : undefined });
    for (const c of current) {
      if (c.x < -40 || c.y < -40 || c.x > w + 40 || c.y > h + 40) continue;
      const r = c.isCluster ? Math.min(26, 13 + Math.log10(c.count) * 8) : (options.pointRadius ?? 5);
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = c.isCluster ? (options.clusterColor || 'rgba(198,47,59,.85)')
        : (options.color || '#c62f3b');
      ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (c.isCluster) {
        ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(formatNumber(c.count, options.locale), c.x, c.y);
      }
    }
  });
  const off = map.on('click', ({ x, y }) => {
    if (!handle.visible) return;
    const hit = current.find(c => Math.hypot(c.x - x, c.y - y) <=
      (c.isCluster ? 26 : 12));
    if (!hit) return;
    if (hit.isCluster && options.zoomOnClick !== false)
      map.setView([hit.lon, hit.lat], Math.min(map.maxZoom, map.zoom + 2));
    else options.onPoint?.(hit.points[0], hit);
  });
  const remove = handle.remove;
  handle.remove = () => { off(); remove(); };
  handle.clusters = () => current;
  return handle;
}

// GeoJSON heatmap layer (screen-space Gaussian splats, colour ramp).
export function addHeatmapLayer(map, data, options = {}) {
  return pointLayer(map, data, options, (ctx, w, h, state) => {
    const scale = 0.5; // half-resolution grid, drawn scaled up
    const gw = Math.max(1, Math.round(w * scale)), gh = Math.max(1, Math.round(h * scale));
    const { data: grid, max } = heatmapIntensity(state.points,
      (lon, lat) => { const [x, y] = map.lonLatToScreen(lon, lat); return [x * scale, y * scale]; },
      { width: gw, height: gh, radius: (options.radius ?? 28) * scale, weight: options.weight,
        core: map.core,
        batchProject: map.lonLatToScreenBatch ? pairs => {
          map.lonLatToScreenBatch(pairs);
          for (let i = 0; i < pairs.length; i++) pairs[i] *= scale;
          return pairs;
        } : undefined });
    if (!max) return;
    const image = ctx.createImageData(gw, gh);
    image.data.set(heatRamp(grid, max, options.opacity ?? 0.75));
    const off = document.createElement('canvas');
    off.width = gw; off.height = gh;
    off.getContext('2d').putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, w, h);
  });
}

// CSV point layer: text (or a URL to fetch) -> clustered/point overlay.
export function addCSVLayer(map, text, options = {}) {
  const geojson = csvToGeoJSON(text, options);
  const handle = options.cluster === false
    ? pointLayer(map, geojson, options, (ctx, w, h, state) => {
        for (const p of state.points) {
          const [x, y] = map.lonLatToScreen(p.lon, p.lat);
          ctx.beginPath(); ctx.arc(x, y, options.pointRadius ?? 5, 0, Math.PI * 2);
          ctx.fillStyle = options.color || '#2f9e6e'; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
        }
      })
    : addClusterLayer(map, geojson, options);
  handle.geojson = geojson;
  handle.skipped = geojson.skipped;
  return handle;
}

// --------------------------------------------------------- draw tool
// Interactive draw/edit + measurement. Pointer events are captured on
// the overlay so the map does not pan while drawing. Drag a vertex to
// edit it, Alt+click deletes it, Enter/double-click finishes, Esc
// cancels. Measurements are reported live through onChange.
export function createDrawTool(map, options = {}) {
  const locale = options.locale || map.locale || 'en';
  const strings = localeStrings(locale);
  const session = new DrawSession(options.mode || 'line');
  const overlay = attachOverlay(map);
  let active = false, dragVertex = -1;
  const detach = overlay.add(ctx => {
    if (!session.coords.length) return;
    const pts = session.coords.map(([lon, lat]) => map.lonLatToScreen(lon, lat));
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (session.mode === 'polygon' && pts.length > 2) {
      ctx.closePath();
      ctx.fillStyle = 'rgba(47,158,110,.25)'; ctx.fill();
    }
    ctx.strokeStyle = '#2f9e6e'; ctx.lineWidth = 2; ctx.stroke();
    for (const [x, y] of pts) {
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = '#2f9e6e'; ctx.stroke();
    }
  });
  const label = document.createElement('div');
  label.setAttribute('role', 'status');
  label.setAttribute('aria-live', 'polite');
  Object.assign(label.style, { position: 'absolute', insetInlineStart: '10px',
    bottom: '34px', background: 'rgba(10,12,16,.85)', color: '#eee',
    padding: '6px 10px', borderRadius: '8px', fontSize: '12px', display: 'none' });
  map.canvas.parentElement.append(label);
  const report = () => {
    const m = session.measurements();
    label.textContent = session.mode === 'polygon'
      ? `${strings.area}: ${formatArea(m.area, locale)} · ${strings.perimeter}: ${formatDistance(m.length, locale)}`
      : `${strings.distance}: ${formatDistance(m.length, locale)}`;
    options.onChange?.({ session, measurements: m,
      feature: session.toGeoJSON() });
    overlay.redraw();
  };
  const toCoord = e => {
    const r = map.canvas.getBoundingClientRect();
    return { px: [e.clientX - r.left, e.clientY - r.top],
      coord: map.screenToLonLat(e.clientX - r.left, e.clientY - r.top) };
  };
  const vertexAt = ([px, py]) => session.coords.findIndex(([lon, lat]) => {
    const [x, y] = map.lonLatToScreen(lon, lat);
    return Math.hypot(x - px, y - py) <= 10;
  });
  const onPointerDown = e => {
    if (!active) return;
    e.stopPropagation(); e.preventDefault();
    const { px, coord } = toCoord(e);
    const v = vertexAt(px);
    if (e.altKey && v >= 0) { session.removeVertex(v); report(); return; }
    if (v >= 0 && session.coords.length > 1) { dragVertex = v; return; }
    session.addPoint(coord); report();
    if (session.mode === 'point') finish();
  };
  const onPointerMove = e => {
    if (!active || dragVertex < 0) return;
    e.stopPropagation();
    session.moveVertex(dragVertex, toCoord(e).coord); report();
  };
  const onPointerUp = () => { dragVertex = -1; };
  const onDblClick = e => { if (active) { e.stopPropagation(); finish(); } };
  const onKey = e => {
    if (!active) return;
    if (e.key === 'Enter') finish();
    else if (e.key === 'Escape') cancel();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      session.undo(); report();
    }
  };
  function finish() {
    const feature = session.finish();
    if (feature) options.onFinish?.(feature, session.measurements());
    stop();
    return feature;
  }
  function cancel() { session.clear(); options.onCancel?.(); stop(); }
  function start() {
    active = true; session.clear();
    label.style.display = 'block'; report();
    map.canvas.style.cursor = 'crosshair';
  }
  function stop() {
    active = false; dragVertex = -1;
    label.style.display = 'none';
    map.canvas.style.cursor = 'grab';
    overlay.redraw();
  }
  const target = map.canvas;
  target.addEventListener('pointerdown', onPointerDown, true);
  target.addEventListener('pointermove', onPointerMove, true);
  addEventListener('pointerup', onPointerUp);
  target.addEventListener('dblclick', onDblClick, true);
  addEventListener('keydown', onKey);
  return {
    session, label,
    get active() { return active; },
    start, stop, finish, cancel,
    setMode(mode) { session.mode = mode; session.clear(); if (active) report(); },
    remove() {
      stop(); detach(); label.remove();
      target.removeEventListener('pointerdown', onPointerDown, true);
      target.removeEventListener('pointermove', onPointerMove, true);
      removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('dblclick', onDblClick, true);
      removeEventListener('keydown', onKey);
    }
  };
}

// ----------------------------------------------------- accessibility
// Static audit of a map container: returns a list of issues (empty =
// clean). Checks the failures map UIs actually ship: unlabelled
// canvas/buttons/inputs, missing alt text, positive tabindex.
export function auditAccessibility(root) {
  const issues = [];
  const describe = el => el.id ? `#${el.id}` : el.tagName.toLowerCase();
  for (const el of root.querySelectorAll('canvas')) {
    if (el.getAttribute('aria-hidden') === 'true') continue;
    if (!el.getAttribute('role')) issues.push({ rule: 'canvas-role', element: describe(el) });
    if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
      issues.push({ rule: 'canvas-label', element: describe(el) });
    if (el.tabIndex < 0) issues.push({ rule: 'canvas-focusable', element: describe(el) });
  }
  for (const el of root.querySelectorAll('button')) {
    if (!el.textContent.trim() && !el.getAttribute('aria-label') &&
        !el.getAttribute('aria-labelledby') && !el.title)
      issues.push({ rule: 'button-label', element: describe(el) });
  }
  for (const el of root.querySelectorAll('input, select, textarea')) {
    const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
      (el.id && root.querySelector(`label[for="${el.id}"]`)) || el.closest('label');
    if (!labelled) issues.push({ rule: 'input-label', element: describe(el) });
  }
  for (const el of root.querySelectorAll('img'))
    if (!el.hasAttribute('alt')) issues.push({ rule: 'img-alt', element: describe(el) });
  for (const el of root.querySelectorAll('[tabindex]'))
    if (Number(el.getAttribute('tabindex')) > 0)
      issues.push({ rule: 'positive-tabindex', element: describe(el) });
  return issues;
}

// Label the map canvas and any [data-map-action] controls, set dir/lang.
export function enhanceAccessibility(map, container, options = {}) {
  const locale = options.locale || map.locale || 'en';
  const strings = localeStrings(locale);
  map.canvas.setAttribute('role', 'application');
  map.canvas.setAttribute('aria-label', strings.map);
  if (map.canvas.tabIndex < 0) map.canvas.tabIndex = 0;
  if (container) {
    applyLocale(container, locale);
    for (const el of container.querySelectorAll('[data-map-action]')) {
      const key = el.getAttribute('data-map-action');
      if (strings[key] && !el.getAttribute('aria-label'))
        el.setAttribute('aria-label', strings[key]);
    }
  }
  return strings;
}

export function capillaryPageHTML(manifest, options = {}) {
  if (!manifest || typeof manifest !== 'object') throw new TypeError('CapillaryCube manifest object is required');
  const title = String(options.title ?? 'Capillary cube — MapBlood').replace(/[<>&"]/g, '');
  const mapbloodUrl = options.mapbloodUrl ?? './mapblood.js';
  const coreUrl = options.coreUrl ?? './core.wasm';
  const json = JSON.stringify(manifest).replace(/</g, '\\u003c');
  return `<!doctype html><meta charset="utf-8"><title>${title}</title>
<script type="importmap">{"imports":{"geotiff":"https://cdn.jsdelivr.net/npm/geotiff@2.1.3/+esm","pmtiles":"https://cdn.jsdelivr.net/npm/pmtiles@4.3.0/+esm"}}</script>
<canvas id="map" style="width:100vw;height:100vh;display:block"></canvas>
<script type="module">
import { loadCore, MapBlood } from ${JSON.stringify(mapbloodUrl)};
const manifest = ${json};
const core = await loadCore(${JSON.stringify(coreUrl)});
const map = new MapBlood(document.getElementById('map'), core, { center: [48.28, 31.03], zoom: 9 });
await map.addCapillaryCube(manifest);
</script>`;
}
