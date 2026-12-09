// Evaluate a JS expression against a loaded scene (window.__scene as `s`). Usage: node tools/eval-scene.mjs <scene> '<expr>'
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const [SCENE, EXPR] = process.argv.slice(2);
const srv = await start(DIST, 8793);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 160, height: 100 } });
page.on('console', (m) => { if (m.text().startsWith('IK') || m.type() === 'error') console.log('page:', m.text()); });
await page.goto(`http://127.0.0.1:8793/index.html?shot&scene=${SCENE}&w=160&h=100&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
const out = await page.evaluate((e) => { const s = window.__scene; return JSON.stringify(eval(e), (k, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v)); }, EXPR);
console.log(out); await browser.close(); srv.close();
