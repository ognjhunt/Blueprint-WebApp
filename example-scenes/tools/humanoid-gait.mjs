// Gait/carry checks for the generic humanoid: measurements, contact sheets, preview clip.
// usage: node tools/humanoid-gait.mjs measure x [fps] [query] | sheet <name> [fps] [query] [t0] [t1] | clip <name> [fps] [query]
//        | stills <name> <t1,t2,...> [query]   (frames sized by the query's w/h; default 730x450)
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
const [mode = 'measure', name = 'g1', fpsArg, extra = '', t0Arg, t1Arg] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const qW = /(?:^|&)w=(\d+)/.exec(extra)?.[1] ?? 730, qH = /(?:^|&)h=(\d+)/.exec(extra)?.[1] ?? 450;
const page = await browser.newPage({ viewport: { width: +qW, height: +qH } });
page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/preview/humanoid-carry.html?dpr=1${mode === 'measure' ? '&ao=0' : ''}${extra ? '&' + extra : ''}`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
const OUT = join(ROOT, 'shots/humanoid-gait');
await mkdir(OUT, { recursive: true });
if (mode === 'stills') {
  const canvas = await page.$('canvas');
  for (const t of String(fpsArg).split(',').map(Number)) {
    await page.evaluate((x) => window.renderAt(x), t);
    await canvas.screenshot({ path: join(OUT, `${name}-t${t.toFixed(2)}.png`) });
  }
  console.log('done');
} else if (mode === 'measure') {
  console.log(JSON.stringify(await page.evaluate((f) => window.measure(f), +(fpsArg ?? 60)), null, 1));
} else {
  const fps = +(fpsArg ?? (mode === 'sheet' ? 1.5 : 12));
  const T = await page.evaluate(() => window.T_END);
  const dir = join(OUT, `${name}-frames`);
  await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  const t0 = +(t0Arg ?? 0), t1 = +(t1Arg ?? T);
  // LOOP=1: leave out the last frame (it equals the first), so the clip repeats seamlessly
  const n = process.env.LOOP ? Math.round((t1 - t0) * fps) - 1 : Math.floor((t1 - t0) * fps);
  const canvas = await page.$('canvas');
  for (let i = 0; i <= n; i++) {
    await page.evaluate((t) => window.renderAt(t), t0 + i / fps);
    await canvas.screenshot({ path: join(dir, `f${String(i).padStart(4, '0')}.png`) });
    if (i % 20 === 0) console.log('frame', i, '/', n);
  }
  if (mode === 'sheet') {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', join(dir, 'f%04d.png'), '-vf', `scale=${process.env.SHEET_W ?? 365}:-1,drawtext=text='t=%{eif\\:floor(${t0}+n/${fps})\\:d}.%{eif\\:mod(floor((${t0}+n/${fps})*10)\\,10)\\:d}s':x=6:y=6:fontcolor=white:fontsize=14,tile=${process.env.SHEET_TILE ?? '5x6'}:padding=2`, '-frames:v', '1', join(OUT, `${name}-sheet.png`)]);
  } else {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', join(OUT, `${name}.mp4`)]);
    // contact sheet from the clip's own frames, two per second
    const every = Math.max(1, Math.round(fps / 2));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'f%04d.png'), '-vf', `select='not(mod(n\\,${every}))',scale=${process.env.SHEET_W ?? 486}:-1,drawtext=text='t=%{eif\\:floor(${t0}+n*${every / fps})\\:d}.%{eif\\:mod(floor((${t0}+n*${every / fps})*10)\\,10)\\:d}s':x=6:y=6:fontcolor=white:fontsize=15,tile=${process.env.SHEET_TILE ?? '4x6'}:padding=2`, '-frames:v', '1', '-fps_mode', 'passthrough', join(OUT, `${name}-sheet.png`)]);
  }
  console.log('done');
}
await browser.close(); server.close();
