// Same arguments and frame cache as tools/record.mjs, but reads each frame from the canvas (no screenshot
// timeout under heavy load) and renders at panel quality. Usage:
//   flock /tmp/scene-record.lock node tools/record-canvas.mjs <scene> <out.mp4> [fps=30] [w=1280] [h=800]
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { start, DIST } from './serve.mjs';
const [scene = 'greenhouse-tomatoes', out = 'dist/clips/greenhouse-tomatoes.mp4', fps = '30', w = '1280', h = '800', quality = 'panel'] = process.argv.slice(2);
const hash = crypto.createHash('md5').update(fs.readFileSync(path.join(DIST, 'js/main.js'))).update(`${w}x${h}@${fps}:${quality}`).digest('hex').slice(0, 8);
const tmp = path.join(DIST, '..', 'assets_src', `frames_${scene}_${hash}`); fs.mkdirSync(tmp, { recursive: true });
const port = 8640 + Math.floor(Math.random() * 40), srv = await start(DIST, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } }); page.setDefaultTimeout(1800000);
await page.goto(`http://127.0.0.1:${port}/index.html?shot&scene=${scene}&w=${w}&h=${h}&quality=${quality}&backdrop=site`);
await page.waitForFunction('window.__ready === true', null, { timeout: 1800000 });
const LOOP = await page.evaluate(() => window.__scene.LOOP), N = Math.round(LOOP * Number(fps));
for (let i = 0; i < N; i++) {
  const f = `${tmp}/f${String(i).padStart(4, '0')}.png`; if (fs.existsSync(f)) continue;
  const url = await page.evaluate(async (t) => { await window.__frame(t); return document.querySelector('canvas').toDataURL('image/png'); }, (i / N) * LOOP);
  fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
  if (i % 15 === 0) console.log('frame', i, '/', N, new Date().toISOString());
}
await browser.close(); srv.close();
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', fps, '-i', `${tmp}/f%04d.png`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log('wrote', out, fs.statSync(out).size, 'bytes,', N, 'frames');
