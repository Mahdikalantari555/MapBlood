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
  on(type: "move" | "zoom" | "tileerror", callback: (detail: any) => void): () => void;
  destroy(): void;
}
