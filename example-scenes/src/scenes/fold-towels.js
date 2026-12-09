/**
 * Scene "fold-towels": a two-arm folding station in a hotel laundry room. Two UR5e arms with 2F-85 grippers
 * on a plain column stand (wheeled base, camera bar on a short mast) behind a 1.5 x 0.75 m table.
 *
 * Cycle (LOOP s): a hand towel lies spread on the table. Both grippers pinch its front corners and fold it
 * in half toward the back; the flap settles. The right arm takes the strip's far corner and folds it in half
 * again, then pinches the folded towel's front edge and sets it on the stack at the right. Meanwhile the left
 * arm reaches into the canvas cart, draws the next towel out by a corner and drags it across the table, lays
 * the corner down, and squares the towel up by its other front corner while the right gripper holds the
 * first. That is where the loop began.
 *
 * Cloth: TowelSheet (src/props/towel.js) driven by geometric models; the held points are the grippers'
 * actual tool points, so the cloth stays in the fingers. Everything is a pure function of t.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rbox, mesh, place, bakeStatic } from '../stage/geometry.js';
import { wrap, clamp, smooth, lerp } from '../stage/timeline.js';
import { rng } from '../stage/rng.js';
import { createArm, downPose, solvePoses, sequence, gripSchedule } from '../rigs/index.js';
import {
  colorMaterial, TowelSheet, TOWEL, turnAngle, canvasCart, towelHeap, foldedStack, foldedTowelGeometry, wireCart,
  laundryBasket, sprayBottle, bagRoll, cardboardScrap,
} from '../props/index.js';

export const LOOP = 11.0;
const H = Math.PI / 2;
export const HARDWARE = 'Real hardware shown: two Universal Robots UR5e arms with Robotiq 2F-85 grippers. Arm and gripper meshes come from the makers’ public ROS 2 description repositories (BSD-3-Clause), simplified and with the makers’ marks removed; the Storeroom environment light and the floor and terry textures are from Poly Haven (CC0). The stand, table, towels, cart, dryers, shelving and room are modelled in code. Full list: LICENSES.md.';

// ---------------------------------------------------------------- layout (world, metres)
const TOP = 0.75;
const L = {
  table: { x: [-0.75, 0.75], z: [-0.72, 0.03], top: TOP },
  base: { x: 0.27, y: 0.95, z: -0.82 },          // arm base plates (both arms)
  stand: { z: -1.0 },
  towel: { x0: 0, z0: -0.34, ...TOWEL.hand },      // spread position
  cart: { x: -1.09, z: -0.42, w: 0.6, d: 0.9, h: 0.8 },
  stack: { dx: 0.385, count: 4 },                  // the folded towel moves +dx onto the stack
  edgeX: -0.75, rimX: -0.785, rimY: 0.815, pileY: 0.805,
};
const EPS = 0.015;          // pinch inset from the towel edges
const PSI0 = 0.2;           // the dragged-out towel lies turned by this angle about its corner
const RUMPLE = [0.017, 0.0022];
const R1 = { land: 0.025, rest: 0.009, max: 0.036 }, R2 = { land: 0.014, rest: 0.012, max: 0.036 };

// ---------------------------------------------------------------- timeline (s)
const T = {
  f1close: [0.3, 0.55], f1rel: 2.05, f1settle: [2.05, 3.15],
  f2close: [3.85, 4.1], f2rel: 5.8, f2settle: [5.8, 6.35],
  bclose: [6.6, 6.85], brel: 8.0, swap: 8.3,
  cartIn: 3.65, cclose: [4.05, 4.3], arel: 7.9,
  sclose: [9.5, 9.75], srel: 10.45, pin: [9.35, 9.6], pinRel: 10.55,
};

// ---------------------------------------------------------------- stand and table (modelled)
function buildStand(m) {
  const g = new THREE.Group(), z0 = L.stand.z, B = L.base;
  const shell = colorMaterial(0xd6d5cf, { roughness: 0.42, clearcoat: 0.25, wear: 0.25, seed: 4 });
  const darkS = colorMaterial(0x3b3e41, { roughness: 0.5, metalness: 0.2, wear: 0.3, seed: 5 });
  const blk = colorMaterial(0x1c1d1e, { roughness: 0.55 }), rubber = colorMaterial(0x232425, { roughness: 0.85 });
  // wheeled base: low box with four swivel casters and two levelling feet screwed down
  g.add(place(mesh(rbox(0.62, 0.1, 0.52, 0.02), darkS), 0, 0.17, z0));
  g.add(place(mesh(rbox(0.6, 0.012, 0.5, 0.004), blk), 0, 0.226, z0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Group(); place(c, sx * 0.24, 0, z0 + sz * 0.19, 0, sx * 0.4 + sz, 0);
    c.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), darkS), 0, 0.11, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.006, 0.07, 0.05, 0.002), darkS), s * 0.022, 0.075, -0.012));
    const wh = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 24), rubber); wh.rotation.z = H; wh.position.set(0, 0.045, -0.02); c.add(wh);
    g.add(c);
  }
  for (const sx of [-1, 1]) { // levelling feet
    g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 10), m.steel), sx * 0.33, 0.08, z0 + 0.2));
    g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.015, 20), rubber), sx * 0.33, 0.0075, z0 + 0.2));
  }
  // column with a service panel and vent slots
  g.add(place(mesh(rbox(0.17, 0.8, 0.2, 0.025), shell), 0, 0.62, z0));
  g.add(place(mesh(rbox(0.13, 0.3, 0.004, 0.002), colorMaterial(0xcac9c3, { roughness: 0.5 })), 0, 0.5, z0 + 0.101));
  for (let i = 0; i < 8; i++) g.add(place(mesh(rbox(0.09, 0.005, 0.003, 0.001), blk), 0, 0.37 + i * 0.012, z0 + 0.104));
  for (const sx of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 10), m.steel), sx * 0.055, 0.64, z0 + 0.103, H, 0, 0));
  // shoulder yoke: a crossbar forward of the column, arm plates on top
  const yz = B.z - 0.04;
  g.add(place(mesh(rbox(0.72, 0.07, 0.17, 0.018), shell), 0, B.y - 0.035, yz));
  g.add(place(mesh(rbox(0.16, 0.07, 0.22, 0.018), shell), 0, B.y - 0.035, z0 + 0.02));
  for (const sx of [-1, 1]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.012, 40), darkS), sx * B.x, B.y - 0.006, B.z));
    for (let k = 0; k < 4; k++) { const a = k * H + 0.4; g.add(place(mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 10), m.steel), sx * B.x + Math.cos(a) * 0.083, B.y + 0.001, B.z + Math.sin(a) * 0.083)); }
  }
  // mast with a stereo camera bar looking down at the table, cable clipped along it
  const mx = 0, mz = z0 + 0.02;
  g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 16), m.alu), mx, 1.02 + 0.31, mz));
  g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16), darkS), mx, 1.035, mz));
  const head = new THREE.Group(); place(head, mx, 1.66, mz + 0.03, 0.95, 0, 0); g.add(head);
  head.add(mesh(rbox(0.27, 0.042, 0.036, 0.01), blk));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.05, clearcoat: 1 });
  for (const x of [-0.1, -0.035, 0.1]) head.add(place(mesh(new THREE.CylinderGeometry(x === -0.035 ? 0.006 : 0.01, 0.01, 0.004, 18), glass), x, 0, 0.019, H, 0, 0));
  head.add(place(mesh(rbox(0.05, 0.03, 0.03, 0.006), darkS), 0, 0, -0.03));
  g.add(place(mesh(rbox(0.06, 0.05, 0.04, 0.008), darkS), mx, 1.64, mz));
  g.add(place(mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.6, 8), blk), mx + 0.026, 1.33, mz - 0.006));
  for (let i = 0; i < 4; i++) g.add(place(mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 14), blk), mx, 1.12 + i * 0.15, mz));
  // e-stop on the column's right side, cable glands at the yoke
  const es = new THREE.Group(); place(es, 0.09, 0.84, z0 + 0.04, 0, H, 0); g.add(es);
  es.add(place(mesh(rbox(0.06, 0.06, 0.05, 0.008), colorMaterial(0xd9b21f, { roughness: 0.5 })), 0, 0, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.018, 24), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 })), 0, 0, 0.033, H, 0, 0));
  for (const sx of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 12), blk), sx * (B.x + 0.11), B.y - 0.04, B.z - 0.04, 0, 0, H));
  // power and data cable from the base to the wall side
  const cab = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.2, 0.2, z0 - 0.26), new THREE.Vector3(-0.35, 0.05, z0 - 0.45), new THREE.Vector3(-0.6, 0.012, z0 - 0.55), new THREE.Vector3(-1.2, 0.012, z0 - 0.62), new THREE.Vector3(-1.4, 0.012, -1.6)]);
  g.add(mesh(new THREE.TubeGeometry(cab, 60, 0.009, 8), blk));
  return g;
}

function buildTable(m) {
  const g = new THREE.Group(), [x0, x1] = L.table.x, [z0, z1] = L.table.z, top = L.table.top;
  const leg = colorMaterial(0x9a9fa3, { roughness: 0.4, metalness: 0.6, wear: 0.35, seed: 12 });
  const lam = new THREE.MeshPhysicalMaterial({ color: 0x8b8e8d, roughness: 0.55, roughnessMap: m.wearTop, clearcoat: 0.1, clearcoatRoughness: 0.5 });
  const edge = colorMaterial(0x6e6f6c, { roughness: 0.5 });
  g.add(place(mesh(rbox(x1 - x0, 0.025, z1 - z0, 0.002), lam), (x0 + x1) / 2, top - 0.0125, (z0 + z1) / 2));
  g.add(place(mesh(rbox(x1 - x0 + 0.003, 0.021, z1 - z0 + 0.003, 0.003), edge), (x0 + x1) / 2, top - 0.0135, (z0 + z1) / 2));
  const lx = [x0 + 0.05, x1 - 0.05], lz = [z0 + 0.05, z1 - 0.05];
  for (const x of lx) for (const z of lz) {
    g.add(place(mesh(rbox(0.038, top - 0.06, 0.038, 0.003), leg), x, (top - 0.025) / 2 + 0.01, z));
    g.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.02, 14), colorMaterial(0x222324, { roughness: 0.7 })), x, 0.01, z));
  }
  for (const z of lz) g.add(place(mesh(rbox(x1 - x0 - 0.1, 0.06, 0.025, 0.003), leg), 0, top - 0.06, z)); // apron
  for (const x of lx) g.add(place(mesh(rbox(0.025, 0.06, z1 - z0 - 0.1, 0.003), leg), x, top - 0.06, (z0 + z1) / 2));
  g.add(place(mesh(rbox(x1 - x0 - 0.06, 0.018, z1 - z0 - 0.06, 0.003), lam), 0, 0.22, (z0 + z1) / 2)); // undershelf
  return g;
}

// ---------------------------------------------------------------- helpers
const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** Tool pointing down (fingers along yaw), then tipped by pitch about world x (+: tip toward -z). */
function toolPose(p, { yaw = 0, pitch = 0 } = {}) {
  const d = downPose(p, yaw); if (pitch) d.q.premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), pitch)); return d;
}
/** Tool pointing back (-z) and down by `down` rad, fingers closing vertically: pinches the edge of a stack. */
function edgePose(p, down = 0.6) {
  const z = V(0, -Math.sin(down), -Math.cos(down)), x = V(0, Math.cos(down), -Math.sin(down)), y = z.clone().cross(x);
  return { p: p.clone(), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
}
const add = (a, x = 0, y = 0, z = 0) => a.clone().add(V(x, y, z));
/** Build a cyclic joint track from absolute waypoints [{t, key, pose, stop}] (t ascending, last t = LOOP, last key = first key). */
function plan(arm, ways, rest) {
  const poses = {}, order = [];
  for (const w of ways) if (w.pose && !poses[w.key]) { poses[w.key] = w.pose; order.push(w.key); }
  const Q = solvePoses(arm, poses, order, { rest });
  const steps = []; let prev = 0;
  for (const w of ways) { steps.push({ dt: w.t - prev, key: w.key, stop: w.stop !== false, mark: w.key }); prev = w.t; }
  const seq = sequence(Q, 0, steps, LOOP);
  return { Q, track: seq.track, events: seq.events, poses };
}

// ---------------------------------------------------------------- scene
export async function createFoldTowels({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'laundry-room', loop: LOOP,
    camera: { pos: [0.36, 1.56, 1.42], target: [-0.04, 0.93, -0.45], fov: 37, focus: [0, 0.9, -0.38] },
    shadow: { centre: [0, 0.8, -0.4], size: 2.4 },
  });
  const terry = stage.layout.terry;
  const m = { steel: colorMaterial(0xb9bdc0, { roughness: 0.3, metalness: 0.9 }), alu: colorMaterial(0xc4c8cc, { roughness: 0.32, metalness: 0.9 }) };
  m.wearTop = colorMaterial(0xffffff, { roughness: 0.55, wear: 0.5, seed: 21 }).roughnessMap;
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);
  statics.add(buildStand(m)); statics.add(buildTable(m));

  // ---- arms
  const B = L.base, arms = {};
  for (const [name, s] of [['left', -1], ['right', 1]]) {
    const arm = await createArm({ model: 'ur5e', tool: '2f85', assets });
    const holder = new THREE.Group(); holder.position.set(s * B.x, B.y, B.z); holder.rotation.set(-H, 0, 0);
    holder.add(arm.root); arm.root.rotation.z = s < 0 ? -H : H;
    stage.robotRoot.add(holder); arms[name] = arm;
  }
  stage.robotRoot.updateMatrixWorld(true);

  // ---- towel geometry, key points
  const TW = L.towel, W = TW.W, D = TW.D, zb = TW.z0 - D / 2, xl = TW.x0 - W / 2, xr = TW.x0 + W / 2;
  const sheetOpts = { W, D, nu: 46, nv: 28, th: 0.004, seed: 7 };
  const foldSheet = new TowelSheet(sheetOpts), newSheet = new TowelSheet(sheetOpts);
  const foldMesh = foldSheet.mesh(terry), newMesh = newSheet.mesh(terry);
  stage.content.add(foldMesh, newMesh);
  const flatOf = (u, v) => V(TW.x0 - W / 2 + u, TOP, TW.z0 - D / 2 + v);
  const Aflat = flatOf(W - EPS, D - EPS), Bflat = flatOf(EPS, D - EPS);   // front-right, front-left pinch points
  const dFinal = [-(W - 2 * EPS), -(D - 2 * EPS)]; { const l = Math.hypot(...dFinal); dFinal[0] /= l; dFinal[1] /= l; } // A -> far corner
  // the dragged-out towel lies turned by PSI0 about A
  const rotY = (v, psi) => [Math.cos(psi) * v[0] + Math.sin(psi) * v[1], -Math.sin(psi) * v[0] + Math.cos(psi) * v[1]];
  const dTrail = rotY(dFinal, PSI0);
  const Bpick = (() => { const r = rotY([Bflat.x - Aflat.x, Bflat.z - Aflat.z], PSI0); return V(Aflat.x + r[0], TOP, Aflat.z + r[1]); })();
  const Bmid = (() => { const r = rotY([Bflat.x - Aflat.x, Bflat.z - Aflat.z], PSI0 / 2); return V(Aflat.x + r[0], TOP + 0.03, Aflat.z + r[1]); })();

  // static shapes the motion passes through: fold 1 at rest, fold 2 at rest
  const sA = new TowelSheet(sheetOpts), fold1Rest = new Float32Array(sA.count * 3), fold2Rest = new Float32Array(sA.count * 3);
  sA.flat(sA.tmp[0], { x0: TW.x0, z0: TW.z0, top: TOP, rumple: RUMPLE[1] });
  sA.fold(sA.tmp[0], fold1Rest, { axis: 'z', base: zb, dir: 1, Ls: D, top: TOP, hc: 0, R: R1.rest, key: () => 0, hold: () => [0.006, 2 * R1.rest] });
  sA.fold(fold1Rest, fold2Rest, { axis: 'x', base: xr, dir: -1, Ls: W, top: TOP, hc: R1.rest, R: R2.rest, key: () => 0, hold: () => [0.005, 2 * R2.rest] });
  const bb = (arr) => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let k = 0; k < arr.length; k += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], arr[k + d]); mx[d] = Math.max(mx[d], arr[k + d]); } return { mn, mx }; };
  const f1bb = bb(fold1Rest), f2bb = bb(fold2Rest);
  const foldEdgeZ = f1bb.mx[2];                         // the rounded fold of the first fold (front of the strip)
  const stripTop = TOP + 2 * R1.rest, bundleTop = f2bb.mx[1];
  const bundleMid = V((f2bb.mn[0] + f2bb.mx[0]) / 2, TOP, (f2bb.mn[2] + f2bb.mx[2]) / 2);

  // stack of folded towels at the right end of the table, and the cart of clean towels at the left
  const stackPos = V(bundleMid.x + L.stack.dx, TOP, bundleMid.z);
  const stack = foldedStack({ kind: 'hand', count: L.stack.count, seed: 61, material: terry, shift: 0.006 });
  place(stack, stackPos.x, TOP, stackPos.z, 0, 0, 0); statics.add(stack);
  const stackTop = TOP + stack.userData.top - 0.002;
  const C = L.cart, cart = canvasCart({ w: C.w, d: C.d, h: C.h, seed: 3 });
  place(cart.group, C.x, 0, C.z); statics.add(cart.group);
  const heap = towelHeap({ w: C.w - 0.04, d: C.d - 0.04, floorY: cart.bagBottom, peak: 0.675, edge: 0.565, count: 14, seed: 5, material: terry, kinds: ['hand', 'bath', 'hand', 'wash', 'hand', 'bath', 'hand', 'wash', 'hand', 'hand', 'bath', 'hand', 'hand', 'hand'] });
  place(heap, C.x, 0, C.z); statics.add(heap);
  const Apile = V(-0.93, L.pileY, -0.56), Sdeep = V(C.x + 0.02, 0.42, -0.5);

  // ---- motion: key poses (tool point targets)
  const P = { pinchY: 0.006, hover: 0.045 };
  const onA = add(Aflat, 0, P.pinchY), onB = add(Bflat, 0, P.pinchY);
  // fold 1: the held edge goes up and over to the back edge; cloth held end = tool point + delta (set at grasp)
  const f1 = (c, dx) => ({
    a: add(c, dx, 0.1, -0.05), b: V(c.x + dx * 2, TOP + 0.2, TW.z0 - 0.08), c: V(c.x + dx * 2, TOP + 0.085, zb + 0.07), land: V(c.x + dx * 2, TOP + 2 * R1.land + P.pinchY, zb + 0.006 + EPS),
  });
  const f1L = f1(onB, 0.004), f1R = f1(onA, -0.004);
  const s2 = V(xl + EPS, stripTop + 0.004, foldEdgeZ - 0.02);           // strip's front-left corner (right arm, fold 2)
  const f2 = { a: add(s2, 0.03, 0.1, 0), b: V(TW.x0 - 0.03, TOP + 0.22, s2.z), c: V(xr - 0.1, TOP + 0.085, s2.z), land: V(xr - 0.005 - EPS, TOP + R1.rest + 2 * R2.land + 0.004, s2.z) };
  const pinchB = V(bundleMid.x, TOP + 0.017, f2bb.mx[2] - 0.012);       // front edge of the folded towel
  const placeB = add(pinchB, L.stack.dx, stackTop - TOP + 0.002, 0);
  const rest = (s) => [s < 0 ? 0.6 : -0.6, -1.9, 1.9, -1.6, -1.57, 0];
  const yawB = (psi) => psi; // fingers turn with the towel edge while squaring

  const leftWays = [
    { t: 0.3, key: 'onB', pose: toolPose(onB) }, { t: 0.55, key: 'onB' },
    { t: 0.92, key: 'f1a', pose: toolPose(f1L.a), stop: false }, { t: 1.4, key: 'f1b', pose: toolPose(f1L.b), stop: false },
    { t: 1.78, key: 'f1c', pose: toolPose(f1L.c), stop: false }, { t: 2.05, key: 'f1land', pose: toolPose(f1L.land) }, { t: 2.27, key: 'f1land' },
    { t: 2.45, key: 'up1', pose: toolPose(add(f1L.land, -0.03, 0.07, 0)), stop: false },
    { t: 3.7, key: 'aboveCart', pose: toolPose(add(Apile, 0, 0.13, 0)) },
    { t: 4.05, key: 'inPile', pose: toolPose(add(Apile, 0, P.pinchY - 0.004, 0)) }, { t: 4.3, key: 'inPile' },
    { t: 5.2, key: 'pulled', pose: toolPose(V(-0.9, 1.26, -0.52)), stop: false },
    { t: 6.5, key: 'drag', pose: toolPose(V(-0.22, 1.13, -0.36)), stop: false },
    { t: 7.6, key: 'preLay', pose: toolPose(add(Aflat, -0.06, 0.08, -0.02)), stop: false },
    { t: 7.9, key: 'layA', pose: toolPose(add(Aflat, 0, P.pinchY, 0)) }, { t: 8.1, key: 'layA' },
    { t: 8.3, key: 'upA', pose: toolPose(add(Aflat, -0.04, 0.09, 0)), stop: false },
    { t: 9.3, key: 'overB', pose: toolPose(add(Bpick, 0, 0.09, 0), { yaw: yawB(PSI0) }), stop: false },
    { t: 9.5, key: 'onBpick', pose: toolPose(add(Bpick, 0, P.pinchY, 0), { yaw: yawB(PSI0) }) }, { t: 9.75, key: 'onBpick' },
    { t: 10.1, key: 'sqMid', pose: toolPose(add(Bmid, 0, P.pinchY, 0), { yaw: yawB(PSI0 / 2) }), stop: false },
    { t: 10.45, key: 'onBend', pose: toolPose(onB) }, { t: 10.65, key: 'onBend' },
    { t: 11.0, key: 'hoverB', pose: toolPose(add(onB, 0, P.hover, 0)) },
  ];
  const rightWays = [
    { t: 0.3, key: 'onA', pose: toolPose(onA) }, { t: 0.55, key: 'onA' },
    { t: 0.92, key: 'f1a', pose: toolPose(f1R.a), stop: false }, { t: 1.4, key: 'f1b', pose: toolPose(f1R.b), stop: false },
    { t: 1.78, key: 'f1c', pose: toolPose(f1R.c), stop: false }, { t: 2.05, key: 'f1land', pose: toolPose(f1R.land) }, { t: 2.27, key: 'f1land' },
    { t: 2.45, key: 'up1', pose: toolPose(add(f1R.land, -0.04, 0.08, 0)), stop: false },
    { t: 3.67, key: 'overS', pose: toolPose(add(s2, 0, 0.08, 0)), stop: false },
    { t: 3.85, key: 'onS', pose: toolPose(s2) }, { t: 4.1, key: 'onS' },
    { t: 4.5, key: 'f2a', pose: toolPose(f2.a), stop: false }, { t: 5.1, key: 'f2b', pose: toolPose(f2.b), stop: false },
    { t: 5.55, key: 'f2c', pose: toolPose(f2.c), stop: false }, { t: 5.8, key: 'f2land', pose: toolPose(f2.land) }, { t: 6.0, key: 'f2land' },
    { t: 6.15, key: 'up2', pose: toolPose(add(f2.land, -0.02, 0.06, 0.03)), stop: false },
    { t: 6.4, key: 'preBundle', pose: edgePose(add(pinchB, 0, 0.012, 0.05)), stop: false },
    { t: 6.6, key: 'onBundle', pose: edgePose(pinchB) }, { t: 6.85, key: 'onBundle' },
    { t: 7.1, key: 'bundleUp', pose: edgePose(add(pinchB, 0.03, 0.07, 0)), stop: false },
    { t: 7.75, key: 'overStack', pose: edgePose(add(placeB, 0, 0.05, 0)), stop: false },
    { t: 8.0, key: 'onStack', pose: edgePose(placeB) }, { t: 8.2, key: 'onStack' },
    { t: 8.45, key: 'backOff', pose: edgePose(add(placeB, 0, 0.04, 0.07)), stop: false },
    { t: 9.1, key: 'overA', pose: toolPose(add(onA, 0, 0.08, 0)), stop: false },
    { t: 9.35, key: 'pinA', pose: toolPose(onA) }, { t: 10.55, key: 'pinA' }, { t: 10.75, key: 'pinA' },
    { t: 11.0, key: 'hoverA', pose: toolPose(add(onA, 0, P.hover, 0)) },
  ];
  const plans = { left: plan(arms.left, leftWays, rest(-1)), right: plan(arms.right, rightWays, rest(1)) };
  const G = { open: arms.left.gripFor(0.05), cloth: arms.left.gripFor(0.006), bundle: arms.left.gripFor(0.02), wide: arms.left.gripFor(0.06) };
  arms.left.gripTrack = gripSchedule([
    { t0: T.f1close[0], t1: T.f1close[1], to: G.cloth }, { t0: T.f1rel, t1: T.f1rel + 0.22, to: G.open },
    { t0: T.cclose[0], t1: T.cclose[1], to: G.cloth }, { t0: T.arel, t1: T.arel + 0.2, to: G.open },
    { t0: T.sclose[0], t1: T.sclose[1], to: G.cloth }, { t0: T.srel, t1: T.srel + 0.2, to: G.open },
  ], LOOP);
  arms.right.gripTrack = gripSchedule([
    { t0: T.f1close[0], t1: T.f1close[1], to: G.cloth }, { t0: T.f1rel, t1: T.f1rel + 0.22, to: G.open },
    { t0: T.f2close[0], t1: T.f2close[1], to: G.cloth }, { t0: T.f2rel, t1: T.f2rel + 0.2, to: G.wide },
    { t0: T.bclose[0], t1: T.bclose[1], to: G.bundle }, { t0: T.brel, t1: T.brel + 0.2, to: G.wide },
    { t0: 8.6, t1: 9.1, to: G.open },
    { t0: T.pin[0], t1: T.pin[1], to: G.cloth }, { t0: T.pinRel, t1: T.pinRel + 0.2, to: G.open },
  ], LOOP);

  // tool point (world) of an arm at time t, and at a key pose
  const tcpAt = (arm, out = new THREE.Vector3()) => out.setFromMatrixPosition(arm.tcp.matrixWorld);
  const qtmp = [0, 0, 0, 0, 0, 0];
  const poseArms = (t) => { for (const n of ['left', 'right']) { const a = arms[n]; a.setJointsRaw(plans[n].track(t, qtmp)); } stage.robotRoot.updateMatrixWorld(true); };
  const tcpKey = (n, key) => { arms[n].setJointsRaw(plans[n].Q[key]); stage.robotRoot.updateMatrixWorld(true); return { p: tcpAt(arms[n]), m: arms[n].tcp.matrixWorld.clone() }; };
  // grasp offsets: cloth point = tool point + delta, exact at the grasp pose
  const delta = {
    f1A: V(Aflat.x, TOP, TW.z0 + D / 2).sub(tcpKey('right', 'onA').p), f1B: V(Bflat.x, TOP, TW.z0 + D / 2).sub(tcpKey('left', 'onB').p),
    f2: V(xl, TOP + R1.rest, s2.z).sub(tcpKey('right', 'onS').p),
    cart: Apile.clone().sub(tcpKey('left', 'inPile').p),
    sq: Bpick.clone().sub(tcpKey('left', 'onBpick').p),
  };
  const bundleGrasp = tcpKey('right', 'onBundle').m, bundleGraspInv = bundleGrasp.clone().invert();
  const pinchLocal = pinchB.clone();

  // ---- cloth state as a function of t
  const sup = (x, z) => (x > stackPos.x - 0.19 && x < stackPos.x + 0.19 && z > stackPos.z - 0.12 && z < stackPos.z + 0.12 ? stackTop : TOP);
  const tmpV = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], Mt = new THREE.Matrix4();
  const R1at = (hy) => lerp(R1.land, R1.max, smooth((hy - 0.03) / 0.12));
  const R2at = (hy) => lerp(R2.land, R2.max, smooth((hy - 0.03) / 0.12));

  // soft folds fanning out from a pinch point: da across, dd down from the held edge
  const fan = (da, dd, ph) => { const r = Math.hypot(da, dd); if (r > 0.34) return 0; const th = Math.atan2(da, dd + 0.02); return smooth((0.34 - r) / 0.22) * smooth(r / 0.05) * Math.sin(th * 5 + ph); };
  function fold1Held(inp, out, HA, HB, Rnow, sagAmt, liftW) {
    const uA = W - EPS, uB = EPS, xc = (HA.x + HB.x) / 2;
    return foldSheet.fold(inp, out, {
      extra: liftW > 0 ? (k, s, frac) => { const u = foldSheet.U[k], dd = D - s; return liftW * (0.014 * (fan(u - uB, dd, 0.4) + fan(uA - u, dd, 1.9)) + 0.012 * Math.sin(Math.PI * frac)); } : null,
      axis: 'z', base: zb, dir: 1, Ls: D, top: TOP, hc: 0, R: Rnow, lift: liftW, ripple: [0.006, 0.12],
      key: (k) => foldSheet.I[k],
      hold: (k) => {
        const u = foldSheet.U[k], f = clamp((u - uB) / (uA - uB));
        const He = lerp(HB.z, HA.z, f) - zb, Hy = lerp(HB.y, HA.y, f) - TOP - sagAmt * Math.sin(Math.PI * f);
        return [He, Hy];
      },
      pull: (k, frac, across) => across + (xc - across) * 0.06 * frac * liftW,
    });
  }
  function fold2Held(out, Hh, Rnow, rest) {
    const lift = rest ? 0 : Math.max(0, Hh.y - TOP - R1.rest - 2 * R2.land), lw = smooth(lift / 0.05);
    return foldSheet.fold(fold1Rest, out, {
      axis: 'x', base: xr, dir: -1, Ls: W, top: TOP, hc: R1.rest, R: Rnow, lift: lw, ripple: [0.004, 0.09],
      extra: lw > 0 ? (k, s, frac, z) => lw * (0.012 * fan(z - Hh.z, W - s, 0.8) + 0.01 * Math.sin(Math.PI * frac)) : null,
      key: (k, z) => Math.round(z * 300),
      hold: (k, z) => {
        const dz = Math.abs(z - Hh.z), droop = Math.min(0.7 * lift, 0.55 * dz) * lw;
        return [xr - Hh.x, Hh.y - TOP - R1.rest - droop];
      },
      pull: (k, frac, z) => z + (Hh.z - z) * 0.08 * frac * lw,
    });
  }

  function updateFoldTowel(t) {
    const s = foldSheet, [a, b] = s.tmp;
    foldMesh.visible = t < T.swap;
    if (!foldMesh.visible) return;
    if (t < T.f1close[1]) { s.commit(s.flat(a, { x0: TW.x0, z0: TW.z0, top: TOP, rumple: RUMPLE[0] })); return; }
    if (t < T.f1settle[1] + 0.7 && t < T.f2close[0]) {
      const k = smooth((t - T.f1settle[0]) / (T.f1settle[1] - T.f1settle[0]));
      s.flat(a, { x0: TW.x0, z0: TW.z0, top: TOP, rumple: lerp(RUMPLE[0], RUMPLE[1], k) });
      let HA, HB;
      if (t <= T.f1rel) { HA = tcpAt(arms.right, tmpV[0]).add(delta.f1A); HB = tcpAt(arms.left, tmpV[1]).add(delta.f1B); }
      else { // released: the flap edge drops to rest as the bend relaxes
        poseArms(T.f1rel); HA = tcpAt(arms.right, tmpV[0]).add(delta.f1A); HB = tcpAt(arms.left, tmpV[1]).add(delta.f1B); poseArms(t);
        const Rn = lerp(R1.land, R1.rest, k), w = smooth((t - T.f1rel) / 0.5), target = (h) => { h.z = lerp(h.z, zb + 0.006, w); h.y = lerp(h.y, TOP + 2 * Rn, w); };
        target(HA); target(HB);
        s.commit(fold1Held(a, b, HA, HB, Rn, 0, 0)); return;
      }
      const hy = (HA.y + HB.y) / 2 - TOP, liftW = smooth((hy - 0.04) / 0.1);
      s.commit(fold1Held(a, b, HA, HB, R1at(hy), 0.06 * liftW, liftW)); return;
    }
    if (t < T.f2close[1]) { s.commit(fold1Rest); return; }
    if (t < T.bclose[1]) {
      if (t <= T.f2rel) { const Hh = tcpAt(arms.right, tmpV[0]).add(delta.f2); s.commit(fold2Held(b, Hh, R2at(Hh.y - TOP - R1.rest), false)); return; }
      poseArms(T.f2rel); const Hh = tcpAt(arms.right, tmpV[0]).add(delta.f2); poseArms(t);
      const k = smooth((t - T.f2settle[0]) / (T.f2settle[1] - T.f2settle[0])), Rn = lerp(R2.land, R2.rest, k);
      Hh.x = lerp(Hh.x, xr - 0.005, k); Hh.y = lerp(Hh.y, TOP + R1.rest + 2 * Rn, k);
      s.commit(fold2Held(b, Hh, Rn, true)); return;
    }
    // carried by its front edge, set on the stack
    const tc = Math.min(t, T.brel);
    poseArms(tc); Mt.multiplyMatrices(arms.right.tcp.matrixWorld, bundleGraspInv);
    const pw = pinchLocal.clone().applyMatrix4(Mt), h = pw.y - (sup(pw.x, pw.z) + 0.017), droop = 1.3 * smooth(h / 0.05);
    if (tc !== t) poseArms(t);
    s.commit(s.carry(fold2Rest, b, { M: Mt, pinch: pinchLocal, droop, support: sup, restTop: TOP }));
  }

  // the towel drawn from the cart
  const trailFor = (Hh) => {
    const Gx = Hh.x, slope = dTrail[1] / dTrail[0];
    const onLine = (x) => V(x, 0, Hh.z + (x - Gx) * slope);
    if (Gx > L.edgeX) {
      const Gp = V(Gx, TOP, Hh.z), E = onLine(L.edgeX); E.y = TOP; const Rm = onLine(L.rimX); Rm.y = L.rimY;
      return [Gp, E, Rm, Sdeep];
    }
    if (Gx > L.rimX) { const f = (L.edgeX - Gx) / (L.edgeX - L.rimX), Gp = V(Gx, lerp(TOP, L.rimY, smooth(f)), Hh.z), Rm = onLine(L.rimX); Rm.y = L.rimY; return [Gp, Rm, Sdeep]; }
    return [V(Gx, L.pileY, Hh.z), Sdeep];
  };
  const flatNew = new Float32Array(newSheet.count * 3);
  newSheet.flat(flatNew, { x0: TW.x0, z0: TW.z0, top: TOP, rumple: RUMPLE[0] });
  const Arel = { v: null };
  function updateNewTowel(t) {
    const s = newSheet, [, b] = s.tmp;
    newMesh.visible = t >= T.cartIn;
    if (!newMesh.visible) return;
    if (t < T.arel) {
      const Hh = t < T.cclose[1] ? Apile.clone() : tcpAt(arms.left, tmpV[0]).add(delta.cart);
      s.commit(s.rope(flatNew, b, { A: Aflat, dFinal, H: Hh, trail: trailFor(Hh), top: TOP })); return;
    }
    // released at A: lying turned by psi about A; squared up by B
    if (!Arel.v) { poseArms(T.arel); Arel.v = tcpAt(arms.left).add(delta.cart); Arel.v.y = TOP; poseArms(t); }
    const A0 = Arel.v, Bv = [Bflat.x - Aflat.x, Bflat.z - Aflat.z], bl = Math.hypot(...Bv);
    const psiRel = turnAngle([dFinal[0], dFinal[1]], [dTrail[0], dTrail[1]]);
    let psi = psiRel, lift = 0, Bw = null;
    if (t >= T.sclose[1]) {
      const tt = Math.min(t, T.srel); poseArms(tt);
      const Hb = tcpAt(arms.left, tmpV[1]).add(delta.sq); if (tt !== t) poseArms(t);
      const piv = A0, cur = [Hb.x - piv.x, Hb.z - piv.z], cl = Math.hypot(...cur);
      psi = turnAngle([Bv[0] / bl, Bv[1] / bl], [cur[0] / cl, cur[1] / cl]);
      lift = Math.max(0, Hb.y - TOP - P.pinchY); Bw = Hb;
      if (t > T.srel) { const w = smooth((t - T.srel) / 0.3); psi *= 1 - w; lift *= 1 - w; }
    }
    const beta = psiRel !== 0 ? psi / psiRel : 0, pivot = V(lerp(Aflat.x, A0.x, beta), 0, lerp(Aflat.z, A0.z, beta));
    s.commit(s.turn(flatNew, b, { A: Aflat, pivot, psi, B: Bw ? V(Bflat.x, 0, Bflat.z) : null, lift, radius: 0.16 }));
  }

  // the folded towel left on the stack (static copy of the moving one after it is set down)
  let placed = null;

  stage.onTime((t) => {
    t = wrap(t, LOOP);
    for (const n of ['left', 'right']) { const a = arms[n]; a.setJoints(plans[n].track(t, qtmp)); a.setGrip(a.gripTrack(t)); }
    stage.robotRoot.updateMatrixWorld(true);
    updateFoldTowel(t); updateNewTowel(t);
    if (placed) placed.visible = t >= T.swap;
  });

  stage.setTime(T.swap - 0.05); // shape at rest on the stack -> static copy
  placed = foldSheet.snapshot(terry); placed.name = 'towel:placed'; placed.userData.dynamic = true; stage.content.add(placed);

  // ---- surroundings near the cell
  const lc = wireCart({ w: 0.9, d: 0.5, h: 0.95, seed: 4 }); place(lc, 1.32, 0, -0.55, 0, -H + 0.08, 0); statics.add(lc);
  const shelves = lc.userData.shelves, rr = rng(33);
  [[-0.24, 'bath', 6], [0.22, 'bath', 5]].forEach(([dx, kind, n], i) => { const st = foldedStack({ kind, count: n, seed: 300 + i, material: terry }); place(st, 0, shelves[1] + 0.005, 0, 0, 0, 0); st.position.set(dx, shelves[1] + 0.004, 0); st.rotation.y = H + rr.range(-0.04, 0.04); lc.add(st); });
  [[-0.3, 'hand', 7], [0.02, 'wash', 6], [0.28, 'hand', 5]].forEach(([dx, kind, n], i) => { const st = foldedStack({ kind, count: n, seed: 320 + i, material: terry }); st.position.set(dx, shelves[0] + 0.004, 0); st.rotation.y = H + rr.range(-0.05, 0.05); lc.add(st); });
  const spray = sprayBottle({ seed: 2 }); place(spray, -0.55, 0.229, -0.5, 0, 0.6, 0); statics.add(spray);
  const roll = bagRoll(); place(roll, 0.35, 0.229, -0.45, 0, 0.2, 0); statics.add(roll);
  const ws = foldedStack({ kind: 'wash', count: 3, seed: 400, material: terry }); place(ws, -0.1, 0.229, -0.3, 0, 0.1, 0); statics.add(ws);
  const basket = laundryBasket({ color: 0x8c9397, seed: 4 }); place(basket, 0.98, 0, 0.42, 0, -0.35, 0); statics.add(basket);
  const bheap = towelHeap({ w: 0.54, d: 0.36, floorY: 0.01, peak: 0.24, edge: 0.15, count: 2, seed: 77, material: terry }); place(bheap, 0.98, 0, 0.42, 0, -0.35, 0); statics.add(bheap);
  const dropped = new TowelSheet({ ...TOWEL.wash, nu: 14, nv: 14, seed: 91 }), dr = dropped.flat(dropped.tmp[0], { x0: -0.55, z0: 0.3, top: 0, rumple: 0.025 });
  dropped.commit(dr); const dm = dropped.snapshot(terry); dm.rotation.y = 0.5; dm.position.set(-0.55 * (1 - Math.cos(0.5)) - 0.3 * Math.sin(0.5) + 0.1, 0, 0); statics.add(dm); // a washcloth dropped on the floor
  for (const [x, z, ry, sd] of [[0.62, 0.62, 0.4, 7]]) { const sc = cardboardScrap({ seed: sd, size: 0.09 }); place(sc, x, 0, z, 0, ry, 0); statics.add(sc); }
  bakeStatic(statics);
  stage.setTime(0);

  const debug = {
    events: { left: plans.left.events, right: plans.right.events },
    tcpAt(name, t) { stage.setTime(t); return tcpAt(arms[name]).toArray(); },
    tris: () => ({ fold: foldSheet.triangles, fresh: newSheet.triangles }),
  };
  return Object.assign(stage, { LOOP, arms, debug, hardware: HARDWARE });
}
