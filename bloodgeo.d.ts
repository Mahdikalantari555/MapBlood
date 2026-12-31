// Type declarations for the blood-geo/duckblood adapter (mapblood/bloodgeo).
import type { MapBlood } from './index.d.ts';

export type BloodGeoKind =
  | 'geojson' | 'geojsonseq' | 'cog' | 'pmtiles'
  | 'flatgeobuf' | 'geopackage' | 'shapefile' | 'mbtiles' | 'geoparquet'
  | 'unknown';

export interface BloodGeoDetection {
  kind: BloodGeoKind;
  supported: boolean;
  via: string;
}

export function detectBloodGeoKind(source: string | object): BloodGeoDetection;
export function normalizeGeoJSON(input: string | object): {
  type: 'FeatureCollection';
  features: Array<Record<string, unknown>>;
};

export interface AddBloodGeoOptions {
  kind?: BloodGeoKind;
  /** Route a COG to addCOGRGB instead of addCOGLayer. */
  rgb?: boolean;
  fetch?: typeof fetch;
  [option: string]: unknown;
}

export function addBloodGeo(
  map: MapBlood, source: string | object, options?: AddBloodGeoOptions,
): Promise<{ kind: BloodGeoKind; via: string; result: unknown }>;
