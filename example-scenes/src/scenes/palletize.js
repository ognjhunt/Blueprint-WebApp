/**
 * Scene "palletize": the end of a packaging line. A UR10e with a suction tool on a plain mobile base takes
 * taped cases off the end of a roller conveyor and builds the top layer of a pallet on a low dolly. Two
 * cases per loop. Around it: a case sealer upstream, finished stretch-wrapped pallets, empty pallets, a hand
 * pallet jack, a column with an extinguisher. Everything is a pure function of t (loop LOOP s).
 *
 * Seam: the arm, conveyor, rollers and camera are exactly periodic. The pallet gains two cases per loop, so
 * those two cases (the back-left corner of the top layer, the side away from the camera) go back to the
 * conveyor once per loop, at local time 0 (t = PHASE).
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rbox, mesh, place, bakeStatic } from '../stage/geometry.js';
import { materials } from '../stage/materials.js';
import { wrap, clamp } from '../stage/timeline.js';
import { rng } from '../stage/rng.js';
import { createArm, downPose, solvePoses, gripSchedule, settle, cableRun } from '../rigs/index.js';
import { palletGripper, slipSheet, stretchWrapRoll } from '../props/palletizing.js';
import { rollerConveyor, colorMaterial, shippingCase, CASE, pallet4840, palletDolly, mobileArmBase, conveyorEndStop, photoEye, tapeRoll, clipboard, tapeGun } from '../props/index.js';
import { HDRI } from '../environments/plant-end-of-line.js';
import { tapeLine, tapeMaterial } from '../environments/common.js';

export const LOOP = 11.0;
const CYCLE = LOOP / 2, H = Math.PI / 2;
export const HARDWARE = `Real hardware shown: a Universal Robots UR10e arm. Arm meshes come from the maker’s public ROS 2 description repository (BSD-3-Clause), simplified and with the maker’s marks removed. The mobile base, suction tool, conveyor, cases, pallet, dolly and building are modelled in code; environment light from Poly Haven (${HDRI.replace('_1k.hdr', '')}, CC0). Full list: LICENSES.md.`;

// ---------------------------------------------------------------- layout (world, metres)
const L = {
  conveyor: { x0: -5.2, x1: 0.66, z: -0.82, width: 0.46, top: 0.8 },
  stopFace: 0.62,                                  // the end stop's rubber face
  dolly: { x: 1.06, z: 0.1 },
  layerH: CASE.h,
};
const xStop = L.stopFace - CASE.w / 2 - 0.001;     // centre of the case resting on the stop
const GAPS = [0.47, 7 * 2 * Math.PI * 0.024 - 0.47]; // centre spacing behind case q (alternating); the pair sums to 7 roller turns
const VEL = 0.3, RAMP = 0.25;                      // conveyor speed (m/s), start ramp (s)
const PHASE = -1.45;                               // the loop opens with a case on its way to the pallet; local time 0 (the seam) falls at t = 9.55

/**
 * Like rigs/choreography sequence(), but the joint track is a quintic Hermite with zero acceleration at every
 * key (C2: no step in acceleration where the arm starts or stops). Velocities at keys follow cyclicTrack:
 * zero at stops, a weighted average elsewhere, zero where a joint reverses.
 */
function sequenceC2(Q, start, steps, Lp) {
  let t = start; const K = [{ t, q: Q[steps[steps.length - 1].key], stop: true }], events = { start };
  for (const s of steps) { if (s.markBefore) events[s.markBefore] = t; t += s.dt; K.push({ t, q: Q[s.key], stop: s.stop !== false }); if (s.mark) events[s.mark] = t; }
  if (t - start > Lp + 1e-6) throw new Error('sequence longer than the loop');
  if (Math.abs(t - start - Lp) < 1e-6) K.pop();
  const Ks = K.map((k) => ({ ...k, t: wrap(k.t, Lp) })).sort((a, b) => a.t - b.t), n = Ks.length, dim = 6;
  const at = (i) => { const j = ((i % n) + n) % n; return { k: Ks[j], j, t: Ks[j].t + Math.floor(i / n) * Lp }; };
  const vel = Ks.map((k, i) => {
    if (k.stop) return new Array(dim).fill(0);
    const p = at(i - 1), nx = at(i + 1);
    return k.q.map((qi, d) => { const v0 = (qi - p.k.q[d]) / (k.t - p.t), v1 = (nx.k.q[d] - qi) / (nx.t - k.t); return v0 * v1 <= 0 ? 0 : (v0 * (nx.t - k.t) + v1 * (k.t - p.t)) / (nx.t - p.t); });
  });
  const track = (tt, out = new Array(dim)) => {
    tt = wrap(tt, Lp); let i = -1; for (let j = 0; j < n; j++) if (Ks[j].t <= tt) i = j;
    const a = at(i), b = at(i + 1), h = b.t - a.t, s = (tt - a.t) / h, s3 = s * s * s, s4 = s3 * s, s5 = s4 * s;
    const h0 = 1 - 10 * s3 + 15 * s4 - 6 * s5, h1 = s - 6 * s3 + 8 * s4 - 3 * s5, h3 = 10 * s3 - 15 * s4 + 6 * s5, h4 = -4 * s3 + 7 * s4 - 3 * s5;
    for (let d = 0; d < dim; d++) out[d] = h0 * a.k.q[d] + h1 * h * vel[a.j][d] + h3 * b.k.q[d] + h4 * h * vel[b.j][d];
    return out;
  };
  return { track, events };
}

/** Case sealer upstream: a painted frame over the conveyor, side drive belts and a top taping head. */
function caseSealer(x, C) {
  const g = new THREE.Group(), paint = colorMaterial(0x4d5862, { roughness: 0.5, metalness: 0.2, wear: 0.5, seed: 8 });
  const dark = colorMaterial(0x222426, { roughness: 0.6 }), steel = colorMaterial(0x9aa0a5, { roughness: 0.35, metalness: 0.85 });
  const top = C.top, z = C.z;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.06, 1.45, 0.06, 0.004), paint), sx * 0.33, 0.725, z + sz * 0.38));
  for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.72, 0.06, 0.06, 0.004), paint), 0, 1.45, z + sz * 0.38));
  for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.06, 0.06, 0.82, 0.004), paint), sx * 0.33, 1.45, z));
  g.add(place(mesh(rbox(0.56, 0.16, 0.2, 0.01), paint), 0, 1.15, z)); // taping head carriage
  g.add(place(mesh(rbox(0.5, 0.02, 0.07, 0.004), steel), 0, 1.065, z)); // wipe-down plate
  const roll = tapeRoll({ standing: false }); place(roll, 0.05, 1.23, z, H, 0, 0); g.add(roll);
  for (const sz of [-1, 1]) { // side belt units
    g.add(place(mesh(rbox(0.66, 0.12, 0.05, 0.01), paint), 0, top + 0.12, z + sz * 0.2));
    g.add(place(mesh(rbox(0.6, 0.1, 0.008, 0.003), dark), 0, top + 0.12, z + sz * 0.172));
    g.add(place(mesh(rbox(0.04, 0.3, 0.04, 0.004), paint), 0, top + 0.12, z + sz * 0.26));
  }
  g.add(place(mesh(rbox(0.22, 0.3, 0.16, 0.01), colorMaterial(0x9aa1a6, { roughness: 0.5 })), 0.0, 0.5, z + 0.45)); // control box
  g.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.016, 20).rotateX(H), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35 })), 0.05, 0.56, z + 0.535));
  place(g, x, 0, 0); return g;
}

/** Layer patterns on a 1.016 (x) x 1.219 (z) deck, layer-local (centre of the deck). Labels on the case's +x end, turned out where it can be. */
function pattern(kind) {
  const out = [], s = kind === 'A' ? 1 : -1; // A: cross row on the robot side (-x)
  for (const z of [-0.462, -0.154, 0.154, 0.462]) out.push({ x: s * -0.308, z, yaw: s > 0 ? Math.PI : 0, row: 'cross' });
  for (const x of [0.05, 0.358]) for (const z of [-0.408, 0, 0.408]) out.push({ x: s * x, z, yaw: z < 0 ? H : -H, row: 'block' });
  return out;
}

// ---------------------------------------------------------------- scene
export async function createPalletize({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'plant-end-of-line', loop: LOOP,
    camera: { pos: [0.35, 2.75, 3.7], target: [0.55, 0.82, -0.3], fov: 33, focus: [0.6, 1.0, -0.3], drift: 0.45 },
    shadow: { centre: [0.4, 0.8, -0.3], size: 3.2 },
  });
  const m = materials(), C = L.conveyor;
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // ---- robot: base, arm
  const base = mobileArmBase({}); statics.add(base.group);
  const arm = await createArm({ model: 'ur10e', tool: 'none', assets });
  const grip = palletGripper(); arm.tool0.add(grip.group); // a plate-sized case gripper in place of the rig's small cup bar
  arm.tcp = new THREE.Group(); arm.tcp.position.set(0, 0, grip.tcpZ); arm.tcp.rotation.z = Math.PI; arm.tool0.add(arm.tcp);
  arm.setVacuum = grip.setVacuum;
  const holder = new THREE.Group(); holder.position.copy(base.armMount); holder.rotation.set(-H, 0, 0); holder.add(arm.root);
  arm.root.rotation.z = Math.PI; // cable exit toward -x (the mast side)
  stage.robotRoot.add(holder); stage.robotRoot.updateMatrixWorld(true);
  if (arm.cable) arm.cable.mesh.userData.deforms = true; // the shared cable run rewrites its tube vertices every frame
  // vacuum hose: from the base up the arm beside the dress cable to the gripper's port (re-shaped every frame, like the cable)
  const J = arm.joints, hose = cableRun(arm.root, [[arm.base, [0.05, -0.12, 0.06]], [J[0], [0.05, 0.09, 0.1]], [J[1], [-0.12, 0.05, 0.26]], [J[1], [-0.32, 0.05, 0.26]], [J[1], [-0.52, 0.05, 0.26]],
    [J[2], [-0.05, 0.05, 0.11]], [J[2], [-0.22, 0.05, 0.11]], [J[2], [-0.42, 0.05, 0.11]], [J[3], [0, 0.05, 0.075]], [arm.tool0, [-0.09, 0.0, 0.08]], [arm.tool0, grip.hosePort.toArray()]],
    { radius: 0.011, color: 0x3b3f44, clipsOn: [3, 6] });
  hose.mesh.userData.deforms = true; hose.mesh.material.name = 'vacuumHose';

  // ---- conveyor, end stop, photo-eye, sealer
  const conv = rollerConveyor({ x0: C.x0, x1: C.x1, z: C.z, width: C.width, top: C.top });
  stage.content.add(conv.group);
  const stop = conveyorEndStop({ width: C.width }); place(stop, L.stopFace, C.top, C.z); statics.add(stop);
  const pe = photoEye(); place(pe, xStop - 0.1, C.top + 0.01, C.z + C.width / 2 + 0.012); statics.add(pe);
  statics.add(place(mesh(rbox(0.004, 0.04, 0.04, 0.001), colorMaterial(0x8a1c18, { roughness: 0.2 })), xStop - 0.1, C.top + 0.09, C.z - C.width / 2 - 0.01, 0, H, 0)); // reflector
  statics.add(caseSealer(-2.7, C));
  const clip = clipboard({ seed: 2 }); place(clip, -0.75, C.top - 0.02, C.z + C.width / 2 + 0.015, 0.05, 0, 0.03); statics.add(clip); // stacking sheet on the line
  const gun = tapeGun(); place(gun, -1.3, C.top + 0.03, C.z + C.width / 2 + 0.06, 0, 0.4, 0); // tape gun on the guard's ledge
  statics.add(place(mesh(rbox(0.18, 0.01, 0.12, 0.003), m.steelPaint), -1.3, C.top + 0.025, C.z + C.width / 2 + 0.06)); statics.add(gun);

  // ---- beside the cell: floor tape (cell outline, pallet spot), empty pallets, stretch film. These are part of the
  // scene, not the place, so they stay when the path tracer swaps the building for a photo.
  const yellow = tapeMaterial([214, 176, 52]); yellow.name = 'floorTape';
  const cellX = [-0.7, 1.9], cellZ = [-1.2, 0.98];
  for (const [a, b, c, d] of [[cellX[0], cellZ[0], cellX[1], cellZ[0]], [cellX[1], cellZ[0], cellX[1], cellZ[1]], [cellX[1], cellZ[1], cellX[0], cellZ[1]], [cellX[0], cellZ[1], cellX[0], cellZ[0]]]) stage.content.add(tapeLine(yellow, a, b, c, d, 0.075));
  const ps = { x: [0.42, 1.7], z: [-0.6, 0.8] }, kk = 0.25;
  for (const [x, sx] of [[ps.x[0], 1], [ps.x[1], -1]]) for (const [z, sz] of [[ps.z[0], 1], [ps.z[1], -1]]) { stage.content.add(tapeLine(yellow, x, z, x + sx * kk, z, 0.05)); stage.content.add(tapeLine(yellow, x, z, x, z + sz * kk, 0.05)); }
  const empties = new THREE.Group(); place(empties, 2.75, 0, -1.05, 0, H + 0.06, 0); statics.add(empties);
  for (let i = 0; i < 6; i++) { const p = pallet4840({ seed: 70 + i }); place(p, 0.012 * Math.sin(i * 2.3), i * 0.127, 0.01 * Math.cos(i * 1.7), 0, 0.018 * Math.sin(i * 3.1), 0); empties.add(p); }
  const roll = stretchWrapRoll({ dispenser: true, seed: 2 }); place(roll, 0.1, 6 * 0.127 + 0.06, 0.15, 0, 0.5, H); empties.add(roll); // lying on the empty stack
  const roll2 = stretchWrapRoll({ seed: 3 }); place(roll2, 2.05, 0.25, 0.62, 0, 0.8, 0); statics.add(roll2); // a spare standing on the floor

  // ---- dolly, pallet, lower layers, top layer (part-built)
  const dolly = palletDolly({ seed: 4 }); place(dolly, L.dolly.x, 0, L.dolly.z, 0, H + 0.012, 0); statics.add(dolly);
  const pal = pallet4840({ seed: 12 }); place(pal, L.dolly.x + 0.004, dolly.userData.top, L.dolly.z - 0.006, 0, H + 0.018, 0); statics.add(pal);
  const deckY = dolly.userData.top + pal.userData.top;
  const r = rng(303);
  const layerFrame = (k) => { // a slight, human-looking skew per layer
    const f = new THREE.Group(); place(f, L.dolly.x + [0.004, -0.006, 0.009][k], deckY + k * L.layerH + (k > 0 ? 0.003 : 0), L.dolly.z + [-0.003, 0.005, -0.007][k], 0, [0.01, -0.006, 0.014][k], 0);
    f.updateMatrixWorld(true); return f;
  };
  const SLOTS = { first: { x: 0.05, z: -0.408 }, second: { x: -0.308, z: -0.462 } }; // filled this loop (back, away from the camera)
  const isSlot = (p, k) => k === 2 && Object.values(SLOTS).some((s) => Math.abs(s.x - p.x) < 1e-6 && Math.abs(s.z - p.z) < 1e-6);
  let top = null;
  for (let k = 0; k < 3; k++) {
    const f = layerFrame(k); statics.add(f); if (k === 2) top = f;
    if (k === 1) { const sh = slipSheet({ seed: 5 }); sh.position.y = -0.003; sh.rotation.y = 0.004; f.add(sh); } // tier sheet between the first and second layer
    for (const p of pattern(k === 1 ? 'B' : 'A')) {
      if (isSlot(p, k)) continue;
      const c = shippingCase({ seed: 400 + k * 20 + Math.round((p.x + 1) * 7 + (p.z + 1) * 31) });
      const out = r() < 0.12 ? r.range(0.006, 0.013) : 0; // one in eight stands proud of the face
      place(c, p.x + r.range(-0.004, 0.004) + Math.sign(p.x) * out, 0.001 * r(), p.z + r.range(-0.004, 0.004), 0, p.yaw + r.range(-0.024, 0.024), 0); // a few mm and a degree or so, like a real stack
      f.add(c);
    }
  }
  stage.robotRoot.updateMatrixWorld(true);

  // ---- cases on the line: element q sits C(q) behind the stop at t = 0; q = 0 and 1 are taken this loop
  const NQ = 12, Cq = [0]; for (let q = 1; q < NQ; q++) Cq.push(Cq[q - 1] + GAPS[(q - 1) % 2]);
  const seedOf = (q) => (q % 2 ? 212 : 131);
  const yawOf = () => Math.PI; // label end trailing (upstream); the arm turns it out at the pallet
  const queue = [];
  for (let q = 0; q < NQ; q++) {
    const c = shippingCase({ seed: seedOf(q), dent: q % 2 ? undefined : { sx: 1, sy: 1, sz: 1, R: 0.05, depth: 0.011 } });
    c.userData.dynamic = true; c.matrixAutoUpdate = false; stage.content.add(c); queue.push(c);
  }

  // ---- arm plan: hover over the stop, take the case, put it in the slot, back
  const caseTop = C.top + CASE.h, squash = grip.squash; // lip travel at full vacuum
  const pickYaw = 0; // cup row along the case's long side (world x)
  const caseOnStop = new THREE.Matrix4().compose(new THREE.Vector3(xStop, C.top, C.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOf(0)), new THREE.Vector3(1, 1, 1));
  const sealPose = downPose(new THREE.Vector3(xStop, caseTop - squash, C.z), pickYaw);
  // offset of the case from the tool point while held (tool point 3.9 mm below the case top when squashed)
  const tcpSeal = new THREE.Matrix4().compose(sealPose.p.clone(), sealPose.q, new THREE.Vector3(1, 1, 1));
  const offset = tcpSeal.clone().invert().multiply(caseOnStop), offInv = offset.clone().invert();
  const slotMatrix = (s, drop = 0) => { // world matrix of the case at rest in slot s (+ a small robot placing error)
    const local = new THREE.Matrix4().compose(new THREE.Vector3(s.x + 0.002, drop, s.z - 0.0015), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (s.row === 'cross' ? Math.PI : H) + 0.006), new THREE.Vector3(1, 1, 1));
    return new THREE.Matrix4().multiplyMatrices(top.matrixWorld, local);
  };
  const poseFrom = (M4, dy = 0) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); M4.decompose(p, q, new THREE.Vector3()); return { p: p.add(new THREE.Vector3(0, dy, 0)), q }; };
  SLOTS.first.row = 'block'; SLOTS.second.row = 'cross';
  const poses = { hover: downPose(new THREE.Vector3(xStop, caseTop + 0.1, C.z), pickYaw) };
  const cyc = [SLOTS.first, SLOTS.second];
  cyc.forEach((s, c) => {
    const release = slotMatrix(s, 0.002), tcpPlace = new THREE.Matrix4().multiplyMatrices(release, offInv);
    s.release = release; s.rest = slotMatrix(s, 0);
    Object.assign(poses, {
      ['touch' + c]: downPose(new THREE.Vector3(xStop, caseTop, C.z), pickYaw),
      ['seal' + c]: sealPose,
      ['lift' + c]: downPose(new THREE.Vector3(xStop, caseTop + 0.17, C.z), pickYaw),
      ['above' + c]: poseFrom(tcpPlace, 0.3),
      ['down20' + c]: poseFrom(tcpPlace, 0.2),
      ['down10' + c]: poseFrom(tcpPlace, 0.1),
      ['pre' + c]: poseFrom(tcpPlace, 0.035),
      ['place' + c]: poseFrom(tcpPlace),
      ['release' + c]: poseFrom(tcpPlace, squash),
      ['retreat' + c]: poseFrom(tcpPlace, 0.15),
    });
  });
  const order = ['hover', ...[0, 1].flatMap((c) => ['touch', 'seal', 'lift', 'above', 'down20', 'down10', 'pre', 'place', 'release', 'retreat'].map((k) => k + c))];
  poses.touch1.seedFrom = 'touch0';
  const rest = [-H, -1.1, 1.9, -2.37, -H, 0];
  const Q = solvePoses(arm, poses, order, { rest });
  const steps = [];
  const longer = [0.33, -0.33]; // the far slot (first) gets more of the cycle than the near one
  for (const c of [0, 1]) steps.push(
    { dt: 0.34, key: 'touch' + c, mark: 'touch' + c },
    { dt: 0.18, key: 'seal' + c, markBefore: 'sealStart' + c, mark: 'sealEnd' + c },
    { dt: 0.05, key: 'seal' + c },
    { dt: 0.42, key: 'lift' + c, stop: false, markBefore: 'liftStart' + c },
    { dt: 1.48 + longer[c] / 2, key: 'above' + c },
    { dt: 0.26, key: 'down20' + c, stop: false },
    { dt: 0.20, key: 'down10' + c, stop: false },
    { dt: 0.16, key: 'pre' + c, stop: false },
    { dt: 0.22, key: 'place' + c, mark: 'placed' + c },
    { dt: 0.16, key: 'release' + c, markBefore: 'relStart' + c, mark: 'relEnd' + c },
    { dt: 0.02, key: 'release' + c },
    { dt: 0.45, key: 'retreat' + c, stop: false },
    { dt: 1.54 + longer[c] / 2, key: 'hover', mark: 'home' + c },
  );
  const seq = sequenceC2(Q, PHASE, steps, LOOP), ev = seq.events;
  const loc = (t) => wrap(t - PHASE, LOOP); // local time: 0 at the hover before the first case
  const E = Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v - PHASE]));
  const vacuum = gripSchedule([0, 1].flatMap((c) => [{ t0: ev['sealStart' + c], t1: ev['sealEnd' + c], to: 1 }, { t0: ev['relStart' + c], t1: ev['relEnd' + c], to: 0 }]), LOOP);

  // conveyor advances (local time): after each lift the queue moves up by GAPS[c]
  const adv = [0, 1].map((c) => { const t0 = E['liftStart' + c] + 0.45, d = GAPS[c]; return { t0, d, T: d / VEL + RAMP / 2 }; });
  const prof = (tau, d) => (tau <= 0 ? 0 : Math.min(d, tau < RAMP ? VEL * tau * tau / (2 * RAMP) : VEL * (tau - RAMP / 2)));
  const travel = (tl) => prof(tl - adv[0].t0, adv[0].d) + prof(tl - adv[1].t0, adv[1].d);
  const bump = (tl) => { // the arriving case tips forward a little against the stop
    for (const a of adv) { const s = tl - (a.t0 + a.T); if (s >= 0 && s < 0.6) return 0.012 * Math.exp(-s * 9) * Math.abs(Math.sin(s * 16)); }
    return 0;
  };

  const tmpM = new THREE.Matrix4(), yq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1);
  const pivot = new THREE.Vector3(L.stopFace, C.top, C.z);
  function caseOnLine(c, x, tilt) {
    yq.setFromAxisAngle(up, yawOf());
    c.matrix.compose(new THREE.Vector3(x, C.top, C.z), yq, new THREE.Vector3(1, 1, 1));
    if (tilt) c.matrix.premultiply(tmpM.makeTranslation(-pivot.x, -pivot.y, -pivot.z)).premultiply(new THREE.Matrix4().makeRotationAxis(zAxis, -tilt)).premultiply(tmpM.makeTranslation(pivot.x, pivot.y, pivot.z));
  }
  const relPos = new THREE.Vector3(), relQ = new THREE.Quaternion(), restPos = new THREE.Vector3(), restQ = new THREE.Quaternion();
  const qtmp = [0, 0, 0, 0, 0, 0];
  stage.onTime((t) => {
    arm.setJoints(seq.track(t, qtmp)); arm.setVacuum(vacuum(t));
    stage.robotRoot.updateMatrixWorld(true); hose.update();
    stage.robotRoot.updateMatrixWorld(true);
    const tl = loc(t), T = travel(tl), tip = bump(tl);
    conv.setTravel(T);
    queue.forEach((c, q) => {
      if (q < 2) { // taken this loop
        const s = cyc[q];
        if (tl >= E['relStart' + q]) { // on the pallet: settle from the release pose
          s.release.decompose(relPos, relQ, new THREE.Vector3()); s.rest.decompose(restPos, restQ, new THREE.Vector3());
          const yaw0 = new THREE.Euler().setFromQuaternion(relQ, 'YXZ').y;
          const st = settle({ pos: relPos, yaw: yaw0 }, { pos: restPos, yaw: yaw0 }, tl - E['relStart' + q], { fall: 0.07, rock: 0.006 });
          c.matrix.compose(st.pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(st.tilt, yaw0, st.tilt * 0.5, 'YXZ')), new THREE.Vector3(1, 1, 1));
          c.visible = true; return;
        }
        if (tl >= E['sealEnd' + q]) { c.matrix.multiplyMatrices(arm.tcp.matrixWorld, offset); c.visible = true; return; }
      }
      const x = xStop - Cq[q] + T;
      c.visible = x - CASE.w / 2 > C.x0 + 0.05;
      caseOnLine(c, x, Math.abs(x - xStop) < 1e-6 ? tip : 0);
    });
  });
  bakeStatic(statics);
  stage.setTime(0);

  const debug = {
    events: ev, E, Q, adv, slots: SLOTS, topFrame: top, pattern,
    tcpAt(tt) { stage.setTime(tt); return new THREE.Vector3().setFromMatrixPosition(arm.tcp.matrixWorld).toArray(); },
    jointPoints() { return [...arm.joints, arm.tcp].map((j) => new THREE.Vector3().setFromMatrixPosition(j.matrixWorld).toArray()); },
    queue,
    /** Boxes the arm and a carried case must stay out of: {m: world matrix (box centre), half: [x,y,z], name}. */
    obstacles() {
      const out = [], box = (name, M4, half) => out.push({ name, m: M4.toArray(), half });
      const T = (x, y, z, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, ry), new THREE.Vector3(1, 1, 1));
      box('cabinet', T(0, 0.13 + 0.375, 0), [0.4, 0.375, 0.35]);
      box('mast', T(-0.32, 1.44, -0.27), [0.03, 0.56, 0.03]);
      box('conveyor', T((C.x0 + C.x1) / 2, C.top - 0.15, C.z), [(C.x1 - C.x0) / 2, 0.15, C.width / 2 + 0.01]);
      box('lowerLayers', new THREE.Matrix4().multiplyMatrices(top.matrixWorld, T(0, -0.25, 0)), [0.51, 0.25, 0.61]);
      for (const p of pattern('A')) { // top layer: fixed cases, and the slots that are already filled at this time
        const slot = Object.entries(SLOTS).find(([, s]) => Math.abs(s.x - p.x) < 1e-6 && Math.abs(s.z - p.z) < 1e-6);
        const tl = loc(stage.__t ?? 0);
        if (slot && !(tl >= E['relStart' + (slot[0] === 'first' ? 0 : 1)])) continue;
        const M4 = new THREE.Matrix4().multiplyMatrices(top.matrixWorld, T(p.x, CASE.h / 2, p.z, p.yaw));
        box('top:' + p.x + ',' + p.z, M4, [CASE.w / 2, CASE.h / 2, CASE.d / 2]);
      }
      return out;
    },
    carriedCase(tt) { stage.setTime(tt); stage.__t = tt; const tl = loc(tt); for (const q of [0, 1]) if (tl >= E['sealEnd' + q] && tl < E['relStart' + q]) return { q, m: queue[q].matrix.toArray() }; return null; },
  };
  return Object.assign(stage, { LOOP, arm, arms: { main: arm }, debug, hardware: HARDWARE });
}
