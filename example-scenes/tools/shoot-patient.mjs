// shoot.mjs with no screenshot timeout (for a loaded machine). Usage as shoot.mjs:
// node tools/shoot.mjs <scene> <outdir> <w>x<h> <t1,t2,...> [backdrop] [quality] [extra query]
import { chromium } from 'playwright';
import fs from 'node:fs';
import { start, DIST } from './serve.mjs';
const [scene = 'pack-orders', out = 'shots/pack-orders', size = '1460x900', ts = '0,1.4,2.8,4.1,5.5,6.9,8.2,9.6', backdrop = 'site', quality = 'high', extra = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const port = 8800 + Math.floor(Math.random() * 100);
const srv = await start(DIST, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' || m.text().startsWith('IK') || m.text().startsWith('DBG')) console.log('page:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/index.html?shot&scene=${scene}&w=${w}&h=${h}&backdrop=${backdrop}&quality=${quality}&t=0${extra}`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
console.log('ready in', Date.now() - t0, 'ms');
for (const t of ts.split(',').map(Number)) {
  const t1 = Date.now();
  await page.evaluate((t) => window.__frame(t), t);
  const f = `${out}/${scene}_${backdrop}_${w}x${h}_t${t.toFixed(2)}.png`;
  await page.screenshot({ path: f, timeout: 0 });
  console.log(f, Date.now() - t1, 'ms');
}
await browser.close(); srv.close();
