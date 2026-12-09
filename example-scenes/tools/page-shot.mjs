// Full-page screenshots at a given width. Usage: node tools/page-shot.mjs <width> <out.png> [waitMs]
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const [w = '1440', out = 'shots/page.png', wait = '60000'] = process.argv.slice(2);
const srv = await start(DIST, 8781);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://127.0.0.1:8781/index.html');
await page.waitForFunction(() => document.querySelectorAll('.art.ready').length >= document.querySelectorAll('.card.live').length + 1, null, { timeout: Number(wait) }).catch(() => console.log('timeout waiting for scenes'));
await page.waitForTimeout(1500);
await page.screenshot({ path: out, fullPage: true, timeout: 300000 });
console.log('saved', out);
await browser.close(); srv.close();
