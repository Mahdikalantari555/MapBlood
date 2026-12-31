// MapBlood v0.1 — a light, fast web map for Earth observation.
// Blood core (WebAssembly) owns projection and tile math;
// this host owns the canvas, tile cache and WebGL rendering.
// No dependencies. Raster tiles + GeoJSON points/lines + popup.

export async function loadCore(url) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const ex = instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  const ptr = ex.blood_alloc(4096 * 8, 16) >>> 0;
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

function program(gl, fs) {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr); return pr;
}

export class MapBlood {
  constructor(canvas, core, opts = {}) {
    this.canvas = canvas; this.core = core;
    this.center = opts.center || [51.389, 35.6892];
    this.zoom = opts.zoom ?? 10;
    this.tileUrl = opts.tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    this.attribution = opts.attribution || '© OpenStreetMap contributors';
    this.tiles = new Map();       // key -> {tex, ready}
    this.features = [];           // GeoJSON features
    this.onClickFeature = opts.onClickFeature || null;
    const gl = this.gl = canvas.getContext('webgl', { antialias: true });
    this.progTex = program(gl, FS_TEX);
    this.progCol = program(gl, FS_COL);
    this.vbo = gl.createBuffer();
    this.vel = [0, 0]; this.drag = null; this.dirty = true;
    this.bindInput();
    this.resize();
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.w = w; this.h = h; this.dpr = dpr; this.dirty = true;
  }

  setTileUrl(url, attribution) {
    this.tileUrl = url; if (attribution) this.attribution = attribution;
    this.tiles.clear(); this.dirty = true;
  }

  addGeoJSON(fc) { this.features.push(...(fc.features || [fc])); this.dirty = true; }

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
    c.style.touchAction = 'none'; c.style.cursor = 'grab';
    c.addEventListener('pointerdown', e => {
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      this.vel = [0, 0]; c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', e => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.panBy(dx, dy); this.vel = [dx, dy];
    });
    c.addEventListener('pointerup', e => {
      c.style.cursor = 'grab';
      if (this.drag && this.drag.moved < 4) this.handleClick(e);
      this.drag = null;
    });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const dz = -e.deltaY * 0.002;
      const r = c.getBoundingClientRect();
      const before = this.screenToLonLat(e.clientX - r.left, e.clientY - r.top);
      this.zoom = Math.max(2, Math.min(19, this.zoom + dz));
      const after = this.screenToLonLat(e.clientX - r.left, e.clientY - r.top);
      this.center = [this.center[0] + before[0] - after[0], this.center[1] + before[1] - after[1]];
      this.dirty = true;
    }, { passive: false });
    addEventListener('resize', () => this.resize());
  }

  panBy(dx, dy) {
    const z = Math.floor(this.zoom), scale = 2 ** (this.zoom - z);
    const [cx, cy] = this.core.project(this.center[0], this.center[1], z);
    this.center = this.core.unproject(cx - dx / scale, cy - dy / scale, z);
    this.dirty = true;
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
    if (best && this.onClickFeature) this.onClickFeature(best, px, py);
  }

  tile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    let t = this.tiles.get(key);
    if (t) return t;
    t = { tex: null, ready: false };
    this.tiles.set(key, t);
    const img = new Image();
    const src = this.tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    // WebGL textures need CORS for cross-origin tiles; same-origin
    // tiles must not request it (servers without ACAO would fail).
    if (/^https?:\/\//.test(src) && new URL(src).origin !== location.origin)
      img.crossOrigin = 'anonymous';
    img.onload = () => {
      const gl = this.gl;
      t.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t.ready = true; this.dirty = true;
    };
    img.onerror = () => console.log('tile error', src);
    img.src = src;
    return t;
  }

  quad(x, y, size) {
    const { w, h } = this;
    const X = px => px / w * 2 - 1, Y = py => 1 - py / h * 2;
    return new Float32Array([
      X(x), Y(y), 0, 0, X(x + size), Y(y), 1, 0, X(x), Y(y + size), 0, 1,
      X(x + size), Y(y), 1, 0, X(x + size), Y(y + size), 1, 1, X(x), Y(y + size), 0, 1,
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
      const t = this.tile(z, tx, ty);
      if (!t.ready) { this.dirty = true; continue; }
      const sx = this.w / 2 + (px - this.w / scale / 2) * scale;
      const sy = this.h / 2 + (py - this.h / scale / 2) * scale;
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.bufferData(gl.ARRAY_BUFFER, this.quad(sx, sy, size), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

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
  }
}
