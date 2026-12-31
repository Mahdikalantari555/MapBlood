import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
const files = ['demo/mapblood.js', 'demo/core.wasm'];
let total = 0;
for (const file of files) {
  const data = await readFile(new URL('../' + file, import.meta.url));
  const size = gzipSync(data, { level: 9 }).byteLength;
  total += size;
  console.log(`${file}: ${size} bytes gzip`);
}
console.log(`total: ${total} bytes gzip (budget: 30720)`);
if (total > 30 * 1024) process.exitCode = 1;
// Optional modules are reported for honesty but not part of the core
// budget: they load only when imported.
for (const file of ['demo/extras.js', 'demo/react.js', 'demo/vue.js', 'demo/webgpu.js', 'demo/bloodgeo.js', 'demo/vector.js']) {
  const data = await readFile(new URL('../' + file, import.meta.url));
  console.log(`${file}: ${gzipSync(data, { level: 9 }).byteLength} bytes gzip (optional, outside core budget)`);
}
