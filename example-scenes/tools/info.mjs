import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './serve.mjs';
// Usage: node tools/info.mjs [scene=pack-orders]
const SCENE = process.argv[2] || 'pack-orders';
const srv = await start(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), 8771);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 730, height: 456 } });
await page.goto(`http://127.0.0.1:8771/index.html?shot&scene=${SCENE}&w=730&h=456&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
const r = await page.evaluate(() => { const s = window.__scene, R = s.renderer; R.info.autoReset = false; R.info.reset(); s.setTime(1); s.render(); const i = { calls: R.info.render.calls, tris: R.info.render.triangles, geos: R.info.memory.geometries, tex: R.info.memory.textures, progs: R.info.programs.length }; let meshes = 0; s.scene.traverse(o => { if (o.isMesh && o.visible) meshes++; }); i.meshes = meshes;
  const tri = (root) => { let n = 0; root.traverse(o => { if (o.isMesh && o.visible) { const g = o.geometry, c = g.index ? g.index.count / 3 : g.attributes.position.count / 3; n += c * (o.isInstancedMesh ? o.count : 1); } }); return Math.round(n); };
  i.groups = {}; for (const c of s.scene.children) i.groups[c.name || c.type] = (i.groups[c.name || c.type] || 0) + tri(c);
  i.content = {}; for (const c of s.content.children) i.content[c.name || c.type] = (i.content[c.name || c.type] || 0) + tri(c); const t0 = performance.now(); for (let k = 0; k < 5; k++) { s.setTime(1 + k / 30); s.render(); } R.getContext().finish(); i.msPerFrameSwiftshader = (performance.now() - t0) / 5; return i; });
console.log(r); await browser.close(); srv.close();
