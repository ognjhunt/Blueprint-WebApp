// node run_seq.mjs <t0> <t1> <fps> <outdir>  -> outdir/f0000.glb ...
import { chromium } from '../../node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { start } from '../../tools/serve.mjs';
const [t0 = '2.0', t1 = '5.0', fps = '30', out = 'seq'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 8950 + Math.floor(Math.random() * 40);
const srv = await start('/home/user/spike-realistic-examples/pathtrace/webroot', port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1460, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:${port}/pathtrace/export/index.html`);
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
const n = Math.round((Number(t1) - Number(t0)) * Number(fps));
for (let i = 0; i < n; i++) {
  const t = Number(t0) + i / Number(fps);
  const f = `${out}/f${String(i).padStart(4, '0')}.glb`;
  if (fs.existsSync(f)) continue;
  const r = await page.evaluate((t) => window.__export(t), t);
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
  if (i % 10 === 0) console.log(f, t.toFixed(3));
}
await browser.close(); srv.close();
