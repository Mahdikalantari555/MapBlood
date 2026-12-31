export interface MapBloodCore {
  project(lon: number, lat: number, zoom: number): [number, number];
  unproject(x: number, y: number, zoom: number): [number, number];
  visibleTiles(lon: number, lat: number, zoom: number, width: number, height: number): Array<[number, number, number, number]>;
  /** In-place batch transforms of Float64Array coordinate pairs. */
  projectBatch(pairs: Float64Array, zoom: number): Float64Array;
  unprojectBatch(pairs: Float64Array, zoom: number): Float64Array;
  toScreenBatch(pairs: Float64Array, center: [number, number], zoom: number, scale: number, width: number, height: number): Float64Array;
  /** Raw WASM exports + growable scratch allocator (extras batch ABI). */
  exports: WebAssembly.Exports;
  scratch(bytes: number): number;
}
export interface PaintBandOptions { lo: number; hi: number; noData?: number | null; mask?: ArrayLike<number> | null; maskValues?: number[]; maskEnabled?: boolean; pixels?: Uint8ClampedArray }
export interface PaintRGBOptions { stretches: Array<[number, number]>; gamma?: number; noData?: number | null; mask?: ArrayLike<number> | null; maskValues?: number[]; maskEnabled?: boolean; pixels?: Uint8ClampedArray }
export declare function paintBand(values: ArrayLike<number>, options: PaintBandOptions): Uint8ClampedArray;
export declare function paintRGB(values: ArrayLike<number>, options: PaintRGBOptions): Uint8ClampedArray;
export interface ElevationGrid { width:number; height:number; values:ArrayLike<number>; valid?:ArrayLike<boolean>; hillshade?:boolean; lightAzimuth?:number; lightAltitude?:number; bounds?:[number,number,number,number]; min?:number; max?:number; }
export interface GlobeTextureMetadata { width:number; height:number; url:string; }
export interface COGDEMOptions { url:string; band?:number; maxSize?:number; hillshade?:boolean; lightAzimuth?:number; lightAltitude?:number; nodata?:number|null; scale?:number; offset?:number; verticalUnits?:string; verticalDatum?:string; }
export interface CapillaryTerrainManifest { type:'CapillaryTerrain'; schemaVersion:'1.0.0'; asset:{href:string;mediaType:string;role:'elevation'}; grid:{crs:'EPSG:4326';bounds:[number,number,number,number]}; elevation:{units:string;verticalDatum:string;nodata?:number|null;scale?:number;offset?:number}; provenance:{producer:string;operation:string;[key:string]:unknown}; }
export interface TerrainLODLevel { step:number; triangles:number; }
export interface TerrainMetadata { mode:'globe'|'planar'; width:number; height:number; bounds:number[]; min:number; max:number; renderedCells:number; validVertices:number; hillshade:boolean; lodLevels:TerrainLODLevel[]; }
export interface COGDEMMetadata extends TerrainMetadata { sourceWidth:number; sourceHeight:number; previewWidth:number; previewHeight:number; band:number; crs:'EPSG:4326'; nodataMasked:boolean; scale:number; offset:number; verticalUnits:string|null; verticalDatum:string|null; }
export interface GlobeOptions { mode?:'globe'|'planar'; yaw?:number; pitch?:number; distance?:number; elevationScale?:number; }
export interface GlobeView { setElevationGrid(grid:ElevationGrid):TerrainMetadata; setMode(mode:'globe'|'planar'):'globe'|'planar'; loadCOGDEM(options:COGDEMOptions):Promise<COGDEMMetadata>; loadCapillaryTerrain(manifest:CapillaryTerrainManifest,options?:Omit<COGDEMOptions,'url'|'nodata'|'scale'|'offset'|'verticalUnits'|'verticalDatum'> & {baseUrl?:string}):Promise<COGDEMMetadata & {manifestType:'CapillaryTerrain';schemaVersion:'1.0.0';assetRole:'elevation';provenance:Record<string,unknown>}>; loadTexture(url:string):Promise<GlobeTextureMetadata>; clearTexture():void; render():void; dispose():void; }
export interface MapBloodOptions {
  center?: [number, number]; zoom?: number; minZoom?: number; maxZoom?: number;
  tileUrl?: string; attribution?: string; maxTiles?: number; tileFadeDuration?: number;
  syncUrl?: boolean; urlStateKey?: string;
  locale?: string; dir?: 'ltr' | 'rtl'; ariaLabel?: string; tabIndex?: number;
  onFrame?: () => void;
  onTileError?: (error: {z:number;x:number;y:number;url:string}) => void;
  onClickFeature?: (feature: GeoJSONFeature, x: number, y: number) => void;
}
export interface RasterLayerOptions {
  id?: string; url: string; bounds: [number, number, number, number]; opacity?: number;
  valueRange?: [number, number]; colors?: [[number,number,number],[number,number,number],[number,number,number]];
  /** Render the image's own RGB channels instead of a single-band colour ramp. */
  rgb?: boolean;
  onError?: (error: Error) => void;
}
export interface WMSOptions {
  url: string; layers: string; version?: '1.3.0' | '1.1.1'; format?: string;
  transparent?: boolean; styles?: string; tileSize?: number;
  params?: Record<string, string | number>; attribution?: string;
}
export interface WMTSOptions {
  /** RESTful template with {z}/{x}/{y} (or {TileMatrix}/{TileCol}/{TileRow}), or a KVP endpoint. */
  url: string; layer?: string; tileMatrixSet?: string; style?: string;
  format?: string; version?: string; params?: Record<string, string | number>;
  attribution?: string;
}
export interface COGRGBOptions {
  url: string; bands?: [number, number, number];
  ranges?: Array<[number, number] | null>; valueRanges?: Array<[number, number] | null>;
  gamma?: number; maskBand?: number; maskValues?: number[];
  maxSize?: number; opacity?: number; id?: string; date?: string;
  onError?: (error: Error) => void;
}
export interface COGRGBLayerHandle extends RasterLayerHandle {
  kind: 'rgb-composite';
  metadata: {width:number;height:number;previewWidth:number;previewHeight:number;bands:number[];
    ranges:Array<[number,number]>;gamma:number;maskBand:number|null;maskValues:number[]|null;
    bounds:number[];crs:string};
  inspect(lon:number,lat:number): {id:string;lon:number;lat:number;bands:number[];values:number[];
    maskValue:number|null;date:string|null} | null;
  setMaskEnabled(enabled:boolean): Promise<boolean>;
  spectralProfile(lon:number,lat:number): {id:string;lon:number;lat:number;date:string|null;points:Array<{band:number;value:number}>} | null;
}
export interface CapillaryCubeManifest {
  variable: string; units?: string; band?: number; valueRange?: [number, number];
  mask?: {band?: number; values?: number[]}; scl?: {band?: number; values?: number[]};
  maskBand?: number; maskValues?: number[];
  uncertainty?: string | {url: string; band?: number; valueRange?: [number, number]};
  uncertaintyUrl?: string; uncertaintyRange?: [number, number];
  frames: Array<{date: string; url: string; uncertaintyUrl?: string}>;
  attribution?: string; bounds?: [number, number, number, number];
}
export interface CapillaryCubeHandle {
  id: string; variable: string; units: string | null; dates: string[]; readonly date: string;
  manifest: Record<string, unknown>;
  setDate(date: string): Promise<string>; setOpacity(value: number): void;
  setMaskEnabled(enabled: boolean): Promise<boolean>;
  inspect(lon:number,lat:number): ({value:number;variable:string;units:string|null;
    uncertainty:number|null} & Record<string, unknown>) | null;
  remove(): void;
}
export interface RasterLayerHandle {
  id: string; setOpacity(value: number): void; setUrl(url: string): void;
  inspect(lon: number, lat: number): {id:string;lon:number;lat:number;normalized:number;value:number;pixel:number[]} | null;
  remove(): void;
}
export interface RasterSeriesHandle extends RasterLayerHandle { dates: string[]; readonly date: string; setDate(date: string): string; }
export interface RasterCompareHandle { before: RasterLayerHandle; after: RasterLayerHandle; setPosition(position: number): number; remove(): void; }
export interface COGOptions { url: string; band?: number; profileBands?: number[]; maskBand?: number; maskValues?: number[]; valueRange?: [number,number]; maxSize?: number; opacity?: number; colors?: RasterLayerOptions['colors']; id?: string; date?: string; onError?: (error:Error)=>void; }
export interface COGLayerHandle extends RasterLayerHandle { metadata: {width:number;height:number;previewWidth:number;previewHeight:number;band:number;valueRange:[number,number];bounds:number[];crs:string;maskBand:number|null;maskValues:number[]|null}; setMaskEnabled(enabled:boolean):Promise<boolean>; spectralProfile(lon:number,lat:number): {id:string;lon:number;lat:number;date:string|null;points:Array<{band:number;value:number}>} | null; zonalStats(geometry: GeoJSONFeature | {type:'Polygon'|'MultiPolygon';coordinates:number[][][] | number[][][][]}): {count:number;min:number|null;max:number|null;mean:number|null;standardDeviation:number|null;band:number;approximate:true}; }
export interface COGSeriesHandle { id:string; dates:string[]; readonly date:string; setDate(date:string):Promise<string>; setOpacity(value:number):void; setMaskEnabled(enabled:boolean):Promise<boolean>; inspect(lon:number,lat:number):ReturnType<COGLayerHandle['inspect']>; remove():void; }
export interface COGCompareHandle { before:COGLayerHandle; after:COGLayerHandle; setPosition(position:number):number; remove():void; }
export interface STACSearchQuery { collections?: string[]; ids?: string[]; bbox?: number[]; datetime?: string; intersects?: Record<string, unknown>; limit?: number; [key:string]: unknown; }
export interface STACItem { type:'Feature'; id:string; bbox?:number[]; assets: Record<string,{href:string;type?:string;roles?:string[]}>; [key:string]: unknown; }
export interface GeoJSONFeature {
  type: "Feature"; properties?: Record<string, unknown> | null;
  geometry: { type: string; coordinates: unknown };
}
export declare function loadCore(source: string | URL | ArrayBuffer | Uint8Array): Promise<MapBloodCore>;
export declare function utmToLonLat(easting:number,northing:number,zone:number,northernHemisphere?:boolean):[number,number];
export declare function buildWmsTileUrl(options: WMSOptions, z:number, x:number, y:number): string;
export declare function buildWmtsTileUrl(options: WMTSOptions, z:number, x:number, y:number): string;
export declare function validateRgbBands(bands?: number[], ranges?: Array<[number,number]|null>): {bands:number[];ranges?:Array<[number,number]|null>};
export declare function parseCapillaryCube(manifest: CapillaryCubeManifest, baseUrl?: string): Record<string, unknown> & {variable:string;frames:Array<{date:string;url:string;uncertaintyUrl?:string}>};
export declare class MapBlood {
  constructor(canvas: HTMLCanvasElement, core: MapBloodCore, options?: MapBloodOptions);
  center: [number, number]; zoom: number; attribution: string;
  setView(center: [number, number], zoom?: number): this;
  setZoom(zoom: number, anchor?: [number, number]): this;
  zoomIn(): this; zoomOut(): this; resetView(): this;
  setTileUrl(url: string, attribution?: string): void;
  setPMTiles(url: string, options?: {attribution?:string}): Promise<{metadata:Record<string,unknown>;archive:unknown}>;
  setWMS(options: WMSOptions): this;
  setTileProvider(provider: (z:number,x:number,y:number) => Promise<Blob>, attribution?: string): this;
  locale: string; dir: 'ltr' | 'rtl'; onFrame: (() => void) | null;
  lonLatToScreen(lon:number,lat:number): [number,number];
  lonLatToScreenBatch(pairs:Float64Array): Float64Array;
  screenToLonLat(x:number,y:number): [number,number];
  setWMTS(options: WMTSOptions): this;
  restoreUrlState(): boolean;
  exportImage(options?: {type?:'image/png'|'image/jpeg'|'image/webp';quality?:number}): Promise<Blob>;
  addCOGLayer(options: COGOptions): Promise<COGLayerHandle>;
  addCOGRGB(options: COGRGBOptions): Promise<COGRGBLayerHandle>;
  addCapillaryCube(manifest: CapillaryCubeManifest | string, options?: {id?:string;baseUrl?:string;maxSize?:number;opacity?:number;uncertainty?:boolean;uncertaintyOpacity?:number;colors?:RasterLayerOptions['colors'];onError?:(error:Error)=>void}): Promise<CapillaryCubeHandle>;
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
  createGlobe(canvas:HTMLCanvasElement, options?:GlobeOptions):Promise<GlobeView>;
  create3DView(canvas:HTMLCanvasElement, options?:GlobeOptions):Promise<GlobeView>;
  on(type: "move" | "zoom" | "tileerror", callback: (detail: any) => void): () => void;
  on(type: "move" | "zoom" | "tileerror" | "click", callback: (detail: any) => void): () => void;
  destroy(): void;
}
