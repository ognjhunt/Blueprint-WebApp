// Motion checks for the move-totes scene (planted-foot drift, knee rate, torso tilt, hand reach misses,
// fingers through the tote wall vs through the hand-hold, loop seam of robot, totes, rollers, drums, camera).
// usage: node tools/move-totes-check.mjs [fps=30]
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const fps = +(process.argv[2] ?? 30);
const port = 8900 + Math.floor(Math.random() * 90);
const srv = await start(DIST, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html?shot&scene=move-totes&w=320&h=200&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
console.log(JSON.stringify(await page.evaluate((f) => window.__scene.debug.measure(f), fps), null, 1));
await browser.close(); srv.close();
