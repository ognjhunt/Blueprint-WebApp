/**
 * Scene "hospital-carts": a wheeled humanoid moves chrome wire supply carts along a hospital service
 * corridor. A full cart waits on the staging spot outside the supply room; the robot holds the push
 * handle in both hands, pushes the cart 2.5 m into the marked bay, lets go, backs off, rolls back past
 * the next cart waiting on the staging spot, comes up behind it and takes its handle. Loop LOOP s; every
 * pose is a pure function of t.
 *
 * Framing and seam: the camera stands at the right-hand wall and pans with the robot (a periodic pan,
 * a smoothed average of the robot's own path), so the robot is close and in frame for the whole loop.
 * Two identical carts take turns: the next cart is put on the staging spot while the pan has the
 * staging spot out of frame, and the parked cart is taken out of the bay while the bay is out of frame
 * (debug.measure() checks both against the camera frustum). The clip starts in the middle of a push.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { clamp, smooth, wrap } from '../stage/timeline.js';
import { createHumanoid } from '../humanoid/index.js';
import { supplyCart } from '../props/hospital.js';
import { CORRIDOR } from '../environments/hospital-corridor.js';

export const LOOP = 11.0;
export const HARDWARE = 'Robot shown: a generic wheeled humanoid modelled in code, not a real product. The corridor, supply carts, supplies and fittings are modelled in code; environment light from Poly Haven (CC0). Full list: LICENSES.md.';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

/** Raised-cosine trapezoid: position 0..1 over u in 0..1, ramps of fraction a at each end, peak speed 1/(1-a). */
function trap(u, a = 0.3) {
  u = clamp(u); const Vp = 1 / (1 - a);
  const ramp = (x) => (Vp / 2) * (x - (a / PI) * Math.sin((PI * x) / a));
  if (u < a) return ramp(u);
  if (u > 1 - a) return 1 - ramp(1 - u);
  return (Vp * a) / 2 + Vp * (u - a);
}
const seg = (t, t0, t1) => clamp((t - t0) / (t1 - t0));

// ---------------------------------------------------------------- plan (world, metres; cycle time tau in seconds)
const P = CORRIDOR.stageP, Q = CORRIDOR.bayQ;
const PUSH = Q.z - P.z;                 // 2.5 m along +z
const BASE_BEHIND = 1.08;               // base centre behind the cart centre while holding (base bumper clears the trailing casters)
const OFF = 0.9;                        // clip time t = 0 is cycle time tau = OFF: the robot is already pushing
const T = {
  push: [0.0, 4.3],
  open: [4.3, 4.5], lift: [4.4, 4.65], relax: [4.6, 5.9],
  ret: [4.45, 10.5],
  reach: [9.8, 10.6], onto: [10.5, 10.78], close: [10.72, 10.97],
  vanishA: 9.5,                         // parked cart leaves the bay (bay out of frame then)
  appearB: 4.3,                         // next cart arrives on the staging spot (spot out of frame then)
};
const PR = { x: P.x, z: P.z - BASE_BEHIND }, QR = { x: Q.x, z: Q.z - BASE_BEHIND };
// return: back off the parked cart, swing out to the right, pass the waiting cart, come round and up behind it
const RET = new THREE.CatmullRomCurve3([
  [QR.x, QR.z], [-0.7, -1.6], [-0.3, -1.76], [-0.039, -2.1], [-0.074, -2.9], [-0.089, -3.75], [-0.25, -4.2], [-0.524, -4.3], [-0.8, -4.18], [PR.x, PR.z],
].map(([x, z]) => V(x, 0, z)), false, 'centripetal');
RET.arcLengthDivisions = 3000;

function cartAZ(tau) { return P.z + PUSH * trap(seg(tau, ...T.push), 0.25); }
/** Base path in cycle time, yaw fixed (the swerve base never turns). */
function baseAt(tau) {
  tau = wrap(tau, LOOP);
  if (tau <= T.push[1]) return { x: PR.x, z: cartAZ(tau) - BASE_BEHIND, yaw: 0 };
  if (tau < T.ret[0]) return { x: QR.x, z: QR.z, yaw: 0 };
  if (tau < T.ret[1]) { const p = RET.getPointAt(clamp(trap(seg(tau, ...T.ret), 0.18), 0, 1 - 1e-9)); return { x: p.x, z: p.z, yaw: 0 }; }
  return { x: PR.x, z: PR.z, yaw: 0 };
}
/** Base path in clip time (what drive() integrates). */
const basePath = (t) => baseAt(t + OFF);
/** How far ahead of the base the camera aims: over the cart while pushing, where the robot is going while it rolls back. */
function leadAt(tau) {
  tau = wrap(tau, LOOP);
  const back = smooth(seg(tau, T.push[1] + 0.4, T.push[1] + 1.4)) * (1 - smooth(seg(tau, T.ret[1] - 1.0, T.ret[1] + 0.3)));
  return CAM.lead + (-0.35 - CAM.lead) * back;
}
/** Camera aim: base plus lead, averaged over +-0.35 s (pure and periodic). */
function aimAt(tau) {
  let x = 0, z = 0, n = 0;
  for (let k = -7; k <= 7; k++) { const w = 1 - Math.abs(k) / 8, b = baseAt(tau + k * 0.05); x += w * b.x; z += w * (b.z + leadAt(tau + k * 0.05)); n += w; }
  return { x: x / n, z: z / n };
}
const HIDDEN = V(0, -40, 0);            // below the floor slab: out of every view

// ---------------------------------------------------------------- scene
const CAM = { pos: [1.14, 1.85, -1.4], y: 0.74, fov: 52, lead: 1.15, wallTan: 0.81, dolly: 0.75, dollyIn: [4.5, 5.6], dollyOut: [7.5, 9.5] };
/** Camera z: at its spot by the wall for the push, sliding back along the wall while the robot swings past and back. */
const camZ = (tau) => CAM.pos[2] + CAM.dolly * smooth(seg(tau, ...CAM.dollyIn)) * (1 - smooth(seg(tau, ...CAM.dollyOut)));

export async function createHospitalCarts({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const a0 = aimAt(OFF);
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'hospital-corridor', loop: LOOP,
    camera: { pos: CAM.pos, target: [a0.x, CAM.y, a0.z], fov: CAM.fov, focus: [-0.8, 1.0, -2.0], drift: 0.25 },
    shadow: { centre: [-0.4, 0.8, -2.2], size: 5.2 },
  });

  // two identical carts (they take turns) and the robot
  const mkCart = (name) => {
    const c = supplyCart({ seed: 3, load: 'full' });
    c.group.userData.dynamic = true; c.group.name = name;
    stage.content.add(c.group);
    return c;
  };
  const cartA = mkCart('supplyCartA'), cartB = mkCart('supplyCartB');
  const caster0 = [2.9, -2.6, 1.9, -0.7];                       // swivels at rest where a cart was parked
  const bot = createHumanoid({ base: 'wheels' });
  bot.root.name = 'wheeledHumanoid';
  stage.robotRoot.add(bot.root);
  const LIFT = 0.78;
  // Wheel spin over one loop is the signed rolled distance / r; whatever is left over a whole number of turns
  // is taken out in proportion to distance rolled (a 0.3 % trim), so the wheels are where they started at t = LOOP.
  const travelTab = [0];
  { let prev = basePath(0); for (let i = 1; i <= 660; i++) { const c = basePath((i / 660) * LOOP); travelTab.push(travelTab[i - 1] + Math.hypot(c.x - prev.x, c.z - prev.z)); prev = c; } }
  const travelAt = (t) => { const u = clamp(t / LOOP) * 660, i = Math.min(659, Math.floor(u)); return travelTab[i] + (travelTab[i + 1] - travelTab[i]) * (u - i); };
  const spinNet = bot.drive(LOOP, basePath)[0].spin;
  const spinTrim = Math.round(spinNet / (2 * PI)) * 2 * PI - spinNet;

  const H = cartA.handle;
  const sides = [['L', 1, H.grips[0]], ['R', -1, H.grips[1]]];
  const armJoints = (S) => [`shoulder_${S}`, `elbow_${S}`, `forearm_${S}`, `wrist_${S}`].map((n) => bot.joints[n]);
  // hand orientation on the bar, robot frame: fingers forward and down over the bar, palm down, thumb inward
  const handQ = {};
  const pitch = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.55);
  handQ.L = pitch.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0))));
  handQ.R = pitch.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, -1), V(1, 0, 0))));
  const tune = { wrap: 0.78, lift: -0.01, fwd: 0.02 };  // bar seated in the curled fingers (checked with debug.fingerDist)

  const relaxQ = { L: [], R: [] }, ikQ = { L: [], R: [] };
  const tmp = new THREE.Vector3();
  const state = { err: { L: 0, R: 0 }, w: 0, held: null, tau: 0 };

  function placeCart(c, where, travel) {
    if (where === null) { c.group.position.copy(HIDDEN); c.group.rotation.set(0, 0, 0); }
    else { c.group.position.set(where.x, 0, where.z); c.group.rotation.set(0, 0, 0); }
    const k = Math.exp(-travel / 0.07);
    c.setCasters(caster0.map((a) => a * k), travel / c.casters[0].R);
    c.group.updateMatrixWorld(true);
  }

  function pose(t) {
    const tau = wrap(t + OFF, LOOP);
    state.tau = tau;
    // carts: A is pushed this cycle and parked in the bay, B waits on the staging spot for the next one
    const az = cartAZ(tau);
    placeCart(cartA, tau < T.vanishA ? { x: P.x, z: az } : null, az - P.z);
    placeCart(cartB, tau >= T.appearB ? { x: P.x, z: P.z } : null, 0);
    // the cart whose handle the hands are on or going to
    const held = tau < 6.0 ? cartA : cartB;
    state.held = held;

    // base and upper body
    const b = baseAt(tau);
    bot.drive(t, basePath);
    { const trim = (spinTrim * travelAt(t)) / travelTab[660]; for (const k of ['FL', 'FR', 'RL', 'RR']) bot.joints[`wheel_${k}_spin`].rotation.x += trim; }
    bot.setLift(LIFT);
    const pushing = smooth(seg(tau, -0.3, 0.6)) * (1 - smooth(seg(tau, T.push[1] - 0.6, T.push[1] + 0.2)));
    bot.setTorso(0, 0.04 + 0.05 * pushing);
    // breathing and settle, periodic in LOOP (the library idle uses periods that do not divide the loop)
    bot.idle(0);
    { const w = (2 * PI * t) / LOOP, j = bot.joints; j.chest.rotation.x = 0.006 * Math.sin(3 * w); j.chest.rotation.z = 0.002 * Math.sin(2 * w + 1.3); j.head.rotation.x = 0.004 * Math.sin(2 * w + 1.3); j.head.rotation.y = 0.006 * Math.sin(w); }
    // gaze: ahead over the cart while pushing, the way back while reversing, the next cart's handle when lining up
    const ca = cartA.group.position;
    const ahead = V(ca.x + 0.1, 0.6, Math.min(ca.z, Q.z) + 1.6);
    const way = (() => { const p = RET.getPointAt(clamp(trap(seg(tau + 0.9, ...T.ret), 0.18), 0, 1 - 1e-9)); return V(p.x, 0.35, p.z - 0.3); })();
    const handleB = V(P.x, H.y, P.z + H.z);
    const gw = smooth(seg(tau, T.push[1] - 0.1, T.push[1] + 0.7)) * (1 - smooth(seg(tau, 7.6, 8.8)));
    const gh = smooth(seg(tau, 7.6, 8.8));
    const gaze = ahead.clone().lerp(way, gw);
    if (gh > 0) gaze.lerp(handleB, gh);
    bot.lookAt(gaze);
    bot.root.updateMatrixWorld(true);

    // arms: relaxed pose, IK to the handle of the held cart, blended by weight w
    const wIn = smooth(seg(tau, ...T.reach)), wOut = 1 - smooth(seg(tau, ...T.relax));
    const w = tau < 6.0 ? wOut : wIn;
    const onto = tau < 6.0 ? 1 - smooth(seg(tau, ...T.lift)) : smooth(seg(tau, ...T.onto));
    const close = tau < 6.0 ? 1 - smooth(seg(tau, ...T.open)) : smooth(seg(tau, ...T.close));
    state.w = w;
    bot.relaxArms(0);
    for (const [S] of sides) armJoints(S).forEach((j, i) => { relaxQ[S][i] = j.quaternion.clone(); });
    if (w > 0) {
      for (const [S, s, gx] of sides) {
        const bar = V(gx, H.y, H.z).applyMatrix4(held.group.matrixWorld);
        const target = bar.clone().addScaledVector(V(0.0, 0.075, -0.07), 1 - onto);
        target.y += tune.lift * onto; target.z += tune.fwd * onto;
        const r = bot.reachTo(S, target, handQ[S], V(s * 0.55, -0.55, -0.65));
        state.err[S] = r.error;
        armJoints(S).forEach((j, i) => { ikQ[S][i] = j.quaternion.clone(); });
        armJoints(S).forEach((j, i) => { j.quaternion.copy(relaxQ[S][i]).slerp(ikQ[S][i], w); });
        bot.setGrip(S, 0.32 * (1 - w) + w * (0.05 + (tune.wrap - 0.05) * close), 'wrap');
      }
    } else state.err.L = state.err.R = 0;
    bot.root.updateMatrixWorld(true);

    // camera: fixed spot at the right-hand wall, periodic pan on the robot
    const a = aimAt(tau);
    // keep the frame's right edge off the near wall the camera stands at: aim no closer to the wall line than ~39 deg
    const cz = camZ(tau), lim = CAM.pos[0] - CAM.wallTan * Math.abs(cz - a.z), k = 0.12;
    const ax = -k * Math.log(Math.exp(-a.x / k) + Math.exp(-lim / k));
    // tilt so the robot's middle (CAM.y above the floor at the base) sits on the frame's centre line
    const dA = Math.hypot(ax - CAM.pos[0], a.z - cz), dR = Math.max(0.5, Math.hypot(b.x - CAM.pos[0], b.z + 0.1 - cz));
    const midY = CAM.y - 0.05 * smooth(seg(tau, 2.6, 3.4)) * (1 - smooth(seg(tau, 4.8, 5.3)));   // a little lower at the bay: room under the base
    stage.rig.target.set(ax, CAM.pos[1] - ((CAM.pos[1] - midY) * dA) / dR, a.z);
    stage.rig.focusPoint.set(b.x, 1.0, b.z + 0.25);
    stage.rig.pos.set(CAM.pos[0], CAM.pos[1], camZ(tau));
  }
  stage.post.bokeh.uniforms.aperture.value = 0.0011; stage.post.bokeh.uniforms.maxblur.value = 0.005;
  stage.onTime(pose);
  stage.setTime(0);

  // ---------------------------------------------------------------- measurements (tools only)
  const footprint = (x, z, hx, z0, z1) => ({ x0: x - hx, x1: x + hx, z0: z + z0, z1: z + z1 });
  const gap = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);
  const CARTFP = (x, z) => footprint(x, z, 0.305 + 0.04, -0.705 - 0.016, 0.61 + 0.04);   // posts plus caster swing; handle bar
  const debug = {
    T, OFF, CAM, baseAt, basePath, cartAZ, aimAt, tune,
    fingerDist(t) { stage.setTime(t); const o = {}; for (const [S, , gx] of sides) { const bar = V(gx, H.y, H.z).applyMatrix4(state.held.group.matrixWorld); o[S] = ['index', 'middle', 'ring', 'little'].map((f) => [1, 2, 3].map((k) => { const p = bot.joints[`${f}_${S}_${k}`].localToWorld(V(0, k === 3 ? -0.018 : -0.012, 0)); return +(Math.hypot(p.y - bar.y, p.z - bar.z) * 1000).toFixed(0); }).join('/')).join(' '); } return o; },
    /** Clip-time windows (s) in which the staging spot / the bay are wholly outside the camera frustum. */
    hiddenWindows(fps = 20) {
      const box = (c) => new THREE.Box3(V(c.x - 0.35, 0, c.z - 0.74), V(c.x + 0.35, 1.07, c.z + 0.66));
      const bP = box(P), bQ = box(Q), fr = new THREE.Frustum(), m = new THREE.Matrix4();
      const out = { P: [], Q: [] };
      const n = Math.round(LOOP * fps);
      for (let i = 0; i < n; i++) {
        const t = i / fps; stage.setTime(t); stage.camera.updateMatrixWorld(true);
        fr.setFromProjectionMatrix(m.multiplyMatrices(stage.camera.projectionMatrix, stage.camera.matrixWorldInverse));
        out.P.push(fr.intersectsBox(bP) ? 1 : 0); out.Q.push(fr.intersectsBox(bQ) ? 1 : 0);
      }
      const win = (arr) => { const r = []; let s0 = null; arr.forEach((v, i) => { if (!v && s0 === null) s0 = i; if (v && s0 !== null) { r.push([+(s0 / fps).toFixed(2), +(i / fps).toFixed(2)]); s0 = null; } }); if (s0 !== null) r.push([+(s0 / fps).toFixed(2), LOOP]); return r; };
      const toClip = (tau) => +wrap(tau - OFF, LOOP).toFixed(2);
      stage.setTime(0);
      return { Phidden: win(out.P), Qhidden: win(out.Q), appearB_clip: toClip(T.appearB), vanishA_clip: toClip(T.vanishA) };
    },
    measure(fps = 30) {
      const n = Math.round(LOOP * fps), dt = LOOP / n;
      const out = { maxReachErrHold: 0, maxGripToBarPush: 0, gripDriftPush: 0, peakBaseSpeed: 0, peakBaseSpeedT: 0, peakCartSpeed: 0, peakBaseAccel: 0, minClearCart: 9, minClearCartT: 0, minRobotFrameH: 9, minRobotFrameHT: 0, maxRobotFrameH: 0, fingers: { min: 9, max: 0 } };
      let prevV = 0, g0 = null;
      const fr = new THREE.Frustum(), m = new THREE.Matrix4(), bb = new THREE.Box3();
      for (let i = 0; i < n; i++) {
        const t = i * dt;
        stage.setTime(t);
        const tau = state.tau, b = baseAt(tau), bp = baseAt(tau - dt);
        const v = Math.hypot(b.x - bp.x, b.z - bp.z) / dt;
        if (v > out.peakBaseSpeed) { out.peakBaseSpeed = v; out.peakBaseSpeedT = +t.toFixed(2); }
        if (i) out.peakBaseAccel = Math.max(out.peakBaseAccel, Math.abs(v - prevV) / dt); prevV = v;
        out.peakCartSpeed = Math.max(out.peakCartSpeed, Math.abs(cartAZ(tau) - cartAZ(tau - dt)) / dt);
        // robot footprint (base 0.62 x 0.70) against any parked cart
        const rob = footprint(b.x, b.z, 0.31, -0.35, 0.35);
        const parked = [];
        if (tau > T.push[1] && tau < T.vanishA) parked.push(CARTFP(Q.x, Q.z));
        if (tau >= T.appearB && tau > 6.0) parked.push(CARTFP(P.x, P.z));
        for (const c of parked) { const d = gap(rob, c); if (d < out.minClearCart) { out.minClearCart = +d.toFixed(3); out.minClearCartT = +t.toFixed(2); } }
        if (state.w >= 0.999) out.maxReachErrHold = Math.max(out.maxReachErrHold, state.err.L, state.err.R);
        if (tau >= T.close[1] - LOOP + LOOP * (tau > 6 ? 1 : 0) && tau <= T.push[1] && tau < 6) {
          for (const [S, , gx] of sides) {
            const bar = V(gx, H.y, H.z).applyMatrix4(state.held.group.matrixWorld);
            const g = bot.joints[`grip_${S}`].getWorldPosition(tmp);
            const d = g.distanceTo(bar);
            out.maxGripToBarPush = Math.max(out.maxGripToBarPush, d);
            const rel = g.clone().sub(bar).toArray();
            if (!g0) g0 = { L: null, R: null }; if (!g0[S]) g0[S] = rel; else out.gripDriftPush = Math.max(out.gripDriftPush, Math.hypot(rel[0] - g0[S][0], rel[1] - g0[S][1], rel[2] - g0[S][2]));
            for (const f of ['index', 'middle', 'ring', 'little']) {
              const tip = bot.joints[`${f}_${S}_3`].localToWorld(V(0, -0.018, 0));
              const dAxis = Math.hypot(tip.y - bar.y, tip.z - bar.z);
              out.fingers.min = Math.min(out.fingers.min, dAxis); out.fingers.max = Math.max(out.fingers.max, dAxis);
            }
          }
        }
        // robot height on screen (fraction of frame height, clipped to the frame)
        if (i % 3 === 0) {
          stage.camera.updateMatrixWorld(true);
          bb.setFromObject(bot.root);
          const ys = [], xs = [];
          for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) { const p = V(cx, cy, cz).project(stage.camera); ys.push(p.y); xs.push(p.x); }
          const h = (Math.min(1, Math.max(...ys)) - Math.max(-1, Math.min(...ys))) / 2;
          const inX = Math.min(1, Math.max(...xs)) - Math.max(-1, Math.min(...xs)) > 0;
          const hh = inX ? h : 0;
          if (hh < out.minRobotFrameH) { out.minRobotFrameH = +hh.toFixed(3); out.minRobotFrameHT = +t.toFixed(2); }
          out.maxRobotFrameH = Math.max(out.maxRobotFrameH, +hh.toFixed(3));
          out.robotXRange = out.robotXRange || [9, -9]; out.robotXRange[0] = Math.min(out.robotXRange[0], +Math.min(...xs).toFixed(2)); out.robotXRange[1] = Math.max(out.robotXRange[1], +Math.max(...xs).toFixed(2));
          out.robotYRange = out.robotYRange || [9, -9]; out.robotYRange[0] = Math.min(out.robotYRange[0], +Math.min(...ys).toFixed(2)); out.robotYRange[1] = Math.max(out.robotYRange[1], +Math.max(...ys).toFixed(2));
        }
      }
      out.fingers.min = +(out.fingers.min * 1000).toFixed(1); out.fingers.max = +(out.fingers.max * 1000).toFixed(1);
      // seam: camera, base, wheels, carts at t = 0 against t = LOOP
      const snap = (t) => {
        stage.setTime(t); stage.camera.updateMatrixWorld(true);
        const wheels = ['FL', 'FR', 'RL', 'RR'].flatMap((k) => [bot.joints[`wheel_${k}_steer`].rotation.y, wrap(bot.joints[`wheel_${k}_spin`].rotation.x + PI, 2 * PI) - PI]);
        const carts = [cartA, cartB].map((c) => c.group.position).filter((p) => p.y > -1).map((p) => [p.x, p.z]).sort((u, v) => u[1] - v[1]).flat();
        const joints = Object.entries(bot.joints).filter(([k]) => !k.startsWith('wheel_')).flatMap(([, j]) => [...j.quaternion.toArray(), ...j.position.toArray()]);
        return { cam: [...stage.camera.position.toArray(), ...stage.camera.quaternion.toArray()], wheels, carts, joints };
      };
      const s0 = snap(0), s1 = snap(LOOP);
      const md = (a, b) => (a.length !== b.length ? Infinity : Math.max(0, ...a.map((v, i) => Math.abs(v - b[i]))));
      out.seam = { camera: md(s0.cam, s1.cam), carts: md(s0.carts, s1.carts), joints: md(s0.joints, s1.joints), wheelSteerSpin: md(s0.wheels, s1.wheels), wheels0: s0.wheels.map((v) => +v.toFixed(3)), wheels1: s1.wheels.map((v) => +v.toFixed(3)) };
      out.retLength = +RET.getLength().toFixed(3);
      { stage.setTime(LOOP); out.netSpin = bot.joints.wheel_FL_spin.rotation.x; out.netSpinMod = wrap(out.netSpin + PI, 2 * PI) - PI; out.spinTrim = spinTrim; out.trimSlipPct = +(100 * Math.abs(spinTrim) * 0.068 / travelTab[660]).toFixed(2); }
      stage.setTime(0);
      return out;
    },
  };
  // arm links for tools/check-motion.mjs (chest, shoulder, elbow, forearm, wrist, hand; tool point = grip)
  const armOf = (S) => ({ joints: ['chest', `shoulder_${S}`, `elbow_${S}`, `forearm_${S}`, `wrist_${S}`, `hand_${S}`].map((k) => bot.joints[k]), tcp: bot.joints[`grip_${S}`] });
  const arms = { left: armOf('L'), right: armOf('R') };
  return Object.assign(stage, { LOOP, debug, bot, cart: cartA, carts: [cartA, cartB], arms, hardware: HARDWARE });
}
