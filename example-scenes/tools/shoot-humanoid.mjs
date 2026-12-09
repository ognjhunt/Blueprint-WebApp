// Render preview shots of the generic humanoid to shots/humanoid/ via headless Chromium.
// usage: node tools/shoot-humanoid.mjs [round] [shot ...]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const data = await readFile(p);
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const round = process.argv[2] ?? 'r1';
const wheeledRun = round.startsWith('w');
const outDir = wheeledRun ? 'shots/humanoid-wheeled' : 'shots/humanoid';
const all = wheeledRun
  ? ['wfront', 'wthreequarter', 'wside', 'wback', 'wbase', 'wlink', 'wreach', 'wtote', 'whold']
  : ['front', 'threequarter', 'side', 'back', 'head', 'hand', 'shoulder', 'reach', 'hold', 'place'];
const shots = process.argv.length > 3 ? process.argv.slice(3) : all;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 730, height: 450 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
for (const s of shots) {
  const t0 = Date.now();
  const [name, extra] = s.split('+');
  await page.goto(`http://localhost:${port}/preview/humanoid.html?shot=${name}&dpr=2${wheeledRun ? '&base=wheels' : ''}${extra ? '&' + extra : ''}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
  const info = await page.evaluate(() => ({ ik: window.__ik, ik2: window.__ik2, st: window.__stance, tris: window.bot?.triangles, br: window.__tris }));
  const canvas = await page.$('canvas');
  await canvas.screenshot({ path: join(ROOT, outDir, `${round}-${s.replace(/[+=&]/g, '_')}.png`) });
  console.log(s, `${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(info));
}
await browser.close();
server.close();
