import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
for (const page of ['demo/index.html', 'docs/index.html', 'demo/benchmark.html', 'docs/benchmark.html']) {
  const html = await readFile(new URL(page, root), 'utf8');
  const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  if (!match) throw new Error(`${page} is missing its module script`);
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: match[1], encoding: 'utf8'
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exit(result.status || 1);
  }
  // Plain-browser pages must resolve the optional adapter dependencies.
  for (const name of ['geotiff', 'pmtiles'])
    if (!html.includes(`"${name}"`)) throw new Error(`${page} import map is missing "${name}"`);
  console.log(`${page} module syntax + import map: PASS`);
}
// The Pages copy must be the generated output of scripts/build-docs.mjs.
for (const file of ['index.html', 'mapblood.js', 'globe.js', 'extras.js', 'react.js', 'vue.js', 'webgpu.js', 'bloodgeo.js', 'vector.js', 'benchmark.html', 'core.wasm']) {
  const [demo, docs] = await Promise.all([
    readFile(new URL(`demo/${file}`, root)), readFile(new URL(`docs/${file}`, root))]);
  if (!demo.equals(docs)) throw new Error(`docs/${file} is stale; run npm run build:docs`);
}
const cname = await readFile(new URL('docs/CNAME', root), 'utf8');
if (cname.trim() !== 'mapblood.bloodpkgs.org') throw new Error('docs/CNAME must contain mapblood.bloodpkgs.org');
console.log('docs/ Pages copy in sync with demo/: PASS');
