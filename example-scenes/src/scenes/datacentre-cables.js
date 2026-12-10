/**
 * Scene "datacentre-cables": a wheeled humanoid parked in a cold aisle moves a yellow fibre patch cord from one
 * port to another on a top-of-rack switch, then back. The left hand steadies the cord bundle on the lacing bar;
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
export const HARDWARE = 'Modelled in code: a generic wheeled humanoid (no real product), 19-inch network racks, SFP switches, LC uniboot fibre plugs and yellow patch cords, raised-floor tiles, cable trays. Environment light from Poly Haven (Unfinished Office, CC0). Full list: LICENSES.md.';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const S1 = 27, BAR = 26;                         // work switch and the lacing bar under it
const COL_A = 8, COL_B = 18;                      // top row
const BASE = { x: -0.04, z: 0.46, lift: 1.0 };   // robot parked facing the rack
const PSI = 0.5, BETA = 0.9;                     // right-hand approach yaw from the right, pinch-axis tilt

/** Occupancy of the work switch: free ports around A and B and below them, so the fingers have room. */
function s1Occ(row, c) {
  if (row === 1) {
    if (c === COL_A || c === COL_B) return 'cord';
    if ([6].includes(c)) return 'module';
    if ([7, 9, 10, 17, 20].includes(c)) return 'empty';
    if (c === 19) return 'cover';
    return c === 14 ? 'module' : 'cord';
  }
  if ([2].includes(c)) return 'module';
  if (c >= 6 && c <= 10) return c === 8 ? 'cover' : 'empty';
  if (c >= 16 && c <= 20) return c === 18 ? 'cover' : 'empty';
  return 'cord';
}

const WORK_SPEC = [
  { u: 41, kind: 'patch', route: 40, fill: 0.8 }, { u: 40, kind: 'manager' },
  { u: 38, kind: 'blank', n: 2 },
  { u: 37, kind: 'patch', route: 36, fill: 0.6 }, { u: 36, kind: 'manager' },
  { u: 34, kind: 'server', n: 2 }, { u: 33, kind: 'blank' }, { u: 32, kind: 'blank' },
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
    camera: { pos: [1.9, 1.46, 1.02], target: [-0.08, 1.2, 0.12], fov: 44, focus: [-0.02, 1.22, 0.05], drift: 0.35 },
    shadow: { centre: [-0.1, 0.9, 0.3], size: 2.0 },
  });
  const m = dcMaterials();
  const statics = new THREE.Group(); statics.name = 'work-rack'; stage.content.add(statics);

  // ---- the work rack's equipment and cords (rack frame comes with the place)
  const A = V(colX(COL_A), uY(S1) + SWITCH_ROW_Y[1], 0), B = V(colX(COL_B), uY(S1) + SWITCH_ROW_Y[1], 0);
  const plugs = new PlugSet('low'), leds = new LedBank({ seed: 9 }); // seen from about 2 m: the moved plug alone is high detail
  const isMoved = (u, p) => u === S1 && p.row === 1 && (p.col === COL_A || p.col === COL_B);
  const fill = networkRack({
    spec: WORK_SPEC.map((s) => (s.u === S1 ? { ...s, leds: { skip: (k) => k && k.row === 1 && (k.col === COL_A || k.col === COL_B) } } : s)),
    seed: 7, detail: 'high', plugs, leds,
    excludeCord: (u, p) => (isMoved(u, p) ? 'all' : false),
    cordOpts: { [BAR]: { loops: 0, extra: { '-1': 1 } }, 24: { noLoop: [-0.16, 0.12] } },
  });
  statics.add(fill.group);
  const face = fill.ports[S1].find((p) => p.row === 1 && p.col === COL_A).face;
  A.z = face; B.z = face;
  // the moved cord's fixed part: enters the left bundle at the anchor, runs along it to the side channel and up
  const bar = fill.bars[BAR];
  const nLeft = fill.ports[S1].filter((p) => p.state === 'cord' && p.x < 0 && !isMoved(S1, p)).length + 1;
  const bun = bundleOn(bar, nLeft);
  const anchor = V(-0.088, bun.yb + bun.Rb * 0.45, bun.zb + bun.Rb * 0.6), anchorDir = V(0.45, 0.1, 0.88).normalize();
  {
    const tail = [anchor.clone().addScaledVector(anchorDir, 0.004), anchor.clone(), V(anchor.x - 0.018, bun.yb + bun.Rb * 0.3, bun.zb + bun.Rb * 0.35)];
    for (let x = anchor.x - 0.05; x > -0.218; x -= 0.04) tail.push(V(x, bun.yb + bun.Rb * 0.35 * Math.sin(x * 40), bun.zb + bun.Rb * 0.4 * Math.cos(x * 40)));
    tail.push(V(-0.24, bun.yb + 0.004, bun.zb * 0.55), V(-DC.chanX + 0.006, bun.yb + 0.045, 0.006));
    for (let y = bun.yb + 0.12; y < DC.H + 0.02; y += 0.1) tail.push(V(-DC.chanX + 0.006 + 0.003 * Math.sin(y * 9), y, 0.006));
    statics.add(mesh(tubeGeometry(resample(tail, 0.01), DC.CORD_R, 8, { up: V(0, 1, 0) }), m.fibre));
    // a strap right where it joins, and one either side of the left hand
    statics.add(mesh(mergeAll([-0.096, -0.19].map((x, i) => hookLoopTie(V(x, bun.yb, bun.zb), V(1, 0, 0), bun.Rb + 0.0009, { seed: 61 + i }))), m.velcro));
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
  const portLight = (P) => {
    const p = fill.ports[S1].find((q) => q.row === 1 && Math.abs(q.x - P.x) < 1e-6);
    const lit = new THREE.Mesh(new THREE.BoxGeometry(0.0017, 0.0011, 0.0005), m.ledGreen); lit.position.copy(p.led).add(V(0, 0, 0.0004));
    lit.userData.fixture = true; lit.userData.dynamic = true; lit.name = 'link-light';
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.0013, 0.0004), m.lens); lens.position.copy(p.led).add(V(0, 0, 0.0001));
    stage.content.add(lit, lens); return lit;
  };
  const light = { A: portLight(A), B: portLight(B) };

  // ---- moved plug and cord
  const plug = makePlug(); stage.content.add(plug);
  const plan = createPlan({
    A, B, grip: DC.PLUG_GRIP.clone(), anchor, anchorDir, cordFree: 0.3, cordStart: DC.CORD_START, face,
    keepOut: (x, y, fromEnd) => {
      if (fromEnd < 0.03) return -1; // the last few cm go into the bundle
      const sm = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
      const front = face + 0.006;
      const below = 1 - sm(bun.yb + bun.Rb, bun.yb + bun.Rb + 0.012, y); // bar, bundle and the cords under them
      const curtainX = Math.max(sm(colX(10) + 0.004, colX(11) - 0.004, x) * (1 - sm(colX(16) + 0.006, colX(17), x)), (1 - sm(colX(5) + 0.004, colX(6), x)));
      const inCurtain = curtainX * (1 - sm(A.y - 0.004, A.y + 0.006, y));
      const zBar = bun.zb + bun.Rb + DC.CORD_R + 0.002;
      return front + Math.max(below, inCurtain) * (zBar - front);
    },
  });
  const tube = new DeformingTube(plan.NPTS, DC.CORD_R, 10, m.fibre); stage.content.add(tube.mesh);

  // ---- robot
  const bot = createHumanoid({ base: 'wheels' });
  stage.robotRoot.add(bot.root);
  bot.setLift(BASE.lift); bot.setBasePose(BASE.x, BASE.z, Math.PI);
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
  const LEFT = V(-0.142, bun.yb + 0.004, bun.zb + bun.Rb + 0.026);

  const stats = { maxMissR: 0, maxMissL: 0 };
  const tmpQ = new THREE.Quaternion(), mid = V(0, 0, 0), target = V(0, 0, 0);
  function poseRobot(t) {
    const w = (2 * Math.PI * t) / LOOP;
    bot.setLift(BASE.lift); bot.setBasePose(BASE.x, BASE.z, Math.PI);
    const R = plan.right(t);
    bot.setTorso(0.05 * Math.sin(w) + 0.25 * (R.pos.x - 0.02), 0.04 + 0.004 * Math.sin(3 * w));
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
