// MapBlood optional WebGPU raster-tile renderer.
//
// This module is deliberately separate from demo/mapblood.js: importing it
// costs nothing for WebGL users, and the core bundle budget does not include
// it. It renders XYZ raster tiles (the same tile math, via the Blood/WASM
// core's visibleTiles) on a canvas with a WebGPU context. It is NOT a full
// MapBlood replacement: COG/RGB/uncertainty layers, GeoJSON, markers and
// the EO tools stay on the WebGL renderer. Use it as an alternate basemap
// renderer, e.g. behind a toggle that falls back to WebGL.
//
// Fallback contract: createWebGPURenderer() rejects with
// WebGPUUnavailableError (with a human-readable reason) whenever WebGPU
// cannot be used — no navigator.gpu, no adapter, no device, or no WebGPU
// canvas context. Callers should catch that and keep the WebGL map.

export class WebGPUUnavailableError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'WebGPUUnavailableError';
    this.reason = reason;
  }
}

// Feature-detect without creating a device. `nav` is injectable for tests.
export async function probeWebGPU(nav = globalThis.navigator) {
  if (!nav || !nav.gpu)
    return { supported: false, reason: 'navigator.gpu is not available in this browser (WebGPU unsupported or disabled)' };
  let adapter;
  try {
    adapter = await nav.gpu.requestAdapter();
  } catch (error) {
    return { supported: false, reason: `WebGPU adapter request failed: ${error.message}` };
  }
  if (!adapter)
    return { supported: false, reason: 'WebGPU is present but no adapter was returned (no usable GPU / blocked by the browser)' };
  let adapterInfo = null;
  try {
    const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null);
    if (info) adapterInfo = {
      vendor: info.vendor || '', architecture: info.architecture || '',
      device: info.device || '', description: info.description || '',
    };
  } catch { /* adapter info is optional; absence is not a failure */ }
  return { supported: true, reason: '', adapterInfo };
}

export function fillTileUrl(template, z, x, y) {
  if (typeof template !== 'string' || !template.includes('{z}') || !template.includes('{x}') || !template.includes('{y}'))
    throw new TypeError('tile URL must contain {z}, {x}, and {y}');
  return template.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

// Clip-space quad for one tile: 6 vertices x (x, y, u, v). Screen pixels
// have a top-left origin; WebGPU texture UVs also have a top-left origin
// for images copied with flipY:false, so v0 belongs at the top edge.
// Pure and exported so Node tests can verify the geometry without a GPU.
export function tileQuad(x, y, size, width, height, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const X = px => px / width * 2 - 1, Y = py => 1 - py / height * 2;
  return new Float32Array([
    X(x), Y(y), u0, v0, X(x + size), Y(y), u1, v0, X(x), Y(y + size), u0, v1,
    X(x + size), Y(y), u1, v0, X(x + size), Y(y + size), u1, v1, X(x), Y(y + size), u0, v1,
  ]);
}

const WGSL = /* wgsl */ `
struct VSOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};
@vertex fn vs(@location(0) p: vec2f, @location(1) uv: vec2f) -> VSOut {
  var out: VSOut;
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv = uv;
  return out;
}
@group(0) @binding(0) var tileTexture: texture_2d<f32>;
@group(0) @binding(1) var tileSampler: sampler;
@fragment fn fs(in: VSOut) -> @location(0) vec4f {
  return textureSample(tileTexture, tileSampler, in.uv);
}
`;

const MAX_DRAW_TILES = 256;

// Create a WebGPU tile renderer on `canvas` (which must not already have a
// WebGL/2D context). `core` is the object returned by loadCore().
// Options: center [lon, lat], zoom, tileUrl template OR tileProvider
// (async (z,x,y) => Blob, same contract as MapBlood.setTileProvider),
// minZoom, maxZoom, maxTiles, onTileError, onMove, onDeviceLost.
export async function createWebGPURenderer(canvas, core, opts = {}) {
  if (!canvas || typeof canvas.getContext !== 'function')
    throw new TypeError('a canvas element is required');
  if (!core || typeof core.visibleTiles !== 'function' || typeof core.project !== 'function')
    throw new TypeError('core must be the object returned by loadCore()');
  const nav = opts.navigator || globalThis.navigator;
  if (!nav || !nav.gpu)
    throw new WebGPUUnavailableError('navigator.gpu is not available in this browser (WebGPU unsupported or disabled)');
  let adapter;
  try { adapter = await nav.gpu.requestAdapter(); }
  catch (error) { throw new WebGPUUnavailableError(`WebGPU adapter request failed: ${error.message}`); }
  if (!adapter)
    throw new WebGPUUnavailableError('WebGPU is present but no adapter was returned (no usable GPU / blocked by the browser)');
  let device;
  try { device = await adapter.requestDevice(); }
  catch (error) { throw new WebGPUUnavailableError(`WebGPU device request failed: ${error.message}`); }
  const context = canvas.getContext('webgpu');
  if (!context) {
    device.destroy?.();
    throw new WebGPUUnavailableError('canvas.getContext("webgpu") returned null');
  }
  const format = nav.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: WGSL });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs',
      buffers: [{
        arrayStride: 16,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x2' },
          { shaderLocation: 1, offset: 8, format: 'float32x2' },
        ],
      }],
    },
    fragment: {
      module, entryPoint: 'fs',
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        },
      }],
    },
    primitive: { topology: 'triangle-list' },
  });
  const sampler = device.createSampler({
    magFilter: 'linear', minFilter: 'linear',
    addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge',
  });
  const vertexBuffer = device.createBuffer({
    size: MAX_DRAW_TILES * 6 * 4 * 4, // tiles x vertices x (x,y,u,v) x f32
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });

  const renderer = {
    canvas, device, adapter, format,
    center: opts.center ? [...opts.center] : [51.389, 35.6892],
    zoom: opts.zoom ?? 10,
    minZoom: opts.minZoom ?? 2, maxZoom: opts.maxZoom ?? 19,
    maxTiles: opts.maxTiles ?? 256,
    tileUrl: opts.tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    tileProvider: opts.tileProvider || null,
    tiles: new Map(), // key -> {texture, bindGroup, ready, failed, cancelled, lastUsed}
    w: 0, h: 0, dpr: 1, dirty: true, destroyed: false, raf: null,
    stats: { frames: 0, tilesDrawn: 0, tilesReady: 0 },
    onTileError: opts.onTileError || null,
    onMove: opts.onMove || null,
    onDeviceLost: opts.onDeviceLost || null,
  };
  if (!renderer.center.every(Number.isFinite) || !Number.isFinite(renderer.zoom))
    throw new TypeError('center and zoom must contain finite numbers');

  device.lost.then(info => {
    if (renderer.destroyed) return;
    renderer.deviceLost = true;
    renderer.onDeviceLost?.(info?.message || info?.reason || 'device lost');
  }).catch(() => {});

  function schedule() {
    if (renderer.destroyed || renderer.deviceLost || renderer.raf != null) return;
    renderer.raf = requestAnimationFrame(() => {
      renderer.raf = null;
      if (!renderer.destroyed && !renderer.deviceLost) frame();
    });
  }
  renderer.schedule = schedule;

  function resize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    renderer.w = w; renderer.h = h; renderer.dpr = dpr;
    renderer.dirty = true; schedule();
  }
  renderer.resize = resize;

  function tile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    let t = renderer.tiles.get(key);
    if (t) return t;
    t = { texture: null, bindGroup: null, ready: false, failed: false, cancelled: false, lastUsed: performance.now() };
    renderer.tiles.set(key, t);
    if (renderer.tiles.size > renderer.maxTiles) {
      const candidates = [...renderer.tiles.entries()]
        .filter(([k, v]) => k !== key && v.ready)
        .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
      while (renderer.tiles.size > renderer.maxTiles && candidates.length) {
        const [oldKey, old] = candidates.shift();
        old.texture?.destroy();
        renderer.tiles.delete(oldKey);
      }
    }
    (async () => {
      try {
        let blob;
        if (renderer.tileProvider) {
          blob = await renderer.tileProvider(z, x, y);
          if (!(blob instanceof Blob)) throw new TypeError('tile provider must return a Blob');
        } else {
          const url = fillTileUrl(renderer.tileUrl, z, x, y);
          // WebGPU texture upload needs CORS for cross-origin tiles,
          // exactly like WebGL texImage2D.
          const response = await fetch(url, { mode: 'cors' });
          if (!response.ok) throw new Error(`tile request failed: ${response.status}`);
          blob = await response.blob();
        }
        if (t.cancelled || renderer.destroyed) return;
        const bitmap = await createImageBitmap(blob);
        if (t.cancelled || renderer.destroyed) { bitmap.close?.(); return; }
        const texture = device.createTexture({
          size: [bitmap.width, bitmap.height],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        device.queue.copyExternalImageToTexture(
          { source: bitmap, flipY: false }, { texture }, [bitmap.width, bitmap.height]);
        bitmap.close?.();
        t.texture = texture;
        t.bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: texture.createView() },
            { binding: 1, resource: sampler },
          ],
        });
        t.ready = true; t.lastUsed = performance.now();
        renderer.dirty = true; schedule();
      } catch (error) {
        if (t.cancelled || renderer.destroyed) return;
        t.failed = true;
        renderer.onTileError?.({ z, x, y, error });
      }
    })();
    return t;
  }

  function frame() {
    if (!renderer.dirty || !renderer.w || !renderer.h) return;
    renderer.dirty = false;
    const z = Math.floor(renderer.zoom), scale = 2 ** (renderer.zoom - z);
    const size = 256 * scale;
    const visible = core.visibleTiles(renderer.center[0], renderer.center[1], z,
      renderer.w / scale, renderer.h / scale);
    const vertices = new Float32Array(MAX_DRAW_TILES * 6 * 4);
    const draws = [];
    for (const [tx, ty, px, py] of visible) {
      if (draws.length >= MAX_DRAW_TILES) break;
      const t = tile(z, tx, ty); t.lastUsed = performance.now();
      const sx = renderer.w / 2 + (px - renderer.w / scale / 2) * scale;
      const sy = renderer.h / 2 + (py - renderer.h / scale / 2) * scale;
      let texture = t, uv = [0, 0, 1, 1];
      // Parent-tile fallback while a sharper child tile loads (as WebGL).
      if (!t.ready && z > renderer.minZoom) {
        const parent = tile(z - 1, Math.floor(tx / 2), Math.floor(ty / 2));
        if (parent.ready) {
          texture = parent;
          const u = (tx % 2) * 0.5, v = (ty % 2) * 0.5;
          uv = [u, v, u + 0.5, v + 0.5];
        }
      }
      if (!texture.ready) continue;
      vertices.set(tileQuad(sx, sy, size, renderer.w, renderer.h, ...uv), draws.length * 24);
      draws.push(texture.bindGroup);
    }
    if (draws.length)
      device.queue.writeBuffer(vertexBuffer, 0, vertices.subarray(0, draws.length * 24));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0.08, g: 0.09, b: 0.11, a: 1 },
        loadOp: 'clear', storeOp: 'store',
      }],
    });
    pass.setPipeline(pipeline);
    pass.setVertexBuffer(0, vertexBuffer);
    draws.forEach((bindGroup, i) => {
      pass.setBindGroup(0, bindGroup);
      pass.draw(6, 1, i * 6);
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
    renderer.stats.frames++;
    renderer.stats.tilesDrawn = draws.length;
    renderer.stats.tilesReady = [...renderer.tiles.values()].filter(t => t.ready).length;
  }
  renderer.frame = () => { renderer.dirty = true; frame(); };

  // View helpers mirror MapBlood's formulas so the two renderers agree.
  renderer.screenToLonLat = (px, py) => {
    const z = Math.floor(renderer.zoom), scale = 2 ** (renderer.zoom - z);
    const [cx, cy] = core.project(renderer.center[0], renderer.center[1], z);
    return core.unproject(cx + (px - renderer.w / 2) / scale, cy + (py - renderer.h / 2) / scale, z);
  };
  renderer.getView = () => ({ center: [...renderer.center], zoom: renderer.zoom });
  renderer.setView = (center, zoom = renderer.zoom) => {
    if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isFinite) || !Number.isFinite(zoom))
      throw new TypeError('center must be [longitude, latitude] and zoom must be finite');
    renderer.center = [Math.max(-180, Math.min(180, center[0])),
      Math.max(-85.05112878, Math.min(85.05112878, center[1]))];
    renderer.zoom = Math.max(renderer.minZoom, Math.min(renderer.maxZoom, zoom));
    renderer.dirty = true; schedule();
    renderer.onMove?.(renderer.getView());
    return renderer;
  };
  renderer.panBy = (dx, dy) => {
    const z = Math.floor(renderer.zoom), scale = 2 ** (renderer.zoom - z);
    const [cx, cy] = core.project(renderer.center[0], renderer.center[1], z);
    renderer.center = core.unproject(cx - dx / scale, cy - dy / scale, z);
    renderer.dirty = true; schedule();
    renderer.onMove?.(renderer.getView());
    return renderer;
  };
  renderer.setZoom = (zoom, anchor = [renderer.w / 2, renderer.h / 2]) => {
    const before = renderer.screenToLonLat(anchor[0], anchor[1]);
    renderer.zoom = Math.max(renderer.minZoom, Math.min(renderer.maxZoom, zoom));
    const after = renderer.screenToLonLat(anchor[0], anchor[1]);
    renderer.center = [renderer.center[0] + before[0] - after[0],
      renderer.center[1] + before[1] - after[1]];
    renderer.dirty = true; schedule();
    renderer.onMove?.(renderer.getView());
    return renderer;
  };
  renderer.setTileUrl = (url) => {
    fillTileUrl(url, 0, 0, 0); // validate before touching state
    renderer.tileUrl = url; renderer.tileProvider = null;
    for (const t of renderer.tiles.values()) { t.cancelled = true; t.texture?.destroy(); }
    renderer.tiles.clear();
    renderer.dirty = true; schedule();
    return renderer;
  };
  renderer.setTileProvider = (provider) => {
    if (typeof provider !== 'function') throw new TypeError('tile provider must be a function');
    renderer.tileProvider = provider;
    for (const t of renderer.tiles.values()) { t.cancelled = true; t.texture?.destroy(); }
    renderer.tiles.clear();
    renderer.dirty = true; schedule();
    return renderer;
  };

  // Minimal input: drag pan, wheel zoom, arrow/+/- keys.
  const abort = new AbortController();
  const { signal } = abort;
  canvas.tabIndex = opts.tabIndex ?? 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', opts.ariaLabel ||
    'Interactive map (WebGPU renderer); arrow keys pan, + and - zoom');
  canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY };
    canvas.style.cursor = 'grabbing';
  }, { signal });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    renderer.panBy(e.clientX - drag.x, e.clientY - drag.y);
    drag = { x: e.clientX, y: e.clientY };
  }, { signal });
  const endDrag = () => { drag = null; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', endDrag, { signal });
  canvas.addEventListener('pointercancel', endDrag, { signal });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    renderer.setZoom(renderer.zoom - e.deltaY * 0.002, [e.clientX - r.left, e.clientY - r.top]);
  }, { passive: false, signal });
  canvas.addEventListener('keydown', e => {
    const step = e.shiftKey ? 200 : 60;
    const keys = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (keys[e.key]) { e.preventDefault(); renderer.panBy(...keys[e.key]); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); renderer.setZoom(renderer.zoom + 1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); renderer.setZoom(renderer.zoom - 1); }
  }, { signal });

  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(canvas);
  resize();

  renderer.destroy = () => {
    if (renderer.destroyed) return;
    renderer.destroyed = true;
    if (renderer.raf != null) cancelAnimationFrame(renderer.raf);
    resizeObserver?.disconnect();
    abort.abort();
    for (const t of renderer.tiles.values()) { t.cancelled = true; t.texture?.destroy(); }
    renderer.tiles.clear();
    vertexBuffer.destroy();
    device.destroy?.();
  };
  return renderer;
}
