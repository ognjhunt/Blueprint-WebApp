// node run.mjs <t> <out.glb>
import { chromium } from '../../node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { start } from '../../tools/serve.mjs';
const [t = '2.7', out = 'scene_t2.70.glb'] = process.argv.slice(2);
const port = 8950 + Math.floor(Math.random() * 40);
const srv = await start('/home/user/spike-realistic-examples/pathtrace/webroot', port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1460, height: 900 } });
page.on('console', (m) => console.log('page:', m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:${port}/pathtrace/export/index.html?t=${t}`);
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
const r = await page.evaluate((t) => window.__export(), t);
fs.writeFileSync(out, Buffer.from(r.b64, 'base64'));
fs.writeFileSync(out.replace('.glb', '.json'), JSON.stringify({ camInfo: r.camInfo, outline: r.outline }, null, 1));
console.log('wrote', out, fs.statSync(out).size, JSON.stringify(r.camInfo), JSON.stringify(r.outline));
await browser.close(); srv.close();
