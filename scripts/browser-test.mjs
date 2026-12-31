// Headless-browser smoke test for the demo and benchmark pages.
//
// Dependency-free on purpose: it serves the repo over a local HTTP server,
// launches a Chromium binary directly and drives it over the DevTools
// protocol (Node >= 22 global WebSocket). No playwright/puppeteer package
// is needed at runtime; CI only uses `npx playwright install chromium`
// to obtain a browser binary in ~/.cache/ms-playwright.
//
// Usage: node scripts/browser-test.mjs
// Browser lookup order: $MAPBLOOD_CHROMIUM, $CHROMIUM_PATH,
// $PLAYWRIGHT_BROWSERS_PATH, ~/.cache/ms-playwright, then PATH
// (chromium / chromium-browser / google-chrome).
//
// What it asserts:
//   1. demo/index.html loads, the module runs (size badge populated),
//      no uncaught page errors. External tile requests are fulfilled
//      locally with a 1x1 PNG so the test needs no network.
//   2. The WebGPU probe resolves (supported or a clean reason) and the
//      demo renderer toggle either activates WebGPU or reports the
//      WebGL fallback — never an uncaught error. Headless Chromium may
//      legitimately lack WebGPU; that is reported, not failed.
//   3. docs/benchmark.html runs its live measurements to completion and
//      reports positive core-math timing, payload sizes and WebGL fps.
import { createServer } from 'node:http';
import { readFile, readdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const TIMEOUT_MS = 60_000;

function fail(message) {
  console.error(`browser-test: FAIL — ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

// ---------- static server ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.md': 'text/markdown; charset=utf-8',
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!path.startsWith(normalize(root))) { res.writeHead(403).end(); return; }
    const data = await readFile(path);
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- find a Chromium binary ----------
async function findInCache(dir, depth = 0) {
  if (depth > 4) return [];
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return []; }
  const found = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await findInCache(path, depth + 1));
    else if (['chrome', 'headless_shell', 'chromium'].includes(entry.name)) {
      try { if ((await stat(path)).mode & 0o111) found.push(path); } catch { /* skip */ }
    }
  }
  return found;
}
async function findChromium() {
  for (const env of ['MAPBLOOD_CHROMIUM', 'CHROMIUM_PATH'])
    if (process.env[env]) return process.env[env];
  const cacheDirs = [process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache', 'ms-playwright')].filter(Boolean);
  for (const dir of cacheDirs) {
    const candidates = await findInCache(dir);
    // Prefer full Chrome over the headless shell: better WebGL/WebGPU.
    const chrome = candidates.find(p => p.endsWith('/chrome'));
    if (chrome || candidates[0]) return chrome || candidates[0];
  }
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    for (const dir of (process.env.PATH || '').split(':')) {
      const path = join(dir, name);
      try { if ((await stat(path)).mode & 0o111) return path; } catch { /* keep looking */ }
    }
  }
  return null;
}

const chromium = await findChromium();
if (!chromium) {
  console.error('browser-test: no Chromium binary found. Install one with ' +
    '`npx -y playwright@1.49.1 install chromium` or set CHROMIUM_PATH.');
  server.close();
  process.exit(2);
}
if (typeof WebSocket === 'undefined') {
  console.error('browser-test: Node >= 22 (global WebSocket) is required for CDP.');
  server.close();
  process.exit(2);
}
console.log(`browser-test: using ${chromium}`);

// ---------- launch + CDP ----------
const profile = await mkdtemp(join(tmpdir(), 'mapblood-browser-test-'));
const chrome = spawn(chromium, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeStderr = '';
chrome.stderr.on('data', chunk => { chromeStderr += chunk; });

async function devToolsPort() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      const port = Number(text.split('\n')[0]);
      if (port) return port;
    } catch { /* not written yet */ }
    if (chrome.exitCode != null)
      fail(`Chromium exited early (${chrome.exitCode}): ${chromeStderr.slice(-500)}`);
    await new Promise(r => setTimeout(r, 200));
  }
  fail('Chromium did not open a DevTools port in time');
}

const port = await devToolsPort();
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find(t => t.type === 'page');
if (!page?.webSocketDebuggerUrl) fail('no page target from Chromium DevTools');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 1;
const pending = new Map();
const eventHandlers = new Map();
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(`${message.error.message} (${message.error.code})`));
    else resolve(message.result);
  } else if (message.method && eventHandlers.has(message.method)) {
    for (const handler of eventHandlers.get(message.method)) handler(message.params);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const on = (method, handler) => {
  if (!eventHandlers.has(method)) eventHandlers.set(method, []);
  eventHandlers.get(method).push(handler);
};

const pageErrors = [];
on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
  pageErrors.push(exceptionDetails?.exception?.description ||
    exceptionDetails?.text || 'uncaught exception');
});

// Fulfil external basemap tiles locally: deterministic, no network.
const TILE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
on('Fetch.requestPaused', ({ requestId, request }) => {
  const isTile = /arcgisonline\.com|tile\.openstreetmap\.org/.test(request.url);
  const respond = isTile
    ? send('Fetch.fulfillRequest', {
        requestId, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'image/png' },
          { name: 'access-control-allow-origin', value: '*' }],
        body: TILE_PNG,
      })
    : send('Fetch.continueRequest', { requestId });
  respond.catch(() => { /* request already gone */ });
});

async function evaluate(expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails)
    fail(`evaluate failed: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
  return result.value;
}
async function waitFor(expression, description, timeoutMs = TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await new Promise(r => setTimeout(r, 250));
  }
  fail(`timed out waiting for ${description}`);
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

  // 1 · Demo smoke test.
  await send('Page.navigate', { url: `${base}/demo/index.html` });
  await waitFor(`document.getElementById('size')?.textContent.includes('core')`,
    'demo module to run and populate the size badge');
  const demoState = await evaluate(`({
    canvas: Boolean(document.getElementById('map')),
    status: document.getElementById('status')?.textContent,
    toggle: Boolean(document.getElementById('rendererToggle')),
    benchmarkLink: Boolean(document.querySelector('a[href="./benchmark.html"]')),
  })`);
  if (!demoState.canvas) fail('demo map canvas missing');
  if (!demoState.toggle) fail('demo WebGPU renderer toggle missing');
  if (!demoState.benchmarkLink) fail('demo benchmark link missing');
  console.log(`browser-test: demo loaded (status: ${demoState.status})`);

  // 2 · WebGPU probe + toggle (fallback is a pass in headless).
  const probe = await evaluate(`import('./webgpu.js').then(m => m.probeWebGPU())`);
  console.log(`browser-test: WebGPU probe supported=${probe.supported}` +
    (probe.supported ? '' : ` (${probe.reason})`));
  await evaluate(`document.getElementById('rendererToggle').click()`);
  await waitFor(
    `document.getElementById('toolStatus')?.textContent.match(/WebGPU|WebGL/)`,
    'renderer toggle to report WebGPU or the WebGL fallback', 30_000);
  const toggleMessage = await evaluate(
    `document.getElementById('toolStatus').textContent`);
  console.log(`browser-test: renderer toggle: ${toggleMessage}`);
  if (probe.supported && !/WebGPU renderer active/.test(toggleMessage))
    fail('WebGPU probe said supported but the renderer did not activate');

  // 3 · Benchmark page runs to completion with real measurements.
  await send('Page.navigate', { url: `${base}/docs/benchmark.html` });
  await waitFor(`window.__benchmarkReady === true`, 'benchmark page module to load');
  await evaluate(`document.getElementById('runAll').click()`);
  try { await waitFor(`window.__benchmarkDone === true`, 'benchmark measurements to finish', 45_000); }
  catch (e) { console.log('browser-test: benchmark status:', await evaluate(`document.getElementById('status')?.textContent`), 'errors:', pageErrors.join(' | ')); throw e; }
  const bench = await evaluate(`window.__benchmarkResults`);
  if (bench.error) fail(`benchmark page reported an error: ${bench.error}`);
  if (!(bench.coreMath?.microsPerFrameMedian > 0)) fail('benchmark core-math timing missing');
  if (!(bench.sizes?.coreRaw > 0)) fail('benchmark payload sizes missing');
  if (!(bench.webglRender?.fps > 0)) fail('benchmark WebGL fps missing');
  console.log(`browser-test: benchmark core-math ${bench.coreMath.microsPerFrameMedian.toFixed(2)} µs/frame, ` +
    `core ${bench.sizes.coreRaw} B raw, WebGL ${bench.webglRender.fps.toFixed(1)} fps, ` +
    `WebGPU ${bench.webgpuRender?.fps ? bench.webgpuRender.fps.toFixed(1) + ' fps' : 'unavailable here'}`);

  if (pageErrors.length) fail(`uncaught page errors: ${pageErrors.join(' | ')}`);
  console.log('browser-test: PASS');
} finally {
  try { ws.close(); } catch { /* already closed */ }
  chrome.kill('SIGKILL');
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
