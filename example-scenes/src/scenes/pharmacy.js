/**
 * Scene "pharmacy": a wheeled humanoid makes up a pickup order in a pharmacy back room. It rolls to a
 * shelf bay, rises on its lift, leans in, pinches one carton off the top shelf (the row behind it sits on
 * a spring pusher and slides forward into the facing), lowers, turns to the packing bench and drops the
 * carton into an open paper bag, then returns to where it started. Everything is a pure function of t.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { wrap, clamp, minJerk, lerp, cyclicMoves, cyclicTrack } from '../stage/timeline.js';
import { createHumanoid } from '../humanoid/index.js';
import { WHEELED } from '../humanoid/wheeled.js';
import { THUMB } from '../humanoid/parts.js';
import {
  gondolaRun, fillShelf, cartonCatalog, cartonInstances, medicineBox, paperBag, foldedBag, flatBags, lockerBank,
  packingBench, kickStool, pharmacyMaterials, openCarton, closedCarton, labelPrinter,
} from '../props/index.js';

export const LOOP = 11.0;
// where the clip starts in the motion below: the robot is already turning in to the shelf and raising its
// hand, so the pick falls in the first three seconds and the bagging in the second half
export const PHASE = 1.9;
const PI = Math.PI, H = PI / 2;
export const HARDWARE = 'Robot shown: a generic wheeled humanoid modelled in code for this page, not a real product. Environment light and the floor texture come from Poly Haven (CC0). The shelving, cartons, bags, bench, lockers and room are modelled in code. Full list: LICENSES.md.';

// ---------------------------------------------------------------- layout (world, metres)
export const L = {
  runA: { x: -3.6, z: -0.6 },             // pick side: shelf fronts at z = -0.6, facing +z
  runB: { x: -0.3, z: 0.6 },               // opposite side, facing -z; the aisle is 1.2 m
  lane: { unit: 3, level: 6, x: -0.2 },   // the pick lane, top shelf (deck at 1.67 m)
  box: { w: 0.04, h: 0.155, d: 0.034, design: 7 },
  bench: { x: 1.05, z: 0.05, w: 1.1, d: 0.6, h: 0.9 },  // front edge at x = 0.75, facing -x
  bag: { x: 0.84, z: 0.42, w: 0.2, d: 0.11, h: 0.3 },
  lockers: { x: 0.92, z: -1.0 },
  P0: { x: 0.05, z: 0.02, yaw: H },       // start, facing the bench
  P1: { x: -0.45, z: -0.15, yaw: PI },    // at the bay, facing the shelf
  P2: { x: 0.33, z: 0.05, yaw: H },       // at the bench
};

// smooth trapezoid: cosine velocity ramps over a fraction r at each end, peak speed 1/(1-r) x average
function trap(x, r = 0.3) {
  x = clamp(x); const v = 1 / (1 - r);
  const up = (s) => v * (s / 2 - (r / (2 * PI)) * Math.sin((PI * s) / r));
  if (x < r) return up(x);
  if (x > 1 - r) return 1 - up(1 - x);
  return v * (r / 2 + (x - r));
}
const seg = (t, t0, t1, a, b, f = trap) => lerp(a, b, f((t - t0) / (t1 - t0)));

// ---------------------------------------------------------------- base path (P0 -> P1 -> P2 -> P0)
function basePath(t) {
  t = wrap(t, LOOP);
  const { P0, P1, P2 } = L;
  if (t < 5.1) {
    return { x: seg(t, 0.0, 2.25, P0.x, P1.x), z: seg(t, 1.3, 2.45, P0.z, P1.z), yaw: seg(t, 0.0, 2.2, P0.yaw, P1.yaw) };
  }
  if (t < 9.2) {
    return { x: seg(t, 5.45, 7.65, P1.x, P2.x), z: seg(t, 5.1, 6.05, P1.z, P2.z), yaw: seg(t, 5.3, 7.6, P1.yaw, P2.yaw) };
  }
  return { x: seg(t, 9.25, 10.65, P2.x, P0.x), z: seg(t, 9.25, 10.65, P2.z, P0.z), yaw: P0.yaw };
}

/** Wheel steer/spin table for the loop, made periodic: spin totals rounded to the hub's 5-fold symmetry. */
function wheelTable(path) {
  const B = WHEELED, N = Math.round(LOOP * 120), h = LOOP / N;
  const off = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => ({ x: sx * B.wheelX, z: sz * B.wheelZ }));
  const steer = off.map(() => new Float64Array(N + 1)), spin = off.map(() => new Float64Array(N + 1)), valid = new Uint8Array(N + 1), absS = off.map(() => new Float64Array(N + 1));
  let prev = path(0);
  for (let i = 1; i <= N; i++) {
    const cur = path(i * h), dx = cur.x - prev.x, dz = cur.z - prev.z, dyaw = cur.yaw - prev.yaw, yaw = (cur.yaw + prev.yaw) / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw), lx = c * dx - s * dz, lz = s * dx + c * dz;
    off.forEach((w, k) => {
      const mx = lx + dyaw * w.z, mz = lz - dyaw * w.x, d = Math.hypot(mx, mz);
      spin[k][i] = spin[k][i - 1]; absS[k][i] = absS[k][i - 1];
      if (d < 2e-6) return;
      let st = Math.atan2(mx, mz), dir = 1;
      if (st > H) { st -= PI; dir = -1; } else if (st < -H) { st += PI; dir = -1; }
      steer[k][i] = st; valid[i] = 1; spin[k][i] += (dir * d) / B.wheelR; absS[k][i] += d / B.wheelR;
    });
    prev = cur;
  }
  valid[0] = 0;
  // periodic spin: spread the remainder to the nearest multiple of 2pi/5 over the distance rolled
  const sym = (2 * PI) / 5;
  off.forEach((w, k) => { const S = spin[k][N], A = absS[k][N] || 1, corr = S - Math.round(S / sym) * sym; for (let i = 0; i <= N; i++) spin[k][i] -= corr * (absS[k][i] / A); });
  // steer while stationary: hold, then turn to the next move's heading in the 0.6 s before it starts
  const lead = Math.round(0.6 / h);
  off.forEach((w, k) => {
    const S = steer[k], src = Float64Array.from(S), isV = (i) => valid[((i % N) + N) % N || N];
    const val = (i) => src[((i % N) + N) % N || N];
    for (let i = 0; i <= N; i++) {
      if (valid[i] && i > 0) continue;
      let p = i, q = i; while (!isV(p)) p--; while (!isV(q)) q++;
      const a = val(p), b = val(q), start = q - lead;
      S[i] = i < start ? a : lerp(a, b, minJerk((i - start) / lead));
    }
    S[0] = S[N];
  });
  return (t) => {
    const u = (wrap(t, LOOP) / LOOP) * N, i = Math.min(N - 1, Math.floor(u)), f = u - i;
    return off.map((w, k) => ({ steer: lerp(steer[k][i], steer[k][i + 1], f), spin: lerp(spin[k][i], spin[k][i + 1], f) }));
  };
}

// ---------------------------------------------------------------- set dressing
function dressing(statics, content, catalog) {
  const M = pharmacyMaterials();
  // packing bench at the aisle end, open bags standing, filled bags waiting, a label printer
  const B = L.bench, bench = packingBench({ w: B.w, d: B.d, h: B.h }); place(bench, B.x, 0, B.z, 0, -H, 0); statics.add(bench);
  const top = B.h;
  const bags = [
    [L.bag.x, L.bag.z, H, true, 1, 0.3],
    [1.0, -0.06, H + 0.12, false, 2, 0.3],
    [0.92, -0.36, H - 0.2, false, 3, 0.26],
  ];
  for (const [x, z, ry, kraft, seed, h] of bags) { const b = paperBag({ w: 0.2, d: 0.11, h, kraft, seed }); place(b, x, top, z, 0, ry, 0); statics.add(b); }
  // the order bag already holds a flat carton and a folded leaflet
  const inBag = new THREE.Group(); place(inBag, L.bag.x, top + 0.002, L.bag.z, 0, H, 0); statics.add(inBag);
  inBag.add(place(medicineBox(12, 0.12, 0.028, 0.075), 0.02, 0.014, 0.0, 0, 0.1, 0));
  inBag.add(place(mesh(rbox(0.14, 0.004, 0.09, 0.001, 1), M.paperWhite), -0.01, 0.03, 0.005, 0.05, -0.2, 0.04));
  for (const [x, z, ry, s, k] of [[1.2, -0.32, -H + 0.2, 4, false], [1.23, -0.1, -H - 0.1, 5, true], [1.2, 0.08, -H + 0.4, 6, false]]) {
    const f = foldedBag({ w: 0.2, d: 0.1, h: 0.17 + (s % 2) * 0.04, kraft: k, seed: s }); place(f, x, top, z, 0, ry, 0); statics.add(f);
  }
  const lp = labelPrinter({ seed: 2 }); place(lp, 1.17, top, 0.3, 0, -H + 0.3, 0); statics.add(lp);
  const fb = flatBags({ count: 40 }); place(fb, 1.05, 0.229, -0.2, 0, 0.05, 0); statics.add(fb);
  const fb2 = flatBags({ count: 25, kraft: true }); place(fb2, 1.05, 0.229, 0.25, 0, -0.04, 0); statics.add(fb2);
  // pickup lockers beside the bench, in line with the pick-side shelving
  const lk = lockerBank({ cols: 4, rows: 6, cell: 0.225, depth: 0.44, seed: 3 }); place(lk, L.lockers.x, 0, L.lockers.z + 0.44 + 0.005, 0, 0, 0); statics.add(lk);
  // floor: a kick stool, a restock carton opened beside shelf B, a closed one under it
  const ks = kickStool(); place(ks, -1.75, 0, 0.32); statics.add(ks);
  const oc = openCarton({ w: 0.42, d: 0.3, h: 0.26, seed: 2 }); place(oc, 0.5, 0, 0.86, 0, 0.18, 0); statics.add(oc);
  const cc = closedCarton({ w: 0.42, d: 0.3, h: 0.26, taped: true, label: true, tone: 1, seed: 5 }); place(cc, 0.98, 0, 0.88, 0, -0.08, 0); statics.add(cc);
  // cartons inside the open restock carton, standing on end and tipped
  const r = rng(77), list = [];
  for (let i = 0; i < 14; i++) {
    const p = catalog[Math.floor(r() * catalog.length)], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-0.3, 0.3), r() * PI, r.range(-0.4, 0.4)));
    const v = new THREE.Vector3(r.range(-0.15, 0.15), 0.06 + r() * 0.12, r.range(-0.1, 0.1)).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.18).add(new THREE.Vector3(0.5, 0, 0.86));
    list.push({ design: p.design, matrix: new THREE.Matrix4().compose(v, q, new THREE.Vector3(p.w, p.h, p.d)) });
  }
  return list;
}

// ---------------------------------------------------------------- scene
export async function createPharmacy({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'pharmacy', loop: LOOP,
    camera: { pos: [1.5, 1.9, 1.1], target: [-0.75, 0.8, -0.42], fov: 44, focus: [-0.1, 1.3, -0.2], drift: 0.5 },
    shadow: { centre: [-0.6, 0.9, -0.1], size: 2.8 },
  });
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);
  const catalog = cartonCatalog(11, 90);
  const stock = [];

  // ---- shelving: two runs of four gondola units facing each other across the aisle
  const lane = L.lane, LB = L.box;
  const LEVELS = [0.14, 0.4, 0.655, 0.91, 1.165, 1.415, 1.67];
  const runA = gondolaRun({ levels: LEVELS, headers: [0x2f7d64, 0x2f7d64, 0x2f7d64, 0x3c6fa6], fences: [[3, 6, 0.016], [3, 5]], ends: [true, true], seed: 21 });
  place(runA.group, L.runA.x, 0, L.runA.z); statics.add(runA.group);
  const runB = gondolaRun({ levels: LEVELS, units: [1, 1, 1], headers: [0xe9e9e4, 0x3c6fa6, 0x2f7d64], fences: [], ends: [true, true], seed: 22 });
  place(runB.group, L.runB.x, 0, L.runB.z, 0, PI, 0); statics.add(runB.group);
  const laneX = lane.x - L.runA.x; // run-local x of the pick lane
  const listA = [], listB = [], dividers = [];
  for (const sh of runA.shelves) {
    const isPick = sh.unit === lane.unit && sh.level === lane.level;
    const opts = { mess: 0.6, full: sh.level === 0 ? 0.5 : 0.75 };
    if (isPick) Object.assign(opts, { skip: [[laneX - 0.026, laneX + 0.19]], short: [[laneX - 0.16, laneX - 0.026, 0.03]], mess: 0.3, full: 1, dividers });
    listA.push(...fillShelf(sh, catalog, 100 + sh.unit * 10 + sh.level, opts));
  }
  for (const sh of runB.shelves) listB.push(...fillShelf(sh, catalog, 300 + sh.unit * 10 + sh.level, { mess: 0.7, full: 0.7 }));
  const stockA = cartonInstances(listA); runA.group.add(stockA);
  const stockB = cartonInstances(listB); runB.group.add(stockB);
  // end cap on run B, facing the aisle mouth
  const cap = gondolaRun({ levels: LEVELS, units: [0.4], depth: 0.22, baseDepth: 0.26, headers: [0xd0473a], seed: 23 });
  place(cap.group, -0.025, 0, 0.98, 0, H, 0); statics.add(cap.group);
  const listC = []; for (const sh of cap.shelves) listC.push(...fillShelf(sh, catalog, 500 + sh.level, { mess: 0.4, full: 0.9 }));
  cap.group.add(cartonInstances(listC));
  // clear lane dividers on the pusher shelf (the pick lane's own two, plus the shelf's others)
  const M = pharmacyMaterials(), pickShelf = runA.shelves.find((s) => s.unit === lane.unit && s.level === lane.level);
  const dz = pickShelf.z1 - pickShelf.z0, dzc = (pickShelf.z0 + pickShelf.z1) / 2;
  for (const dx of [...dividers.filter((x) => x < laneX - 0.04 || x > laneX + 0.2), laneX - LB.w / 2 - 0.0045, laneX + 0.19]) {
    runA.group.add(place(mesh(new THREE.BoxGeometry(0.002, 0.035, dz), M.acrylic, { cast: false }), dx, pickShelf.y + 0.0175, dzc));
  }
  stock.push(...dressing(statics, stage.content, catalog));
  stage.content.add(cartonInstances(stock));
  bakeStatic(statics);

  // ---- the pick lane: carton 0 at the front, the row behind it on a spring pusher
  const pitch = LB.d + 0.0015, laneN = Math.floor(dz / pitch);
  const front = new THREE.Vector3(lane.x, pickShelf.y + LB.h / 2 + 0.0005, L.runA.z + pickShelf.z1 - LB.d / 2 - 0.001);
  const slotBox = medicineBox(LB.design, LB.w, LB.h, LB.d); slotBox.position.copy(front); stage.content.add(slotBox);
  const row = new THREE.Group(); row.position.set(0, 0, 0); stage.content.add(row);
  for (let k = 1; k < laneN; k++) { const b = medicineBox(LB.design, LB.w, LB.h, LB.d); b.position.copy(front).add(new THREE.Vector3(0, 0, -k * pitch)); row.add(b); }
  const paddle = new THREE.Group(); paddle.position.copy(front).add(new THREE.Vector3(0, -LB.h / 2 + 0.03, -(laneN - 0.5) * pitch - 0.004)); row.add(paddle);
  paddle.add(mesh(rbox(LB.w - 0.004, 0.06, 0.004, 0.001, 1), M.pusher));
  paddle.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 12).rotateX(H), M.steel), 0, -0.022, -0.012));

  // ---- robot
  const bot = createHumanoid({ base: 'wheels' }); stage.robotRoot.add(bot.root);
  const J = bot.joints, wheels = wheelTable(basePath);
  const baseMatrix = (p) => new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(1, 1, 1));

  const lift = cyclicMoves([{ t0: 0.5, t1: 2.9, to: 1.0 }, { t0: 5.0, t1: 6.6, to: 0.6 }, { t0: 9.3, t1: 10.7, to: 0.6 }], LOOP, (x) => trap(x, 0.35));
  // height from the lift, closeness from the lift's forward offset; the torso itself stays near upright
  const lean = cyclicMoves([{ t0: 1.9, t1: 3.3, to: 0.06 }, { t0: 4.9, t1: 6.2, to: 0.0 }, { t0: 7.6, t1: 8.5, to: 0.08 }, { t0: 9.0, t1: 10.3, to: 0.0 }], LOOP, minJerk);
  const fwd = cyclicMoves([{ t0: 1.7, t1: 3.3, to: 0.2 }, { t0: 4.9, t1: 6.4, to: 0.0 }, { t0: 7.4, t1: 8.5, to: 0.14 }, { t0: 9.0, t1: 10.3, to: 0.0 }], LOOP, minJerk);
  const twist = cyclicMoves([{ t0: 7.5, t1: 8.4, to: -0.1 }, { t0: 9.0, t1: 10.3, to: 0 }], LOOP, minJerk);

  function poseBody(t) {
    const p = basePath(t); bot.setBasePose(p.x, p.z, p.yaw, wheels(t));
    bot.setLift(lift(t)); bot.setLiftForward(fwd(t)); bot.setTorso(twist(t), lean(t));
    bot.relaxArms(0);
    bot.setJoint('elbow_L', -0.7, 0, 0); bot.setJoint('shoulder_L', -0.2, 0.1, 0.16); bot.setJoint('elbow_R', -0.85, 0, 0); bot.setJoint('shoulder_R', -0.24, -0.1, -0.16);
    bot.root.updateMatrixWorld(true);
    return p;
  }

  // ---- the pinch: fingertip geometry from the rig itself
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function tips(a) {
    bot.setGrip('R', a, 'pinch'); bot.root.updateMatrixWorld(true);
    const inv = J.hand_R.matrixWorld.clone().invert();
    const tT = J.thumb_R_3.localToWorld(V(0, -THUMB.len[2] + 0.006, 0)).applyMatrix4(inv);
    const tI = J.index_R_3.localToWorld(V(0, -0.016, 0)).applyMatrix4(inv);
    return { tT, tI, gap: tT.distanceTo(tI) - 0.0175 };
  }
  let aClose = 0; for (let a = 0; a <= 1.0001; a += 0.01) { if (tips(a).gap >= LB.w - 0.0015) aClose = a; }
  const open = tips(0), closed = tips(aClose);
  const mid = closed.tT.clone().add(closed.tI).multiplyScalar(0.5);
  const axisH = closed.tI.clone().sub(closed.tT).normalize();
  const backH = mid.clone().negate().addScaledVector(axisH, mid.dot(axisH)).normalize();
  const basisH = new THREE.Matrix4().makeBasis(axisH, backH, axisH.clone().cross(backH));
  const gripH = J.grip_R.position.clone(); // grip point in the hand frame (hand has no rotation of its own)

  const graspMid = V(lane.x - 0.0068, pickShelf.y + LB.h - 0.018, front.z + 0.002); // centred between the thumb and index pads (measured)
  const qBase1 = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), L.P1.yaw);
  function handQuat(sign, e, phi) { // world orientation that puts the pinch axis on +-x and the hand back toward (phi, e)
    const Bw = V(Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e));
    const Aw = V(sign, 0, 0).addScaledVector(Bw, -sign * Bw.x).normalize();
    const W = new THREE.Matrix4().makeBasis(Aw, Bw, Aw.clone().cross(Bw));
    return new THREE.Quaternion().setFromRotationMatrix(W.multiply(basisH.clone().transpose()));
  }
  const gripTarget = (midW, q) => midW.clone().add(gripH.clone().sub(mid).applyQuaternion(q));
  // timeline keys for the right hand: [t, world mid point or null, base pose]
  const T = { ready: 1.8, pre: 3.4, grasp: 3.85, close: 4.2, lifted: 4.5, out: 5.05, carry: 6.4, carry2: 7.6, over: 8.25, release: 8.6, opened: 8.95, up: 9.3, ready2: 10.4 };
  const bagMid = V(L.bag.x, L.bench.h + L.bag.h - 0.02 + LB.h - 0.025, L.bag.z);

  // choose the hand orientation (search once): small IK miss, wrist kept off its limits, elbow kept bent
  const qBase2 = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), L.P2.yaw);
  const elbowHint = (yaw) => V(-0.45, -1, -0.15).applyAxisAngle(V(0, 1, 0), yaw);
  const elbowPen = () => Math.max(0, 0.45 + J.elbow_R.rotation.x) * 2;
  function tryReach(t, target, q) {
    const pb = poseBody(t); const r = bot.reachTo('R', target, q, elbowHint(pb.yaw));
    return r.error * 20 + J.wrist_R.getWorldQuaternion(new THREE.Quaternion()).angleTo(q) + elbowPen();
  }
  const preMid = graspMid.clone().add(V(0, 0.012, 0.06)), outMid = graspMid.clone().add(V(0, 0.028, 0.13));
  let best = null; const allScores = [];
  for (const sign of [1, -1]) for (let e = -PI; e < PI; e += 0.1) for (let phi = -0.0; phi <= 0.01; phi += 0.2) {
    const q = handQuat(sign, e, phi);
    const score = tryReach(T.grasp, gripTarget(graspMid, q), q) + tryReach(T.pre, gripTarget(preMid, q), q) + tryReach(T.out, gripTarget(outMid, q), q);
    allScores.push([sign, +e.toFixed(2), +score.toFixed(3)]);
    if (!best || score < best.score) best = { score, sign, e, phi, q };
  }
  const qPick = best.q, qLocal = qBase1.clone().invert().multiply(qPick); // hand orientation in the base frame
  const qAt = (yaw, psi) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw + psi).multiply(qLocal);
  let bestBag = null;
  for (let psi = -1.4; psi <= 1.41; psi += 0.1) {
    const q = qAt(L.P2.yaw, psi), score = tryReach(T.release, gripTarget(bagMid, q), q) + tryReach(T.over, gripTarget(bagMid.clone().add(V(0, 0.07, 0)), q), q);
    if (!bestBag || score < bestBag.score) bestBag = { score, psi };
  }
  const psiBag = bestBag.psi;

  // right-hand track in the base frame: grip point (x, y, z) and a yaw offset of the hand about vertical
  const toLocal = (w, p) => w.clone().applyMatrix4(baseMatrix(p).invert());
  const P1 = { ...L.P1 }, P2 = { ...L.P2 };
  const qW1 = qPick, qW2 = qAt(L.P2.yaw, psiBag);
  const g1 = (m) => [...toLocal(gripTarget(m, qW1), P1).toArray(), 0], g2 = (m) => [...toLocal(gripTarget(m, qW2), P2).toArray(), psiBag];
  const readyL = [-0.25, 1.1, 0.26, 0], carryL = [-0.17, 1.24, 0.33, psiBag * 0.6];
  const keys = [
    [T.ready, readyL, true],
    [T.pre, g1(preMid), true],
    [T.grasp, g1(graspMid), true],
    [T.close, g1(graspMid), true],
    [T.lifted, g1(graspMid.clone().add(V(0, 0.024, 0))), true],
    [T.out, g1(outMid), false],
    [T.carry, carryL, true],
    [T.carry2, carryL, true],
    [T.over, g2(bagMid.clone().add(V(0, 0.07, 0))), false],
    [T.release, g2(bagMid), true],
    [T.opened, g2(bagMid), true],
    [T.up, g2(bagMid.clone().add(V(-0.05, 0.09, 0))), false],
    [T.ready2, readyL, true],
  ];
  const track = cyclicTrack(keys.map(([t, q, stop]) => ({ t, q, stop })), LOOP);
  const armW = cyclicMoves([{ t0: 0.35, t1: 1.8, to: 1 }, { t0: 9.8, t1: 11.3, to: 0 }], LOOP, minJerk);
  const pinch = cyclicMoves([{ t0: T.grasp, t1: T.close, to: aClose }, { t0: T.release, t1: T.release + 0.3, to: 0 }], LOOP, minJerk);
  const handLook = cyclicMoves([{ t0: 2.4, t1: 3.2, to: 0.85 }, { t0: 5.1, t1: 5.9, to: 0.3 }, { t0: 7.4, t1: 8.0, to: 0.85 }, { t0: 9.0, t1: 9.8, to: 0 }], LOOP, minJerk);
  const look = (() => {
    const bag = V(L.bag.x, 1.05, L.bag.z), box = graspMid.clone(), mv = [{ t0: 0.4, t1: 1.9, to: box }, { t0: 4.9, t1: 6.8, to: bag }];
    return (t) => { t = wrap(t, LOOP); let v = bag; for (let i = 0; i < mv.length; i++) { const m = mv[i], from = mv[(i + mv.length - 1) % mv.length].to; if (t >= m.t0) v = from.clone().lerp(m.to, minJerk((t - m.t0) / (m.t1 - m.t0))); } return v; };
  })();

  const armJ = ['shoulder_R', 'elbow_R', 'forearm_R', 'wrist_R'];
  const restQ = armJ.map(() => new THREE.Quaternion()), fingerNodes = [];
  bot.root.traverse((o) => { if (/^(index|middle|ring|little|thumb)_R_\d$/.test(o.name)) fingerNodes.push(o); });
  const fWrap = fingerNodes.map(() => new THREE.Euler()), fPinch = fingerNodes.map(() => new THREE.Euler());
  const tmp = new THREE.Vector3(), tq = new THREE.Quaternion();
  let lastIK = { error: 0 };
  function poseRobot(t) {
    const p = poseBody(t);
    const w = armW(t);
    armJ.forEach((n, i) => restQ[i].copy(J[n].quaternion));
    if (w > 0) {
      const local = track(t, [0, 0, 0, 0]); tmp.set(local[0], local[1], local[2]).applyMatrix4(baseMatrix(p));
      tq.copy(qAt(p.yaw, local[3]));
      lastIK = bot.reachTo('R', tmp, tq, elbowHint(p.yaw));
      if (w < 1) armJ.forEach((n, i) => J[n].quaternion.copy(restQ[i].clone().slerp(J[n].quaternion, w)));
    } else lastIK = { error: 0 };
    // the head follows the hand while the arm is working
    bot.root.updateMatrixWorld(true);
    bot.lookAt(look(t).lerp(tmp.setFromMatrixPosition(J.grip_R.matrixWorld), handLook(t)));
    // fingers: relaxed wrap at rest, blending into the pinch hand shape as the arm comes up
    bot.setGrip('R', 0.32, 'wrap'); fingerNodes.forEach((o, i) => fWrap[i].copy(o.rotation));
    bot.setGrip('R', pinch(t), 'pinch'); fingerNodes.forEach((o, i) => fPinch[i].copy(o.rotation));
    const wf = minJerk(clamp(w * 1.4));
    fingerNodes.forEach((o, i) => o.rotation.set(lerp(fWrap[i].x, fPinch[i].x, wf), lerp(fWrap[i].y, fPinch[i].y, wf), lerp(fWrap[i].z, fPinch[i].z, wf)));
    bot.root.updateMatrixWorld(true);
    return p;
  }

  // ---- the carried carton: rigid to the hand from the end of the close to the release, then it drops
  const pickBox = medicineBox(LB.design, LB.w, LB.h, LB.d); pickBox.matrixAutoUpdate = false; stage.content.add(pickBox);
  poseRobot(T.close);
  const boxAtShelf = new THREE.Matrix4().compose(front, new THREE.Quaternion(), new THREE.Vector3(LB.w, LB.h, LB.d));
  const offset = J.hand_R.matrixWorld.clone().invert().multiply(boxAtShelf);
  const tDrop = T.release + 0.12;
  poseRobot(tDrop);
  const dropM = J.hand_R.matrixWorld.clone().multiply(offset), dropP = new THREE.Vector3(), dropQ = new THREE.Quaternion(), sc = new THREE.Vector3();
  dropM.decompose(dropP, dropQ, sc);
  const restY = L.bench.h + 0.002 + 0.03 + LB.h / 2, fallH = dropP.y - restY, fallT = Math.sqrt((2 * fallH) / 9.81);
  const dropYaw = new THREE.Euler().setFromQuaternion(dropQ, 'YXZ').y;
  function boxState(t) {
    t = wrap(t, LOOP);
    if (t < T.close) return null;
    if (t < tDrop) return J.hand_R.matrixWorld.clone().multiply(offset);
    const s = t - tDrop, y = s < fallT ? dropP.y - 4.905 * s * s : restY;
    const tilt = 0.09 * minJerk((s - fallT) / 0.25);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, dropYaw, 0, 'YXZ'));
    return new THREE.Matrix4().compose(V(dropP.x, y, dropP.z - Math.sin(tilt) * LB.h * 0.4), q, sc);
  }
  // the row follows the carton out until the next one meets the front fence
  const rowShift = (t) => { t = wrap(t, LOOP); return t < T.lifted ? 0 : pitch * minJerk((t - T.lifted - 0.1) / 0.45); };

  stage.onTime((t) => {
    t = wrap(t + PHASE, LOOP);
    poseRobot(t);
    const bs = boxState(t);
    pickBox.visible = !!bs; if (bs) pickBox.matrix.copy(bs);
    slotBox.visible = wrap(t, LOOP) < T.close;
    row.position.z = rowShift(t);
  });
  stage.setTime(0);

  // ---- checks (numbers for the build notes)
  const debug = {
    graspMid: graspMid.toArray(), front: front.toArray(), mid: mid.toArray(), gripH: gripH.toArray(), scores: allScores, best: { sign: best.sign, e: best.e, phi: best.phi, score: best.score, psiBag, bagScore: bestBag.score }, aClose, openGap: open.gap, closedGap: closed.gap,
    trial(t, pos, q, hint) { poseBody(t); const r = bot.reachTo('R', V(...pos), q ? new THREE.Quaternion(...q) : undefined, hint ? V(...hint) : undefined); return { err: r.error, elbow: J.elbow_R.rotation.x, sh: J.shoulder_R.rotation.toArray().slice(0, 3), wrist: J.wrist_R.rotation.toArray().slice(0, 3), fa: J.forearm_R.rotation.y }; },
    tipsRel(t) { poseRobot(t); const o = {}; for (const n of ['thumb_R_3', 'index_R_3', 'middle_R_3', 'ring_R_3', 'little_R_3', 'index_R_1', 'thumb_R_1']) { const q = J[n].localToWorld(V(0, -0.012, 0)).sub(front); o[n] = q.toArray().map((v) => +v.toFixed(3)); } const pal = new THREE.Vector3().setFromMatrixPosition(J.hand_R.matrixWorld).sub(front); o.hand = pal.toArray().map((v) => +v.toFixed(3)); return o; },
    handBox(t) { poseRobot(t); const b = new THREE.Box3().setFromObject(J.hand_R, true); return [b.min.toArray(), b.max.toArray()]; },
    sample(t) { const p = poseRobot(t); return { t, target: track(t, [0, 0, 0, 0]), err: lastIK.error, sh: new THREE.Vector3().setFromMatrixPosition(J.shoulder_R.matrixWorld).toArray(), elbow: J.elbow_R.rotation.x, wrist: [J.wrist_R.rotation.x, J.wrist_R.rotation.z], grip: new THREE.Vector3().setFromMatrixPosition(J.grip_R.matrixWorld).toArray(), w: armW(t), lift: lift(t), base: p }; },
    // how much of the robot the scene camera sees: rays to points from the base up to the head
    view(dt = 0.25, camAt = null) {
      const ray = new THREE.Raycaster(), occ = stage.scene.children.filter((o) => o !== stage.robotRoot && !o.isLight), rows = [], hitNames = []; let full = 0, n = 0;
      const pts = () => [J.liftAnkle, J.liftKnee, J.liftHip, J.pelvis, J.chest, J.head].map((o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld))
        .concat([new THREE.Vector3(0, 0.12, 0).applyMatrix4(baseMatrix(basePath(stage.time ?? 0)))]);
      for (let t = 0; t < LOOP - 1e-9; t += dt) {
        stage.setTime(t); stage.scene.updateMatrixWorld(true); const p = basePath(t + PHASE), cam = camAt ? V(...camAt) : stage.camera.position.clone();
        const q = pts(); q[q.length - 1] = new THREE.Vector3(p.x, 0.12, p.z);
        const vis = q.map((v) => { ray.set(cam, v.clone().sub(cam).normalize()); ray.far = cam.distanceTo(v) - 0.05; const h = ray.intersectObjects(occ, true).filter((x) => { for (let o = x.object; o; o = o.parent) if (!o.visible) return false; return true; }); if (h.length) hitNames.push(t.toFixed(2) + ":" + (h[0].object.name || h[0].object.parent?.name || h[0].object.type) + "|" + h[0].object.type + "|" + h[0].object.geometry?.type + "|" + h[0].object.material?.name + "|" + h[0].object.material?.type + "|" + h[0].object.parent?.type + "@" + h[0].point.toArray().map((x) => x.toFixed(2))); return h.length ? 0 : 1; });
        n++; if (vis.every((v) => v)) full++; rows.push([+t.toFixed(2), vis.join('')]);
      }
      stage.setTime(0);
      return { fullFrac: full / n, hitNames, rows };
    },
    measure(dt = 1 / 60) {
      const out = { maxMiss: 0, maxMissAt: 0, handPeak: { R: 0, L: 0 }, handPeakAt: 0, basePeak: 0, basePeakAt: 0, yawPeak: 0, fingerShelfMin: 9, baseShelfMin: 9, baseBenchMin: 9, boxInBagHidden: null };
      let prev = null;
      const P = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
      const tipsN = fingerNodes.filter((o) => /_3$/.test(o.name));
      out.phase = {};
      for (let t = 0; t <= LOOP + 1e-9; t += dt) {
        const p = poseRobot(t);
        if (lastIK.error > out.maxMiss) { out.maxMiss = lastIK.error; out.maxMissAt = t; }
        const binv = baseMatrix(p).invert(), cur = { R: P(J.grip_R), L: P(J.grip_L), rR: P(J.grip_R).applyMatrix4(binv), rL: P(J.grip_L).applyMatrix4(binv), p };
        if (prev) {
          for (const s of ['R', 'L']) { const v = cur[s].distanceTo(prev[s]) / dt, vr = cur['r' + s].distanceTo(prev['r' + s]) / dt; out.relPeak = out.relPeak || { R: 0, L: 0 }; out.relPeak[s] = Math.max(out.relPeak[s], vr); const ph = s + Math.floor(t * 2) / 2; out.phase[ph] = Math.max(out.phase[ph] || 0, +vr.toFixed(2)); if (v > out.handPeak[s]) { out.handPeak[s] = v; if (s === 'R') out.handPeakAt = t; } }
          const vb = Math.hypot(p.x - prev.p.x, p.z - prev.p.z) / dt; if (vb > out.basePeak) { out.basePeak = vb; out.basePeakAt = t; }
          out.yawPeak = Math.max(out.yawPeak, Math.abs(p.yaw - prev.p.yaw) / dt);
        }
        prev = cur;
        // fingertips against the shelf faces below the top shelf (z = -0.6 + carton fronts) outside the grasp
        for (const o of tipsN) { const q = P(o); if (q.y < 1.66 && q.x < 0.4) out.fingerShelfMin = Math.min(out.fingerShelfMin, q.z + 0.6); }
        // base footprint (squircle extents) against the base decks (|z| <= 0.54, x < 0.4) and the bench (x >= 0.75)
        for (let a = 0; a < 2 * PI; a += PI / 36) {
          const c = Math.cos(a), s = Math.sin(a), rr = Math.pow(Math.pow(Math.abs(c) / 0.31, 4.2) + Math.pow(Math.abs(s) / 0.35, 4.2), -1 / 4.2);
          const lx = c * rr, lz = s * rr, wx = p.x + Math.cos(p.yaw) * lx + Math.sin(p.yaw) * lz, wz = p.z - Math.sin(p.yaw) * lx + Math.cos(p.yaw) * lz;
          if (wx < 0.4) out.baseShelfMin = Math.min(out.baseShelfMin, 0.54 - Math.abs(wz));
          if (Math.abs(wz - L.bench.z) < L.bench.w / 2) out.baseBenchMin = Math.min(out.baseBenchMin, 0.75 - wx);
        }
      }
      // seam: robot nodes at LOOP - e and 0 + e
      const snap = (t) => { stage.setTime(t); const a = []; bot.root.traverse((o) => { if (o.isObject3D && o.children.length) a.push(P(o)); }); a.push(new THREE.Vector3(row.position.z, slotBox.visible ? 1 : 0, pickBox.visible ? 1 : 0)); return a; };
      const s0 = snap(0), s1 = snap(LOOP), sA = snap(LOOP - 1e-3), sB = snap(1e-3);
      out.seamExact = Math.max(...s0.map((v, i) => v.distanceTo(s1[i])));
      out.seamStep = Math.max(...sA.slice(0, -1).map((v, i) => v.distanceTo(sB[i])));
      out.seamVisibility = { end: sA[sA.length - 1].toArray(), start: sB[sB.length - 1].toArray() };
      // is the carton resting in the bag visible from the camera? (ray to its top corners and centre against the bag walls)
      stage.setTime(T.ready2 - PHASE); const bm = boxState(T.ready2), cam = stage.camera.position.clone(); const ray = new THREE.Raycaster();
      let seen = 0; const pts = [V(0, 0.5, 0), V(0.5, 0.5, 0.5), V(-0.5, 0.5, 0.5), V(0.5, 0.5, -0.5), V(-0.5, 0.5, -0.5)].map((v) => v.applyMatrix4(bm));
      for (const q of pts) { ray.set(cam, q.clone().sub(cam).normalize()); ray.far = cam.distanceTo(q) - 0.002; const hits = ray.intersectObjects(statics.children, true); if (!hits.length) seen++; }
      out.boxInBagHidden = seen === 0; out.boxInBagSeenPoints = seen;
      stage.setTime(0);
      return out;
    },
  };
  return Object.assign(stage, { LOOP, hardware: HARDWARE, robot: bot, debug });
}
