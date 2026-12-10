/**
 * Scene "cafe-cups": a wheeled humanoid behind a small café counter fills one cup per loop from a tap tower.
 * The right hand takes the top cup from an in-counter self-levelling cup dispenser, holds it under the tap
 * while the left hand pulls the tap handle; a thin stream runs and the level rises; the handle closes, the
 * stream thins and stops; the cup goes to the hand-off spot behind the lid rack; both arms return.
 * Everything is a pure function of t (loop LOOP s).
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { place } from '../stage/geometry.js';
import { wrap, clamp, minJerk, cyclicTrack, cyclicMoves } from '../stage/timeline.js';
import { createHumanoid } from '../humanoid/index.js';
import { bakeStatic } from '../stage/geometry.js';
import {
  CUP, cupInnerRadius, cupOuterRadius, paperCup, drinkSurface, drinkStream, cupDispenser, tapTower, dripTray, lidRack,
  barTowel, ringStain, spill, sleeveStack, cafeMaterials, milkPitcher,
} from '../props/cafe.js';
import { CAFE } from '../environments/cafe-counter.js';
import { fitWrap, applyWrap } from './cafe-cups-hands.js';

export const LOOP = 11.0;
export const HARDWARE = 'Robot shown: a generic wheeled humanoid modelled in code for this page (two arms with five-finger hands on a lift column and an omnidirectional base); it is not a specific product. Environment light from Poly Haven (Comfy Café, CC0); floor and worktop textures from Poly Haven (CC0). The counter, tap tower, cups, lids and everything else in the café are modelled in code. Full list: LICENSES.md.';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TOP = CAFE.top;

// ---------------------------------------------------------------- layout (world, metres)
const L = {
  robot: { x: CAFE.robot.x, z: CAFE.robot.z, lift: 0.85 },
  tower: { x: 0.09, z: -0.03 },          // tap 0 at x = 0.03 is the one used
  tray: { x: 0.09, z: -0.172 },
  disp: { x: -0.38, z: -0.235 },           // in-counter cup dispenser (centre)
  pick: { x: -0.25, z: -0.1 },          // hand-off spot (cup base centre), behind the lid rack from the camera
  rack: { x: -0.62, z: 0.1, yaw: 0.25 },
  fillBase: 0.968,                       // cup base height while it is filled
};
// cup axis = grip point + dx toward the palm; grip height on the cup. Palm half-thickness 17.5 mm, grip point 30 mm in.
const GRIP = { h: CUP.h - 0.038 };
GRIP.rOut = cupOuterRadius(GRIP.h); GRIP.dx = 0.0175 + GRIP.rOut + 0.001 - 0.03;
const HANDLE_R = 0.0128;
const HANDYAW = { stack: 0.0, tap: 0.45, pick: -0.05 };
const HANDLE = { up: 0.1, pull: 0.6 };    // grasp point above the lever pivot; pulled angle (rad)

// hand frame: fingers forward (+z), thumb up, palm toward the midline
const Q_FWD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
// left hand at rest: palm down just above the worktop, thumb toward the midline

export async function createCafeCups({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'cafe-counter', loop: LOOP,
    camera: { pos: [2.35, 1.46, 0.5], target: [-0.24, 1.1, -0.36], fov: 26, focus: [0.03, 1.05, -0.17], drift: 0.5 },
    shadow: { centre: [0, 1.0, -0.4], size: 1.8 },
  });
  const m = cafeMaterials();
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // ---- work area on the front counter
  const tower = tapTower({ xs: [-0.06, 0.06], height: 0.36 }); place(tower.group, L.tower.x, TOP, L.tower.z); statics.add(tower.group);
  const tap = tower.taps[0];
  const towerOrigin = V(L.tower.x, TOP, L.tower.z);
  const outlet = tap.outlet.clone().add(towerOrigin), pivotW = tap.pivotPos.clone().add(towerOrigin);
  // the handle pivots are dynamic (moved by setTime)
  for (const t of tower.taps) t.pivot.userData.dynamic = true;
  const tray = dripTray({ w: 0.34, d: 0.16, seed: 2 }); place(tray.group, L.tray.x, TOP, L.tray.z); statics.add(tray.group);
  const disp = cupDispenser({ cups: 7, wrap: 'kraft' }); place(disp.group, L.disp.x, TOP, L.disp.z); statics.add(disp.group);
  const throat = new THREE.Mesh(new THREE.RingGeometry(0.03, disp.radius - 0.018, 40).rotateX(-Math.PI / 2), m.black); throat.position.set(L.disp.x, TOP + 0.0008, L.disp.z); statics.add(throat);
  disp.stack.position.set(L.disp.x, TOP, L.disp.z); stage.content.add(disp.stack);
  const rack = lidRack({ seed: 3 }); place(rack, L.rack.x, TOP, L.rack.z, 0, L.rack.yaw, 0); statics.add(rack);
  const towel = barTowel({ seed: 2 }); place(towel, 0.55, TOP, 0.02, 0, 0.4, 0); statics.add(towel);
  const sleeves = sleeveStack({ n: 14 }); place(sleeves, 0.08, TOP, 0.17, 0, -0.15, 0); statics.add(sleeves);
  const jug = milkPitcher(); place(jug, 0.36, TOP, 0.05, 0, 2.2, 0); statics.add(jug);
  for (const [x, z, r, b] of [[-0.12, -0.05, 0.03, 0.8], [-0.02, 0.06, 0.047, 0.6], [0.32, -0.08, 0.029, 0.9], [-0.6, -0.02, 0.046, 0.7]]) { const s = ringStain({ r, broken: b }); s.position.set(x, TOP + s.position.y, z); statics.add(s); }
  for (const [x, z, r, sd] of [[-0.06, -0.2, 0.009, 1], [-0.1, -0.23, 0.006, 2], [0.27, -0.27, 0.012, 3], [-0.21, -0.06, 0.005, 4]]) { const s = spill({ r, seed: sd }); s.position.set(x, TOP + s.position.y, z); statics.add(s); }
  bakeStatic(statics);

  // ---- robot
  const bot = createHumanoid({ base: 'wheels' });
  stage.robotRoot.add(bot.root);
  bot.setBasePose(L.robot.x, L.robot.z, 0);
  bot.setLift(L.robot.lift);

  // ---- moving cup, drink surface, stream
  const cup = new THREE.Group(); cup.add(paperCup({ wrap: 'kraft', seed: 7 })); stage.content.add(cup);
  const surf = drinkSurface(); cup.add(surf);
  const stream = drinkStream(); stage.content.add(stream);

  // ---------------------------------------------------------------- motion plan
  const topRim = TOP + disp.topRimY, stackBase = topRim - CUP.h;
  // right-hand keys are given as the cup's base centre (also when the hand is empty: where a held cup would be)
  const stackB = V(L.disp.x, stackBase, L.disp.z), tapB = V(outlet.x, L.fillBase, outlet.z), pickB = V(L.pick.x, TOP + 0.0005, L.pick.z);
  const P = {
    startR: V(-0.38, 0.97, -0.27),
    pre: stackB.clone().add(V(-0.06, 0.012, -0.01)),
    grasp: stackB,
    lifted: stackB.clone().add(V(0, 0.125, 0)),
    mid: V(-0.13, L.fillBase + 0.035, tapB.z - 0.004),
    tapNear: tapB.clone().add(V(0, 0.018, 0)),
    tap: tapB,
    tapSide: tapB.clone().add(V(-0.11, 0.035, 0)),
    pickAbove: pickB.clone().add(V(0, 0.03, 0)),
    pick: pickB,
    retreat: pickB.clone().add(V(-0.015, 0.06, -0.085)),
  };
  const E = { take: 2.1, liftEnd: 2.65, fill0: 4.3, fill1: 7.85, release: 9.8, open1: 10.1, vanish: 1.0 };
  const kR = [
    { t: 0.0, q: P.startR, stop: true }, { t: 0.45, q: P.startR, stop: true }, { t: 1.35, q: P.pre, stop: true },
    { t: 1.75, q: P.grasp, stop: true }, { t: 2.15, q: P.grasp, stop: true }, { t: 2.65, q: P.lifted, stop: true },
    { t: 3.35, q: P.mid }, { t: 4.0, q: P.tapNear, stop: true }, { t: E.fill0, q: P.tap, stop: true }, { t: E.fill1, q: P.tap, stop: true },
    { t: 8.45, q: P.tapSide }, { t: 9.4, q: P.pickAbove, stop: true }, { t: E.release, q: P.pick, stop: true },
    { t: E.open1, q: P.pick, stop: true }, { t: 10.45, q: P.retreat, stop: true },
  ];
  const trackR = cyclicTrack(kR.map((k) => ({ ...k, q: k.q.toArray() })), LOOP);
  // yaw of the right hand about the cup's axis (fingers turn toward the midline at the tap); the cup is round,
  // so it turns with the hand
  const handYawR = cyclicMoves([{ t0: 2.65, t1: 4.0, to: HANDYAW.tap }, { t0: E.fill1, t1: 9.45, to: HANDYAW.pick }, { t0: 10.45, t1: 11.0, to: HANDYAW.stack }], LOOP);
  const palmToAxis = (a) => V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(GRIP.dx);
  // handle angle and left hand
  const T = { pull0: 5.15, pull1: 5.7, back0: 7.3, back1: 7.8 };
  const theta = (t) => { t = wrap(t, LOOP); if (t < T.pull0 || t > T.back1) return 0; if (t < T.pull1) return HANDLE.pull * minJerk((t - T.pull0) / (T.pull1 - T.pull0)); if (t < T.back0) return HANDLE.pull; return HANDLE.pull * (1 - minJerk((t - T.back0) / (T.back1 - T.back0))); };
  const knob = (th) => pivotW.clone().add(V(0.0175 + HANDLE_R - 0.03, HANDLE.up * Math.cos(th), -HANDLE.up * Math.sin(th)));
  const knob0 = knob(0);
  const PL = { pre: knob0.clone().add(V(0.045, 0.01, -0.045)), grasp: knob0 };
  const kL = [
    { t: 0.0, q: PL.pre, stop: true }, { t: 4.4, q: PL.pre, stop: true }, { t: 4.75, q: PL.grasp, stop: true },
    { t: T.pull0, q: PL.grasp, stop: true }, { t: T.back1, q: PL.grasp, stop: true }, { t: 8.15, q: PL.grasp, stop: true }, { t: 8.5, q: PL.pre, stop: true }, { t: 11.0, q: PL.pre, stop: true },
  ];
  const trackL = cyclicTrack(kL.map((k) => ({ ...k, q: k.q.toArray() })), LOOP);
  const relaxR = cyclicMoves([{ t0: 0.6, t1: 1.2, to: 0.0 }, { t0: 10.45, t1: 10.95, to: 0.22 }], LOOP);
  const closeR = cyclicMoves([{ t0: 1.75, t1: E.take, to: 1 }, { t0: E.release, t1: E.open1, to: 0 }], LOOP);
  const relaxL = cyclicMoves([{ t0: 3.8, t1: 4.4, to: 0.08 }, { t0: 8.2, t1: 9.0, to: 0.3 }], LOOP);
  // the free arm hangs relaxed at the side; it comes up to the tap handle and goes back down (joint-space blend)
  // one smooth move from the hang to the handle (arriving as the cup reaches the tap) and back:
  // 0 = hanging at the side, 1 = at the handle
  const UP = { t0: 2.0, t1: 4.4 }, DOWN = { t0: 8.5, t1: 10.95 };
  const reachL = (t) => (t < UP.t0 || t >= DOWN.t1 ? 0 : t < UP.t1 ? minJerk((t - UP.t0) / (UP.t1 - UP.t0)) : t < DOWN.t0 ? 1 : 1 - minJerk((t - DOWN.t0) / (DOWN.t1 - DOWN.t0)));
  const hangPos = new THREE.Vector3(), hangQ = new THREE.Quaternion(), pathL = new THREE.Vector3();
  const HANG = { shoulder_L: [0.22, 0.1, 0.13], elbow_L: [-0.3, 0, 0], forearm_L: [0, 0.3, 0], wrist_L: [0, 0, -0.08] };
  const closeL = cyclicMoves([{ t0: 4.75, t1: 5.1, to: 1 }, { t0: T.back1, t1: 8.1, to: 0 }], LOOP);
  // finger and thumb poses that close onto the cup wall and onto the tap handle (hand frame)
  const fitR = fitWrap(bot, 'R', { ax: 0.03 + GRIP.dx, ay: -0.112, radius: GRIP.rOut, thumbAngle: 1.25, thumbZ: 0.018 });
  const fitL = fitWrap(bot, 'L', { ax: -0.0175 - HANDLE_R, ay: -0.112, radius: HANDLE_R, thumbAngle: Math.PI - 1.0, thumbZ: 0.03 });
  // torso: a slight turn to the right toward the dispenser and hand-off spot, back to the middle at the tap
  const yaw = cyclicMoves([{ t0: 0.3, t1: 1.4, to: -0.2 }, { t0: 2.6, t1: 3.9, to: 0.02 }, { t0: 8.0, t1: 9.4, to: -0.15 }, { t0: 10.2, t1: 10.95, to: -0.12 }], LOOP);
  const lean = cyclicMoves([{ t0: 0.3, t1: 1.4, to: 0.2 }, { t0: 2.5, t1: 3.9, to: 0.05 }, { t0: 8.0, t1: 9.4, to: 0.22 }, { t0: 10.2, t1: 10.95, to: 0.12 }], LOOP);
  // the lift carries the upper body forward over the base front, so the robot stands close and upright
  const fwd = cyclicMoves([{ t0: 0.3, t1: 1.4, to: 0.2 }, { t0: 2.5, t1: 3.9, to: 0.2 }, { t0: 8.0, t1: 9.4, to: 0.22 }, { t0: 10.2, t1: 10.95, to: 0.2 }], LOOP);
  const lookKeys = [
    { t: 0.3, q: [L.disp.x, topRim, L.disp.z], stop: true }, { t: 2.4, q: [L.disp.x, topRim, L.disp.z], stop: true },
    { t: 3.4, q: [outlet.x, L.fillBase + 0.08, outlet.z], stop: true }, { t: 8.0, q: [outlet.x, L.fillBase + 0.08, outlet.z], stop: true },
    { t: 8.9, q: [L.pick.x, TOP + 0.06, L.pick.z], stop: true }, { t: 10.2, q: [L.pick.x, TOP + 0.06, L.pick.z], stop: true },
  ];
  const look = cyclicTrack(lookKeys, LOOP);

  // flow: valve opens past 0.2 rad of handle travel
  const flow = (t) => clamp((theta(t) - 0.2) / 0.3);
  const g = 9.81, N = 2000, dt = LOOP / N, cum = new Float32Array(N + 1);
  let tOn = null, tOff = null;
  for (let i = 0; i < N; i++) { const t = i * dt, f = flow(t); cum[i + 1] = cum[i] + f * dt; if (f > 0 && tOn === null) tOn = t; if (f > 0) tOff = t + dt; }
  const total = cum[N];
  const level0 = CUP.floor + 0.0004, levelFull = CUP.h - 0.016;
  const fallTime = (h) => Math.sqrt(2 * h / g);
  const levelAt = (t) => { // drink level above the cup base (pure in t; lags the valve by the fall time)
    const tt = wrap(t, LOOP) - fallTime(0.14); if (tt <= tOn) return 0;
    const i = Math.min(N, Math.max(0, Math.floor(tt / dt))); return level0 + (levelFull - level0) * (cum[i] / total);
  };

  // ---------------------------------------------------------------- per frame
  const qTmp = new THREE.Quaternion(), qR = new THREE.Quaternion(), tmp = new THREE.Vector3(), tmpL = new THREE.Vector3(), qL = new THREE.Quaternion(), rx = new THREE.Quaternion(), arr = [0, 0, 0];
  const cupPose = { base: new THREE.Vector3() };
  const errors = { R: 0, L: 0 };
  const gripPos = { R: new THREE.Vector3(), L: new THREE.Vector3() };
  stage.onTime((t) => {
    const tw = wrap(t, LOOP);
    bot.setLiftForward(fwd(tw));
    bot.setTorso(yaw(tw), lean(tw));
    const w = (2 * Math.PI * tw) / LOOP; // breathing-like settle, periodic in the loop
    bot.joints.chest.rotation.x = 0.004 * Math.sin(3 * w); bot.joints.chest.rotation.z = 0.0015 * Math.sin(2 * w + 1);
    // right hand
    const aR = handYawR(tw);
    tmp.fromArray(trackR(tw, arr)).add(V(0, GRIP.h, 0)).sub(palmToAxis(aR));
    qR.setFromAxisAngle(V(0, 1, 0), aR).multiply(Q_FWD);
    errors.R = bot.reachTo('R', tmp, qR, V(-0.5, -0.8, -0.35)).error;
    errors.Rang = bot.joints.wrist_R.getWorldQuaternion(qTmp).angleTo(qR);
    bot.setGrip('R', relaxR(tw), 'wrap'); applyWrap(bot, 'R', fitR, closeR(tw));
    // left hand: on the handle it follows the lever arc and turns with it
    const th = theta(tw);
    if (tw >= T.pull0 && tw <= T.back1) tmpL.copy(knob(th)); else tmpL.fromArray(trackL(tw, arr));
    rx.setFromAxisAngle(V(1, 0, 0), -th * (tw >= T.pull0 && tw <= T.back1 ? 1 : 0));
    qL.copy(rx).multiply(Q_FWD);
    const sL = reachL(tw);
    if (sL < 1) {
      // where the hand hangs now (it moves with the torso)
      for (const [name, r] of Object.entries(HANG)) bot.joints[name].rotation.set(r[0], r[1], r[2]);
      bot.joints.grip_L.updateWorldMatrix(true, false); bot.joints.grip_L.getWorldPosition(hangPos); bot.joints.wrist_L.getWorldQuaternion(hangQ);
      // a straight line up and forward (it passes the counter edge some 0.2 m above the worktop);
      // the hand turns from hanging to the handle grip on the way
      pathL.lerpVectors(hangPos, tmpL, sL);
      qL.copy(hangQ).slerp(Q_FWD, sL);
      tmpL.copy(pathL);
    }
    errors.L = bot.reachTo('L', tmpL, qL, V(0.5, -0.8, -0.35)).error;
    errors.Lang = bot.joints.wrist_L.getWorldQuaternion(qTmp).angleTo(qL);
    if (sL < 1) {
      errors.Lfree = errors.L; errors.L = 0; errors.Lang = 0; // free air: no contact to keep
    }
    bot.setGrip('L', relaxL(tw), 'wrap'); applyWrap(bot, 'L', fitL, closeL(tw));
    bot.lookAt(tmp.fromArray(look(tw, arr)));
    bot.root.updateMatrixWorld(true);
    bot.joints.grip_R.getWorldPosition(gripPos.R); bot.joints.grip_L.getWorldPosition(gripPos.L);
    // tap handle
    tap.pivot.rotation.x = -th;
    // cup: in the dispenser (part of the stack) until the hand closes; in the hand until release; at the
    // hand-off spot until it is taken away out of sight
    const inHand = tw >= E.take && tw < E.open1;
    const atPick = tw >= E.open1 || tw < E.vanish;
    const rise = clamp((tw - (E.liftEnd - 0.1)) / 0.35);
    disp.stack.position.y = TOP + (tw >= E.take ? CUP.pitch * minJerk(rise) : 0);
    // when the top cup is taken, the stack shows the next cup at the top after the spring rise
    if (tw >= E.take) { disp.stack.children.forEach((c, i) => { c.visible = i > 0; }); } else disp.stack.children.forEach((c) => { c.visible = true; });
    cup.visible = inHand || atPick;
    if (inHand) cupPose.base.copy(gripPos.R).add(palmToAxis(aR)).add(V(0, -GRIP.h, 0));
    else cupPose.base.set(L.pick.x, TOP + 0.0005, L.pick.z);
    if (inHand && tw < E.take + 0.02) cupPose.base.copy(V(L.disp.x, stackBase, L.disp.z)); // exact hand-over from the stack
    cup.position.copy(cupPose.base); cup.quaternion.identity();
    const lv = atPick ? levelFull : inHand ? levelAt(tw) : 0;
    surf.visible = lv > CUP.floor + 0.0003;
    if (surf.visible) { surf.position.y = lv; const rr = cupInnerRadius(lv) - 0.0002; surf.scale.set(rr, 1, rr); }
    // stream: head falls from the outlet when the valve opens; tail falls when it closes
    const fl = flow(tw), surfaceY = cupPose.base.y + Math.max(lv, CUP.floor);
    let topY = outlet.y, botY = surfaceY;
    if (tw >= tOn && tw < tOff) botY = Math.max(surfaceY, outlet.y - 0.5 * g * (tw - tOn) ** 2);
    else if (tw >= tOff) topY = outlet.y - 0.5 * g * (tw - tOff) ** 2;
    const on = tw >= tOn && topY > botY + 0.002 && inHand;
    stream.visible = on;
    if (on) {
      const thick = tw < tOff ? 0.35 + 0.65 * Math.sqrt(Math.max(fl, 0.05)) : 0.3;
      stream.position.set(outlet.x, topY, outlet.z); stream.scale.set(thick, topY - botY, thick);
    }
  });
  stage.setTime(0);

  const debug = {
    P, E, T, tOn, tOff, fitR, fitL, GRIP,
    /** reach errors, hand speeds and seam over the loop (fps samples) */
    measure(fps = 60) {
      const n = Math.round(LOOP * fps), out = { maxErrR: 0, maxErrL: 0, worstR: 0, worstL: 0, peakVR: 0, peakVL: 0, tPeakVR: 0, tPeakVL: 0, cupPeak: 0 };
      let pr = null, pl = null, pc = null;
      for (let i = 0; i <= n; i++) {
        const t = i / fps; stage.setTime(t);
        if (errors.R > out.maxErrR) { out.maxErrR = errors.R; out.worstR = t; }
        if (errors.L > out.maxErrL) { out.maxErrL = errors.L; out.worstL = t; }
        const r = gripPos.R.clone(), l = gripPos.L.clone(), c = cup.position.clone();
        if (pr) { const vr = r.distanceTo(pr) * fps, vl = l.distanceTo(pl) * fps; if (vr > out.peakVR) { out.peakVR = vr; out.tPeakVR = t; } if (vl > out.peakVL) { out.peakVL = vl; out.tPeakVL = t; } if (cup.visible && i > 1) { const vc = c.distanceTo(pc) * fps; if (vc < 2) out.cupPeak = Math.max(out.cupPeak, vc); } }
        pr = r; pl = l; pc = c;
      }
      // seam: joint angles at 0 and LOOP
      const snap = () => { const a = []; bot.root.traverse((o) => { if (o.isGroup && o.name) a.push(o.rotation.x, o.rotation.y, o.rotation.z, o.position.x, o.position.y, o.position.z); }); return a; };
      stage.setTime(0); const s0 = snap(); stage.setTime(LOOP - 1e-6); const s1 = snap();
      out.seam = Math.max(...s0.map((v, i) => Math.abs(v - s1[i])));
      stage.setTime(0); const c0 = stage.camera.position.clone(); stage.setTime(LOOP - 1e-6); out.camSeam = c0.distanceTo(stage.camera.position);
      return out;
    },
    /** robot parts below the worktop that come within reach of either counter (precise mesh boxes) */
    clearance(fps = 4, top = CAFE.top) {
      const names = new Map(Object.entries(bot.joints).map(([k, v]) => [v, k]));
      const jointOf = (o) => { for (let p = o; p; p = p.parent) if (names.has(p)) return names.get(p); return '?'; };
      const n = Math.round(LOOP * fps), box = new THREE.Box3(), out = { minFront: 9, minBack: 9, tFront: 0, tBack: 0, partF: '', partB: '', baseZ: [9, -9], baseX: [9, -9], lowY: 9 };
      for (let i = 0; i < n; i++) {
        const t = i / fps; stage.setTime(t); bot.root.updateMatrixWorld(true);
        bot.root.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          let inHand = false; for (let p = o; p; p = p.parent) if (p === bot.joints.wrist_R || p === bot.joints.wrist_L) inHand = true;
          box.setFromObject(o, true);
          if (inHand) { if (box.max.z > CAFE.front.z[0] && box.min.y < (out.handLowOverCounter ?? 9)) { out.handLowOverCounter = box.min.y; out.tHand = t; out.partHand = jointOf(o) + ' z' + box.max.z.toFixed(3) + ' x' + box.min.x.toFixed(2); } return; } // hands work at and in the dispenser throat
          if (box.min.y < top) {
            const dF = CAFE.front.z[0] - box.max.z, dB = box.min.z - CAFE.back.z[1];
            if (dF < out.minFront) { out.minFront = dF; out.tFront = t; out.partF = jointOf(o); }
            if (dB < out.minBack) { out.minBack = dB; out.tBack = t; out.partB = jointOf(o); }
          }
          if (box.max.y < 0.35) { out.baseZ[0] = Math.min(out.baseZ[0], box.min.z); out.baseZ[1] = Math.max(out.baseZ[1], box.max.z); out.baseX[0] = Math.min(out.baseX[0], box.min.x); out.baseX[1] = Math.max(out.baseX[1], box.max.x); }
          out.lowY = Math.min(out.lowY, box.min.y);
        });
      }
      return out;
    },
    shoulders() { stage.setTime(0); bot.root.updateMatrixWorld(true); return ['L', 'R'].map((S) => bot.joints[`shoulder_${S}`].getWorldPosition(new THREE.Vector3()).toArray()); },
    errAt(t) { stage.setTime(t); return { ...errors, R_pos: gripPos.R.toArray(), L_pos: gripPos.L.toArray() }; },
  };
  return Object.assign(stage, { LOOP, bot, debug, hardware: HARDWARE });
}
