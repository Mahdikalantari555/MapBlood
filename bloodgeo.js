// MapBlood adapter for blood-geo / duckblood outputs.
//
// blood-geo (github.com/adonm/blood-geo) is a pure-Blood geospatial
// monorepo: `geo` (geometry codecs, CRS, MVT encoder), `geoio` (GeoJSON /
// GeoJSONSeq, FlatGeobuf, GeoPackage, Shapefile, KML/GPX, COG reader +
// writer, GeoParquet metadata) and `pmtiles` (PMTiles v3 + MBTiles
// reader/writer). duckblood (same author) is a Blood SQL engine; there is
// no browser/JS API for either — they are Blood packages, so the honest
// integration surface for a web map is the files they produce.
//
// That surface already matches MapBlood's inputs, so this adapter is a
// thin, explicit routing layer rather than a new decoder:
//
//   blood-geo output            MapBlood entry point
//   --------------------------  ------------------------------------------
//   GeoJSON / GeoJSONSeq        map.addGeoJSON()      (points/lines/polygons)
//   COG (geoio writer/warper)   map.addCOGLayer() / addCOGRGB() / series
//   PMTiles v3, raster tiles    map.setPMTiles()      (PNG/JPEG/WebP only)
//   PMTiles v3, MVT tiles       NOT supported: MapBlood has no MVT decoder
//                               yet and setPMTiles rejects vector archives
//   FlatGeobuf / GeoPackage /   NOT supported in the browser; export
//   Shapefile / MBTiles /       GeoJSON, COG or raster PMTiles from
//   GeoParquet                  blood-geo instead (see docs/BLOODGEO.md)
//
// Nothing here re-implements blood-geo codecs in JS — that would duplicate
// the ecosystem this adapter exists to collaborate with.

const KINDS = {
  geojson: { supported: true, via: 'map.addGeoJSON()' },
  geojsonseq: { supported: true, via: 'map.addGeoJSON() after parsing GeoJSONSeq lines' },
  cog: { supported: true, via: 'map.addCOGLayer() (HTTP range requests)' },
  pmtiles: { supported: true, via: 'map.setPMTiles() (raster PNG/JPEG/WebP archives only)' },
  flatgeobuf: { supported: false, via: 'export GeoJSON from geoio instead' },
  geopackage: { supported: false, via: 'export GeoJSON from geoio instead' },
  shapefile: { supported: false, via: 'export GeoJSON from geoio instead' },
  mbtiles: { supported: false, via: 'export PMTiles v3 (raster) from the pmtiles package instead' },
  geoparquet: { supported: false, via: 'export GeoJSON from geoio instead' },
  unknown: { supported: false, via: 'pass options.kind explicitly' },
};

// Classify a blood-geo/duckblood output by URL/path extension or by the
// shape of an already-parsed object. Pure; exported for tests.
export function detectBloodGeoKind(source) {
  if (source && typeof source === 'object') {
    if (source.type === 'FeatureCollection' || source.type === 'Feature' || source.type === 'GeometryCollection' ||
        ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'].includes(source.type))
      return { kind: 'geojson', ...KINDS.geojson };
    return { kind: 'unknown', ...KINDS.unknown };
  }
  if (typeof source !== 'string' || !source)
    return { kind: 'unknown', ...KINDS.unknown };
  const path = source.split(/[?#]/)[0].toLowerCase();
  const byExtension = [
    [/\.geojson$/, 'geojson'], [/\.geojsonseq$/, 'geojsonseq'], [/\.ndjson$/, 'geojsonseq'],
    [/\.tiff?$/, 'cog'], [/\.pmtiles$/, 'pmtiles'], [/\.fgb$/, 'flatgeobuf'],
    [/\.gpkg$/, 'geopackage'], [/\.shp(\.zip)?$/, 'shapefile'],
    [/\.mbtiles$/, 'mbtiles'], [/\.parquet$/, 'geoparquet'],
  ];
  for (const [pattern, kind] of byExtension)
    if (pattern.test(path)) return { kind, ...KINDS[kind] };
  return { kind: 'unknown', ...KINDS.unknown };
}

// Normalise GeoJSON (object or text) or GeoJSONSeq text (RFC 8142:
// one Feature per line, optional RS \x1e record separators, as written by
// geoio's write_geojson_bytes / GeoJSONSeq writer) into a FeatureCollection.
export function normalizeGeoJSON(input) {
  if (typeof input === 'string') {
    const text = input.trim();
    if (!text) throw new TypeError('empty GeoJSON input');
    try { return normalizeGeoJSON(JSON.parse(text)); }
    catch (error) {
      if (error instanceof TypeError) throw error;
      // Not a single JSON document: try GeoJSONSeq lines.
      const features = [];
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.replace(/^\x1e/, '').trim();
        if (!trimmed) continue;
        let parsed;
        try { parsed = JSON.parse(trimmed); }
        catch { throw new TypeError('input is neither GeoJSON nor GeoJSONSeq (a line is not valid JSON)'); }
        features.push(...normalizeGeoJSON(parsed).features);
      }
      if (!features.length) throw new TypeError('GeoJSONSeq input contains no features');
      return { type: 'FeatureCollection', features };
    }
  }
  if (!input || typeof input !== 'object') throw new TypeError('GeoJSON input must be an object or JSON text');
  if (input.type === 'FeatureCollection') {
    if (!Array.isArray(input.features)) throw new TypeError('FeatureCollection.features must be an array');
    return input;
  }
  if (input.type === 'Feature') return { type: 'FeatureCollection', features: [input] };
  if (['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection'].includes(input.type))
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: input }] };
  throw new TypeError(`unsupported GeoJSON type: ${input.type ?? '(missing)'}`);
}

function requireMap(map, method) {
  if (!map || typeof map[method] !== 'function')
    throw new TypeError(`map must be a MapBlood instance with ${method}()`);
}

// Route one blood-geo/duckblood output into a MapBlood map.
// `source` is a URL string (GeoJSON/GeoJSONSeq/COG/PMTiles) or an
// already-parsed GeoJSON object. Options are passed through to the
// underlying MapBlood call (band, opacity, valueRange, attribution, …);
// options.kind overrides detection, options.fetch injects fetch for tests,
// options.rgb === true routes a COG to addCOGRGB instead of addCOGLayer.
// Resolves to { kind, via, result } where result is whatever the MapBlood
// call returned (for GeoJSON: { features: <count> }).
export async function addBloodGeo(map, source, options = {}) {
  const detected = options.kind
    ? { kind: options.kind, ...(KINDS[options.kind] || KINDS.unknown) }
    : detectBloodGeoKind(source);
  const { kind } = detected;
  if (!detected.supported)
    throw new Error(
      `blood-geo ${kind} output cannot be rendered by MapBlood in the browser yet; ${detected.via}. ` +
      'See docs/BLOODGEO.md for the supported export paths.');

  if (kind === 'geojson' || kind === 'geojsonseq') {
    requireMap(map, 'addGeoJSON');
    let input = source;
    if (typeof source === 'string') {
      const fetchFn = options.fetch || globalThis.fetch;
      const response = await fetchFn(source);
      if (!response.ok) throw new Error(`GeoJSON request failed: ${response.status} ${response.statusText || ''}`.trim());
      input = await response.text();
    }
    const collection = normalizeGeoJSON(input);
    map.addGeoJSON(collection);
    return { kind, via: detected.via, result: { features: collection.features.length } };
  }

  if (kind === 'cog') {
    if (typeof source !== 'string' || !source) throw new TypeError('COG source must be a URL string');
    const method = options.rgb ? 'addCOGRGB' : 'addCOGLayer';
    requireMap(map, method);
    const { kind: _kind, fetch: _fetch, rgb: _rgb, ...layerOptions } = options;
    const result = await map[method]({ url: source, ...layerOptions });
    return { kind, via: detected.via, result };
  }

  if (kind === 'pmtiles') {
    if (typeof source !== 'string' || !source) throw new TypeError('PMTiles source must be a URL string');
    requireMap(map, 'setPMTiles');
    const { kind: _kind, fetch: _fetch, rgb: _rgb, ...layerOptions } = options;
    try {
      const result = await map.setPMTiles(source, layerOptions);
      return { kind, via: detected.via, result };
    } catch (error) {
      // The common blood-geo case: geo's MVT encoder + pmtiles writer
      // produce vector (pbf) archives, which MapBlood cannot decode yet.
      if (/not a raster/i.test(error.message))
        throw new Error(
          'this PMTiles archive holds vector (MVT) tiles; MapBlood has no MVT decoder yet, ' +
          'so blood-geo vector archives cannot be rendered. Export raster PMTiles, GeoJSON, or a COG instead. ' +
          `(${error.message})`);
      throw error;
    }
  }

  throw new Error(`unsupported blood-geo kind: ${kind}`);
}
