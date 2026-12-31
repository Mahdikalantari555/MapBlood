// Type declarations for the optional WebGPU renderer (mapblood/webgpu).
import type { MapBloodCore } from './index.d.ts';

export class WebGPUUnavailableError extends Error {
  readonly reason: string;
  constructor(reason: string);
}

export interface WebGPUProbe {
  supported: boolean;
  reason: string;
  adapterInfo?: { vendor: string; architecture: string; device: string; description: string } | null;
}

export function probeWebGPU(nav?: Navigator): Promise<WebGPUProbe>;
export function fillTileUrl(template: string, z: number, x: number, y: number): string;
export function tileQuad(
  x: number, y: number, size: number, width: number, height: number,
  u0?: number, v0?: number, u1?: number, v1?: number,
): Float32Array;

export interface WebGPURendererOptions {
  center?: [number, number];
  zoom?: number;
  tileUrl?: string;
  tileProvider?: (z: number, x: number, y: number) => Promise<Blob>;
  minZoom?: number;
  maxZoom?: number;
  maxTiles?: number;
  tabIndex?: number;
  ariaLabel?: string;
  onTileError?: (event: { z: number; x: number; y: number; error: Error }) => void;
  onMove?: (view: { center: [number, number]; zoom: number }) => void;
  onDeviceLost?: (reason: string) => void;
}

export interface WebGPURenderer {
  readonly canvas: HTMLCanvasElement;
  readonly center: [number, number];
  readonly zoom: number;
  readonly stats: { frames: number; tilesDrawn: number; tilesReady: number };
  getView(): { center: [number, number]; zoom: number };
  setView(center: [number, number], zoom?: number): WebGPURenderer;
  panBy(dx: number, dy: number): WebGPURenderer;
  setZoom(zoom: number, anchor?: [number, number]): WebGPURenderer;
  setTileUrl(url: string): WebGPURenderer;
  setTileProvider(provider: (z: number, x: number, y: number) => Promise<Blob>): WebGPURenderer;
  screenToLonLat(px: number, py: number): [number, number];
  resize(): void;
  frame(): void;
  destroy(): void;
}

// Rejects with WebGPUUnavailableError when WebGPU cannot be used;
// catch it and keep the WebGL MapBlood renderer as the fallback.
export function createWebGPURenderer(
  canvas: HTMLCanvasElement, core: MapBloodCore, options?: WebGPURendererOptions,
): Promise<WebGPURenderer>;
