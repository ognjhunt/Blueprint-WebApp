// Motion numbers for the greenhouse-tomatoes scene (one arm on a moving trolley; tools/check-motion.mjs expects
// two arms). Reports IK errors, tool speeds, clearance of the arm and tool to stems, fruit and leaves, how deep
// the tool gets into the leaves it pushes aside, and the loop seam. Usage: node tools/check-greenhouse.mjs
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const port = 8700 + Math.floor(Math.random() * 50);
const srv = await start(DIST, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('IK')) console.log('page:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html?shot&scene=greenhouse-tomatoes&w=320&h=200&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 900000 });
const res = await page.evaluate(() => { const d = window.__scene.debug; return { overLeaf: d.overLeaf, leafLog: d.leafLog, ik: d.ik, Q: d.Q, events: d.events, nudgedLeaves: d.nudged, removedLeaves: d.removedLeaves, ...d.check() }; });
const r3 = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(r3) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r3(x)])) : v);
console.log(JSON.stringify(r3(res), null, 1));
await browser.close(); srv.close();
