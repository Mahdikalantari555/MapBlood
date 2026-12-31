// Generate the GitHub Pages site in docs/ from the demo sources, so the
// demo and the published page can never drift apart. GitHub Pages serves
// main:/docs at https://mapblood.bloodpkgs.org (see docs/CNAME).
// docs/API.md is hand-written and left untouched by this script.
import { copyFile, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('demo/index.html', root), 'utf8');
await writeFile(new URL('docs/index.html', root), html);
await copyFile(new URL('demo/mapblood.js', root), new URL('docs/mapblood.js', root));
await copyFile(new URL('demo/globe.js', root), new URL('docs/globe.js', root));
for (const file of ['extras.js', 'react.js', 'vue.js', 'webgpu.js', 'bloodgeo.js', 'vector.js', 'benchmark.html'])
  await copyFile(new URL(`demo/${file}`, root), new URL(`docs/${file}`, root));
await copyFile(new URL('demo/core.wasm', root), new URL('docs/core.wasm', root));
await writeFile(new URL('docs/CNAME', root), 'mapblood.bloodpkgs.org\n');
console.log('docs/ regenerated from demo/ (index.html, mapblood.js, globe.js, extras.js, react.js, vue.js, webgpu.js, bloodgeo.js, vector.js, benchmark.html, core.wasm, CNAME)');
