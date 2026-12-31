// Node tests for the optional WebGPU module's GPU-free surface:
// feature detection, tile URL filling and quad geometry. Actual GPU
// rendering is covered by scripts/browser-test.mjs in a real browser;
// headless CI may legitimately report WebGPU unavailable there.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  probeWebGPU, fillTileUrl, tileQuad,
  createWebGPURenderer, WebGPUUnavailableError,
} from '../demo/webgpu.js';

test('probeWebGPU reports cleanly when navigator.gpu is absent', async () => {
  for (const nav of [undefined, null, {}, { gpu: null }]) {
    const probe = await probeWebGPU(nav);
    assert.equal(probe.supported, false);
    assert.match(probe.reason, /navigator\.gpu/);
  }
});

test('probeWebGPU reports a null adapter as unsupported, not an exception', async () => {
  const probe = await probeWebGPU({ gpu: { requestAdapter: async () => null } });
  assert.equal(probe.supported, false);
  assert.match(probe.reason, /no adapter/);
});

test('probeWebGPU reports a rejecting adapter request', async () => {
  const probe = await probeWebGPU({
    gpu: { requestAdapter: async () => { throw new Error('blocked'); } },
  });
  assert.equal(probe.supported, false);
  assert.match(probe.reason, /blocked/);
});

test('probeWebGPU returns adapter info when supported', async () => {
  const probe = await probeWebGPU({
    gpu: { requestAdapter: async () => ({
      info: { vendor: 'test', architecture: 'a', device: 'd', description: 'desc' },
    }) },
  });
  assert.equal(probe.supported, true);
  assert.equal(probe.adapterInfo.vendor, 'test');
});

test('createWebGPURenderer rejects with WebGPUUnavailableError for fallback', async () => {
  const canvas = { getContext: () => null };
  const core = { visibleTiles: () => [], project: () => [0, 0], unproject: () => [0, 0] };
  await assert.rejects(
    createWebGPURenderer(canvas, core, { navigator: {} }),
    error => error instanceof WebGPUUnavailableError && /navigator\.gpu/.test(error.reason));
  await assert.rejects(
    createWebGPURenderer(canvas, core, { navigator: { gpu: { requestAdapter: async () => null } } }),
    error => error instanceof WebGPUUnavailableError && /no adapter/.test(error.reason));
});

test('fillTileUrl substitutes z/x/y and validates the template', () => {
  assert.equal(fillTileUrl('https://t/{z}/{x}/{y}.png', 11, 1200, 800),
    'https://t/11/1200/800.png');
  assert.throws(() => fillTileUrl('https://t/{z}/{x}.png', 1, 2, 3), TypeError);
});

test('tileQuad maps screen pixels to clip space with top-left UV origin', () => {
  // Tile covering the whole 800x600 viewport: corners are clip-space
  // extremes and UV (0,0) sits at the top-left vertex.
  const quad = tileQuad(0, 0, 800, 800, 600);
  assert.equal(quad.length, 24);
  assert.deepEqual([...quad.slice(0, 4)], [-1, 1, 0, 0]);       // top-left
  assert.deepEqual([...quad.slice(4, 8)], [1, 1, 1, 0]);        // top-right
  assert.equal(quad[8], -1); // bottom-left x
  assert.ok(Math.abs(quad[9] - (1 - 800 / 600 * 2)) < 1e-6); // bottom-left y (float32)
  assert.deepEqual([quad[10], quad[11]], [0, 1]);
  // Parent-tile sub-rectangle UVs pass through unchanged.
  const sub = tileQuad(100, 50, 256, 800, 600, 0.5, 0, 1, 0.5);
  assert.deepEqual([sub[2], sub[3], sub[6], sub[7]], [0.5, 0, 1, 0]);
});
