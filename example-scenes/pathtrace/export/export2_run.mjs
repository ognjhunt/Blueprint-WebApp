// Export a registered scene to GLB for the path tracer.
//   node export2_run.mjs <scene> <outdir> <t>                one still: <outdir>/<scene>_t<t>.glb + .json
//   node export2_run.mjs <scene> <outdir> <t0>:<t1>:<fps>    a range:   <outdir>/f0000.glb ... + cam.json
//   node export2_run.mjs <scene> <outdir> loop:<fps>         the scene's whole loop, frames t = i/fps, i < LOOP*fps
//   node export2_run.mjs <scene> <outdir> static:<fps>[:<i0>:<i1>]   static-once: <outdir>/static.glb + meta.json once,
//                                                            then <outdir>/frames/fNNNN.json (+ fNNNN_geom.glb) per frame
// Resumable: a frame whose file exists is skipped; every file is written to <name>.part and renamed.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../../tools/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');                     // example-scenes/
const [id = 'pack-orders', out = 'out', spec = '2.7', backdrop = 'site'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(root, 'pathtrace/out/.export2'), { recursive: true });
await build({ entryPoints: [path.join(here, 'export2.js')], bundle: true, format: 'esm', outfile: path.join(root, 'pathtrace/out/.export2/bundle.js'), logLevel: 'error', nodePaths: [path.join(root, 'node_modules')] });
fs.writeFileSync(path.join(root, 'pathtrace/out/.export2/index.html'), '<!doctype html><html><body><script type="module" src="/pathtrace/out/.export2/bundle.js"></script></body></html>');
const port = 9000 + Math.floor(Math.random() * 50);
const srv = await start(root, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1460, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
await page.goto(`http://127.0.0.1:${port}/pathtrace/out/.export2/index.html`);
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });

const writeAtomic = (f, buf) => { fs.writeFileSync(f + '.part', buf); fs.renameSync(f + '.part', f); };
let times, single = false;
if (spec.startsWith('static:')) {
  const [fps, i0, i1] = spec.slice(7).split(':').map(Number);
  const LOOP = await page.evaluate((o) => window.__loop(o), { scene: id, backdrop });
  const all = Array.from({ length: Math.round(LOOP * fps) }, (_, i) => i / fps);
  const ts = Date.now();
  const scan = await page.evaluate((o) => window.__scan(o), { scene: id, times: all, backdrop });
  console.log(`static scan: ${scan.nodes} nodes, ${scan.dyn} move, ${scan.visvar} change visibility, ${scan.geom.length} change geometry [${scan.geomNames.join(' ')}], ${scan.hiddenAlways.length} always hidden; ${((Date.now() - ts) / 1000).toFixed(1)} s`);
  const st = await page.evaluate((o) => window.__static(o), { times: all });
  writeAtomic(path.join(out, 'static.glb'), Buffer.from(st.b64, 'base64'));
  writeAtomic(path.join(out, 'meta.json'), JSON.stringify({ ...scan, cam: st.camInfo, fps, loop: LOOP, frames: all.length }, null, 1));
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
  const t1 = Date.now(); let n = 0;
  for (let i = i0 ?? 0; i < (i1 ?? all.length); i++) {
    const f = path.join(out, 'frames', `f${String(i).padStart(4, '0')}.json`);
    if (fs.existsSync(f)) continue;
    const r = await page.evaluate((o) => window.__frameData(o), { t: all[i] });
    if (r.geomB64) writeAtomic(f.replace('.json', '_geom.glb'), Buffer.from(r.geomB64, 'base64'));
    writeAtomic(f, JSON.stringify({ i, t: r.t, dyn: r.dyn, hidden: r.hidden, geom: !!r.geomB64 }));
    if (++n % 48 === 0) console.log(`frame data ${i + 1}/${all.length}, ${((Date.now() - t1) / n / 1000).toFixed(2)} s/frame`);
  }
  console.log(`static export done: ${n} frame files, ${((Date.now() - t1) / Math.max(n, 1) / 1000).toFixed(2)} s/frame`);
  await browser.close(); srv.close(); process.exit(0);
}
if (spec.startsWith('loop:')) {
  const fps = Number(spec.slice(5));
  const LOOP = await page.evaluate((o) => window.__loop(o), { scene: id, backdrop });
  times = Array.from({ length: Math.round(LOOP * fps) }, (_, i) => i / fps);
  console.log(`loop ${LOOP} s at ${fps} fps: ${times.length} frames`);
} else if (spec.includes(':')) {
  const [a, b, fps] = spec.split(':').map(Number);
  times = Array.from({ length: Math.round((b - a) * fps) }, (_, i) => a + i / fps);
} else { times = [Number(spec)]; single = true; }

const camFile = path.join(out, 'cam.json');
const t0 = Date.now(); let done = 0;
for (let i = 0; i < times.length; i++) {
  const f = single ? path.join(out, `${id}_t${times[0].toFixed(2)}.glb`) : path.join(out, `f${String(i).padStart(4, '0')}.glb`);
  const needCam = !single && i === 0 && !fs.existsSync(camFile);
  if (fs.existsSync(f) && !needCam) continue;
  const r = await page.evaluate((o) => window.__export(o), { scene: id, t: times[i], backdrop });
  writeAtomic(f, Buffer.from(r.b64, 'base64'));
  if (single || i === 0) {
    writeAtomic(single ? f.replace('.glb', '.json') : camFile, JSON.stringify(r.camInfo, null, 1));
    console.log(f, 'skipped:', JSON.stringify(r.skipped), 'top:', r.top.join(' '));
  }
  done++;
  if (done % 24 === 0) console.log(`exported ${i + 1}/${times.length}, ${((Date.now() - t0) / done / 1000).toFixed(1)} s/frame`);
}
await browser.close(); srv.close();
