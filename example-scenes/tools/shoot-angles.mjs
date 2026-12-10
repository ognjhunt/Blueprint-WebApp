// Close-up stills of a scene's robot from several viewpoints. Usage:
// node tools/shoot-angles.mjs <scene> <outdir> <w>x<h> <t1,t2,..> [target x,y,z] [dist]
// Views: front (+z), side (+x), back, top, and the clip camera.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { start, DIST } from './serve.mjs';
const [scene, out, size = '640x640', ts = '5', tgt = '-0.05,1.0,0.1', dist = '1.3'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number); fs.mkdirSync(out, { recursive: true });
const port = 8900 + Math.floor(Math.random() * 90);
const srv = await start(DIST, port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html?shot&scene=${scene}&w=${w}&h=${h}&backdrop=site&quality=high&t=0`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
for (const t of ts.split(',').map(Number)) {
  const VIEWS = (process.env.VIEWS || 'cam,front,side,back,top').split(',');
  for (const [name, dir] of [['cam', null], ['front', [0.3, 0.15, 1]], ['side', [1, 0.15, 0.2]], ['back', [-0.3, 0.2, -1]], ['top', [0.05, 1, 0.3]]].filter(([n]) => VIEWS.includes(n))) {
    await page.evaluate(([t, dir, tgt, dist]) => {
      window.__frame(t);
      const s = window.__scene;
      if (dir) { const c = s.camera, T = tgt.split(',').map(Number); const d = Math.hypot(...dir); c.position.set(T[0] + dir[0] / d * dist, T[1] + dir[1] / d * dist, T[2] + dir[2] / d * dist); c.lookAt(T[0], T[1], T[2]); c.fov = 38; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); c.updateMatrixWorld(true); }
      s.render();
    }, [t, dir, tgt, Number(dist)]);
    await page.screenshot({ path: `${out}/t${t.toFixed(2)}_${name}.png` });
  }
}
await browser.close(); srv.close();
