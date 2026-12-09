// Gait/carry checks for the generic humanoid: measurements, contact sheets, preview clip.
// usage: node tools/humanoid-gait.mjs measure | sheet <name> | clip <name> [fps]
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const ROOT = resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  try { const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); const d = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(d); } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const [mode = 'measure', name = 'g1', fpsArg] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 730, height: 450 } });
page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/preview/humanoid-carry.html?dpr=1${mode === 'measure' ? '&ao=0' : ''}`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
const OUT = join(ROOT, 'shots/humanoid-gait');
await mkdir(OUT, { recursive: true });
if (mode === 'measure') {
  console.log(JSON.stringify(await page.evaluate(() => window.measure(60)), null, 1));
} else {
  const fps = +(fpsArg ?? (mode === 'sheet' ? 1.5 : 12));
  const T = await page.evaluate(() => window.T_END);
  const dir = join(OUT, `${name}-frames`);
  await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  const n = Math.floor(T * fps);
  const canvas = await page.$('canvas');
  for (let i = 0; i <= n; i++) {
    await page.evaluate((t) => window.renderAt(t), i / fps);
    await canvas.screenshot({ path: join(dir, `f${String(i).padStart(4, '0')}.png`) });
    if (i % 20 === 0) console.log('frame', i, '/', n);
  }
  if (mode === 'sheet') {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', join(dir, 'f%04d.png'), '-vf', 'scale=365:-1,drawtext=text=\'t=%{eif\\:n/' + fps + '\\:d}.%{eif\\:mod(n*10/' + fps + '\\,10)\\:d}s\':x=6:y=6:fontcolor=white:fontsize=14,tile=5x6:padding=2', '-frames:v', '1', join(OUT, `${name}-sheet.png`)]);
  } else {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', join(OUT, `${name}.mp4`)]);
  }
  console.log('done');
}
await browser.close(); server.close();
