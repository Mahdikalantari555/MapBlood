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
