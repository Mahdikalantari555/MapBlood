// MapBlood vector tiles (optional module, not in the core bundle).
// Own MVT (Mapbox Vector Tile 2.1) protobuf decoder, a minimal style
// specification, canvas-overlay rendering with labels, PMTiles vector
// archive support, and 3D building extrusion (canvas walls + roof).
//
// Style spec (deliberately small):
//   { layers: [ { id, source: 'layer-name', type: 'fill'|'line'|'circle'|'symbol'|'extrusion',
//                 paint: { 'fill-color', 'fill-opacity', 'line-color', 'line-width',
//                          'circle-color', 'circle-radius', 'text-color', 'text-size',
//                          'extrusion-color', 'extrusion-opacity' },
//                 filter?: ['==', key, value] | ['has', key], minzoom?, maxzoom? } ] }
// Symbol layers read the feature property named by layout['text-field']
// (default 'name'). Extrusion height reads properties.height /
// render_height (metres), scaled by paint['extrusion-scale'] (default 1).

class Reader {
  constructor(buf) { this.buf = buf; this.pos = 0; }
  varint() {
    let result = 0, shift = 0;
    for (;;) {
      const byte = this.buf[this.pos++];
      result += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) return result;
      shift += 7;
    }
  }
  bytes() { const len = this.varint(); const out = this.buf.subarray(this.pos, this.pos + len); this.pos += len; return out; }
  string() { return new TextDecoder().decode(this.bytes()); }
  double() { const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).getFloat64(0, true); this.pos += 8; return v; }
  float() { const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4).getFloat32(0, true); this.pos += 4; return v; }
  skip(type) {
    if (type === 0) this.varint();
    else if (type === 1) this.pos += 8;
    else if (type === 2) this.pos += this.varint();
    else if (type === 5) this.pos += 4;
    else throw new Error(`unsupported protobuf wire type ${type}`);
  }
}

const zigzag = n => (n % 2 ? -(n + 1) / 2 : n / 2);

function decodeValue(reader) {
  let value = null;
  while (reader.pos < reader.buf.length) {
    const tag = reader.varint(), field = tag >> 3, type = tag & 7;
    if (field === 1) value = reader.string();
    else if (field === 2) value = reader.float();
    else if (field === 3) value = reader.double();
    else if (field === 4) value = reader.varint();
    else if (field === 5) value = reader.varint();
    else if (field === 6) value = zigzag(reader.varint());
    else if (field === 7) value = reader.varint() !== 0;
    else reader.skip(type);
  }
  return value;
}

function decodeGeometry(ints, extent) {
  // Returns array of paths; each path is [[x,y],...] in tile coordinates,
  // plus command kind per path ('point' | 'line' | 'ring').
  const paths = [];
  let x = 0, y = 0, i = 0, current = null;
  while (i < ints.length) {
    const cmd = ints[i] & 7, count = ints[i] >> 3; i++;
    if (cmd === 1) { // MoveTo
      for (let k = 0; k < count; k++) {
        x += zigzag(ints[i++]); y += zigzag(ints[i++]);
        current = [[x, y]]; paths.push(current);
      }
    } else if (cmd === 2) { // LineTo
      for (let k = 0; k < count; k++) {
        x += zigzag(ints[i++]); y += zigzag(ints[i++]);
        current.push([x, y]);
      }
    } else if (cmd === 7) { // ClosePath
      if (current && current.length > 1) current.push([...current[0]]);
    } else throw new Error(`unknown MVT geometry command ${cmd}`);
  }
  return paths;
}

const GEOM_TYPES = ['unknown', 'point', 'line', 'polygon'];

/** Decode one MVT tile buffer into { layerName: {extent, features:[{type, properties, paths}]} }. */
export function decodeMVT(buffer) {
  const buf = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const layers = {};
  const reader = new Reader(buf);
  while (reader.pos < buf.length) {
    const tag = reader.varint(), field = tag >> 3, type = tag & 7;
    if (field !== 3) { reader.skip(type); continue; }
    const layerReader = new Reader(reader.bytes());
    let name = '', extent = 4096;
    const keys = [], values = [], rawFeatures = [];
    while (layerReader.pos < layerReader.buf.length) {
      const t = layerReader.varint(), f = t >> 3, wt = t & 7;
      if (f === 1) name = layerReader.string();
      else if (f === 2) rawFeatures.push(layerReader.bytes());
      else if (f === 3) keys.push(layerReader.string());
      else if (f === 4) values.push(decodeValue(new Reader(layerReader.bytes())));
      else if (f === 5) extent = layerReader.varint();
      else layerReader.skip(wt);
    }
    const features = rawFeatures.map(raw => {
      const fr = new Reader(raw);
      let geomType = 0, tags = [], geometry = [], id = null;
      while (fr.pos < fr.buf.length) {
        const t = fr.varint(), f = t >> 3, wt = t & 7;
        if (f === 1) id = fr.varint();
        else if (f === 2) { const packed = new Reader(fr.bytes()); while (packed.pos < packed.buf.length) tags.push(packed.varint()); }
        else if (f === 3) geomType = fr.varint();
        else if (f === 4) { const packed = new Reader(fr.bytes()); while (packed.pos < packed.buf.length) geometry.push(packed.varint()); }
        else fr.skip(wt);
      }
      const properties = {};
      for (let k = 0; k + 1 < tags.length; k += 2) properties[keys[tags[k]]] = values[tags[k + 1]];
      return { id, type: GEOM_TYPES[geomType] || 'unknown', properties, paths: decodeGeometry(geometry, extent) };
    });
    layers[name] = { extent, features };
  }
  return layers;
}

/** Tile-coordinate point -> lon/lat. */
export function tileToLonLat(x, y, z, tx, ty, extent = 4096) {
  const n = 2 ** z;
  const lon = ((tx + x / extent) / n) * 360 - 180;
  const merc = Math.PI * (1 - 2 * (ty + y / extent) / n);
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(merc));
  return [lon, lat];
}

export function validateStyle(style) {
  if (!style || !Array.isArray(style.layers)) throw new TypeError('style.layers array is required');
  for (const layer of style.layers) {
    if (!layer.id || !layer.source) throw new TypeError('style layer needs id and source');
    if (!['fill', 'line', 'circle', 'symbol', 'extrusion'].includes(layer.type))
      throw new TypeError(`unsupported style layer type: ${layer.type}`);
  }
  return style;
}

function passesFilter(feature, filter) {
  if (!filter) return true;
  const [op, key, value] = filter;
  if (op === 'has') return key in feature.properties;
  if (op === '==') return feature.properties[key] === value;
  if (op === '!=') return feature.properties[key] !== value;
  return true;
}

/** Extrusion geometry: wall quads + roof ring for a polygon ring, in screen space. */
export function extrudeRing(ring, heightPx) {
  const roof = ring.map(([x, y]) => [x, y - heightPx]);
  const walls = [];
  for (let i = 0; i + 1 < ring.length; i++)
    walls.push([ring[i], ring[i + 1], roof[i + 1], roof[i]]);
  return { roof, walls };
}

export const OPENFREEMAP_TILEJSON = 'https://tiles.openfreemap.org/planet';

export const DEFAULT_VECTOR_STYLE = {
  layers: [
    { id: 'water', source: 'water', type: 'fill', paint: { 'fill-color': '#1d4e5f', 'fill-opacity': 0.85 } },
    { id: 'landcover', source: 'landcover', type: 'fill', paint: { 'fill-color': '#1e3a2a', 'fill-opacity': 0.5 } },
    { id: 'building', source: 'building', type: 'extrusion', minzoom: 13,
      paint: { 'extrusion-color': '#7fd4c1', 'extrusion-opacity': 0.75 } },
    { id: 'roads', source: 'transportation', type: 'line', paint: { 'line-color': '#9fb7ad', 'line-width': 1.2 } },
    { id: 'place-labels', source: 'place', type: 'symbol', layout: { 'text-field': 'name' },
      paint: { 'text-color': '#e8f5ef', 'text-size': 12 } },
  ],
};

/**
 * Attach a vector-tile layer to a MapBlood map. Options:
 * { url template with {z}/{x}/{y}, OR pmtilesUrl, style, maxZoom }
 * Returns a handle with remove() and stats().
 */
export function addVectorLayer(map, options = {}) {
  const style = validateStyle(options.style || DEFAULT_VECTOR_STYLE);
  let urlTemplate = options.url || null; // null -> resolve OpenFreeMap TileJSON
  const cache = new Map();
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;';
  map.canvas.parentElement?.appendChild(canvas);
  let removed = false, archive = null, drawn = 0, drawToken = 0;

  async function tileBytes(z, x, y) {
    const key = `${z}/${x}/${y}`;
    if (cache.has(key)) return cache.get(key);
    let bytes = null;
    try {
      if (options.pmtilesUrl) {
        if (!archive) { const { PMTiles } = await import('pmtiles'); archive = new PMTiles(options.pmtilesUrl); }
        const result = await archive.getZxy(z, x, y);
        bytes = result ? new Uint8Array(result.data) : null;
      } else {
        if (!urlTemplate) {
          const tilejson = await (await fetch(OPENFREEMAP_TILEJSON)).json();
          urlTemplate = tilejson.tiles[0];
        }
        const url = urlTemplate.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        const response = await fetch(url);
        if (response.ok) bytes = new Uint8Array(await response.arrayBuffer());
      }
    } catch { bytes = null; }
    if (bytes && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined')
      bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const decoded = bytes && bytes.length ? decodeMVT(bytes) : null;
    cache.set(key, decoded);
    return decoded;
  }

  async function draw() {
    const token = ++drawToken;
    if (removed) return;
    const w = map.w || map.canvas.clientWidth, h = map.h || map.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const z = Math.max(0, Math.min(options.maxZoom ?? 14, Math.floor(map.zoom)));
    const n = 2 ** z;
    const [cx, cy] = map.core.project(map.center[0], map.center[1], z);
    const scale = 2 ** (map.zoom - z);
    const left = cx - w / 2 / scale, top = cy - h / 2 / scale;
    const x0 = Math.floor(left / 256), x1 = Math.floor((left + w / scale) / 256);
    const y0 = Math.max(0, Math.floor(top / 256)), y1 = Math.min(n - 1, Math.floor((top + h / scale) / 256));
    drawn = 0;
    const labelBoxes = [];
    for (const layer of style.layers) {
      if (layer.minzoom != null && map.zoom < layer.minzoom) continue;
      if (layer.maxzoom != null && map.zoom > layer.maxzoom) continue;
      const paint = layer.paint || {};
      for (let ty = y0; ty <= y1; ty++) for (let txRaw = x0; txRaw <= x1; txRaw++) {
        const tx = ((txRaw % n) + n) % n;
        const tile = await tileBytes(z, tx, ty);
        if (token !== drawToken || removed) return;
        const source = tile?.[layer.source];
        if (!source) continue;
        const toScreen = ([px, py]) => [
          (txRaw * 256 + px / source.extent * 256 - left) * scale,
          (ty * 256 + py / source.extent * 256 - top) * scale,
        ];
        for (const feature of source.features) {
          if (!passesFilter(feature, layer.filter)) continue;
          drawn++;
          if (layer.type === 'symbol') {
            const text = feature.properties[layer.layout?.['text-field'] || 'name'];
            if (!text || !feature.paths[0]?.[0]) continue;
            const [sx, sy] = toScreen(feature.paths[0][0]);
            const size = paint['text-size'] || 12;
            ctx.font = `${size}px system-ui, sans-serif`;
            const tw = ctx.measureText(String(text)).width;
            const box = [sx - tw / 2, sy - size / 2, tw, size];
            if (labelBoxes.some(b => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1])) continue;
            labelBoxes.push(box);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 3;
            ctx.strokeText(String(text), sx, sy);
            ctx.fillStyle = paint['text-color'] || '#fff';
            ctx.fillText(String(text), sx, sy);
            continue;
          }
          for (const path of feature.paths) {
            const pts = path.map(toScreen);
            if (layer.type === 'fill' || layer.type === 'extrusion') {
              if (layer.type === 'extrusion') {
                const heightM = Number(feature.properties.render_height ?? feature.properties.height ?? 10);
                const heightPx = Math.min(120, heightM * (paint['extrusion-scale'] || 1) * scale * 0.9);
                const { roof, walls } = extrudeRing(pts, heightPx);
                ctx.globalAlpha = paint['extrusion-opacity'] ?? 0.8;
                ctx.fillStyle = paint['extrusion-color'] || '#7fd4c1';
                for (const wall of walls) {
                  ctx.beginPath();
                  wall.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
                  ctx.closePath(); ctx.globalAlpha *= 0.55; ctx.fill(); ctx.globalAlpha /= 0.55;
                }
                ctx.beginPath();
                roof.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
                ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
              } else {
                ctx.beginPath();
                pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
                ctx.closePath();
                ctx.globalAlpha = paint['fill-opacity'] ?? 1;
                ctx.fillStyle = paint['fill-color'] || '#888';
                ctx.fill(); ctx.globalAlpha = 1;
              }
            } else if (layer.type === 'line') {
              ctx.beginPath();
              pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
              ctx.strokeStyle = paint['line-color'] || '#ccc';
              ctx.lineWidth = paint['line-width'] || 1;
              ctx.stroke();
            } else if (layer.type === 'circle') {
              for (const [x, y] of pts) {
                ctx.beginPath();
                ctx.arc(x, y, paint['circle-radius'] || 3, 0, Math.PI * 2);
                ctx.fillStyle = paint['circle-color'] || '#fff';
                ctx.fill();
              }
            }
          }
        }
      }
    }
  }

  let queued = false;
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
  const offMove = map.on('move', schedule);
  const offZoom = map.on('zoom', schedule);
  schedule();
  return {
    redraw: schedule,
    stats: () => ({ cachedTiles: cache.size, drawnFeatures: drawn }),
    remove() { removed = true; offMove?.(); offZoom?.(); canvas.remove(); },
  };
}
