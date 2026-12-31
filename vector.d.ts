export interface VectorFeature {
  id: number | null;
  type: 'unknown' | 'point' | 'line' | 'polygon';
  properties: Record<string, unknown>;
  paths: number[][][];
}
export interface VectorLayerData { extent: number; features: VectorFeature[] }
export function decodeMVT(buffer: ArrayBuffer | Uint8Array): Record<string, VectorLayerData>;
export function tileToLonLat(x: number, y: number, z: number, tx: number, ty: number, extent?: number): [number, number];
export interface VectorStyleLayer {
  id: string; source: string;
  type: 'fill' | 'line' | 'circle' | 'symbol' | 'extrusion';
  paint?: Record<string, string | number>;
  layout?: Record<string, string>;
  filter?: [string, string, unknown?];
  minzoom?: number; maxzoom?: number;
}
export interface VectorStyle { layers: VectorStyleLayer[] }
export function validateStyle(style: VectorStyle): VectorStyle;
export function extrudeRing(ring: number[][], heightPx: number): { roof: number[][]; walls: number[][][] };
export const OPENFREEMAP_TILEJSON: string;
export const DEFAULT_VECTOR_STYLE: VectorStyle;
export interface VectorLayerHandle {
  redraw(): void;
  stats(): { cachedTiles: number; drawnFeatures: number };
  remove(): void;
}
export function addVectorLayer(map: unknown, options?: {
  url?: string; pmtilesUrl?: string; style?: VectorStyle; maxZoom?: number;
}): VectorLayerHandle;
