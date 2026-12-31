import type { GeoJSONFeature, MapBloodCore } from './index.d.ts';
export interface LocaleStrings { dir: 'ltr' | 'rtl'; [key: string]: string }
export declare const LOCALES: Record<'en' | 'fa', LocaleStrings>;
export declare function localeStrings(locale?: string): LocaleStrings;
export declare function formatNumber(value: number, locale?: string, options?: Intl.NumberFormatOptions): string;
export declare function applyLocale(root: Element, locale?: string): LocaleStrings;
export interface MapPoint { lon: number; lat: number; properties: Record<string, unknown>; feature?: GeoJSONFeature }
export declare function pointsFromGeoJSON(data: unknown): MapPoint[];
export declare function parseCSV(text: string, options?: { delimiter?: string }): { headers: string[]; rows: Array<Record<string, string>> };
export declare function csvToGeoJSON(text: string, options?: { delimiter?: string; lonColumn?: string; latColumn?: string }): { type: 'FeatureCollection'; features: GeoJSONFeature[]; skipped: number; lonColumn: string; latColumn: string };
export interface Cluster { isCluster: boolean; count: number; lon: number; lat: number; x: number; y: number; points: MapPoint[] }
export declare function clusterPoints(points: MapPoint[], project: (lon: number, lat: number) => [number, number], options?: { radius?: number; minPoints?: number; core?: MapBloodCore; batchProject?: (pairs: Float64Array) => Float64Array }): Cluster[];
export declare function heatmapIntensity(points: MapPoint[], project: (lon: number, lat: number) => [number, number], options: { width: number; height: number; radius?: number; weight?: string | ((p: MapPoint) => number); core?: MapBloodCore; batchProject?: (pairs: Float64Array) => Float64Array }): { data: Float32Array; max: number; width: number; height: number };
export declare function heatColor(q: number): [number, number, number, number];
export declare function heatRamp(grid: Float32Array, max: number, opacity?: number): Uint8ClampedArray;
export declare function haversine(a: [number, number], b: [number, number]): number;
export declare function pathLength(coords: Array<[number, number]>): number;
export declare function polygonArea(coords: Array<[number, number]>): number;
export declare function formatDistance(metres: number, locale?: string): string;
export declare function formatArea(m2: number, locale?: string): string;
export declare class DrawSession {
  constructor(mode?: 'point' | 'line' | 'polygon');
  mode: 'point' | 'line' | 'polygon'; coords: Array<[number, number]>; finished: boolean;
  addPoint(coord: [number, number]): number;
  moveVertex(index: number, coord: [number, number]): void;
  removeVertex(index: number): void;
  undo(): [number, number] | null; clear(): void;
  readonly valid: boolean;
  measurements(): { length: number; area: number; vertices: number };
  toGeoJSON(properties?: Record<string, unknown>): GeoJSONFeature | null;
  finish(properties?: Record<string, unknown>): GeoJSONFeature | null;
}
export interface SpectralPoint { label: string; band: number | null; value: number; layer?: string }
export interface SpectralProfile { lon: number; lat: number; points: SpectralPoint[] }
export declare function spectralProfileFromLayers(handles: unknown[], lon: number, lat: number, options?: { locale?: string; labels?: Record<number, string> }): SpectralProfile;
export declare function spectralChartSVG(profile: SpectralProfile, options?: { width?: number; height?: number; locale?: string; title?: string }): string;
export declare function renderSpectralProfile(element: Element, profile: SpectralProfile, options?: { locale?: string; title?: string }): SpectralProfile;
export declare function lonLatToTile(lon: number, lat: number, z: number): [number, number];
export interface TilePackPlan { tiles: Array<{ z: number; x: number; y: number; url: string }>; count: number; bounds: number[]; minZoom: number; maxZoom: number; tileUrl: string }
export declare function tilePackPlan(options: { bounds: [number, number, number, number]; minZoom: number; maxZoom: number; tileUrl: string; maxTiles?: number }): TilePackPlan;
export declare function downloadTilePack(plan: TilePackPlan, options?: { cacheName?: string; cachesImpl?: unknown; fetchImpl?: typeof fetch; concurrency?: number; onProgress?: (p: { done: number; failed: number; total: number }) => void }): Promise<{ cacheName: string; downloaded: number; failed: number; total: number }>;
export declare function offlineTileProvider(options: { tileUrl: string; cacheName?: string; fallbackToNetwork?: boolean; cachesImpl?: unknown; fetchImpl?: typeof fetch }): (z: number, x: number, y: number) => Promise<Blob>;
export declare function deleteTilePack(cacheName?: string, options?: { cachesImpl?: unknown }): Promise<boolean>;
export interface MapSpec { version?: 1; center?: [number, number]; zoom?: number; locale?: string; dir?: 'ltr' | 'rtl'; basemap?: Record<string, unknown> & { type: 'tile' | 'wms' | 'wmts' | 'pmtiles'; url: string }; layers?: Array<Record<string, unknown> & { id?: string; type: string }> }
export declare function validateMapSpec(spec: MapSpec): Required<Pick<MapSpec, 'version' | 'layers'>> & MapSpec;
export declare function applyMapSpec(map: unknown, spec: MapSpec, options?: { fetchImpl?: typeof fetch }): Promise<{ spec: MapSpec; layers: Map<string, { remove(): void }>; remove(): void }>;
export interface PointLayerHandle { id?: string; points: MapPoint[]; visible: boolean; setVisible(v: boolean): void; setData(data: unknown): void; remove(): void }
export declare function attachOverlay(map: unknown): { canvas: HTMLCanvasElement; redraw(): void; remove(): void };
export declare function addClusterLayer(map: unknown, data: unknown, options?: Record<string, unknown>): PointLayerHandle & { clusters(): Cluster[] };
export declare function addHeatmapLayer(map: unknown, data: unknown, options?: Record<string, unknown>): PointLayerHandle;
export declare function addCSVLayer(map: unknown, text: string, options?: Record<string, unknown>): PointLayerHandle & { geojson: ReturnType<typeof csvToGeoJSON>; skipped: number };
export declare function createDrawTool(map: unknown, options?: { mode?: 'point' | 'line' | 'polygon'; locale?: string; onChange?: (e: unknown) => void; onFinish?: (feature: GeoJSONFeature, measurements: unknown) => void; onCancel?: () => void }): { session: DrawSession; active: boolean; start(): void; stop(): void; finish(): GeoJSONFeature | null; cancel(): void; setMode(mode: string): void; remove(): void };
export declare function auditAccessibility(root: Element): Array<{ rule: string; element: string }>;
export declare function enhanceAccessibility(map: unknown, container?: Element, options?: { locale?: string }): LocaleStrings;
