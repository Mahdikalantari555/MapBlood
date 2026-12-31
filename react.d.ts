import type { MapBlood } from './index.d.ts';
export interface MapBloodMapProps {
  coreUrl: string; center?: [number, number]; zoom?: number; tileUrl?: string;
  attribution?: string; locale?: string; dir?: 'ltr' | 'rtl'; ariaLabel?: string;
  minZoom?: number; maxZoom?: number; className?: string;
  style?: Record<string, string | number>;
  onReady?: (map: MapBlood) => void;
  onMove?: (detail: { center: [number, number]; zoom: number }) => void;
  onClick?: (detail: { lon: number; lat: number; x: number; y: number }) => void;
  onError?: (error: Error) => void;
}
export declare function createMapBloodComponent(React: unknown, deps?: unknown): (props: MapBloodMapProps) => unknown;
export declare function loadMapBloodReactComponent(): Promise<(props: MapBloodMapProps) => unknown>;
