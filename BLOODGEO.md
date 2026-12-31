# blood-geo / duckblood adapter — assessment and usage

MapBlood should collaborate with the Blood geospatial ecosystem rather
than duplicate it (FEATURES.md). This note records what an adapter can
and cannot honestly do today, based on the local blood-geo clone
(`pkg/geo`, `pkg/geoio`, `pkg/pmtiles`, targeting Blood v0.0.25) read on
2026-12-31. No duckblood clone was available locally; duckblood is
adonm's Blood SQL engine, and nothing below depends on its internals —
the adapter consumes files, whoever produced them.

## The integration surface is files, not a JS API

blood-geo and duckblood are Blood packages. There is no JavaScript or
browser API to call, and re-implementing their codecs (FlatGeobuf,
GeoPackage, MVT, …) in JS would duplicate exactly what the ecosystem
already maintains in Blood. The honest adapter is therefore a routing
layer from the files blood-geo produces to the MapBlood entry points
that already consume those formats: `demo/bloodgeo.js`
(`mapblood/bloodgeo`).

## What works

| blood-geo output | Producer | MapBlood path |
|---|---|---|
| GeoJSON FeatureCollection | `geoio` GeoJSON writer | `addBloodGeo(map, urlOrObject)` → `map.addGeoJSON()` |
| GeoJSONSeq (RFC 8142, RS separators) | `geoio` GeoJSONSeq writer | parsed line-wise → `map.addGeoJSON()` |
| Cloud-Optimized GeoTIFF | `geoio` COG writer/warper (`warp_geotiff_ranged`, overview generation) | → `map.addCOGLayer()` / `addCOGRGB()` over HTTP range requests; options (`band`, `opacity`, `valueRange`, `maskBand`, …) pass through |
| PMTiles v3 with raster tiles (PNG/JPEG/WebP) | `pmtiles` writer (`write_pmtiles_v3`) | → `map.setPMTiles()` as the basemap |

```js
import { addBloodGeo } from 'mapblood/bloodgeo';

await addBloodGeo(map, 'https://…/fields.geojson');          // GeoJSON
await addBloodGeo(map, 'https://…/cwc.tif', { band: 0 });    // COG
await addBloodGeo(map, 'https://…/scene.tif', { rgb: true, bands: [3, 2, 1] });
await addBloodGeo(map, 'https://…/imagery.pmtiles');         // raster PMTiles
```

Detection is by extension (or GeoJSON object shape) and can be forced
with `options.kind`. `detectBloodGeoKind()` and `normalizeGeoJSON()`
are exported pure helpers.

## What does not work, exactly

- **Vector PMTiles (MVT).** This is the most likely blood-geo tile
  output — `geo` has an MVT v2.1 encoder and the `pmtiles` writer
  example writes `format: "pbf"` archives — but MapBlood has no MVT
  decoder or label engine yet, and `setPMTiles` deliberately rejects
  vector archives. The adapter surfaces this as a specific error
  ("vector (MVT) tiles; MapBlood has no MVT decoder yet…") instead of
  a generic failure. Rendering blood-geo vector tiles is blocked on
  the MVT + minimal style work already on the roadmap, not on this
  adapter.
- **FlatGeobuf, GeoPackage, Shapefile, GeoParquet, MBTiles.** No
  browser decoder in MapBlood, and adding five JS decoders to consume
  Blood-produced files would be duplication. The adapter rejects each
  with the supported export to use instead (GeoJSON from `geoio`, or
  raster PMTiles from the `pmtiles` package). MBTiles additionally
  needs a server/range layer a static page cannot provide.
- **CRS beyond MapBlood's COG support.** blood-geo can warp/reproject
  (`warp_geotiff_ranged`, pure-Blood PROJ engine); MapBlood reads COGs
  in EPSG:4326/3857 and WGS84 UTM. The intended division of labour:
  blood-geo warps to one of those, MapBlood displays. A COG in another
  CRS will fail in `addCOGLayer` as it does for any producer.
- **duckblood query results.** No local clone/API was available to
  verify an export format. If duckblood exports GeoJSON/COG/PMTiles
  (the ecosystem's common formats), the same adapter applies
  unchanged; a duckblood-specific path needs its actual API checked
  first, ideally with adonm.

## Verification status

Adapter routing, detection, GeoJSONSeq parsing and the error paths are
unit-tested in Node (`test/bloodgeo.test.mjs`) against a fake map.
End-to-end rendering of a real blood-geo-produced COG/PMTiles file in
the browser has **not** been verified yet — that needs a fixture file
produced by blood-geo itself (or adonm's examples) served with CORS +
range support. Until then this is a tested routing layer over
already-verified MapBlood inputs, not a verified blood-geo pipeline.
