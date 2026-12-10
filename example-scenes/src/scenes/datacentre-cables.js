/**
 * Scene "datacentre-cables": a wheeled humanoid parked in a cold aisle moves an aqua multimode fibre patch cord from a
 * port on one switch to a port on another about 36 cm away, then back. The left hand steadies the cord bundle on the lacing bar;
 * the right hand pinches the LC uniboot plug (thumb on the push latch, index under the body), presses the latch,
 * pulls straight out, carries it with the cord trailing, pushes it home, lets go and gives the boot a light tug.
 * The moved cord is a tube rebuilt each frame from a pure function of t; everything else is static or moved by
 * transform. Loop LOOP s, exactly periodic.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { bakeStatic, mesh } from '../stage/geometry.js';
import { createHumanoid } from '../humanoid/index.js';
import { DC, uY, colX, SWITCH_ROW_Y, dcMaterials, networkRack, bundleOn, PlugSet, LedBank, makePlug } from '../props/index.js';
import { DeformingTube, tubeGeometry, resample, mergeAll, hookLoopTie } from '../props/cords.js';
import { createPlan, LOOP } from './datacentre-cables-plan.js';

export { LOOP };
export const HARDWARE = 'Modelled in code: a generic wheeled humanoid (no real product), 19-inch network racks, SFP switches, LC uniboot fibre plugs, yellow single-mode and one aqua multimode patch cord, raised-floor tiles, cable trays. Environment light from Poly Haven (Unfinished Office, CC0). Full list: LICENSES.md.';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const S1 = 27, BAR = 26, S2 = 33;                // work switches (A in S1, B in S2) and the lacing bar under S1
const COL_A = 4, ROW_A = 1, COL_B = 21, ROW_B = 0; // A: S1 top row, left; B: S2 bottom row, right (about 36 cm apart)
const BASE = { x: -0.18, z: 0.42, lift: 1.0, yaw: Math.PI - 0.25 }; // parked left of the work, turned a little toward it
const PSI = 0.6, BETA = 1.1;                     // right-hand approach yaw from the right, pinch-axis tilt
const MOVED_R = DC.CORD_R * 1.8;                 // the moved aqua cord, a jacketed patch cord, drawn thicker than the fibres around it so it reads

/** Occupancy of the two work switches: free ports around A and B, so the fingers have room. */
function s1Occ(row, c) {
  if (row === 1) {
    if (c === COL_A) return 'cord';
    if ([2, 3, 5, 6].includes(c)) return c === 2 ? 'module' : 'empty';
    if (c === 13) return 'cover';
    return c === 9 || c === 17 ? 'module' : 'cord';
  }
  if (c >= 2 && c <= 6) return c === 4 ? 'cover' : 'empty';
  return c === 15 ? 'module' : 'cord';
}
function s2Occ(row, c) {
  if (row === ROW_B) {
    if (c === COL_B) return 'cord';
    if (c >= 19 && c <= 23) return c === 23 ? 'module' : 'empty';
    return [3, 8, 14].includes(c) ? 'module' : c === 11 ? 'empty' : 'cord';
  }
  if (c >= 19 && c <= 23) return c === 21 ? 'cover' : 'empty';
  return [1, 6, 12].includes(c) ? 'empty' : 'cord';
}

const WORK_SPEC = [
  { u: 41, kind: 'patch', route: 40, fill: 0.8 }, { u: 40, kind: 'manager' },
  { u: 38, kind: 'blank', n: 2 },
  { u: 37, kind: 'patch', route: 36, fill: 0.6 }, { u: 36, kind: 'manager' },
  { u: 34, kind: 'server', n: 2 }, { u: S2, kind: 'switch', route: 32, occ: s2Occ }, { u: 32, kind: 'lacing' },
  { u: 31, kind: 'switch', route: 30, fill: 0.75 }, { u: 30, kind: 'lacing' }, { u: 29, kind: 'switch', route: 30, fill: 0.55 },
  { u: 28, kind: 'blank' },
  { u: S1, kind: 'switch', route: BAR, occ: s1Occ }, { u: BAR, kind: 'lacing' },
  { u: 25, kind: 'switch', route: 24, fill: 0.6 }, { u: 24, kind: 'lacing' },
  { u: 23, kind: 'blank' }, /* u22: a missing blanking panel */ { u: 20, kind: 'blank', n: 2 },
  { u: 18, kind: 'server', n: 2 }, { u: 16, kind: 'server', n: 2 }, { u: 14, kind: 'server', n: 2 },
  { u: 12, kind: 'blank', n: 2 }, { u: 11, kind: 'manager' }, { u: 10, kind: 'patch', route: 11, fill: 0.5 },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((u) => ({ u, kind: 'blank' })),
];

export async function createDatacentreCables({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'data-hall', loop: LOOP,
    camera: { pos: [1.35, 1.55, 1.0], target: [-0.24, 1.31, 0.45], fov: 40, focus: [0.0, 1.36, 0.0], drift: 0.3 },
    shadow: { centre: [-0.1, 0.9, 0.3], size: 2.0 },
  });
  const m = dcMaterials();
  const statics = new THREE.Group(); statics.name = 'work-rack'; stage.content.add(statics);

  // ---- the work rack's equipment and cords (rack frame comes with the place)
  const A = V(colX(COL_A), uY(S1) + SWITCH_ROW_Y[ROW_A], 0), B = V(colX(COL_B), uY(S2) + SWITCH_ROW_Y[ROW_B], 0);
  const plugs = new PlugSet('low'), leds = new LedBank({ seed: 9 }); // seen from about 2 m: the moved plug alone is high detail
  const isA = (u, k) => u === S1 && k && k.row === ROW_A && k.col === COL_A, isB = (u, k) => u === S2 && k && k.row === ROW_B && k.col === COL_B;
  const isMoved = (u, p) => isA(u, p) || isB(u, p);
  const fill = networkRack({
    spec: WORK_SPEC.map((s) => (s.u === S1 || s.u === S2 ? { ...s, leds: { skip: (k) => isMoved(s.u, k) } } : s)),
    seed: 7, detail: 'high', plugs, leds,
    excludeCord: (u, p) => (isMoved(u, p) ? 'all' : false),
    cordOpts: { [BAR]: { loops: 0, extra: { 1: 1 } }, 24: { noLoop: [-0.16, 0.12] } },
  });
  statics.add(fill.group);
  const face = fill.ports[S1].find((p) => isA(S1, p)).face;
  A.z = face; B.z = face;
  // the moved cord's fixed part: enters the right bundle at the anchor (clear of the hand working at A), runs along
  // it to the right side channel and up the channel's outer side
  const bar = fill.bars[BAR];
  const nRight = fill.ports[S1].filter((p) => p.state === 'cord' && p.x >= 0 && !isMoved(S1, p)).length + 1;
  const bun = bundleOn(bar, nRight);
  const anchor = V(0.022, bun.yb + bun.Rb * 0.45, bun.zb + bun.Rb * 0.6), anchorDir = V(-0.45, 0.1, 0.88).normalize();
  {
    const tail = [anchor.clone().addScaledVector(anchorDir, 0.004), anchor.clone(), V(anchor.x + 0.018, bun.yb + bun.Rb * 0.3, bun.zb + bun.Rb * 0.35)];
    for (let x = anchor.x + 0.05; x < 0.218; x += 0.04) tail.push(V(x, bun.yb + bun.Rb * 0.35 * Math.sin(x * 40), bun.zb + bun.Rb * 0.4 * Math.cos(x * 40)));
    tail.push(V(0.24, bun.yb + 0.004, bun.zb * 0.55), V(DC.chanX + 0.008, bun.yb + 0.045, 0.006));
    for (let y = bun.yb + 0.12; y < DC.H + 0.02; y += 0.1) tail.push(V(DC.chanX + 0.008 + 0.002 * Math.sin(y * 9), y, 0.006));
    statics.add(mesh(tubeGeometry(resample(tail, 0.01), MOVED_R, 10, { up: V(0, 1, 0) }), m.fibreAqua));
    // a strap right where it joins, and one further along
    statics.add(mesh(mergeAll([0.03, 0.13].map((x, i) => hookLoopTie(V(x, bun.yb, bun.zb), V(1, 0, 0), bun.Rb + 0.0009, { seed: 61 + i }))), m.velcro));
  }
  // one cord hanging loose down the right side channel, capped plug at its end
  {
    const pts = [V(DC.chanX - 0.004, 1.62, 0.004), V(DC.chanX - 0.006, 1.57, 0.02), V(DC.chanX - 0.012, 1.42, 0.035), V(DC.chanX - 0.02, 1.25, 0.04), V(DC.chanX - 0.026, 1.06, 0.045), V(DC.chanX - 0.024, 0.985, 0.047)];
    statics.add(mesh(tubeGeometry(resample(pts, 0.01), DC.CORD_R, 8), m.fibre));
    const pg = new THREE.Matrix4().compose(V(DC.chanX - 0.024, 0.985 - 0.047, 0.047), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), V(1, 1, 1));
    plugs.add(pg);
    statics.add(mesh(new THREE.BoxGeometry(0.0135, 0.008, 0.012).translate(DC.chanX - 0.024, 0.985 - 0.06, 0.047), m.dustCap));
  }
  bakeStatic(statics);
  stage.content.add(plugs.build()); stage.content.add(leds.build());

  // link lights of A and B: lit meshes shown/hidden by the plan
  const portLight = (u, isP) => {
    const p = fill.ports[u].find((q) => isP(u, q));
    const lit = new THREE.Mesh(new THREE.BoxGeometry(0.0017, 0.0011, 0.0005), m.ledGreen); lit.position.copy(p.led).add(V(0, 0, 0.0004));
    lit.userData.fixture = true; lit.userData.dynamic = true; lit.name = 'link-light';
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.0013, 0.0004), m.lens); lens.position.copy(p.led).add(V(0, 0, 0.0001));
    stage.content.add(lit, lens); return lit;
  };
  const light = { A: portLight(S1, isA), B: portLight(S2, isB) };

  // ---- moved plug and cord
  const plug = makePlug({ body: m.lcBodyAqua, cordR: MOVED_R }); stage.content.add(plug);
  const plan = createPlan({
    A, B, grip: DC.PLUG_GRIP.clone(), anchor, anchorDir, cordFree: 0.46, cordStart: DC.CORD_START, face,
    keepOut: (x, y, fromEnd) => { // hang clear in front of every boot and bundle; the last cm or so goes into the bundle
      const sm = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
      if (fromEnd < 0.025) return -1;
      return anchor.z - 0.004 + (face + 0.095 - anchor.z + 0.004) * sm(0.025, 0.09, fromEnd);
    },
  });
  const tube = new DeformingTube(plan.NPTS, MOVED_R, 12, m.fibreAqua); stage.content.add(tube.mesh);

  // ---- robot
  const bot = createHumanoid({ base: 'wheels' });
  stage.robotRoot.add(bot.root);
  bot.setLift(BASE.lift); bot.setBasePose(BASE.x, BASE.z, BASE.yaw);
  // pinch geometry of the right hand (hand frame) at the two closed amounts used
  const hand = bot.joints.hand_R, gripL = bot.joints.grip_R.position.clone();
  const pinchAt = (amt) => {
    bot.setGrip('R', amt, 'pinch'); bot.root.updateMatrixWorld(true);
    const inv = hand.matrixWorld.clone().invert();
    const ti = bot.joints.index_R_3.localToWorld(V(0, -0.016, 0)).applyMatrix4(inv), tt = bot.joints.thumb_R_3.localToWorld(V(0, -0.018, 0)).applyMatrix4(inv);
    return { mid: ti.clone().add(tt).multiplyScalar(0.5), axis: tt.clone().sub(ti).normalize() };
  };
  const pinPlug = pinchAt(0.94), pinBoot = pinchAt(1.0);
  const handQ = (() => { // pinch axis up (tilted BETA back toward the robot), fingers toward the rack from the right
    const a = pinPlug.axis, f = V(0, -1, 0).addScaledVector(a, a.y).normalize(), c = new THREE.Vector3().crossVectors(f, a);
    const Ml = new THREE.Matrix4().makeBasis(f, a, c);
    const d = V(-Math.sin(PSI), 0, -Math.cos(PSI)), up = V(0, 1, 0), cw = new THREE.Vector3().crossVectors(d, up);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, up, cw).multiply(Ml.invert()));
    return new THREE.Quaternion().setFromAxisAngle(cw.normalize(), BETA).multiply(q);
  })();
  // left hand: palm toward the rack, fingers down and tipped in, resting on the front of the bundle
  const leftQ = (() => {
    const fingers = V(0, -1, -0.62).normalize(), palm = V(0, -0.35, -1).normalize(); palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
    // hand frame: -y fingers, -x palm (left hand), z = x cross y
    const xA = palm.clone().negate(), yA = fingers.clone().negate(), zA = new THREE.Vector3().crossVectors(xA, yA);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, yA, zA));
  })();
  const LEFT = V(-0.19, bun.yb + 0.004, bun.zb + bun.Rb + 0.026);

  const stats = { maxMissR: 0, maxMissL: 0 };
  const tmpQ = new THREE.Quaternion(), mid = V(0, 0, 0), target = V(0, 0, 0);
  function poseRobot(t) {
    const w = (2 * Math.PI * t) / LOOP;
    bot.setLift(BASE.lift); bot.setBasePose(BASE.x, BASE.z, BASE.yaw);
    const R = plan.right(t);
    bot.setTorso(0.02 * Math.sin(w) + 0.3 * (R.pos.x - 0.02), 0.04 - 0.12 * (R.pos.y - 1.3) + 0.004 * Math.sin(3 * w)); // the upper body follows the hand
    bot.joints.chest.rotation.x = 0.004 * Math.sin(3 * w); bot.joints.chest.rotation.z = 0.0015 * Math.sin(2 * w + 1.3);
    bot.root.updateMatrixWorld(true);
    // right hand: place the pinch midpoint on the target with the fixed hand orientation, two correction passes
    mid.copy(pinPlug.mid).lerp(pinBoot.mid, R.which);
    target.copy(R.pos).add(gripL.clone().sub(mid).applyQuaternion(handQ));
    let res; for (let k = 0; k < 3; k++) { res = bot.reachTo('R', target, handQ); const got = mid.clone().applyMatrix4(hand.matrixWorld); target.add(R.pos.clone().sub(got)); }
    bot.setGrip('R', Math.min(1, R.amount), 'pinch');
    const missR = mid.clone().applyMatrix4(hand.matrixWorld).distanceTo(R.pos);
    // left hand
    const off = plan.leftOff(t), lp = LEFT.clone().add(V(0.004 * off, 0.01 * off, 0.018 * off));
    const resL = bot.reachTo('L', lp, leftQ);
    bot.setGrip('L', 0.32 - 0.18 * off, 'wrap');
    bot.lookAt(plan.look(t));
    bot.root.updateMatrixWorld(true);
    return { R, missR, missL: resL.error };
  }

  const linkSeed = (t) => Math.floor((((t % LOOP) + LOOP) % LOOP) * 7) % 5 !== 0; // activity flicker once link is up
  stage.onTime((t) => {
    const s = poseRobot(t);
    stats.maxMissR = Math.max(stats.maxMissR, s.missR); stats.maxMissL = Math.max(stats.maxMissL, s.missL);
    const pp = plan.plug(t); plug.position.copy(pp.pos); plug.quaternion.identity(); plug.userData.setPress(s.R.press);
    tube.update(plan.cord(t), V(1, 0, 0));
    leds.update(t);
    for (const [k, P] of [['A', A], ['B', B]]) light[k].visible = plan.linkUp(P, t) && linkSeed(t + (k === 'A' ? 0.3 : 0));
  });
  stage.setTime(0);

  const debug = {
    plan, stats, bot, A, B, anchor,
    measure(fps = 60) { // reach misses, peak hand speed near the rack, seam
      const out = { maxMissR: 0, maxMissL: 0, peakSpeedR: 0, peakSpeedL: 0, peakAt: 0, minFingerZ: 1 };
      let prevR = null, prevL = null;
      const tipNames = ['index_R_3', 'thumb_R_3', 'middle_R_3', 'ring_R_3', 'little_R_3', 'index_L_3', 'middle_L_3', 'ring_L_3', 'little_L_3', 'thumb_L_3'];
      for (let i = 0; i <= LOOP * fps; i++) {
        const t = i / fps; const s = poseRobot(t);
        out.maxMissR = Math.max(out.maxMissR, s.missR); out.maxMissL = Math.max(out.maxMissL, s.missL);
        const pR = bot.joints.grip_R.getWorldPosition(V(0, 0, 0)), pL = bot.joints.grip_L.getWorldPosition(V(0, 0, 0));
        if (prevR) { const v = pR.distanceTo(prevR) * fps; if (v > out.peakSpeedR) { out.peakSpeedR = v; out.peakAt = t; } out.peakSpeedL = Math.max(out.peakSpeedL, pL.distanceTo(prevL) * fps); }
        prevR = pR; prevL = pL;
        for (const n of tipNames) { const z = bot.joints[n].localToWorld(V(0, -0.02, 0)).z; out.minFingerZ = Math.min(out.minFingerZ, z); }
      }
      return out;
    },
  };
  return Object.assign(stage, { LOOP, debug, hardware: HARDWARE });
}
