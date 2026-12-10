/**
 * Scene "greenhouse-tomatoes": a UR5e on a plain battery trolley riding the heating-pipe rail of a high-wire
 * tomato glasshouse. The trolley is stopped beside a plant; the tool slides along the truss stem between the
 * leaves, two soft fingers close on the stem, a small blade snips it nearer the main stem, the truss comes
 * away with a small swing, is carried to the crate on the trolley and laid in on top of the others; the arm
 * returns and the trolley rolls on to the next plant. Everything is a pure function of t (loop LOOP s).
 *
 * Seam: the camera is fixed. At the wrap the trolley is back at its stop (it rolled 0.45 m on from 8.3 to
 * 10.3 s), the truss is back on the plant and the crate has one truss fewer. The arm leaves home at 10.5 s, so it
 * is already moving towards the plant at t = 0. Arm joints, tool and camera are exactly periodic.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rng } from '../stage/rng.js';
import { wrap, clamp, minJerk } from '../stage/timeline.js';
import { createArm, sequence, gripSchedule } from '../rigs/index.js';
import {
  tomatoPlantPlan, buildCropRow, trussPlan, trussObject, trussMatrix, leafObject, leafSamples, harvestCrate, layRotation,
} from '../props/greenhouse.js';
import { pipeRailTrolley, harvestTool } from '../props/harvest-trolley.js';

export const LOOP = 11.0;
export const HARDWARE = 'Real hardware shown: a Universal Robots UR5e arm (mesh from the maker’s public ROS 2 description repository, BSD-3-Clause, marks removed). The trolley, its camera, the harvesting tool, the plants and the glasshouse are modelled in code; sky light from Poly Haven (CC0). Full list: LICENSES.md.';
const V3 = THREE.Vector3, H = Math.PI / 2, D2R = Math.PI / 180;
const ADV = 0.45;                         // trolley advance per cycle (one plant on)
const ROLL = { t0: 8.3, t1: 10.3 };
const TARGET = { x: -0.55, z: -0.3, gy: 1.05 };
const PICKED_LEAF = { dy: 0.18, yaw: 30, tilt: -10, scale: 0.7 }; // from the off-line search (tool reaches 3 cm into it, arm stays 4 cm clear)

const trolleyZ = (t) => { t = wrap(t, LOOP); return t < ROLL.t0 ? 0 : t > ROLL.t1 ? -ADV : -ADV * minJerk((t - ROLL.t0) / (ROLL.t1 - ROLL.t0)); };

/** Distance from point p to segment ab. */
function segDist(p, a, b) {
  const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq()));
  return { d: p.distanceTo(a.clone().addScaledVector(ab, t)), c: a.clone().addScaledVector(ab, t) };
}

export async function createGreenhouseTomatoes({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'glasshouse', loop: LOOP,
    camera: { pos: [0.3, 1.55, 2.15], target: [-0.33, 0.7, -0.4], fov: 50, focus: [-0.45, 1.02, -0.3], drift: 0.6 },
    shadow: { centre: [-0.1, 1.0, -0.3], size: 3.0 },
  });
  const Lay = stage.layout;

  // ---------------------------------------------------------------- trolley, arm, tool
  const T = pipeRailTrolley({ gauge: Lay.gauge, railY: Lay.railY, railR: Lay.railR });
  const trolley = new THREE.Group(); trolley.name = 'trolleyRoot'; trolley.add(T.group); stage.robotRoot.add(trolley);
  const arm = await createArm({ model: 'ur5e', tool: 'none', assets });
  const tool = harvestTool(); arm.tool0.add(tool.group); arm.tcp = tool.tcp;
  const holder = new THREE.Group(); holder.position.copy(T.armMount); holder.rotation.set(-H, 0, 0); holder.add(arm.root); trolley.add(holder);
  stage.robotRoot.updateMatrixWorld(true);

  // ---------------------------------------------------------------- crop rows either side of the path
  const plansL = [], plansR = [];
  for (const [row, list, seed0] of [[Lay.nearRows[0], plansL, 1000], [Lay.nearRows[1], plansR, 2000]]) {
    const r = rng(seed0 + 5), zs = [];
    if (row.side > 0) { // left row: the target plant and the next one are fixed
      for (let z = TARGET.z + 0.42; z < Lay.rowZ[1]; z += r.range(0.36, 0.5)) zs.push(z);
      zs.push(TARGET.z, TARGET.z - ADV);
      for (let z = TARGET.z - ADV - 0.42; z > Lay.rowZ[0] + 0.3; z -= r.range(0.36, 0.5)) zs.push(z);
    } else for (let z = Lay.rowZ[1] - 0.1; z > Lay.rowZ[0] + 0.3; z -= r.range(0.36, 0.5)) zs.push(z);
    for (const z of zs) {
      const isT = row.side > 0 && Math.abs(z - TARGET.z) < 1e-6, isNext = row.side > 0 && Math.abs(z - TARGET.z + ADV) < 1e-6;
      const near = z > -1.6 && z < 3.2, sd = seed0 + Math.round((z + 20) * 37), px = (isT || isNext) ? row.x : row.x + r.range(-0.035, 0.035);
      if (z > 4.2) continue; // behind the camera and its shadows fall behind it too
      const p = tomatoPlantPlan(sd, { x: px, z, side: row.side, gutterX: row.gutterX, gutterTop: Lay.gutterTop, wireY: Lay.wireY, lean: 1, lod: near ? 0 : z > -4.5 ? 1 : 2, maxLeaves: z > -4.5 ? 99 : 12,
        lowTruss: isT ? 1.0 : isNext ? 1.08 : undefined, firstRipe: isT || isNext ? 0.4 : undefined });
      if (isT || isNext) { const t0 = p.trusses[0]; Object.assign(t0, { yaw: isT ? 0 : 0.25, tilt: 0, ripe: 5.7, n: 6, size: 1.0, harvested: false, young: false }); }
      // the trolley has passed the plants behind it: their lowest ripe truss is already picked
      if (row.side > 0 && z > TARGET.z + 0.1 && p.trusses[0].ripe > 4.6) p.trusses[0].harvested = true;
      if (row.side < 0 && Math.abs(z - TARGET.z) < 0.75) for (const t of p.trusses) if (t.y < 1.6) t.yaw = Math.PI + (t.yaw > Math.PI ? 1 : -1) * 0.95; // turned along the row by the grower
      p.isTarget = isT; list.push(p);
    }
  }
  const target = plansL.find((p) => p.isTarget), tT = target.trusses[0];
  // put the grip point at the planned height
  const tPlan = trussPlan(tT.seed, { ripe: tT.ripe, n: tT.n, size: tT.size });
  tT.y = TARGET.gy - tPlan.G.y; tT.p = target.at(tT.y); tT.dynamic = true;
  { const t1 = target.trusses[1]; t1.y = Math.max(t1.y, tT.y + 0.25); t1.p = target.at(t1.y); t1.yaw = 2.2; } // the next truss up turns away from the path
  // a leaf just above the truss droops over the way in (it is pushed aside and springs back)
  const overLeaf = { p: null, y: 0, yaw: 0, tilt: 0, roll: 0.1, scale: 0.95, variant: 2, mat: 0, idx: -1 }; target.leaves.unshift(overLeaf); // placed below
  const trussM0 = trussMatrix(tT); // truss frame on the plant (origin S)
  const G = tPlan.G.clone().applyMatrix4(trussM0), dirW = tPlan.dir.clone().transformDirection(trussM0);

  // ---------------------------------------------------------------- key poses (world, trolley at its stop)
  const xT = new V3(0, 0, 1), zT = dirW.clone().negate(), yT = new V3().crossVectors(zT, xT);
  const Qg = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xT, yT, zT));
  const yawQ = (a) => new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), a);
  const rotQ = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
  const pose = (p, q) => ({ p: p.clone(), q: q.clone() });

  // the carried truss hangs from the grip; at the crate it is turned (yaw -90 deg) and tipped over a pivot fruit
  const carried = trussObject(tPlan, 0), cData = carried.group.userData;
  const LAYYAW = -35 * D2R, qHang = yawQ(LAYYAW); // turned a little on the way: laid along the crate's diagonal
  const fruitsRel = cData.parts.fruits.map((f) => ({ c: new V3().setFromMatrixPosition(f.m).sub(tPlan.G), r: f.m.elements[5] }));
  const hangOf = (q) => fruitsRel.map((f) => ({ c: f.c.clone().applyQuaternion(q), r: f.r }));
  const hung = hangOf(qHang), pivotF = hung.reduce((a, b) => (a.c.y - a.r < b.c.y - b.r ? a : b));
  const floor2 = T.crate.y + 0.014 + 0.058;                 // top of the layer of trusses already in the crate
  const slot = new V3(T.crate.x + 0.115, 0, T.crate.z + 0.04);         // where the pivot fruit comes down (trolley frame = world at stop)
  const pivot = new V3(slot.x, floor2 + pivotF.r * 0.92, slot.z);
  const gTouch = pivot.clone().sub(pivotF.c);               // grip point when the pivot fruit touches
  const TIP = 82 * D2R, layAxis = new V3(0, 0, 1).applyAxisAngle(new V3(0, 1, 0), LAYYAW);
  const layPose = (a) => { const q = rotQ(layAxis, a); return pose(pivot.clone().add(gTouch.clone().sub(pivot).applyQuaternion(q)), q.clone().multiply(qHang).multiply(Qg)); };
  const gLaid = layPose(TIP);
  const retreatP = gLaid.p.clone().add(new V3(0, 0, 1).applyQuaternion(gLaid.q).multiplyScalar(-0.06)).add(new V3(0.03, 0.12, 0));
  const poses = {
    home: pose(new V3(-0.1, 1.13, 0.02), yawQ(-15 * D2R).multiply(Qg)),
    pre: pose(G.clone().addScaledVector(dirW, 0.15), Qg),
    grasp: pose(G, Qg),
    pull: pose(G.clone().addScaledVector(dirW, 0.05), Qg),
    out: pose(G.clone().add(new V3(0.22, 0.1, 0.04)), Qg),
    above: pose(gTouch.clone().add(new V3(0, 0.13, 0)), qHang.clone().multiply(Qg)),
    touch: pose(gTouch, qHang.clone().multiply(Qg)),
    lay1: layPose(TIP / 3), lay2: layPose((2 * TIP) / 3), lay3: gLaid,
    retreat: pose(retreatP, gLaid.q),
  };
  const order = ['home', 'pre', 'grasp', 'pull', 'out', 'above', 'touch', 'lay1', 'lay2', 'lay3', 'retreat'];
  // one branch throughout (elbow up, shoulder raised): each pose solved from many seeds, the solution nearest
  // the previous pose kept; angles unwrapped so every move, including retreat -> home, takes the short way
  const TAU = 2 * Math.PI, Q = {};
  const okBranch = (q) => q[2] > 0.25 && q[1] < -0.3 && q[1] > -3.0;
  let prevQ = null;
  for (const k of order) {
    let best = null;
    const seeds = prevQ ? [prevQ] : [];
    for (let b = -6; b <= 6; b++) for (const e of [1.4, 2.1]) seeds.push([b * 0.5, -1.8, e, -1.6, -1.5, 0], [b * 0.5, -1.2, e, -2.2, -1.2, 1]);
    for (const sd of seeds) {
      const r = arm.solveIK(poses[k].p, poses[k].q, sd, { rest: sd });
      if (r.err > 1.5e-3) continue;
      const q = r.q.map((v, j) => (j === 2 ? v : prevQ ? v + Math.round((prevQ[j] - v) / TAU) * TAU : v - Math.round(v / TAU) * TAU));
      if (!okBranch(q)) continue;
      const cost = prevQ ? q.reduce((s, v, j) => s + (v - prevQ[j]) ** 2 * [1, 1, 1, 0.6, 0.6, 0.3][j], 0) : Math.abs(q[0] + 0.5) + Math.abs(q[3] + 1.5);
      if (!best || cost < best.cost) best = { q, cost, err: r.err };
    }
    if (!best) { console.warn('IK no branch-consistent solution for', k); const r = arm.solveIK(poses[k].p, poses[k].q, prevQ || [0, -1.8, 1.9, -1.6, -1.5, 0]); best = { q: r.q }; }
    Q[k] = best.q; prevQ = best.q;
  }
  Q.home = Q.home.map((v, j) => v + Math.round((Q.retreat[j] - v) / TAU) * TAU);
  const seq = sequence(Q, -0.5, [ // starts before the wrap: the arm is already on its way at t = 0
    { dt: 1.5, key: 'pre', markBefore: 'leave', mark: 'atPre' },
    { dt: 0.25, key: 'pre' },
    { dt: 0.8, key: 'grasp', mark: 'atGrasp' },
    { dt: 0.75, key: 'grasp' },
    { dt: 0.3, key: 'pull' },
    { dt: 0.75, key: 'out', stop: false },
    { dt: 1.5, key: 'above', mark: 'above' },
    { dt: 0.2, key: 'above' },
    { dt: 0.45, key: 'touch', mark: 'touch' },
    { dt: 0.27, key: 'lay1', stop: false },
    { dt: 0.27, key: 'lay2', stop: false },
    { dt: 0.27, key: 'lay3', mark: 'laid' },
    { dt: 0.3, key: 'lay3' },
    { dt: 0.35, key: 'retreat', stop: false },
    { dt: 1.9, key: 'home', mark: 'home' },
  ], LOOP);
  const ev = seq.events, track = seq.track;
  ev.closeStart = ev.atGrasp + 0.05; ev.closeEnd = ev.closeStart + 0.3;
  ev.bladeIn = ev.closeEnd + 0.06; ev.cut = ev.bladeIn + 0.13; ev.bladeOut = ev.bladeIn + 0.2;
  ev.release = ev.laid + 0.06; ev.openEnd = ev.release + 0.25; ev.roll = ROLL.t0; ev.rollEnd = ROLL.t1;
  const grip = gripSchedule([{ t0: ev.closeStart, t1: ev.closeEnd, to: 1 }, { t0: ev.laid + 0.02, t1: ev.openEnd, to: 0 }], LOOP);
  const blade = gripSchedule([{ t0: ev.bladeIn, t1: ev.bladeIn + 0.15, to: 1 }, { t0: ev.bladeIn + 0.2, t1: ev.bladeIn + 0.38, to: 0 }], LOOP);

  // ---------------------------------------------------------------- kinematics at any t (no cable reshaping)
  const qtmp = [0, 0, 0, 0, 0, 0];
  const setRobot = (t, raw = false) => {
    const q = track(t, qtmp); (raw ? arm.setJointsRaw : arm.setJoints)(q);
    trolley.position.z = trolleyZ(t); stage.robotRoot.updateMatrixWorld(true);
  };
  const toolPts = () => {
    const w = (o, x = 0, y = 0, z = 0) => new V3(x, y, z).applyMatrix4(o.matrixWorld);
    return [w(arm.joints[1]), w(arm.joints[2]), w(arm.joints[3]), w(arm.joints[4]), w(arm.joints[5]), w(arm.tool0), w(arm.tool0, 0, 0, 0.08), w(arm.tool0, 0, -0.045, 0.157)];
  };
  const RADII = [0.075, 0.065, 0.05, 0.05, 0.048, 0.04, 0.036]; // segment radii (link, wrist, tool body, fingers)
  const HZ = 60, NS = Math.round(LOOP * HZ), samples = [];
  for (let i = 0; i < NS; i++) { setRobot(i / HZ, true); samples.push(toolPts()); }
  const sampleAt = (t) => samples[Math.round(wrap(t, LOOP) * HZ) % NS];

  // ---------------------------------------------------------------- leaves near the work: moved aside or not there
  // A leaf whose rest shape the tool passes through is a "nudged" leaf if only the tool and wrist reach it,
  // shallowly; any other leaf in the arm's way is one the grower took off (removed).
  const box = new THREE.Box3(); for (const s of samples) for (const p of s) box.expandByPoint(p); box.expandByScalar(0.12);
  const reach = (pts, every = 1) => { let arm = 1, tl = 1; for (let i = 0; i < samples.length; i += every) { const s = samples[i]; for (let k = 0; k < s.length - 1; k++) for (const p of pts) { const d = segDist(p, s[k], s[k + 1]).d - RADII[k]; if (k >= 5) tl = Math.min(tl, d); else arm = Math.min(arm, d); } } return { arm, tool: tl }; };
  { // choose the over-hanging leaf so that only the tool meets it, a few centimetres deep
    let best = null;
    const SEARCH = globalThis.__leafSearch; // off-line search (set window.__leafSearch before load); result kept below
    if (SEARCH) for (const dy of [0.14, 0.18, 0.22, 0.28]) for (let yaw = -60; yaw <= 150; yaw += 15) for (const tilt of [-10, 0, 15, 30]) for (const scale of [0.7, 0.85, 1.0]) {
      Object.assign(overLeaf, { y: tT.y + dy, p: target.at(tT.y + dy), yaw: yaw * D2R, tilt: tilt * D2R, scale });
      const c = reach(leafSamples(overLeaf, 0), 4); if (c.arm < 0.03 || c.tool < -0.07 || c.tool > 0.015) continue;
      const score = Math.abs(c.tool + 0.035) - scale * 0.02; if (!best || score < best.score) best = { score, dy, yaw, tilt, scale, c };
    }
    best ||= PICKED_LEAF;
    overLeaf.choice = best; if (best) Object.assign(overLeaf, { y: tT.y + best.dy, p: target.at(tT.y + best.dy), yaw: best.yaw * D2R, tilt: best.tilt * D2R, scale: best.scale }); else overLeaf.removed = true;
  }
  const camPos = new V3(...stage.rig.pos.toArray());
  const nudged = [], leafLog = [];
  const sight = [G, poses.pre.p, poses.home.p, new V3(T.crate.x, 0.75, T.crate.z), new V3(0.1, 1.25, -0.2), new V3(0.05, 1.35, Lay.gableZ)].map((p) => [camPos, camPos.clone().lerp(p, 0.92)]);
  for (let i = 0; i < samples.length; i += 30) for (const k of [2, 4, 6]) sight.push([camPos, camPos.clone().lerp(samples[i][k], 0.9)]); // the arm itself in view
  for (const P of [...plansL, ...plansR]) for (const l of P.leaves) {
    const pts = leafSamples(l, P.lod);
    if (pts.some((p) => p.distanceTo(camPos) < 0.45)) { l.removed = true; continue; } // not in the lens
    if (l !== overLeaf && pts.some((p) => sight.some(([a, b]) => segDist(p, a, b).d < 0.09))) { l.removed = true; continue; } // not across the view of the work
    if (!pts.some((p) => box.containsPoint(p))) continue;
    let worstArm = 1, worstTool = 1;
    for (const s of samples) for (let k = 0; k < s.length - 1; k++) for (const p of pts) {
      const d = segDist(p, s[k], s[k + 1]).d - RADII[k];
      if (k >= 5) worstTool = Math.min(worstTool, d); else worstArm = Math.min(worstArm, d);
    }
    if (P.side > 0 && Math.abs(P.z - TARGET.z) < 0.6) leafLog.push([P.z.toFixed(2), l.idx, l.y.toFixed(2), worstArm.toFixed(3), worstTool.toFixed(3)]);
    if (worstArm < 0.02 || worstTool < -0.09) l.removed = true;
    else if (worstTool < 0.03 && P.side > 0 && Math.abs(P.z - TARGET.z) < 0.6) { l.dynamic = true; nudged.push({ l, P, pts }); }
    else if (worstTool < 0.02) l.removed = true;
  }

  // ---------------------------------------------------------------- build rows, the moving truss, nudged leaves
  const rowL = buildCropRow(plansL), rowR = buildCropRow(plansR);
  rowL.group.name = 'rowLeft'; rowR.group.name = 'rowRight'; stage.content.add(rowL.group, rowR.group);
  carried.stub.applyMatrix4(trussM0); stage.content.add(carried.stub);
  const truss = carried.group; truss.matrixAutoUpdate = false; stage.content.add(truss);
  const plantMatrixG = new THREE.Matrix4().multiplyMatrices(trussM0, new THREE.Matrix4().makeTranslation(tPlan.G));
  const leafObjs = nudged.map((n) => { const o = leafObject(n.l, n.P.lod); stage.content.add(o); return { ...n, o }; });

  // leaf spring: pushed to stay clear of the tool, springs back with a little overshoot (precomputed, periodic)
  const LH = 120, LN = Math.round(LOOP * LH);
  for (const lo of leafObjs) {
    const base = lo.l.p.clone(), rel = lo.pts.map((p) => p.clone().sub(base));
    const targetAt = (t) => {
      const s = sampleAt(t); let best = 0, axis = null;
      for (let k = 5; k < s.length - 1; k++) for (const r of rel) {
        const p = base.clone().add(r), { d, c } = segDist(p, s[k], s[k + 1]), m = RADII[k] + 0.03 - d;
        if (m > 0) { const push = p.clone().sub(c).normalize(), ax = new V3().crossVectors(r, push); if (ax.lengthSq() < 1e-10) continue; const ang = m / Math.max(0.08, r.length()); if (ang > best) { best = ang; axis = ax.normalize(); } }
      }
      return axis ? axis.multiplyScalar(Math.min(0.7, best * 2.2)) : new V3();
    };
    const w = 2 * Math.PI * 2.0, z = 0.22, dt = 1 / LH, th = new V3(), v = new V3(), table = new Array(LN);
    for (let i = 0; i < 2 * LN; i++) {
      const tg = targetAt(i * dt), acc = tg.clone().sub(th).multiplyScalar(w * w).addScaledVector(v, -2 * z * w);
      v.addScaledVector(acc, dt); th.addScaledVector(v, dt);
      const L2 = tg.lengthSq(); if (L2 > 1e-12 && th.dot(tg) / Math.sqrt(L2) < Math.sqrt(L2)) { const prev = targetAt((i - 1) * dt); v.copy(tg).sub(prev).multiplyScalar(1 / dt); th.copy(tg); }
      if (i >= LN) table[i - LN] = th.clone();
    }
    lo.table = table;
  }

  // ---------------------------------------------------------------- truss swing after the cut (precomputed)
  setRobot(ev.cut, true);
  const OFFSET = new THREE.Matrix4().copy(arm.tcp.matrixWorld).invert().multiply(plantMatrixG);
  const SH = 240, l = 0.11, wN = Math.sqrt(9.81 / l), zeta = 0.2, swingT = [];
  { const n = Math.round(wrap(ev.release - ev.cut, LOOP) * SH) + 2, pos = [];
    for (let i = -1; i <= n; i++) { setRobot(ev.cut + i / SH, true); pos.push(new V3().setFromMatrixPosition(arm.tcp.matrixWorld)); }
    const ph = new V3(0.0, 0, 0), pv = new V3(0.55, 0, 0.1); // small kick as the stem lets go
    for (let i = 1; i <= n; i++) {
      const a = pos[i + 1 > n ? n : i + 1].clone().add(pos[i - 1]).sub(pos[i].clone().multiplyScalar(2)).multiplyScalar(SH * SH);
      const acc = ph.clone().multiplyScalar(-wN * wN).addScaledVector(pv, -2 * zeta * wN).addScaledVector(new V3(a.x, 0, a.z), -1 / l);
      pv.addScaledVector(acc, 1 / SH); ph.addScaledVector(pv, 1 / SH); swingT.push(ph.clone());
    } }
  const swingAt = (t) => { const s = wrap(t - ev.cut, LOOP); const i = Math.min(swingT.length - 1, Math.floor(s * SH)); const fade = 1 - clamp((s - wrap(ev.above + 0.1 - ev.cut, LOOP)) / 0.45); return swingT[i].clone().multiplyScalar(fade); };
  const trussWorld = (t, out) => {
    const sw = swingAt(t), gp = new V3().setFromMatrixPosition(arm.tcp.matrixWorld);
    const R = new THREE.Matrix4().makeRotationZ(sw.x).multiply(new THREE.Matrix4().makeRotationX(-sw.z));
    return out.makeTranslation(gp).multiply(R).multiply(new THREE.Matrix4().makeTranslation(gp.clone().negate())).multiply(arm.tcp.matrixWorld).multiply(OFFSET);
  };
  setRobot(ev.release, true);
  const laidLocal = new THREE.Matrix4().copy(arm.tcp.matrixWorld).multiply(OFFSET); // trolley at its stop: world = trolley frame

  // ---------------------------------------------------------------- crate on the trolley, trusses already in it
  const crate = harvestCrate({ color: 0x2d4a35, seed: 3, wear: 0.55 }); crate.position.set(T.crate.x, T.crate.y, T.crate.z); trolley.add(crate);
  const inCrate = new THREE.Group(); trolley.add(inCrate);
  { const r = rng(808), floor1 = T.crate.y + 0.014;
    const slots = [];
    for (const zc of [0.165, 0.455]) for (const xc of [-0.13, 0, 0.13]) slots.push([xc, zc, floor1, r() < 0.5 ? -H : H, 4 + Math.floor(r() * 2)]);
    slots.push([-0.1, 0.48, floor2, -H, 5]);
    slots.forEach(([xc, zc, fy, yaw, n], i) => {
      const pl = trussPlan(9000 + i * 13, { ripe: r.range(5.2, 6.4), n, size: r.range(0.94, 1.04) }), o = trussObject(pl, i < 6 ? 1 : 0), q = layRotation(yaw + r.range(-0.15, 0.15), r.range(80, 90) * D2R);
      const fr = o.group.userData.parts.fruits.map((f) => ({ c: new V3().setFromMatrixPosition(f.m).sub(pl.G).applyQuaternion(q), r: f.m.elements[5] }));
      const minY = Math.min(...fr.map((f) => f.c.y - f.r * 0.92)), cz = fr.reduce((s, f) => s + f.c.z, 0) / fr.length, cx = fr.reduce((s, f) => s + f.c.x, 0) / fr.length;
      o.group.quaternion.copy(q); o.group.position.set(T.crate.x + xc - cx, fy - minY, zc - cz); inCrate.add(o.group);
    });
  }

  // mast camera faces the truss when the trolley is stopped
  { const head = T.mastHead.userData.head, hp = new V3().setFromMatrixPosition(T.mastHead.matrixWorld), d = G.clone().sub(hp).normalize();
    head.rotation.set(0, Math.atan2(d.z, -d.x), -Math.asin(d.y), 'YZX'); }

  // ---------------------------------------------------------------- time
  const tmpM = new THREE.Matrix4(), trolleyM = new THREE.Matrix4();
  stage.onTime((t) => {
    t = wrap(t, LOOP);
    setRobot(t); tool.setGrip(grip(t)); tool.setBlade(blade(t));
    const zt = trolleyZ(t); for (const w of T.wheels) w.rotation.x = zt / T.wheelR;
    stage.robotRoot.updateMatrixWorld(true);
    // truss: on the plant, then held, then lying in the crate (moving with the trolley)
    if (t < ev.cut) truss.matrix.copy(plantMatrixG);
    else if (t < ev.release) trussWorld(t, truss.matrix);
    else { const s = t - ev.release, settle = 0.004 * clamp(s / 0.12) - 0.002 * Math.exp(-s * 10) * Math.sin(s * 35);
      truss.matrix.copy(trolleyM.makeTranslation(0, -settle, zt).multiply(laidLocal)); }
    truss.matrixWorldNeedsUpdate = true;
    for (const lo of leafObjs) { const th = lo.table[Math.round(t * LH) % LN], a = th.length(); lo.o.quaternion.copy(a > 1e-6 ? rotQ(th.clone().normalize(), a).multiply(lo.o.userData.rest) : lo.o.userData.rest); }
  });
  stage.setTime(0);

  // ---------------------------------------------------------------- numbers for tools/check-greenhouse.mjs
  const debug = {
    events: ev, Q, leafLog, overLeaf: overLeaf.choice || null, nudged: nudged.length, removedLeaves: [...plansL, ...plansR].reduce((s, P) => s + P.leaves.filter((l) => l.removed).length, 0),
    ik: order.map((k) => { arm.setJointsRaw(Q[k]); stage.robotRoot.updateMatrixWorld(true); trolley.position.z = 0; return [k, new V3().setFromMatrixPosition(arm.tcp.matrixWorld).distanceTo(poses[k].p)]; }),
    check() {
      const out = { maxTool: [0, 0], maxToolNearPlant: [0, 0], minStem: [9, 0], minFruit: [9, 0], minLeafKept: [9, 0], nudgePen: [9, 0] };
      const stems = [...plansL, ...plansR].map((P) => ({ P, pts: Array.from({ length: 12 }, (_, i) => P.stem.getPointAt(i / 11)) }));
      const fruitPts = [];
      for (const P of [...plansL, ...plansR]) for (const tr of P.trusses) if (!tr.harvested && !tr.dynamic) {
        const pl = trussPlan(tr.seed, { ripe: tr.ripe, n: tr.n, size: tr.size, young: tr.young }), m = trussMatrix(tr);
        for (const f of pl.fruits) if (!f.gone) fruitPts.push({ c: f.c.clone().applyMatrix4(m), r: f.rad, who: [P.x.toFixed(2), P.z.toFixed(2), tr.y.toFixed(2)] });
      }
      const kept = []; for (const P of [...plansL, ...plansR]) for (const lf of P.leaves) if (!lf.removed && !lf.dynamic) { const pts = leafSamples(lf, P.lod); if (pts.some((p) => box.containsPoint(p))) kept.push(pts); }
      let prev = null;
      for (let i = 0; i < NS; i++) {
        const t = i / HZ, s = samples[i], tcp = s[7];
        if (prev) { const v = tcp.distanceTo(prev) * HZ; if (wrap(t, LOOP) > 0.02 && v > out.maxTool[0]) out.maxTool = [v, t]; if (tcp.distanceTo(G) < 0.35 && v > out.maxToolNearPlant[0]) out.maxToolNearPlant = [v, t]; }
        prev = tcp;
        const zt = trolleyZ(t);
        for (let k = 0; k < s.length - 1; k++) {
          for (const st of stems) { if (st.P === target && k >= 5) continue; for (let j = 0; j < st.pts.length - 1; j++) { // segment-segment, sampled
            for (let u = 0; u <= 4; u++) { const p = st.pts[j].clone().lerp(st.pts[j + 1], u / 4); const d = segDist(p, s[k], s[k + 1]).d - RADII[k] - 0.008; if (d < out.minStem[0]) out.minStem = [d, t, k]; } } }
          for (const f of fruitPts) { const d = segDist(f.c, s[k], s[k + 1]).d - RADII[k] - f.r; if (d < out.minFruit[0]) out.minFruit = [d, t, k, ...f.who]; }
          for (const pts of kept) for (const p of pts) { const d = segDist(p, s[k], s[k + 1]).d - RADII[k]; if (d < out.minLeafKept[0]) out.minLeafKept = [d, t, k]; }
        }
        for (const lo of leafObjs) { const th = lo.table[Math.round(t * LH) % LN], a = th.length(), q = a > 1e-6 ? rotQ(th.clone().normalize(), a) : new THREE.Quaternion();
          for (const p0 of lo.pts) { const p = p0.clone().sub(lo.l.p).applyQuaternion(q).add(lo.l.p); for (let k = 5; k < s.length - 1; k++) { const d = segDist(p, s[k], s[k + 1]).d - RADII[k]; if (d < out.nudgePen[0]) out.nudgePen = [d, t, k]; } } }
        for (let k = 0; k < s.length - 1; k++) for (let u = 0; u <= 10; u++) { const p = new V3(0.235, 0.52 + u * 0.07, -0.58 + zt); const d = segDist(p, s[k], s[k + 1]).d - RADII[k] - 0.03; if (d < (out.minMast?.[0] ?? 9)) out.minMast = [d, t, k]; }
        for (let k = 0; k < 4; k++) for (let j = k + 2; j < s.length - 1; j++) for (let u = 0; u <= 6; u++) { const p = s[k].clone().lerp(s[k + 1], u / 6); const d = segDist(p, s[j], s[j + 1]).d - RADII[k] - RADII[j]; if (j - k > 3 && d < (out.minSelf?.[0] ?? 9)) out.minSelf = [d, t, k, j]; }
        { const crateTop = T.crate.y + 0.18, cz = T.crate.z + zt; for (let k = 3; k < s.length; k++) { const p = s[k]; if (Math.abs(p.x - T.crate.x) < 0.25 && Math.abs(p.z - cz) < 0.35) { const wall = Math.min(Math.abs(Math.abs(p.x - T.crate.x) - 0.2), Math.abs(Math.abs(p.z - cz) - 0.3)); if (p.y < crateTop + 0.05) { const d = wall - (RADII[Math.min(k, 6)] || 0.03); if (d < (out.minCrateWall?.[0] ?? 9)) out.minCrateWall = [d, t, k]; } } } }
      }
      // seam: joints and camera
      const qa = track(0, [0, 0, 0, 0, 0, 0]), qb = track(LOOP - 1e-6, [0, 0, 0, 0, 0, 0]);
      out.seamJoints = Math.max(...qa.map((v, i) => Math.abs(v - qb[i])));
      stage.setTime(0); const c0 = stage.camera.position.clone(); stage.setTime(LOOP - 1e-6); out.seamCamera = c0.distanceTo(stage.camera.position);
      out.trolleyJump = ADV; stage.setTime(0);
      return out;
    },
  };
  return Object.assign(stage, { LOOP, arms: { left: arm }, debug, hardware: HARDWARE });
}
