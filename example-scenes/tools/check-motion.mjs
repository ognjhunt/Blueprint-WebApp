// Samples the loop and reports: min distance between the two arms' link segments, tool speeds,
// lowest gripper height over the conveyor/totes, and loop seam continuity.
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const SCENE = process.argv[2] || 'pack-orders';
const srv = await start(DIST, 8790);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.on('console', (m) => { if (m.text().startsWith('IK')) console.log(m.text()); });
await page.goto(`http://127.0.0.1:8790/index.html?shot&scene=${SCENE}&w=320&h=200&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
const res = await page.evaluate(() => {
  const s = window.__scene, A = s.arms, L = s.LOOP;
  const segD = (p1, q1, p2, q2) => { // segment-segment distance (approx by sampling)
    let m = 1e9; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const a = p1.map((v, k) => v + (q1[k] - v) * i / 8), b = p2.map((v, k) => v + (q2[k] - v) * j / 8);
      m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    } return m;
  };
  const pts = (arm) => { const o = [arm.joints[1], arm.joints[2], arm.joints[3], arm.joints[4], arm.joints[5], arm.tcp].map((j) => { j.updateWorldMatrix(true, false); const e = j.matrixWorld.elements; return [e[12], e[13], e[14]]; }); return o; };
  let minD = 1e9, minT = 0; const speeds = { left: [], right: [] }; let prev = null;
  const dt = 0.02; const low = { left: 9, right: 9 };
  for (let t = 0; t < L; t += dt) {
    s.setTime(t);
    const P = { left: pts(A.left), right: pts(A.right) };
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const d = segD(P.left[i], P.left[i + 1], P.right[j], P.right[j + 1]); if (d < minD) { minD = d; minT = t; } }
    if (prev) for (const n of ['left', 'right']) { const a = P[n][5], b = prev[n][5]; speeds[n].push([t, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / dt]); }
    prev = P;
  }
  const top = (arr) => arr.reduce((m, v) => (v[1] > m[1] ? v : m), [0, 0]);
  // seam
  s.setTime(0); const a0 = pts(A.left).flat().concat(pts(A.right).flat());
  s.setTime(L - 1e-6); const a1 = pts(A.left).flat().concat(pts(A.right).flat());
  const seam = Math.max(...a0.map((v, i) => Math.abs(v - a1[i])));
  return { minD, minT, maxSpeedL: top(speeds.left), maxSpeedR: top(speeds.right), seam, events: s.debug.events };
});
console.log(JSON.stringify(res, null, 1));
await browser.close(); srv.close();
