// MapBlood — a light, fast web map for Earth observation.
// Blood core (WebAssembly) owns projection and tile math;
// this host owns the canvas, tile cache and WebGL rendering.
// The core renderer is dependency-free. The COG and PMTiles adapters
// lazily import the optional `geotiff` / `pmtiles` packages; in a plain
// browser page, resolve those bare specifiers with an import map (see
// demo/index.html), or install them when using npm/a bundler.

export async function loadCore(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`MapBlood WASM request failed: ${response.status} ${response.statusText}`);
  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const ex = instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  for (const name of ['memory', 'blood_alloc', 'project', 'unproject', 'visible_tiles'])
    if (!(name in ex)) throw new Error(`MapBlood WASM is missing export: ${name}`);
  const ptr = ex.blood_alloc(4096 * 8, 16) >>> 0;
  if (!ptr) throw new Error('MapBlood WASM memory allocation failed');
  const buf = () => new Float64Array(ex.memory.buffer, ptr, 4096);
  return {
    project(lon, lat, zoom) {
      ex.project(lon, lat, zoom, ptr, 4096);
      const b = buf(); return [b[0], b[1]];
    },
    unproject(x, y, zoom) {
      ex.unproject(x, y, zoom, ptr, 4096);
      const b = buf(); return [b[0], b[1]];
    },
    visibleTiles(lon, lat, zoom, w, h) {
      const n = ex.visible_tiles(lon, lat, zoom, w, h, ptr, 4096);
      const b = buf(), out = [];
      for (let i = 0; i < n; i++) out.push([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]]);
      return out;
    },
  };
}

const VS = `attribute vec2 p; attribute vec2 uv; varying vec2 v;
void main(){ v=uv; gl_Position=vec4(p,0.,1.); }`;
const FS_TEX = `precision mediump float; varying vec2 v; uniform sampler2D t; uniform float a;
void main(){ vec4 c=texture2D(t,v); gl_FragColor=vec4(c.rgb,c.a*a); }`;
const FS_COL = `precision mediump float; uniform vec4 c;
void main(){ gl_FragColor=c; }`;
const FS_RGB = `precision mediump float; varying vec2 v; uniform sampler2D t; uniform float opacity; void main(){ vec4 s=texture2D(t,v); gl_FragColor=vec4(s.rgb,s.a*opacity); }`;
const FS_RASTER = `precision mediump float; varying vec2 v; uniform sampler2D t; uniform float opacity; uniform vec3 lowColor; uniform vec3 midColor; uniform vec3 highColor;
void main(){ vec4 s=texture2D(t,v); if(s.a<0.01) discard; float q=s.r; vec3 c=q<0.5?mix(lowColor,midColor,q*2.0):mix(midColor,highColor,(q-0.5)*2.0); gl_FragColor=vec4(c,s.a*opacity); }`;

function program(gl, fs) {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`MapBlood shader compilation failed: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(`MapBlood shader link failed: ${gl.getProgramInfoLog(pr)}`);
  return pr;
}

export function utmToLonLat(easting, northing, zone, northernHemisphere = true) {
  if (![easting,northing,zone].every(Number.isFinite) || !Number.isInteger(zone) || zone < 1 || zone > 60)
    throw new TypeError('UTM requires finite coordinates and a zone from 1 to 60');
  const a = 6378137, eccentricity = 0.08181919084262149, e2 = eccentricity ** 2;
  const ep2 = e2 / (1 - e2), k0 = 0.9996;
  const x = easting - 500000;
  const y = northernHemisphere ? northing : northing - 10000000;
  const m = y / k0;
  const mu = m / (a * (1 - e2/4 - 3*e2**2/64 - 5*e2**3/256));
  const e1 = (1 - Math.sqrt(1-e2)) / (1 + Math.sqrt(1-e2));
  const phi1 = mu + (3*e1/2 - 27*e1**3/32)*Math.sin(2*mu)
    + (21*e1**2/16 - 55*e1**4/32)*Math.sin(4*mu)
    + (151*e1**3/96)*Math.sin(6*mu) + (1097*e1**4/512)*Math.sin(8*mu);
  const sin = Math.sin(phi1), cos = Math.cos(phi1), tan = Math.tan(phi1);
  const n1 = a / Math.sqrt(1 - e2*sin*sin), t1 = tan*tan, c1 = ep2*cos*cos;
  const r1 = a*(1-e2) / Math.pow(1-e2*sin*sin, 1.5), d = x/(n1*k0);
  const lat = phi1 - (n1*tan/r1)*(d*d/2 - (5+3*t1+10*c1-4*c1*c1-9*ep2)*Math.pow(d,4)/24
    + (61+90*t1+298*c1+45*t1*t1-252*ep2-3*c1*c1)*Math.pow(d,6)/720);
  const lon = (d - (1+2*t1+c1)*Math.pow(d,3)/6
    + (5-2*c1+28*t1-3*c1*c1+8*ep2+24*t1*t1)*Math.pow(d,5)/120) / cos;
  const centralMeridian = (zone - 1)*6 - 180 + 3;
  return [centralMeridian + lon*180/Math.PI, lat*180/Math.PI];
}

// Lazily load an optional adapter dependency, with an error that says
// exactly how to provide it instead of a bare module-resolution failure.
async function loadAdapter(name) {
  try {
    return name === 'geotiff' ? await import('geotiff') : await import('pmtiles');
  } catch (cause) {
    throw new Error(
      `MapBlood adapter dependency "${name}" could not be loaded. ` +
      `Install it (npm install ${name}) when using npm/a bundler, or add an ` +
      `import map entry for "${name}" pointing at a CDN build in plain browser pages. ` +
      `The core map renderer does not need it.`,
      { cause });
  }
}

const MERCATOR_HALF = 20037508.342789244; // EPSG:3857 half-extent, metres

function tileBbox3857(z, x, y) {
  const span = MERCATOR_HALF * 2 / 2 ** z;
  const minX = -MERCATOR_HALF + x * span, maxY = MERCATOR_HALF - y * span;
  return [minX, maxY - span, minX + span, maxY];
}

function appendParams(url, params) {
  const sep = url.includes('?') ? (url.endsWith('?') || url.endsWith('&') ? '' : '&') : '?';
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return url + sep + query;
}

function checkTileCoords(z, x, y) {
  if (![z, x, y].every(Number.isInteger) || z < 0 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z)
    throw new RangeError(`invalid tile coordinates ${z}/${x}/${y}`);
}

// Build one WMS GetMap tile URL (EPSG:3857). Supports WMS 1.3.0 (CRS=)
// and 1.1.1 (SRS=); for EPSG:3857 the BBOX axis order is x,y in both.
export function buildWmsTileUrl(options, z, x, y) {
  const { url, layers, version = '1.3.0', format = 'image/png', transparent = true,
    styles = '', tileSize = 256, params = {} } = options || {};
  if (typeof url !== 'string' || !url) throw new TypeError('WMS url is required');
  if (typeof layers !== 'string' || !layers) throw new TypeError('WMS layers is required');
  if (!['1.3.0', '1.1.1'].includes(version)) throw new TypeError('WMS version must be "1.3.0" or "1.1.1"');
  if (!Number.isInteger(tileSize) || tileSize < 1) throw new TypeError('tileSize must be a positive integer');
  checkTileCoords(z, x, y);
  const bbox = tileBbox3857(z, x, y).map(v => v.toFixed(6)).join(',');
  return appendParams(url, {
    SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: version, LAYERS: layers, STYLES: styles,
    FORMAT: format, TRANSPARENT: transparent ? 'TRUE' : 'FALSE',
    WIDTH: tileSize, HEIGHT: tileSize,
    [version === '1.3.0' ? 'CRS' : 'SRS']: 'EPSG:3857', BBOX: bbox, ...params
  });
}

// Build one WMTS GetTile URL. Either a RESTful template containing
// {z}/{x}/{y} (or {TileMatrix}/{TileCol}/{TileRow}) placeholders, or a
// KVP endpoint plus layer + tileMatrixSet.
export function buildWmtsTileUrl(options, z, x, y) {
  const { url, layer, tileMatrixSet = 'WebMercatorQuad', style = 'default',
    format = 'image/png', version = '1.0.0', params = {} } = options || {};
  if (typeof url !== 'string' || !url) throw new TypeError('WMTS url is required');
  checkTileCoords(z, x, y);
  if (/\{(z|x|y|TileMatrix|TileCol|TileRow)\}/.test(url)) {
    return url.replaceAll('{z}', z).replaceAll('{x}', x).replaceAll('{y}', y)
      .replaceAll('{TileMatrix}', z).replaceAll('{TileCol}', x).replaceAll('{TileRow}', y);
  }
  if (typeof layer !== 'string' || !layer) throw new TypeError('WMTS layer is required for a KVP endpoint (or use a {z}/{x}/{y} template URL)');
  if (typeof tileMatrixSet !== 'string' || !tileMatrixSet) throw new TypeError('WMTS tileMatrixSet is required');
  return appendParams(url, {
    SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: version, LAYER: layer, STYLE: style,
    FORMAT: format, TILEMATRIXSET: tileMatrixSet, TILEMATRIX: z, TILEROW: y, TILECOL: x, ...params
  });
}

// Validate a three-band RGB composite configuration. `bands` are the
// 0-based source band indices for R, G, B; `ranges` optionally gives a
// per-band [min, max] display stretch (null entries mean auto-stretch).
export function validateRgbBands(bands = [0, 1, 2], ranges) {
  if (!Array.isArray(bands) || bands.length !== 3 || bands.some(b => !Number.isInteger(b) || b < 0))
    throw new TypeError('bands must be three non-negative integer band indices [red, green, blue]');
  if (new Set(bands).size !== 3) throw new TypeError('bands must be three distinct band indices');
  if (ranges !== undefined) {
    if (!Array.isArray(ranges) || ranges.length !== 3)
      throw new TypeError('ranges must give one [min, max] pair (or null) per band');
    for (const range of ranges)
      if (range !== null && (!Array.isArray(range) || range.length !== 2 ||
          !range.every(Number.isFinite) || range[0] >= range[1]))
        throw new TypeError('each RGB range must be null or [min, max] with min < max');
  }
  return { bands: [...bands], ranges: ranges?.map(r => r && [...r]) };
}

// Validate and normalise a CapillaryCube manifest: a named variable with
// date-indexed COG frames, an optional SCL-style mask band and an
// optional uncertainty COG (global, or per frame). Relative frame URLs
// resolve against `baseUrl` (the manifest URL) when given.
export function parseCapillaryCube(manifest, baseUrl) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    throw new TypeError('CapillaryCube manifest must be a JSON object');
  const variable = manifest.variable ?? manifest.name;
  if (typeof variable !== 'string' || !variable)
    throw new TypeError('CapillaryCube manifest requires a "variable" name');
  if (!Array.isArray(manifest.frames) || !manifest.frames.length)
    throw new TypeError('CapillaryCube manifest requires a non-empty "frames" array');
  const resolve = href => {
    if (typeof href !== 'string' || !href) throw new TypeError('CapillaryCube frame urls must be non-empty strings');
    return baseUrl ? new URL(href, baseUrl).href : href;
  };
  const frames = manifest.frames.map(frame => {
    if (!frame || typeof frame.date !== 'string' || !frame.date)
      throw new TypeError('each CapillaryCube frame requires a "date" string');
    return { date: frame.date, url: resolve(frame.url),
      uncertaintyUrl: frame.uncertaintyUrl ? resolve(frame.uncertaintyUrl) : undefined };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(frames.map(f => f.date)).size !== frames.length)
    throw new Error('CapillaryCube frame dates must be unique');
  const band = manifest.band ?? 0;
  if (!Number.isInteger(band) || band < 0) throw new TypeError('CapillaryCube "band" must be a non-negative integer');
  const valueRange = manifest.valueRange;
  if (valueRange !== undefined && (!Array.isArray(valueRange) || valueRange.length !== 2 ||
      !valueRange.every(Number.isFinite) || valueRange[0] >= valueRange[1]))
    throw new TypeError('CapillaryCube "valueRange" must be [min, max]');
  const mask = manifest.mask ?? manifest.scl ?? {};
  const maskBand = mask.band ?? manifest.maskBand;
  const maskValues = mask.values ?? manifest.maskValues;
  if (maskBand !== undefined && (!Number.isInteger(maskBand) || maskBand < 0 || maskBand === band))
    throw new TypeError('CapillaryCube mask band must be a valid band index different from "band"');
  if (maskValues !== undefined && (!Array.isArray(maskValues) || !maskValues.length || !maskValues.every(Number.isFinite)))
    throw new TypeError('CapillaryCube mask values must be a non-empty numeric array');
  const uncertainty = manifest.uncertainty;
  const uncertaintyUrl = typeof uncertainty === 'string' ? resolve(uncertainty)
    : uncertainty?.url ? resolve(uncertainty.url)
    : manifest.uncertaintyUrl ? resolve(manifest.uncertaintyUrl) : undefined;
  const uncertaintyRange = uncertainty?.valueRange ?? manifest.uncertaintyRange;
  if (uncertaintyRange !== undefined && (!Array.isArray(uncertaintyRange) || uncertaintyRange.length !== 2 ||
      !uncertaintyRange.every(Number.isFinite) || uncertaintyRange[0] >= uncertaintyRange[1]))
    throw new TypeError('CapillaryCube uncertainty valueRange must be [min, max]');
  return {
    variable, units: manifest.units ?? null, band, valueRange, frames,
    maskBand, maskValues, uncertaintyUrl, uncertaintyRange,
    uncertaintyBand: uncertainty?.band ?? 0,
    attribution: manifest.attribution ?? null, bounds: manifest.bounds ?? null
  };
}

// Lon/lat bounds of a GeoTIFF image for the CRSs MapBlood renders.
function cogBounds(image) {
  const [minX, minY, maxX, maxY] = image.getBoundingBox();
  const keys = image.getGeoKeys() || {};
  let bounds, crs;
  if (keys.GeographicTypeGeoKey === 4326) { bounds = [minX, minY, maxX, maxY]; crs = 'EPSG:4326'; }
  else if (keys.ProjectedCSTypeGeoKey === 3857) {
    const lon = x => x / 6378137 * 180 / Math.PI;
    const lat = y => (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI;
    bounds = [lon(minX), lat(minY), lon(maxX), lat(maxY)]; crs = 'EPSG:3857';
  } else if ((keys.ProjectedCSTypeGeoKey >= 32601 && keys.ProjectedCSTypeGeoKey <= 32660) ||
             (keys.ProjectedCSTypeGeoKey >= 32701 && keys.ProjectedCSTypeGeoKey <= 32760)) {
    const epsg = keys.ProjectedCSTypeGeoKey, zone = epsg % 100, north = epsg < 32700;
    const corners = [utmToLonLat(minX,minY,zone,north),utmToLonLat(minX,maxY,zone,north),
      utmToLonLat(maxX,minY,zone,north),utmToLonLat(maxX,maxY,zone,north)];
    bounds = [Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),
      Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
    crs = `EPSG:${epsg}`;
  } else throw new Error('COG CRS must be EPSG:4326, EPSG:3857 or WGS84 UTM (EPSG:32601–32660 / 32701–32760)');
  bounds[1] = Math.max(-85.05112878, bounds[1]); bounds[3] = Math.min(85.05112878, bounds[3]);
  if (!(bounds[0] < bounds[2] && bounds[1] < bounds[3])) throw new Error('COG extent is outside Web Mercator');
  return { bounds, crs };
}

export class MapBlood {
  constructor(canvas, core, opts = {}) {
    this.canvas = canvas; this.core = core;
    this.center = opts.center || [51.389, 35.6892];
    this.zoom = opts.zoom ?? 10;
    if (!Array.isArray(this.center) || this.center.length !== 2 || !this.center.every(Number.isFinite) || !Number.isFinite(this.zoom))
      throw new TypeError('center and zoom must contain finite numbers');
    this.initialCenter = [...this.center]; this.initialZoom = this.zoom;
    this.tileUrl = opts.tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    this.syncUrl = opts.syncUrl === true;
    this.urlStateKey = opts.urlStateKey || 'mapblood';
    this._urlWritePending = false;
    this.attribution = opts.attribution || '© OpenStreetMap contributors';
    this.tiles = new Map();       // key -> {tex, ready}
    this.features = [];           // GeoJSON features
    this.onClickFeature = opts.onClickFeature || null;
    this.minZoom = opts.minZoom ?? 2; this.maxZoom = opts.maxZoom ?? 19;
    this.maxTiles = opts.maxTiles ?? 256; this.tileFadeDuration = opts.tileFadeDuration ?? 180;
    this.onTileError = opts.onTileError || null; this.onMove = opts.onMove || null;
    this.markers = new Set(); this.listeners = new Map(); this.pointers = new Map();
    this.locale = opts.locale || 'en'; this.dir = opts.dir || (this.locale.startsWith('fa') ? 'rtl' : 'ltr');
    this.onFrame = opts.onFrame || null; // overlay hook, called after each rendered frame
    canvas.tabIndex = opts.tabIndex ?? 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', opts.ariaLabel ||
      (this.dir === 'rtl' ? 'نقشه تعاملی؛ با کلیدهای جهت‌دار حرکت کنید، با + و - بزرگ‌نمایی' :
        'Interactive map; arrow keys pan, + and - zoom, Home resets'));
    canvas.setAttribute('dir', this.dir); canvas.setAttribute('lang', this.locale);
    this.gl = canvas.getContext('webgl', { antialias: true });
    if (!this.gl) throw new Error('WebGL is unavailable');
    const gl = this.gl;
    this.progTex = program(gl, FS_TEX);
    this.progCol = program(gl, FS_COL);
    this.progRaster = program(gl, FS_RASTER);
    this.progRGB = program(gl, FS_RGB);
    this.rasters = new Map(); this.rasterSequence = 0;
    this.vbo = gl.createBuffer();
    this.vel = [0, 0]; this.drag = null; this.dirty = true;
    this.bindInput();
    this.resize();
    this.resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    this.resizeObserver?.observe(canvas);
    this._contextLost = event => { event.preventDefault(); this.contextLost = true; if (this.raf != null) cancelAnimationFrame(this.raf); this.raf = null; };
    this._contextRestored = () => { this.contextLost = false; this.progTex = program(this.gl, FS_TEX); this.progCol = program(this.gl, FS_COL); this.progRaster = program(this.gl, FS_RASTER); this.progRGB = program(this.gl, FS_RGB); this.vbo = this.gl.createBuffer(); for (const t of this.tiles.values()) { t.ready = false; t.tex = null; t.cancelled = false; if (t.image) t.image.src = t.image.src; } for (const r of this.rasters.values()) { r.texture = null; if (r.image) r.image.src = r.image.src; } this.dirty = true; this.schedule(); };
    canvas.addEventListener('webglcontextlost', this._contextLost);
    canvas.addEventListener('webglcontextrestored', this._contextRestored);
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.w = w; this.h = h; this.dpr = dpr; this.dirty = true; this.schedule();
  }

  schedule() {
    if (this.destroyed || this.contextLost || this.raf != null) return;
    this.raf = requestAnimationFrame(() => { this.raf = null; if (!this.destroyed && !this.contextLost) this.frame(); });
  }

  writeUrlState() {
    if (!this.syncUrl || this._urlWritePending || typeof history === 'undefined') return;
    this._urlWritePending = true;
    queueMicrotask(() => {
      this._urlWritePending = false;
      if (this.destroyed) return;
      const url = new URL(location.href);
      url.searchParams.set(this.urlStateKey, [...this.center.map(v => v.toFixed(6)), this.zoom.toFixed(3)].join(','));
      history.replaceState(history.state, '', url);
    });
  }

  restoreUrlState() {
    if (!this.syncUrl || typeof location === 'undefined') return false;
    const raw = new URL(location.href).searchParams.get(this.urlStateKey);
    if (!raw) return false;
    const values = raw.split(',').map(Number);
    if (values.length !== 3 || !values.every(Number.isFinite) || values[1] < -85.05112878 || values[1] > 85.05112878)
      return false;
    this.setView([values[0], values[1]], values[2]);
    return true;
  }

  exportImage(options = {}) {
    const { type = 'image/png', quality } = options;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) throw new TypeError('unsupported export image type');
    if (this.destroyed) throw new Error('map has been destroyed');
    this.frame();
    return new Promise((resolve, reject) => this.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('map image export failed')), type, quality));
  }

  async addCOGLayer(options = {}) {
    const { url, band = 0, valueRange, maxSize = 2048, opacity = 1, colors, id, onError, maskBand, maskValues = [2,4,5,6,7], profileBands } = options;
    if (typeof url !== 'string' || !url) throw new TypeError('COG url is required');
    if (!Number.isInteger(band) || band < 0) throw new TypeError('band must be a non-negative integer');
    if (!Number.isInteger(maxSize) || maxSize < 64 || maxSize > 8192) throw new TypeError('maxSize must be between 64 and 8192');
    const { fromUrl } = await loadAdapter('geotiff');
    const tiff = await fromUrl(url, { allowFullFile: false });
    const image = await tiff.getImage();
    const count = image.getSamplesPerPixel();
    if (band >= count) throw new RangeError(`band ${band} is outside the ${count}-band image`);
    if (maskBand !== undefined && (!Number.isInteger(maskBand) || maskBand < 0 || maskBand >= count || maskBand === band)) throw new RangeError('maskBand must be a different valid band index');
    if (!Array.isArray(maskValues) || !maskValues.length || !maskValues.every(Number.isFinite)) throw new TypeError('maskValues must be a non-empty numeric array');
    const { bounds, crs } = cogBounds(image);
    const width = image.getWidth(), height = image.getHeight();
    const scale = Math.min(1, maxSize / Math.max(width, height));
    const outWidth = Math.max(1, Math.round(width * scale)), outHeight = Math.max(1, Math.round(height * scale));
    if (profileBands !== undefined && (!Array.isArray(profileBands) || !profileBands.length ||
        profileBands.some(b => !Number.isInteger(b) || b < 0 || b >= count)))
      throw new RangeError('profileBands must be valid band indices');
    const profileValues = profileBands ? await image.readRasters({ samples: profileBands, width: outWidth, height: outHeight, interleave: true }) : null;
    const rasters = await image.readRasters({ samples: [band], width: outWidth, height: outHeight, interleave: true });
    const values = rasters;
    const maskRaster = maskBand === undefined ? null : await image.readRasters({ samples: [maskBand], width: outWidth, height: outHeight, interleave: true });
    const mask = maskRaster;
    let maskEnabled = maskBand !== undefined;
    let lo = valueRange?.[0], hi = valueRange?.[1];
    if (valueRange && (!Array.isArray(valueRange) || valueRange.length !== 2 || !valueRange.every(Number.isFinite) || lo >= hi))
      throw new TypeError('valueRange must be [min, max]');
    const noData = image.getGDALNoData?.();
    if (lo === undefined || hi === undefined) {
      lo = Infinity; hi = -Infinity;
      for (const v of values) if (Number.isFinite(v) && (noData == null || v !== noData)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) throw new Error('COG band has no finite value range');
    }
    const pixels = new Uint8ClampedArray(outWidth * outHeight * 4);
    for (let i = 0; i < values.length; i++) {
      const v = values[i], p = i * 4;
      if (!Number.isFinite(v) || (noData != null && v === noData)) { pixels[p + 3] = 0; continue; }
      pixels[p] = Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 255);
      pixels[p + 1] = pixels[p]; pixels[p + 2] = pixels[p];
      pixels[p + 3] = !maskEnabled || maskValues.includes(mask[i]) ? 255 : 0;
    }
    const canvas = document.createElement('canvas'); canvas.width = outWidth; canvas.height = outHeight;
    canvas.getContext('2d').putImageData(new ImageData(pixels, outWidth, outHeight), 0, 0);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('COG preview encoding failed')), 'image/png'));
    const objectUrl = URL.createObjectURL(blob);
    const previewUrls = new Set([objectUrl]);
    let layer;
    try { layer = this.addRasterLayer({ id, url: objectUrl, bounds, opacity, valueRange: [lo, hi], colors, onError }); }
    catch (error) { URL.revokeObjectURL(objectUrl); throw error; }
    const sample = (lon, lat) => {
      if (lon < bounds[0] || lon > bounds[2] || lat < bounds[1] || lat > bounds[3]) return null;
      const x = Math.min(outWidth - 1, Math.max(0, Math.floor((lon - bounds[0]) / (bounds[2] - bounds[0]) * outWidth)));
      const y = Math.min(outHeight - 1, Math.max(0, Math.floor((bounds[3] - lat) / (bounds[3] - bounds[1]) * outHeight)));
      const v = values[y * outWidth + x];
      if (!Number.isFinite(v) || (noData != null && v === noData) || (maskEnabled && !maskValues.includes(mask[y * outWidth + x]))) return null;
      return { id: layer.id, lon, lat, value: v, band, maskValue: mask ? mask[y * outWidth + x] : null, date: options.date || null };
    };
    const pointInRing = (x, y, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if (((a[1] > y) !== (b[1] > y)) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      return inside;
    };
    const zonalStats = geometry => {
      const geom = geometry?.type === 'Feature' ? geometry.geometry : geometry;
      if (!geom || !['Polygon','MultiPolygon'].includes(geom.type)) throw new TypeError('zonalStats expects a GeoJSON Polygon or MultiPolygon');
      const polygons = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
      let min = Infinity, max = -Infinity, mean = 0, m2 = 0, count = 0;
      for (const polygon of polygons) {
        const outer = polygon[0];
        if (!Array.isArray(outer) || outer.length < 4) continue;
        const west = Math.min(...outer.map(p=>p[0])), east = Math.max(...outer.map(p=>p[0]));
        const south = Math.min(...outer.map(p=>p[1])), north = Math.max(...outer.map(p=>p[1]));
        const x0 = Math.max(0, Math.floor((west-bounds[0])/(bounds[2]-bounds[0])*outWidth));
        const x1 = Math.min(outWidth-1, Math.ceil((east-bounds[0])/(bounds[2]-bounds[0])*outWidth));
        const y0 = Math.max(0, Math.floor((bounds[3]-north)/(bounds[3]-bounds[1])*outHeight));
        const y1 = Math.min(outHeight-1, Math.ceil((bounds[3]-south)/(bounds[3]-bounds[1])*outHeight));
        for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
          const lon = bounds[0] + (x+0.5)/outWidth*(bounds[2]-bounds[0]);
          const lat = bounds[3] - (y+0.5)/outHeight*(bounds[3]-bounds[1]);
          if (!pointInRing(lon,lat,outer) || polygon.slice(1).some(hole=>pointInRing(lon,lat,hole))) continue;
          const v = values[y*outWidth+x];
          if (!Number.isFinite(v) || (noData != null && v === noData) || (maskEnabled && !maskValues.includes(mask[y*outWidth+x]))) continue;
          count++; min=Math.min(min,v); max=Math.max(max,v);
          const delta=v-mean; mean+=delta/count; m2+=delta*(v-mean);
        }
      }
      return count ? {count,min,max,mean,standardDeviation:Math.sqrt(m2/count),band,approximate:true,previewWidth:outWidth,previewHeight:outHeight} : {count:0,min:null,max:null,mean:null,standardDeviation:null,band,approximate:true};
    };
    const remove = layer.remove;
    layer.inspect = sample;
    layer.zonalStats = zonalStats;
    layer.setMaskEnabled = async enabled => {
      if (!mask) throw new Error('this COG layer has no mask band');
      maskEnabled = Boolean(enabled);
      for (let i=0;i<values.length;i++) pixels[i*4+3] = (!Number.isFinite(values[i]) || (noData != null && values[i] === noData) || (maskEnabled && !maskValues.includes(mask[i]))) ? 0 : 255;
      const previewCanvas=document.createElement('canvas');previewCanvas.width=outWidth;previewCanvas.height=outHeight;
      previewCanvas.getContext('2d').putImageData(new ImageData(pixels,outWidth,outHeight),0,0);
      const nextBlob=await new Promise((resolve,reject)=>previewCanvas.toBlob(b=>b?resolve(b):reject(new Error('COG mask preview encoding failed')),'image/png'));
      const nextUrl=URL.createObjectURL(nextBlob);previewUrls.add(nextUrl);layer.setUrl(nextUrl);return maskEnabled;
    };
    layer.remove = () => { remove(); for (const previewUrl of previewUrls) URL.revokeObjectURL(previewUrl); previewUrls.clear(); };
    layer.metadata = { width, height, previewWidth: outWidth, previewHeight: outHeight, band, maskBand: maskBand ?? null, maskValues: maskBand === undefined ? null : [...maskValues], valueRange: [lo, hi], bounds, crs, profileBands: profileBands ? [...profileBands] : null };
    // Spectral profile of one pixel across `profileBands` (preview grid).
    layer.spectralProfile = (lon, lat) => {
      if (!profileValues || lon < bounds[0] || lon > bounds[2] || lat < bounds[1] || lat > bounds[3]) return null;
      const x = Math.min(outWidth - 1, Math.max(0, Math.floor((lon - bounds[0]) / (bounds[2] - bounds[0]) * outWidth)));
      const y = Math.min(outHeight - 1, Math.max(0, Math.floor((bounds[3] - lat) / (bounds[3] - bounds[1]) * outHeight)));
      const i = y * outWidth + x;
      if (maskEnabled && mask && !maskValues.includes(mask[i])) return null;
      const pts = profileBands.map((b, k) => ({ band: b, value: profileValues[i * profileBands.length + k] }))
        .filter(pt => Number.isFinite(pt.value) && (noData == null || pt.value !== noData));
      return pts.length ? { id: layer.id, lon, lat, date: options.date || null, points: pts } : null;
    };
    return layer;
  }

  async addUncertaintyLayer(options = {}) {
    const layer = await this.addCOGLayer({
      ...options,
      valueRange: options.valueRange || [0, 1],
      opacity: options.opacity ?? 0.65,
      colors: options.colors || [[0.10,0.58,0.32],[0.96,0.78,0.18],[0.76,0.12,0.16]]
    });
    layer.kind = 'uncertainty';
    return layer;
  }

  // Three-band RGB composite from one COG (e.g. true colour or
  // false-colour NIR/red/green), with a per-band display stretch.
  async addCOGRGB(options = {}) {
    const { url, maxSize = 2048, opacity = 1, id, onError, gamma = 1,
      maskBand, maskValues = [2,4,5,6,7] } = options;
    if (typeof url !== 'string' || !url) throw new TypeError('COG url is required');
    if (!Number.isInteger(maxSize) || maxSize < 64 || maxSize > 8192) throw new TypeError('maxSize must be between 64 and 8192');
    if (!Number.isFinite(gamma) || gamma <= 0) throw new TypeError('gamma must be a positive number');
    const { bands, ranges } = validateRgbBands(options.bands, options.ranges ?? options.valueRanges);
    const { fromUrl } = await loadAdapter('geotiff');
    const image = await (await fromUrl(url, { allowFullFile: false })).getImage();
    const count = image.getSamplesPerPixel();
    for (const band of bands)
      if (band >= count) throw new RangeError(`band ${band} is outside the ${count}-band image`);
    if (maskBand !== undefined && (!Number.isInteger(maskBand) || maskBand < 0 || maskBand >= count || bands.includes(maskBand)))
      throw new RangeError('maskBand must be a valid band index outside the composite bands');
    if (!Array.isArray(maskValues) || !maskValues.length || !maskValues.every(Number.isFinite))
      throw new TypeError('maskValues must be a non-empty numeric array');
    const { bounds, crs } = cogBounds(image);
    const width = image.getWidth(), height = image.getHeight();
    const scale = Math.min(1, maxSize / Math.max(width, height));
    const outWidth = Math.max(1, Math.round(width * scale)), outHeight = Math.max(1, Math.round(height * scale));
    const read = samples => image.readRasters({ samples, width: outWidth, height: outHeight, interleave: true });
    const values = await read(bands);
    const mask = maskBand === undefined ? null : await read([maskBand]);
    const noData = image.getGDALNoData?.();
    const stretches = bands.map((band, channel) => {
      if (ranges?.[channel]) return ranges[channel];
      let lo = Infinity, hi = -Infinity;
      for (let i = channel; i < values.length; i += 3) {
        const v = values[i];
        if (Number.isFinite(v) && (noData == null || v !== noData)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      }
      if (!Number.isFinite(lo) || lo === hi) throw new Error(`COG band ${band} has no finite value range`);
      return [lo, hi];
    });
    let maskEnabled = maskBand !== undefined;
    const pixels = new Uint8ClampedArray(outWidth * outHeight * 4);
    const paint = () => {
      for (let i = 0, n = outWidth * outHeight; i < n; i++) {
        const p = i * 4;
        let valid = !maskEnabled || maskValues.includes(mask[i]);
        for (let c = 0; c < 3; c++) {
          const v = values[i * 3 + c], [lo, hi] = stretches[c];
          if (!Number.isFinite(v) || (noData != null && v === noData)) valid = false;
          const q = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
          pixels[p + c] = Math.round((gamma === 1 ? q : q ** (1 / gamma)) * 255);
        }
        pixels[p + 3] = valid ? 255 : 0;
      }
    };
    paint();
    const encode = async () => {
      const canvas = document.createElement('canvas'); canvas.width = outWidth; canvas.height = outHeight;
      canvas.getContext('2d').putImageData(new ImageData(pixels, outWidth, outHeight), 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('RGB composite encoding failed')), 'image/png'));
      return URL.createObjectURL(blob);
    };
    const objectUrl = await encode();
    const previewUrls = new Set([objectUrl]);
    let layer;
    try { layer = this.addRasterLayer({ id, url: objectUrl, bounds, opacity, rgb: true, onError }); }
    catch (error) { URL.revokeObjectURL(objectUrl); throw error; }
    const remove = layer.remove;
    layer.kind = 'rgb-composite';
    layer.metadata = { width, height, previewWidth: outWidth, previewHeight: outHeight,
      bands: [...bands], ranges: stretches, gamma, maskBand: maskBand ?? null,
      maskValues: maskBand === undefined ? null : [...maskValues], bounds, crs };
    layer.inspect = (lon, lat) => {
      if (lon < bounds[0] || lon > bounds[2] || lat < bounds[1] || lat > bounds[3]) return null;
      const x = Math.min(outWidth - 1, Math.max(0, Math.floor((lon - bounds[0]) / (bounds[2] - bounds[0]) * outWidth)));
      const y = Math.min(outHeight - 1, Math.max(0, Math.floor((bounds[3] - lat) / (bounds[3] - bounds[1]) * outHeight)));
      const i = y * outWidth + x;
      const bandValues = [values[i * 3], values[i * 3 + 1], values[i * 3 + 2]];
      if (bandValues.some(v => !Number.isFinite(v) || (noData != null && v === noData)) ||
          (maskEnabled && !maskValues.includes(mask[i]))) return null;
      return { id: layer.id, lon, lat, bands: [...bands], values: bandValues,
        maskValue: mask ? mask[i] : null, date: options.date || null };
    };
    layer.spectralProfile = (lon, lat) => {
      const s = layer.inspect(lon, lat);
      return s && { id: layer.id, lon, lat, date: s.date,
        points: s.bands.map((b, k) => ({ band: b, value: s.values[k] })) };
    };
    layer.setMaskEnabled = async enabled => {
      if (!mask) throw new Error('this RGB composite has no mask band');
      maskEnabled = Boolean(enabled); paint();
      const nextUrl = await encode(); previewUrls.add(nextUrl); layer.setUrl(nextUrl);
      return maskEnabled;
    };
    layer.remove = () => { remove(); for (const previewUrl of previewUrls) URL.revokeObjectURL(previewUrl); previewUrls.clear(); };
    return layer;
  }

  // CapillaryCube manifest adapter: one variable, date-indexed COG
  // frames, optional SCL mask and optional uncertainty COG shown beside
  // the value layer. `manifest` is the parsed object or a URL to fetch.
  async addCapillaryCube(manifest, options = {}) {
    let baseUrl = options.baseUrl;
    if (typeof manifest === 'string') {
      baseUrl = baseUrl || new URL(manifest, location.href).href;
      const response = await fetch(manifest);
      if (!response.ok) throw new Error(`CapillaryCube manifest request failed: ${response.status} ${response.statusText}`);
      manifest = await response.json();
    }
    const cube = parseCapillaryCube(manifest, baseUrl);
    const baseId = options.id || `capillary-${cube.variable}`;
    const series = await this.addCOGSeries({
      id: baseId, frames: cube.frames, band: cube.band, valueRange: cube.valueRange,
      maskBand: cube.maskBand, maskValues: cube.maskValues,
      maxSize: options.maxSize, opacity: options.opacity, colors: options.colors,
      onError: options.onError
    });
    let uncertainty = null, revision = 0;
    const uncertaintyFor = date => cube.frames.find(f => f.date === date)?.uncertaintyUrl || cube.uncertaintyUrl;
    const showUncertainty = async date => {
      const url = options.uncertainty === false ? null : uncertaintyFor(date);
      if (uncertainty) { uncertainty.remove(); uncertainty = null; }
      if (!url) return;
      uncertainty = await this.addUncertaintyLayer({
        id: `${baseId}-uncertainty`, url, band: cube.uncertaintyBand,
        valueRange: cube.uncertaintyRange, maxSize: options.maxSize,
        opacity: options.uncertaintyOpacity, onError: options.onError
      });
    };
    try { await showUncertainty(series.date); }
    catch (error) { series.remove(); throw error; }
    return {
      id: baseId, variable: cube.variable, units: cube.units, manifest: cube,
      dates: series.dates, get date() { return series.date; },
      setDate: async nextDate => {
        const request = ++revision;
        const date = await series.setDate(nextDate);
        if (request === revision) await showUncertainty(date);
        return date;
      },
      setOpacity: value => series.setOpacity(value),
      setMaskEnabled: enabled => series.setMaskEnabled(enabled),
      inspect: (lon, lat) => {
        const sample = series.inspect(lon, lat);
        return sample && { ...sample, variable: cube.variable, units: cube.units,
          uncertainty: uncertainty ? uncertainty.inspect(lon, lat)?.value ?? null : null };
      },
      remove: () => { revision++; series.remove(); uncertainty?.remove(); uncertainty = null; }
    };
  }

  async addCOGSeries(options = {}) {
    const frames = options.frames;
    if (!Array.isArray(frames) || !frames.length || frames.some(f => typeof f.date !== 'string' || typeof f.url !== 'string'))
      throw new TypeError('frames must be a non-empty array of {date, url}');
    const sorted = [...frames].sort((a,b) => a.date.localeCompare(b.date));
    if (new Set(sorted.map(f => f.date)).size !== sorted.length) throw new Error('COG series dates must be unique');
    const baseId = options.id || 'cog-series';
    let current = await this.addCOGLayer({ ...options, ...sorted[0], id: `${baseId}-${sorted[0].date}` });
    let date = sorted[0].date, revision = 0;
    return {
      id: baseId, dates: sorted.map(f => f.date), get date() { return date; },
      setDate: async nextDate => {
        const frame = sorted.find(f => f.date === nextDate);
        if (!frame) throw new RangeError(`unknown COG series date: ${nextDate}`);
        if (frame.date === date) return date;
        const request = ++revision;
        const next = await this.addCOGLayer({ ...options, ...frame, id: `${baseId}-${frame.date}` });
        if (request !== revision) { next.remove(); return date; }
        current.remove(); current = next; date = frame.date; return date;
      },
      setOpacity: value => current.setOpacity(value),
      setMaskEnabled: enabled => current.setMaskEnabled(enabled),
      inspect: (lon, lat) => current.inspect(lon, lat),
      remove: () => { revision++; current.remove(); }
    };
  }

  async addCOGCompare(options = {}) {
    const { before, after, position = 0.5, ...shared } = options;
    if (!before?.url || !after?.url) throw new TypeError('before and after COG URLs are required');
    if (!Number.isFinite(position) || position < 0 || position > 1) throw new TypeError('position must be between 0 and 1');
    const left = await this.addCOGLayer({ ...shared, ...before, id: before.id || `${shared.id || 'cog-compare'}-before` });
    let right;
    try { right = await this.addCOGLayer({ ...shared, ...after, id: after.id || `${shared.id || 'cog-compare'}-after` }); }
    catch (error) { left.remove(); throw error; }
    const apply = value => {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new TypeError('position must be between 0 and 1');
      this.rasters.get(left.id).clip = [0, value]; this.rasters.get(right.id).clip = [value, 1];
      this.dirty = true; this.schedule(); return value;
    };
    apply(position);
    return { before:left, after:right, setPosition:apply, remove:()=>{left.remove();right.remove();} };
  }

  async searchSTAC(endpoint, query = {}) {
    if (typeof endpoint !== 'string' || !endpoint) throw new TypeError('STAC endpoint is required');
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol)) throw new TypeError('STAC endpoint must use HTTP(S)');
    const response = await fetch(new URL('search', url.href.endsWith('/') ? url : url.href + '/'), {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/geo+json, application/json' },
      body: JSON.stringify(query)
    });
    if (!response.ok) throw new Error(`STAC search failed: ${response.status} ${response.statusText}`);
    const data = await response.json();
    if (!Array.isArray(data.features)) throw new Error('STAC response has no features array');
    return data.features;
  }

  async addSTACItem(item, options = {}) {
    if (!item || typeof item !== 'object' || !item.assets) throw new TypeError('a STAC Item with assets is required');
    const preferred = options.assetKey;
    const candidates = preferred ? [item.assets[preferred]] : Object.values(item.assets).filter(a => a && (a.roles || []).some(r => r === 'data' || r === 'reflectance'));
    const asset = candidates.find(a => a?.href && (/\\.tiff?(?:$|\\?)/i.test(a.href) || (a.type || '').includes('geotiff')));
    if (!asset) throw new Error('STAC item has no GeoTIFF data asset; pass assetKey to select one');
    if (!Array.isArray(item.bbox) || item.bbox.length !== 4) throw new Error('STAC item must provide a WGS84 bbox');
    return this.addCOGLayer({ ...options, url: asset.href, bounds: item.bbox });
  }

  on(type, callback) {
    if (typeof callback !== 'function') throw new TypeError('callback must be a function');
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(callback);
    return () => this.listeners.get(type)?.delete(callback);
  }

  emit(type, detail) { for (const fn of this.listeners.get(type) || []) fn(detail); }

  setView(center, zoom = this.zoom) {
    if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isFinite) || !Number.isFinite(zoom))
      throw new TypeError('center must be [longitude, latitude] and zoom must be finite');
    this.center = [Math.max(-180, Math.min(180, center[0])), Math.max(-85.05112878, Math.min(85.05112878, center[1]))];
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    this.dirty = true; this.schedule(); this.emit('move', { center: [...this.center], zoom: this.zoom }); this.writeUrlState();
    return this;
  }

  setZoom(zoom, anchor = [this.w / 2, this.h / 2]) {
    if (!Number.isFinite(zoom) || !Array.isArray(anchor) || anchor.length !== 2 || !anchor.every(Number.isFinite))
      throw new TypeError('zoom and anchor must be finite numbers');
    const before = this.screenToLonLat(anchor[0], anchor[1]);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    const after = this.screenToLonLat(anchor[0], anchor[1]);
    this.center = [this.center[0] + before[0] - after[0], this.center[1] + before[1] - after[1]];
    this.dirty = true; this.schedule(); this.emit('zoom', this.zoom); this.writeUrlState(); return this;
  }

  zoomIn() { return this.setZoom(this.zoom + 1); }
  zoomOut() { return this.setZoom(this.zoom - 1); }
  resetView() { return this.setView(this.initialCenter, this.initialZoom); }

  _clearTiles() {
    for (const t of this.tiles.values()) {
      t.cancelled = true;
      if (t.image) { t.image.onload = null; t.image.onerror = null; t.image.src = ''; }
      if (t.objectUrl) URL.revokeObjectURL(t.objectUrl);
      if (t.tex) this.gl.deleteTexture(t.tex);
    }
    this.tiles.clear(); this.dirty = true; this.schedule();
  }

  setTileUrl(url, attribution) {
    if (typeof url !== 'string' || !url.includes('{z}') || !url.includes('{x}') || !url.includes('{y}')) throw new TypeError('tile URL must contain {z}, {x}, and {y}');
    this.tileUrl = url; this.tileProvider = null; this.tileUrlBuilder = null;
    if (attribution) this.attribution = attribution;
    this._clearTiles();
  }

  // Use a WMS 1.3.0 / 1.1.1 GetMap service (EPSG:3857) as the basemap.
  setWMS(options = {}) {
    buildWmsTileUrl(options, 0, 0, 0); // validate before touching the map
    this.tileUrl = options.url; this.tileProvider = null;
    this.tileUrlBuilder = (z, x, y) => buildWmsTileUrl(options, z, x, y);
    if (options.attribution) this.attribution = options.attribution;
    this._clearTiles();
    return this;
  }

  // Use a WMTS service as the basemap: RESTful {z}/{x}/{y} template or
  // KVP GetTile endpoint with layer + tileMatrixSet.
  setWMTS(options = {}) {
    buildWmtsTileUrl(options, 0, 0, 0); // validate before touching the map
    this.tileUrl = options.url; this.tileProvider = null;
    this.tileUrlBuilder = (z, x, y) => buildWmtsTileUrl(options, z, x, y);
    if (options.attribution) this.attribution = options.attribution;
    this._clearTiles();
    return this;
  }

  // Custom tile source: async (z, x, y) => Blob. Used by offline tile
  // packs (see extras.js); returning/rejecting marks the tile failed.
  setTileProvider(provider, attribution) {
    if (typeof provider !== 'function') throw new TypeError('tile provider must be a function');
    this.tileProvider = provider; this.tileUrlBuilder = null;
    if (attribution) this.attribution = attribution;
    this._clearTiles();
    return this;
  }

  async setPMTiles(url, options = {}) {
    if (typeof url !== 'string' || !url) throw new TypeError('PMTiles URL is required');
    const { PMTiles } = await loadAdapter('pmtiles');
    const archive = new PMTiles(url);
    const metadata = await archive.getMetadata();
    const rawType = metadata.tileType ?? metadata.format ?? '';
    const tileType = ({2:'png',3:'jpg',4:'webp'})[rawType] || String(rawType).toLowerCase();
    if (tileType && !['png', 'jpg', 'jpeg', 'webp'].includes(tileType))
      throw new Error(`PMTiles format ${tileType} is not a raster image archive`);
    this.tileProvider = async (z, x, y) => {
      const result = await archive.getZxy(z, x, y);
      if (!result) throw new Error(`PMTiles tile missing: ${z}/${x}/${y}`);
      const mime = tileType === 'jpg' || tileType === 'jpeg' ? 'image/jpeg' : tileType === 'webp' ? 'image/webp' : 'image/png';
      return new Blob([result.data], { type: mime });
    };
    this.tileUrl = url; this.tileUrlBuilder = null;
    if (options.attribution) this.attribution = options.attribution;
    this._clearTiles();
    return { metadata, archive };
  }

  addRasterLayer(options) {
    const { url, bounds, opacity = 1, valueRange = [0, 1], colors = [[0.12,0.24,0.55],[0.95,0.86,0.35],[0.12,0.55,0.28]], onError, rgb = false } = options || {};
    if (typeof url !== 'string' || !url) throw new TypeError('raster url is required');
    if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
        bounds[0] >= bounds[2] || bounds[1] >= bounds[3] || bounds[0] < -180 || bounds[2] > 180 ||
        bounds[1] < -85.05112878 || bounds[3] > 85.05112878)
      throw new TypeError('bounds must be [west, south, east, north] within Web-Mercator limits');
    if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) throw new TypeError('opacity must be between 0 and 1');
    if (!Array.isArray(valueRange) || valueRange.length !== 2 || !valueRange.every(Number.isFinite) || valueRange[0] >= valueRange[1]) throw new TypeError('valueRange must be [min, max]');
    if (!Array.isArray(colors) || colors.length !== 3 || colors.some(c => !Array.isArray(c) || c.length !== 3 || c.some(v => !Number.isFinite(v) || v < 0 || v > 1)))
      throw new TypeError('colors must contain three RGB arrays in the 0–1 range');
    const id = options.id || `raster-${++this.rasterSequence}`;
    if (this.rasters.has(id)) throw new Error(`raster layer already exists: ${id}`);
    const layer = { id, url, bounds: [...bounds], opacity, rgb: rgb === true, valueRange: [...valueRange], colors: colors.map(c => [...c]), image: null, texture: null, imageData: null, width: 0, height: 0, onError };
    const load = nextUrl => {
      if (layer.image) { layer.image.onload = null; layer.image.onerror = null; layer.image.src = ''; }
      layer.url = nextUrl;
      const image = new Image(); layer.image = image;
      const parsedUrl = new URL(nextUrl, location.href);
      if ((parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') && parsedUrl.origin !== location.origin) image.crossOrigin = 'anonymous';
      image.onload = () => {
        if (this.destroyed || !this.rasters.has(id) || layer.image !== image) return;
        const gl = this.gl, texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const previousTexture = layer.texture; layer.texture = texture;
        if (previousTexture) gl.deleteTexture(previousTexture);
        layer.width = image.naturalWidth; layer.height = image.naturalHeight;
        try {
          const canvas = document.createElement('canvas'); canvas.width = layer.width; canvas.height = layer.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
          layer.imageData = ctx.getImageData(0, 0, layer.width, layer.height);
        } catch (error) { layer.imageData = null; layer.onError?.(error); }
        this.dirty = true; this.schedule();
      };
      image.onerror = () => { if (!this.destroyed && this.rasters.has(id)) layer.onError?.(new Error(`Raster image failed to load: ${nextUrl}`)); };
      image.src = nextUrl;
    };
    this.rasters.set(id, layer); load(url); this.dirty = true; this.schedule();
    return {
      id,
      setOpacity: value => { if (!Number.isFinite(value) || value < 0 || value > 1) throw new TypeError('opacity must be between 0 and 1'); layer.opacity = value; this.dirty = true; this.schedule(); },
      setUrl: nextUrl => { if (typeof nextUrl !== 'string' || !nextUrl) throw new TypeError('url is required'); load(nextUrl); },
      inspect: (lon, lat) => {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new TypeError('coordinates must be finite');
        if (!layer.imageData) return null;
        const [west, south, east, north] = layer.bounds;
        if (lon < west || lon > east || lat < south || lat > north) return null;
        const x = Math.min(layer.width - 1, Math.max(0, Math.floor((lon - west) / (east - west) * layer.width)));
        const y = Math.min(layer.height - 1, Math.max(0, Math.floor((north - lat) / (north - south) * layer.height)));
        const offset = (y * layer.width + x) * 4, pixel = layer.imageData.data;
        if (pixel[offset + 3] === 0) return null;
        const normalized = pixel[offset] / 255;
        return { id, lon, lat, normalized, value: layer.valueRange[0] + normalized * (layer.valueRange[1] - layer.valueRange[0]), pixel: [pixel[offset], pixel[offset+1], pixel[offset+2], pixel[offset+3]] };
      },
      remove: () => { if (layer.image) { layer.image.onload = null; layer.image.onerror = null; layer.image.src = ''; } if (layer.texture) this.gl.deleteTexture(layer.texture); this.rasters.delete(id); this.dirty = true; this.schedule(); }
    };
  }

  addRasterCompare(options) {
    const { before, after, position = 0.5, ...shared } = options || {};
    if (!before?.url || !after?.url) throw new TypeError('before and after must each provide a raster url');
    if (!Number.isFinite(position) || position < 0 || position > 1) throw new TypeError('position must be between 0 and 1');
    const left = this.addRasterLayer({ ...shared, ...before, id: before.id || `${shared.id || 'compare'}-before` });
    const right = this.addRasterLayer({ ...shared, ...after, id: after.id || `${shared.id || 'compare'}-after` });
    const apply = value => {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new TypeError('position must be between 0 and 1');
      this.rasters.get(left.id).clip = [0, value];
      this.rasters.get(right.id).clip = [value, 1];
      this.dirty = true; this.schedule(); return value;
    };
    apply(position);
    return { before: left, after: right, setPosition: apply, remove: () => { left.remove(); right.remove(); } };
  }

  addRasterSeries(options) {
    const frames = options?.frames;
    if (!Array.isArray(frames) || !frames.length || frames.some(f => typeof f.date !== 'string' || typeof f.url !== 'string'))
      throw new TypeError('frames must be a non-empty array of {date, url}');
    const sorted = [...frames].sort((a,b) => a.date.localeCompare(b.date));
    const layer = this.addRasterLayer({ ...options, url: sorted[0].url });
    let date = sorted[0].date;
    return { id: layer.id, dates: sorted.map(f => f.date), get date() { return date; },
      setDate: nextDate => { const frame = sorted.find(f => f.date === nextDate); if (!frame) throw new RangeError(`unknown raster date: ${nextDate}`); if (frame.date !== date) { date = frame.date; layer.setUrl(frame.url); } return date; },
      setOpacity: layer.setOpacity, inspect: layer.inspect, remove: layer.remove };
  }

  addGeoJSON(fc) { this.features.push(...(fc.features || [fc])); this.dirty = true; this.schedule(); return this; }
  addLayer(layer) {
    const features = layer?.type === 'FeatureCollection' ? layer.features : layer?.type === 'Feature' ? [layer] : layer?.features;
    if (!Array.isArray(features)) throw new TypeError('addLayer expects a GeoJSON Feature or FeatureCollection');
    this.features.push(...features); this.dirty = true; this.schedule();
    return { remove: () => { this.features = this.features.filter(f => !features.includes(f)); this.dirty = true; this.schedule(); } };
  }
  setGeoJSON(fc) { this.features = [...(fc.features || [fc])]; this.dirty = true; this.schedule(); return this; }
  addMarker(element, lngLat) {
    if (!(element instanceof HTMLElement)) throw new TypeError('marker must be an HTMLElement');
    if (!Array.isArray(lngLat) || lngLat.length !== 2 || !lngLat.every(Number.isFinite)) throw new TypeError('lngLat must be [longitude, latitude]');
    const node = { element, lngLat: [...lngLat] }; element.style.position = 'absolute';
    element.style.pointerEvents = 'auto'; this.canvas.parentElement.append(element); this.markers.add(node); this.positionMarkers();
    return { remove: () => { element.remove(); this.markers.delete(node); } };
  }

  positionMarkers() {
    for (const m of this.markers) {
      const [x, y] = this.lonLatToScreen(...m.lngLat);
      m.element.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      m.element.hidden = x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40;
    }
  }

  // Uses a second canvas to preserve the existing 2D WebGL context.
  async createGlobe(canvas, options = {}) {
    if (this.destroyed) throw new Error('map has been destroyed');
    const { GlobeView } = await import('./globe.js');
    if (this.destroyed) throw new Error('map has been destroyed');
    const globe = new GlobeView(canvas, options);
    this.globes ??= new Set();
    this.globes.add(globe);
    const dispose = globe.dispose.bind(globe);
    globe.dispose = () => { dispose(); this.globes.delete(globe); };
    return globe;
  }

  async create3DView(canvas, options = {}) {
    return this.createGlobe(canvas, options);
  }

  destroy() {
    this.destroyed = true;
    for (const globe of this.globes ?? []) globe.dispose();
    this.globes?.clear();
    if (this.raf != null) cancelAnimationFrame(this.raf);
    this.abortController?.abort();
    this.resizeObserver?.disconnect();
    this.gl.canvas.removeEventListener('webglcontextlost', this._contextLost);
    this.gl.canvas.removeEventListener('webglcontextrestored', this._contextRestored);
    for (const t of this.tiles.values()) {
      t.cancelled = true;
      if (t.image) { t.image.onload = null; t.image.onerror = null; t.image.src = ''; }
      if (t.objectUrl) URL.revokeObjectURL(t.objectUrl);
      if (t.tex) this.gl.deleteTexture(t.tex);
    }
    for (const r of this.rasters.values()) {
      if (r.image) { r.image.onload = null; r.image.onerror = null; r.image.src = ''; }
      if (r.texture) this.gl.deleteTexture(r.texture);
    }
    for (const m of this.markers) m.element.remove();
    this.tiles.clear(); this.rasters.clear(); this.markers.clear(); this.listeners.clear(); this.onFrame = null;
  }

  // Screen pixel -> lon/lat, via the Blood core.
  screenToLonLat(px, py) {
    const z = Math.floor(this.zoom), scale = 2 ** (this.zoom - z);
    const [cx, cy] = this.core.project(this.center[0], this.center[1], z);
    return this.core.unproject(cx + (px - this.w / 2) / scale, cy + (py - this.h / 2) / scale, z);
  }

  lonLatToScreen(lon, lat) {
    const z = Math.floor(this.zoom), scale = 2 ** (this.zoom - z);
    const [cx, cy] = this.core.project(this.center[0], this.center[1], z);
    const [x, y] = this.core.project(lon, lat, z);
    return [this.w / 2 + (x - cx) * scale, this.h / 2 + (y - cy) * scale];
  }

  bindInput() {
    const c = this.canvas;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    c.style.touchAction = 'none'; c.style.cursor = 'grab';
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.vel = [0, 0]; c.style.cursor = 'grabbing';
      if (this.pointers.size === 1) this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (this.pointers.size === 2) {
        const p = [...this.pointers.values()];
        this.pinch = { distance: Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y), zoom: this.zoom };
        this.drag = null;
      }
    }, { signal });
    c.addEventListener('pointermove', e => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size >= 2 && this.pinch) {
        const p = [...this.pointers.values()], distance = Math.max(1, Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y));
        const rect = c.getBoundingClientRect(), anchor = [(p[0].x+p[1].x)/2-rect.left,(p[0].y+p[1].y)/2-rect.top];
        this.setZoom(this.pinch.zoom + Math.log2(distance / Math.max(1,this.pinch.distance)), anchor);
        return;
      }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.panBy(dx, dy); this.vel = [dx, dy];
    }, { signal });
    const finishPointer = e => {
      const wasSingle = this.pointers.size === 1 && this.drag;
      if (wasSingle && this.drag.moved < 4) {
        const now = performance.now();
        if (this.lastTap && now - this.lastTap < 280) { const r=c.getBoundingClientRect(); this.setZoom(this.zoom+1,[e.clientX-r.left,e.clientY-r.top]); this.lastTap=0; }
        else { this.lastTap=now; this.handleClick(e); }
      }
      this.pointers.delete(e.pointerId); this.pinch = null; this.drag = null;
      c.style.cursor = 'grab';
    };
    c.addEventListener('pointerup', finishPointer, { signal });
    c.addEventListener('pointercancel', finishPointer, { signal });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const dz = -e.deltaY * 0.002;
      const r = c.getBoundingClientRect();
      const before = this.screenToLonLat(e.clientX - r.left, e.clientY - r.top);
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom + dz));
      const after = this.screenToLonLat(e.clientX - r.left, e.clientY - r.top);
      this.center = [this.center[0] + before[0] - after[0], this.center[1] + before[1] - after[1]];
      this.dirty = true; this.schedule(); this.writeUrlState(); this.emit('move', { center: [...this.center], zoom: this.zoom });
    }, { passive: false, signal });
    c.addEventListener('keydown', e => {
      const step = e.shiftKey ? 200 : 60;
      const keys = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (keys[e.key]) { e.preventDefault(); this.panBy(...keys[e.key]); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); this.zoomIn(); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); this.zoomOut(); }
      else if (e.key === 'Home') { e.preventDefault(); this.resetView(); }
    }, { signal });
    addEventListener('resize', () => this.resize(), { signal });
    this.initialCenter = [...this.center]; this.initialZoom = this.zoom;
  }

  panBy(dx, dy) {
    const z = Math.floor(this.zoom), scale = 2 ** (this.zoom - z);
    const [cx, cy] = this.core.project(this.center[0], this.center[1], z);
    this.center = this.core.unproject(cx - dx / scale, cy - dy / scale, z);
    this.dirty = true; this.schedule(); this.positionMarkers(); this.writeUrlState();
    this.emit('move', { center: [...this.center], zoom: this.zoom });
  }

  handleClick(e) {
    const r = this.canvas.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    let best = null, bestD = 14;
    for (const f of this.features) {
      if (f.geometry?.type !== 'Point') continue;
      const [sx, sy] = this.lonLatToScreen(f.geometry.coordinates[0], f.geometry.coordinates[1]);
      const d = Math.hypot(sx - px, sy - py);
      if (d < bestD) { bestD = d; best = f; }
    }
    const [lon, lat] = this.screenToLonLat(px, py);
    this.emit('click', { lon, lat, x: px, y: py, feature: best });
    if (best && this.onClickFeature) this.onClickFeature(best, px, py);
  }

  tile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    let t = this.tiles.get(key);
    if (t) return t;
    t = { tex: null, ready: false, failed: false, cancelled: false, image: null, loadedAt: 0, lastUsed: performance.now() };
    this.tiles.set(key, t);
    if (this.tiles.size > this.maxTiles) {
      const candidates = [...this.tiles.entries()].filter(([k,v]) => k !== key && v.ready).sort((a,b) => a[1].lastUsed-b[1].lastUsed);
      while (this.tiles.size > this.maxTiles && candidates.length) { const [oldKey, old] = candidates.shift(); this.gl.deleteTexture(old.tex); this.tiles.delete(oldKey); }
    }
    const img = new Image(); t.image = img;
    const src = this.tileProvider ? null : this.tileUrlBuilder ? this.tileUrlBuilder(z, x, y) : this.tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    // WebGL textures need CORS for cross-origin tiles; same-origin tiles do not.
    if (src && /^https?:\/\//.test(src) && new URL(src).origin !== location.origin) img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (t.objectUrl) { URL.revokeObjectURL(t.objectUrl); t.objectUrl = null; }
      if (t.cancelled || this.destroyed) return;
      const gl = this.gl;
      t.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t.ready = true; t.loadedAt = performance.now(); t.lastUsed = t.loadedAt; this.dirty = true; this.schedule();
    };
    img.onerror = () => { if (t.objectUrl) { URL.revokeObjectURL(t.objectUrl); t.objectUrl = null; } if (t.cancelled || this.destroyed) return; t.failed = true; this.onTileError?.({ z, x, y, url: src || this.tileUrl }); this.emit('tileerror', { z, x, y, url: src || this.tileUrl }); };
    if (this.tileProvider) {
      Promise.resolve(this.tileProvider(z, x, y)).then(blob => {
        if (t.cancelled || this.destroyed) return;
        if (!(blob instanceof Blob)) throw new TypeError('tile provider must return a Blob');
        t.objectUrl = URL.createObjectURL(blob); img.src = t.objectUrl;
      }).catch(error => { if (t.cancelled || this.destroyed) return; t.failed = true; this.onTileError?.({z,x,y,url:this.tileUrl,error}); this.emit('tileerror',{z,x,y,url:this.tileUrl,error}); });
    } else img.src = src;
    return t;
  }

  quad(x, y, size, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const { w, h } = this;
    const X = px => px / w * 2 - 1, Y = py => 1 - py / h * 2;
    return new Float32Array([
      X(x), Y(y), u0, v0, X(x + size), Y(y), u1, v0, X(x), Y(y + size), u0, v1,
      X(x + size), Y(y), u1, v0, X(x + size), Y(y + size), u1, v1, X(x), Y(y + size), u0, v1,
    ]);
  }

  frame() {
    if (!this.drag && (Math.abs(this.vel[0]) > 0.1 || Math.abs(this.vel[1]) > 0.1)) {
      this.panBy(this.vel[0], this.vel[1]);
      this.vel = [this.vel[0] * 0.92, this.vel[1] * 0.92];
    }
    if (!this.dirty) return;
    this.dirty = false;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.08, 0.09, 0.11, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const z = Math.floor(this.zoom), scale = 2 ** (this.zoom - z);
    const size = 256 * scale;
    // Ask the core for tiles at integer zoom, scaled around the centre.
    const tiles = this.core.visibleTiles(this.center[0], this.center[1], z,
      this.w / scale, this.h / scale);
    gl.useProgram(this.progTex);
    const pLoc = gl.getAttribLocation(this.progTex, 'p');
    const uvLoc = gl.getAttribLocation(this.progTex, 'uv');
    gl.uniform1f(gl.getUniformLocation(this.progTex, 'a'), 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(pLoc); gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 16, 0);
    gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);
    for (const [tx, ty, px, py] of tiles) {
      const t = this.tile(z, tx, ty); t.lastUsed = performance.now();
      const sx = this.w / 2 + (px - this.w / scale / 2) * scale;
      const sy = this.h / 2 + (py - this.h / scale / 2) * scale;
      let texture = t, uv = [0, 0, 1, 1];
      // Keep the previous zoom level visible while a sharper child tile loads.
      if (!t.ready && z > this.minZoom) {
        const parent = this.tile(z - 1, Math.floor(tx / 2), Math.floor(ty / 2));
        if (parent.ready) {
          texture = parent;
          const u = (tx % 2) * 0.5, v = (ty % 2) * 0.5;
          uv = [u, v, u + 0.5, v + 0.5];
        }
      }
      if (!texture.ready) continue;
      const age = performance.now() - texture.loadedAt;
      const alpha = texture === t && this.tileFadeDuration > 0 ? Math.min(1, age / this.tileFadeDuration) : 1;
      if (alpha < 1) { this.dirty = true; this.schedule(); }
      gl.bindTexture(gl.TEXTURE_2D, texture.tex);
      gl.uniform1f(gl.getUniformLocation(this.progTex, 'a'), alpha);
      gl.bufferData(gl.ARRAY_BUFFER, this.quad(sx, sy, size, ...uv), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Georeferenced raster overlays (single-band colour ramps and RGB composites).
    for (const layer of this.rasters.values()) {
      if (!layer.texture) continue;
      const rasterProgram = layer.rgb ? this.progRGB : this.progRaster;
      gl.useProgram(rasterProgram);
      const rp = gl.getAttribLocation(rasterProgram, 'p'), ruv = gl.getAttribLocation(rasterProgram, 'uv');
      gl.enableVertexAttribArray(rp); gl.enableVertexAttribArray(ruv);
      gl.vertexAttribPointer(rp, 2, gl.FLOAT, false, 16, 0);
      gl.vertexAttribPointer(ruv, 2, gl.FLOAT, false, 16, 8);
      gl.uniform1i(gl.getUniformLocation(rasterProgram, 't'), 0);
      if (layer.rgb) gl.uniform1f(gl.getUniformLocation(rasterProgram, 'opacity'), layer.opacity);
      else {
        gl.uniform1f(gl.getUniformLocation(rasterProgram, 'opacity'), layer.opacity);
        for (const [name, color] of [['lowColor',layer.colors[0]],['midColor',layer.colors[1]],['highColor',layer.colors[2]]])
          gl.uniform3fv(gl.getUniformLocation(rasterProgram, name), color);
      }
      const [west, south, east, north] = layer.bounds;
      const nw = this.lonLatToScreen(west, north), ne = this.lonLatToScreen(east, north);
      const sw = this.lonLatToScreen(west, south), se = this.lonLatToScreen(east, south);
      const pos = p => [p[0] / this.w * 2 - 1, 1 - p[1] / this.h * 2];
      const a = pos(nw), b = pos(ne), c = pos(sw), d = pos(se);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        ...a,0,0, ...b,1,0, ...c,0,1, ...b,1,0, ...d,1,1, ...c,0,1
      ]), gl.DYNAMIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      if (layer.clip) {
        gl.enable(gl.SCISSOR_TEST);
        const left = Math.round(layer.clip[0] * this.canvas.width), right = Math.round(layer.clip[1] * this.canvas.width);
        gl.scissor(left, 0, Math.max(0, right - left), this.canvas.height);
      } else gl.disable(gl.SCISSOR_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.SCISSOR_TEST);

    // GeoJSON lines and points.
    gl.disableVertexAttribArray(uvLoc);
    gl.useProgram(this.progCol);
    const cpLoc = gl.getAttribLocation(this.progCol, 'p');
    gl.enableVertexAttribArray(cpLoc);
    gl.vertexAttribPointer(cpLoc, 2, gl.FLOAT, false, 8, 0);
    const X = px => px / this.w * 2 - 1, Y = py => 1 - py / this.h * 2;
    for (const f of this.features) {
      const g = f.geometry; if (!g) continue;
      if (g.type === 'LineString' || g.type === 'Polygon') {
        const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates;
        const pts = [];
        for (const [lon, lat] of ring) { const [sx, sy] = this.lonLatToScreen(lon, lat); pts.push(X(sx), Y(sy)); }
        gl.uniform4f(gl.getUniformLocation(this.progCol, 'c'), 1, 0.25, 0.3, 0.95);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
        gl.drawArrays(g.type === 'Polygon' ? gl.LINE_LOOP : gl.LINE_STRIP, 0, pts.length / 2);
      } else if (g.type === 'Point') {
        const [sx, sy] = this.lonLatToScreen(g.coordinates[0], g.coordinates[1]);
        const r = 6, pts = [];
        for (let i = 0; i <= 24; i++) {
          const a = i / 24 * Math.PI * 2;
          pts.push(X(sx), Y(sy), X(sx + Math.cos(a) * r), Y(sy + Math.sin(a) * r));
        }
        gl.uniform4f(gl.getUniformLocation(this.progCol, 'c'), 1, 0.25, 0.3, 1);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length / 2);
      }
    }
    this.positionMarkers();
    this.onFrame?.();
  }
}
