export interface MapBloodCore {
  project(lon: number, lat: number, zoom: number): [number, number];
  unproject(x: number, y: number, zoom: number): [number, number];
  visibleTiles(lon: number, lat: number, zoom: number, width: number, height: number): Array<[number, number, number, number]>;
}
export interface MapBloodOptions {
  center?: [number, number]; zoom?: number; minZoom?: number; maxZoom?: number;
  tileUrl?: string; attribution?: string; maxTiles?: number; tileFadeDuration?: number;
  syncUrl?: boolean; urlStateKey?: string;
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
export interface COGOptions { url: string; band?: number; maskBand?: number; maskValues?: number[]; valueRange?: [number,number]; maxSize?: number; opacity?: number; colors?: RasterLayerOptions['colors']; id?: string; date?: string; onError?: (error:Error)=>void; }
export interface COGLayerHandle extends RasterLayerHandle { metadata: {width:number;height:number;previewWidth:number;previewHeight:number;band:number;valueRange:[number,number];bounds:number[];crs:string;maskBand:number|null;maskValues:number[]|null}; setMaskEnabled(enabled:boolean):Promise<boolean>; zonalStats(geometry: GeoJSONFeature | {type:'Polygon'|'MultiPolygon';coordinates:number[][][] | number[][][][]}): {count:number;min:number|null;max:number|null;mean:number|null;standardDeviation:number|null;band:number;approximate:true}; }
export interface COGSeriesHandle { id:string; dates:string[]; readonly date:string; setDate(date:string):Promise<string>; setOpacity(value:number):void; setMaskEnabled(enabled:boolean):Promise<boolean>; inspect(lon:number,lat:number):ReturnType<COGLayerHandle['inspect']>; remove():void; }
export interface COGCompareHandle { before:COGLayerHandle; after:COGLayerHandle; setPosition(position:number):number; remove():void; }
export interface STACSearchQuery { collections?: string[]; ids?: string[]; bbox?: number[]; datetime?: string; intersects?: Record<string, unknown>; limit?: number; [key:string]: unknown; }
export interface STACItem { type:'Feature'; id:string; bbox?:number[]; assets: Record<string,{href:string;type?:string;roles?:string[]}>; [key:string]: unknown; }
export interface GeoJSONFeature {
  type: "Feature"; properties?: Record<string, unknown> | null;
  geometry: { type: string; coordinates: unknown };
}
export declare function loadCore(url: string | URL): Promise<MapBloodCore>;
export declare function utmToLonLat(easting:number,northing:number,zone:number,northernHemisphere?:boolean):[number,number];
export declare class MapBlood {
  constructor(canvas: HTMLCanvasElement, core: MapBloodCore, options?: MapBloodOptions);
  center: [number, number]; zoom: number; attribution: string;
  setView(center: [number, number], zoom?: number): this;
  setZoom(zoom: number, anchor?: [number, number]): this;
  zoomIn(): this; zoomOut(): this; resetView(): this;
  setTileUrl(url: string, attribution?: string): void;
  setPMTiles(url: string, options?: {attribution?:string}): Promise<{metadata:Record<string,unknown>;archive:unknown}>;
  restoreUrlState(): boolean;
  exportImage(options?: {type?:'image/png'|'image/jpeg'|'image/webp';quality?:number}): Promise<Blob>;
  addCOGLayer(options: COGOptions): Promise<COGLayerHandle>;
  addUncertaintyLayer(options: COGOptions): Promise<COGLayerHandle>;
  addCOGSeries(options: Omit<COGOptions,'url'> & {id?:string;frames:Array<{date:string;url:string;band?:number;valueRange?:[number,number]}>}): Promise<COGSeriesHandle>;
  addCOGCompare(options: Omit<COGOptions,'url'> & {before:COGOptions;after:COGOptions;position?:number}): Promise<COGCompareHandle>;
  searchSTAC(endpoint: string, query?: STACSearchQuery): Promise<STACItem[]>;
  addSTACItem(item: STACItem, options?: Omit<COGOptions,'url'> & {assetKey?:string}): Promise<COGLayerHandle>;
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
