// record.mjs with no screenshot timeout and its own port (for a loaded machine). Records the loop frame by frame (setTime -> screenshot) and encodes H.264.
// Usage: node tools/record.mjs <scene> <out.mp4> [fps=30] [w=1280] [h=800]
// Frames go to assets_src/frames_<scene>_<build hash>/ so an interrupted run resumes, and a new build starts afresh.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { start, DIST } from './serve.mjs';
const [scene = 'pack-orders', out = 'dist/clips/arms.mp4', fps = '30', w = '1280', h = '800'] = process.argv.slice(2);
const hash = crypto.createHash('md5').update(fs.readFileSync(path.join(DIST, 'js/main.js'))).update(`${w}x${h}@${fps}`).digest('hex').slice(0, 8);
const tmp = path.join(DIST, '..', 'assets_src', `frames_${scene}_${hash}`); fs.mkdirSync(tmp, { recursive: true });
const srv = await start(DIST, 8764);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
await page.goto(`http://127.0.0.1:8764/index.html?shot&scene=${scene}&w=${w}&h=${h}&quality=high&backdrop=site`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
const LOOP = await page.evaluate(() => window.__scene.LOOP);
const N = Math.round(LOOP * Number(fps));
for (let i = 0; i < N; i++) {
  const f = `${tmp}/f${String(i).padStart(4, '0')}.png`;
  if (fs.existsSync(f)) continue;
  await page.evaluate((t) => window.__frame(t), (i / N) * LOOP);
  await page.screenshot({ path: f, timeout: 0 });
  if (i % 30 === 0) console.log('frame', i, '/', N);
}
await browser.close(); srv.close();
fs.mkdirSync('dist/clips', { recursive: true });
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', fps, '-i', `${tmp}/f%04d.png`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log('wrote', out, fs.statSync(out).size, 'bytes,', N, 'frames');
