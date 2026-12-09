// Motion check for the single-arm palletize scene (check-motion.mjs expects two arms named left/right).
// Reports: IK warnings, tool-point speed and acceleration, fastest joint, loop seam (joints, tool, camera,
// conveyor cases), and clearances: carried case vs. the pallet, conveyor and robot; arm links vs. the same.
// Usage: node tools/check-palletize.mjs [scene=palletize] [dt=0.01]
import { chromium } from 'playwright';
import { start, DIST } from './serve.mjs';
const SCENE = process.argv[2] || 'palletize', DT = Number(process.argv[3] || 0.01);
const srv = await start(DIST, 8792);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.on('console', (m) => { if (m.text().startsWith('IK') || m.type() === 'error') console.log('page:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`http://127.0.0.1:8792/index.html?shot&scene=${SCENE}&w=320&h=200&quality=panel`);
await page.waitForFunction('window.__ready === true', null, { timeout: 600000 });
const res = await page.evaluate((DT) => {
  const s = window.__scene, L = s.LOOP, arm = s.arm, THREE = s.THREE, D = s.debug;
  const V = (a) => new THREE.Vector3(...a);
  const boxes = () => D.obstacles().map((o) => ({ ...o, inv: new THREE.Matrix4().fromArray(o.m).invert() }));
  // signed distance from a point to a box (negative inside)
  const sd = (p, b) => { const l = p.clone().applyMatrix4(b.inv), q = [Math.abs(l.x) - b.half[0], Math.abs(l.y) - b.half[1], Math.abs(l.z) - b.half[2]];
    const o = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)); return o + Math.min(Math.max(q[0], q[1], q[2]), 0); };
  const casePts = []; for (const x of [-0.2, -0.1, 0, 0.1, 0.2]) for (const y of [0, 0.125, 0.25]) for (const z of [-0.15, 0, 0.15]) if (Math.abs(x) === 0.2 || y !== 0.125 || Math.abs(z) === 0.15) casePts.push(new THREE.Vector3(x, y, z));
  const tcp = () => new THREE.Vector3().setFromMatrixPosition(arm.tcp.matrixWorld);
  let prev = null, prev2 = null, vmax = [0, 0], amax = [0, 0], accs = [], spd = [], jmax = [0, 0, 0], prevQ = null;
  let caseMin = { d: 9, t: 0, what: '' }, linkMin = { d: 9, t: 0, what: '' };
  for (let i = 0; i * DT < L; i++) {
    const t = i * DT, c = D.carriedCase(t), p = tcp();
    if (prev) { const v = p.distanceTo(prev) / DT; if (v > vmax[0]) vmax = [v, t]; spd.push([v, t]); if (prev2) { const a = p.clone().sub(prev).sub(prev.clone().sub(prev2)).length() / DT / DT; if (a > amax[0]) amax = [a, t]; accs.push([a, t]); } }
    if (prevQ) arm.q.forEach((q, j) => { const w = Math.abs(q - prevQ[j]) / DT; if (w > jmax[0]) jmax = [w, j, t]; });
    prev2 = prev; prev = p; prevQ = arm.q.slice();
    const B = boxes();
    if (c) {
      const M4 = new THREE.Matrix4().fromArray(c.m);
      for (const b of B) { if (b.name === 'conveyor' && D.E && t - 0 < 0) continue; for (const q of casePts) { const d = sd(q.clone().applyMatrix4(M4), b); if (d < caseMin.d) caseMin = { d, t, what: b.name + ' q' + c.q }; } }
    }
    // arm links: sample along joint-to-joint segments from the elbow outward (radius ~ 0.06 m)
    const P = D.jointPoints().map(V);
    for (let k = 2; k < P.length - 1; k++) for (let u = 0; u <= 1; u += 0.125) {
      const q = P[k].clone().lerp(P[k + 1], u);
      for (const b of B) { if (k === P.length - 2 && b.name.startsWith('top:')) continue; const d = sd(q, b) - 0.06; if (d < linkMin.d) linkMin = { d, t, what: b.name + ' link' + k }; }
    }
  }
  // seam
  // queue element q at the end of the loop stands where q - 2 stood at the start
  const snap = (t, from, to) => { s.setTime(t); const o = [...arm.q, ...tcp().toArray(), ...s.camera.position.toArray()]; for (const c of D.queue.slice(from, to)) if (c.visible) o.push(...c.matrix.elements.slice(12, 15)); else o.push(0, 0, 0); return o; };
  const a = snap(0, 0, 8), b = snap(L - 1e-7, 2, 10), seam = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  accs.sort((x, y) => y[0] - x[0]); const accTop = []; for (const a of accs) if (accTop.length < 6 && accTop.every((b) => Math.abs(b[1] - a[1]) > 0.15)) accTop.push(a);
  spd.sort((x, y) => y[0] - x[0]); const spdTop = []; for (const a of spd) if (spdTop.length < 6 && spdTop.every((b) => Math.abs(b[1] - a[1]) > 0.4)) spdTop.push(a);
  return { spdTop, accTop, tcpMaxSpeed: vmax, tcpMaxAccel: amax, fastestJoint: jmax, seam, carriedCaseClearance: caseMin, linkClearance: linkMin, events: D.E };
}, DT);
console.log(JSON.stringify(res, (k, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v), 1));
await browser.close(); srv.close();
