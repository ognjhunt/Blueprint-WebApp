/**
 * Scene "hospital-carts": a wheeled humanoid moves a chrome wire supply cart along a hospital service
 * corridor. It comes out of the supply room, lines up behind the cart parked at the staging spot, takes
 * the push handle in both hands, pushes the cart 2.5 m toward the camera into the marked bay, lets go,
 * backs off and leaves through the side passage. Loop LOOP s; everything is a pure function of t.
 *
 * Seam: the robot is out of shot at t = 0 (inside the supply room, behind the door jamb) and at t = LOOP
 * (in the side passage, behind its corner); the camera path is periodic. The one thing that changes at
 * the seam is the cart: it stands in the bay at the end and at the staging spot at the start.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { clamp, smooth, wrap } from '../stage/timeline.js';
import { createHumanoid } from '../humanoid/index.js';
import { supplyCart } from '../props/hospital.js';
import { CORRIDOR } from '../environments/hospital-corridor.js';

export const LOOP = 11.0;
export const HARDWARE = 'Robot shown: a generic wheeled humanoid modelled in code, not a real product. The corridor, supply cart, supplies and fittings are modelled in code; environment light from Poly Haven (CC0). Full list: LICENSES.md.';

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
const quadBez = (a, b, c, u) => ({ x: (1 - u) * (1 - u) * a.x + 2 * u * (1 - u) * b.x + u * u * c.x, z: (1 - u) * (1 - u) * a.z + 2 * u * (1 - u) * b.z + u * u * c.z });

// ---------------------------------------------------------------- plan (world, metres, seconds)
const P = CORRIDOR.stageP, Q = CORRIDOR.bayQ;
const PUSH = Q.z - P.z;                 // 2.54 m along +z
const BASE_BEHIND = 1.08;               // base centre behind the cart centre while holding (base bumper clears the trailing casters)
const T = {
  entry: [0.0, 2.6],
  reach: [1.7, 2.6], onto: [2.55, 2.85], close: [2.8, 3.05],
  push: [3.15, 8.1],
  open: [8.2, 8.45], lift: [8.35, 8.65], relax: [8.65, 9.5],
  back: [8.45, 11.0],
};
const GRIP = { x: -0.8, z: P.z - BASE_BEHIND };               // base pose when the hands take the handle
const RELEASE = { x: -0.8, z: Q.z - BASE_BEHIND };
const START = { x: -1.85, z: -4.1, yaw: PI / 2 };              // hidden in the supply room, facing the doorway
const HIDE = { x: -1.97, z: -1.6, yaw: -0.35 };                 // hidden in the side passage

/** Cubic Bezier in the floor plane, reparameterised by arc length (table, built once). */
function arcCurve(p0, p1, p2, p3) {
  const at = (u) => { const a = 1 - u; return { x: a * a * a * p0.x + 3 * a * a * u * p1.x + 3 * a * u * u * p2.x + u * u * u * p3.x, z: a * a * a * p0.z + 3 * a * a * u * p1.z + 3 * a * u * u * p2.z + u * u * u * p3.z }; };
  const N = 400, us = [0], ls = [0]; let prev = at(0), L = 0;
  for (let i = 1; i <= N; i++) { const u = i / N, p = at(u); L += Math.hypot(p.x - prev.x, p.z - prev.z); us.push(u); ls.push(L); prev = p; }
  const f = (s) => { // s in 0..1 of length
    const l = clamp(s) * L; let i = 1; while (i < N && ls[i] < l) i++;
    const k = (l - ls[i - 1]) / Math.max(1e-9, ls[i] - ls[i - 1]); return at(us[i - 1] + k * (us[i] - us[i - 1]));
  };
  f.len = L; return f;
}
const ENTRY = arcCurve(START, { x: -1.3, z: -4.1 }, { x: GRIP.x, z: GRIP.z - 0.38 }, GRIP);
const EXIT = arcCurve(RELEASE, { x: RELEASE.x, z: RELEASE.z - 0.2 }, { x: -1.35, z: HIDE.z - 0.06 }, HIDE);

function cartZ(t) { return P.z + PUSH * trap(seg(t, ...T.push), 0.3); }
/** Base path, a pure function of t in [0, LOOP). */
function basePath(t) {
  if (t < T.entry[1]) {
    const s = trap(seg(t, ...T.entry), 0.36), p = ENTRY(s);
    return { x: p.x, z: p.z, yaw: START.yaw * (1 - smooth(seg(s, 0.0, 0.92))) };
  }
  if (t < T.back[0]) return { x: GRIP.x, z: cartZ(t) - BASE_BEHIND, yaw: 0 };
  const s = trap(seg(t, ...T.back), 0.33), p = EXIT(s);
  return { x: p.x, z: p.z, yaw: HIDE.yaw * smooth(seg(s, 0.2, 1)) };
}

// ---------------------------------------------------------------- scene
export async function createHospitalCarts({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'hospital-corridor', loop: LOOP,
    camera: { pos: [0.58, 1.6, 2.45], target: [-0.5, 0.95, -3.0], fov: 42, focus: [-0.8, 1.0, -1.4], drift: 0.5 },
    shadow: { centre: [-0.3, 0.8, -2.2], size: 4.6 },
  });

  // cart (dynamic) and robot
  const cart = supplyCart({ seed: 3, load: 'full' });
  cart.group.userData.dynamic = true; cart.group.name = 'supplyCart';
  stage.content.add(cart.group);
  const caster0 = [2.9, -2.6, 1.9, -0.7];                       // swivels at rest where the cart was parked
  const bot = createHumanoid({ base: 'wheels' });
  bot.root.name = 'wheeledHumanoid';
  stage.robotRoot.add(bot.root);
  const LIFT = 0.78;

  const H = cart.handle;
  const sides = [['L', 1, H.grips[0]], ['R', -1, H.grips[1]]];
  const armJoints = (S) => [`shoulder_${S}`, `elbow_${S}`, `forearm_${S}`, `wrist_${S}`].map((n) => bot.joints[n]);
  // hand orientation on the bar, robot frame: fingers forward and down over the bar, palm down, thumb inward
  const handQ = {};
  const pitch = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.55);
  handQ.L = pitch.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0))));
  handQ.R = pitch.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, -1), V(1, 0, 0))));
  const tune = { wrap: 0.78, lift: -0.01, fwd: 0.02 };  // bar seated in the curled fingers (checked with debug.fingerDist)

  const cartPose = (t) => ({ x: P.x, z: cartZ(t), yaw: 0 });
  const relaxQ = { L: [], R: [] }, ikQ = { L: [], R: [] };
  const yawQ = new THREE.Quaternion(), tmp = new THREE.Vector3();
  const state = { err: { L: 0, R: 0 }, w: 0 };

  function pose(t) {
    t = wrap(t, LOOP);
    // cart
    const c = cartPose(t), travel = c.z - P.z;
    cart.group.position.set(c.x, 0, c.z); cart.group.rotation.set(0, c.yaw, 0);
    const k = Math.exp(-travel / 0.07);
    cart.setCasters(caster0.map((a) => a * k), travel / cart.casters[0].R);
    cart.group.updateMatrixWorld(true);

    // base and upper body
    const b = basePath(t);
    bot.drive(t, basePath);
    bot.setLift(LIFT);
    const pushing = smooth(seg(t, T.push[0] - 0.3, T.push[0] + 0.6)) * (1 - smooth(seg(t, T.push[1] - 0.6, T.push[1] + 0.2)));
    bot.setTorso(0, 0.04 + 0.05 * pushing);
    bot.idle(t);
    // gaze: the handle while lining up, ahead over the cart while pushing, the passage when leaving
    const handleW = V(c.x, H.y, c.z + H.z);
    const ahead = V(c.x + 0.1, 0.6, c.z + 1.6);
    const out = V(-3.2, 1.3, -1.7);
    const gl = smooth(seg(t, T.push[0] - 0.2, T.push[0] + 0.8)), go = smooth(seg(t, 8.7, 9.6));
    const gaze = handleW.clone().lerp(ahead, gl).lerp(out, go);
    if (t < 0.9) gaze.lerp(V(-0.2, 1.0, -2.5), 1 - smooth(seg(t, 0.2, 0.9)));
    bot.lookAt(gaze);
    bot.root.updateMatrixWorld(true);

    // arms: relaxed pose, IK to the handle, blended by weight w
    const wIn = smooth(seg(t, ...T.reach)), wOut = 1 - smooth(seg(t, ...T.relax));
    const w = Math.min(wIn, wOut);
    const onto = smooth(seg(t, ...T.onto)) * (1 - smooth(seg(t, ...T.lift)));
    const close = smooth(seg(t, ...T.close)) * (1 - smooth(seg(t, ...T.open)));
    state.w = w;
    yawQ.setFromAxisAngle(V(0, 1, 0), b.yaw);
    bot.relaxArms(0);
    for (const [S] of sides) armJoints(S).forEach((j, i) => { relaxQ[S][i] = j.quaternion.clone(); });
    if (w > 0) {
      for (const [S, s, gx] of sides) {
        const bar = V(gx, H.y, H.z).applyMatrix4(cart.group.matrixWorld);
        const pre = V(0.0, 0.075, -0.07).applyQuaternion(yawQ);
        const target = bar.clone().addScaledVector(pre, 1 - onto); target.y += tune.lift * onto; target.addScaledVector(V(0, 0, 1).applyQuaternion(yawQ), tune.fwd * onto);
        const q = yawQ.clone().multiply(handQ[S]);
        const r = bot.reachTo(S, target, q, V(s * 0.55, -0.55, -0.65).applyQuaternion(yawQ));
        state.err[S] = r.error;
        armJoints(S).forEach((j, i) => { ikQ[S][i] = j.quaternion.clone(); });
        armJoints(S).forEach((j, i) => { j.quaternion.copy(relaxQ[S][i]).slerp(ikQ[S][i], w); });
        bot.setGrip(S, 0.32 * (1 - w) + w * (0.05 + (tune.wrap - 0.05) * close), 'wrap');
      }
    } else state.err.L = state.err.R = 0;
    bot.root.updateMatrixWorld(true);
  }
  stage.post.bokeh.uniforms.aperture.value = 0.0011; stage.post.bokeh.uniforms.maxblur.value = 0.005;
  stage.onTime(pose);
  stage.setTime(0);

  // ---------------------------------------------------------------- measurements (tools only)
  const debug = {
    T, basePath, cartZ, tune,
    fingerDist(t) { stage.setTime(t); const o = {}; for (const [S, , gx] of sides) { const bar = V(gx, H.y, H.z).applyMatrix4(cart.group.matrixWorld); o[S] = ['index', 'middle', 'ring', 'little'].map((f) => [1, 2, 3].map((k) => { const p = bot.joints[`${f}_${S}_${k}`].localToWorld(V(0, k === 3 ? -0.018 : -0.012, 0)); return +(Math.hypot(p.y - bar.y, p.z - bar.z) * 1000).toFixed(0); }).join('/')).join(' '); } return o; },
    measure(fps = 60) {
      const n = Math.round(LOOP * fps), out = { maxReachErrHold: 0, maxHandHandleErrPush: 0, peakBaseSpeed: 0, peakBaseSpeedT: 0, peakCartSpeed: 0, peakBaseAccel: 0, peakYawRate: 0, fingers: { min: 9, max: 0 } };
      let prev = null, prevV = 0;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * LOOP * 0.99999;
        stage.setTime(t);
        const b = basePath(t);
        if (prev) {
          const dt = LOOP / n, v = Math.hypot(b.x - prev.x, b.z - prev.z) / dt;
          if (v > out.peakBaseSpeed) { out.peakBaseSpeed = v; out.peakBaseSpeedT = t; }
          out.peakBaseAccel = Math.max(out.peakBaseAccel, Math.abs(v - prevV) / dt); prevV = v;
          out.peakYawRate = Math.max(out.peakYawRate, Math.abs(b.yaw - prev.yaw) / dt);
          out.peakCartSpeed = Math.max(out.peakCartSpeed, Math.abs(cartZ(t) - cartZ(t - dt)) / dt);
        }
        prev = b;
        const holding = t >= T.close[1] && t <= T.open[0];
        if (state.w >= 0.999) out.maxReachErrHold = Math.max(out.maxReachErrHold, state.err.L, state.err.R);
        if (holding) {
          // grip point to its target on the bar, after blending
          for (const [S, , gx] of sides) {
            const bar = V(gx, H.y, H.z).applyMatrix4(cart.group.matrixWorld);
            const g = bot.joints[`grip_${S}`].getWorldPosition(tmp);
            out.maxHandHandleErrPush = Math.max(out.maxHandHandleErrPush, g.distanceTo(bar));
            // fingertip distance to the bar axis
            for (const f of ['index', 'middle', 'ring', 'little']) {
              const tip = bot.joints[`${f}_${S}_3`].localToWorld(V(0, -0.018, 0));
              const dAxis = Math.hypot(tip.y - bar.y, tip.z - bar.z);
              out.fingers.min = Math.min(out.fingers.min, dAxis); out.fingers.max = Math.max(out.fingers.max, dAxis);
            }
          }
        }
      }
      const cam = (t) => { stage.setTime(t); return [...stage.camera.position.toArray(), ...stage.camera.quaternion.toArray()]; };
      const a = cam(0), z = cam(LOOP);
      out.cameraSeam = Math.max(...a.map((v, i) => Math.abs(v - z[i])));
      const robotAt = (t) => { stage.setTime(t); return basePath(wrap(t, LOOP)); };
      out.robotAt0 = robotAt(0); out.robotAtEnd = robotAt(LOOP - 1e-4);
      stage.setTime(0);
      return out;
    },
  };
  return Object.assign(stage, { LOOP, debug, bot, cart, hardware: HARDWARE });
}
