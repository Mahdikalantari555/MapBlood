export interface MapBloodCore {
  project(lon: number, lat: number, zoom: number): [number, number];
  unproject(x: number, y: number, zoom: number): [number, number];
  visibleTiles(lon: number, lat: number, zoom: number, width: number, height: number): Array<[number, number, number, number]>;
}
export interface MapBloodOptions {
  center?: [number, number]; zoom?: number; minZoom?: number; maxZoom?: number;
  tileUrl?: string; attribution?: string; maxTiles?: number; tileFadeDuration?: number;
  onTileError?: (error: {z:number;x:number;y:number;url:string}) => void;
  onClickFeature?: (feature: GeoJSONFeature, x: number, y: number) => void;
}
export interface RasterLayerOptions {
  id?: string; url: string; bounds: [number, number, number, number]; opacity?: number;
  valueRange?: [number, number]; colors?: [[number,number,number],[number,number,number],[number,number,number]];
  onError?: (error: Error) => void;
}
export interface RasterLayerHandle {
  id: string; setOpacity(value: number): void; setUrl(url: string): void;
  inspect(lon: number, lat: number): {id:string;lon:number;lat:number;normalized:number;value:number;pixel:number[]} | null;
  remove(): void;
}
export interface RasterSeriesHandle extends RasterLayerHandle { dates: string[]; readonly date: string; setDate(date: string): string; }
export interface RasterCompareHandle { before: RasterLayerHandle; after: RasterLayerHandle; setPosition(position: number): number; remove(): void; }
export interface GeoJSONFeature {
  type: "Feature"; properties?: Record<string, unknown> | null;
  geometry: { type: string; coordinates: unknown };
}
export declare function loadCore(url: string | URL): Promise<MapBloodCore>;
export declare class MapBlood {
  constructor(canvas: HTMLCanvasElement, core: MapBloodCore, options?: MapBloodOptions);
  center: [number, number]; zoom: number; attribution: string;
  setView(center: [number, number], zoom?: number): this;
  setZoom(zoom: number, anchor?: [number, number]): this;
  zoomIn(): this; zoomOut(): this; resetView(): this;
  setTileUrl(url: string, attribution?: string): void;
  addGeoJSON(data: GeoJSONFeature | {type:"FeatureCollection";features:GeoJSONFeature[]}): this;
  setGeoJSON(data: GeoJSONFeature | {type:"FeatureCollection";features:GeoJSONFeature[]}): this;
  addLayer(data: GeoJSONFeature | {type:"FeatureCollection";features:GeoJSONFeature[]}): {remove():void};
  addMarker(element: HTMLElement, lngLat: [number, number]): {remove():void};
  addRasterLayer(options: RasterLayerOptions): RasterLayerHandle;
  addRasterSeries(options: Omit<RasterLayerOptions, 'url'> & {frames: Array<{date:string;url:string}>}): RasterSeriesHandle;
  addRasterCompare(options: Omit<RasterLayerOptions, 'url'> & {position?:number;before:{url:string;id?:string};after:{url:string;id?:string}}): RasterCompareHandle;
  on(type: "move" | "zoom" | "tileerror", callback: (detail: any) => void): () => void;
  destroy(): void;
}
