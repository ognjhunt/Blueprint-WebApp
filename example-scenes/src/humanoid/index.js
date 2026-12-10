// Generic humanoid: an original, unbranded humanoid robot built from code.
// Pure function of inputs: no randomness, no wall-clock time.
import * as THREE from 'three';
import { createMaterials } from './materials.js';
import * as P from './parts.js';
import { buildWheeledBase } from './wheeled.js';
import { planSteps, feetAt, samplePath, pathFromWaypoints, wrap as wrapAngle, FOOT, solePoint } from './gait.js';

const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Rest layout (metres). All joint frames are world-aligned at rest; limbs extend along -y.
export const DIMS = {
  pelvisY: 0.95, waistUp: 0.1, chestUp: 0.17, shoulderX: 0.205, shoulderUp: 0.18,
  neckUp: 0.255, headUp: 0.075, upperArm: 0.28, forearm: 0.25, hipX: 0.095, hipDown: 0.05,
  thigh: 0.41, shin: 0.405, ankleY: 0.085,
};

// Joint limits [min, max] per axis, for the LEFT side. Right side mirrors z and y (roll/yaw) axes.
const LIMITS = {
  waist: { x: [-0.25, 0.95], y: [-1.2, 1.2] },
  neck: { x: [-0.6, 0.48], y: [-1.3, 1.3] },
  shoulder: { x: [-3.0, 0.9], z: [-0.3, 2.7], y: [-1.6, 1.6] },
  elbow: { x: [-2.55, 0] },
  forearm: { y: [-1.9, 1.9] },
  wrist: { x: [-0.55, 0.55], z: [-1.2, 1.2] },
  hip: { x: [-2.2, 0.6], z: [-0.4, 0.8], y: [-0.6, 0.8] },
  knee: { x: [0, 2.4] },
  ankle: { x: [-0.9, 0.7], z: [-0.35, 0.35], y: [-0.3, 0.3] },
};

function limitsFor(type, s) {
  const L = LIMITS[type];
  const out = {};
  for (const k of Object.keys(L)) {
    const [a, b] = L[k];
    out[k] = s < 0 && (k === 'z' || k === 'y') && !['waist', 'neck'].includes(type) ? [-b, -a] : [a, b];
  }
  return out;
}

function joint(name, parent, pos, order = 'XYZ') {
  const j = new THREE.Group();
  j.name = name;
  j.position.copy(pos);
  j.rotation.order = order;
  parent.add(j);
  return j;
}

export function createHumanoid(options = {}) {
  const M = createMaterials();
  const D = DIMS;
  const root = new THREE.Group();
  root.name = 'generic-humanoid';
  const J = {};
  const lim = {};

  const wheeled = options.base === 'wheels';
  // Lower body is either two legs (default) or a wheeled base with one folding lift link.
  // Everything from the pelvis up is shared and never depends on which lower body is fitted.
  let lower = null;
  if (wheeled) lower = buildWheeledBase(M, root, joint);
  J.pelvis = joint('pelvis', wheeled ? lower.mount : root, wheeled ? V(0, lower.pelvisOffset, 0) : V(0, D.pelvisY, 0), 'YXZ');
  J.waist = joint('waist', J.pelvis, V(0, D.waistUp, 0), 'YXZ'); lim.waist = limitsFor('waist', 1);
  J.chest = joint('chest', J.waist, V(0, D.chestUp, 0), 'YXZ');
  J.neck = joint('neck', J.chest, V(0, D.neckUp, 0), 'YXZ'); lim.neck = limitsFor('neck', 1);
  J.head = joint('head', J.neck, V(0, D.headUp, 0), 'YXZ');

  J.pelvis.add(P.buildPelvis(M, wheeled));
  J.waist.add(P.buildAbdomen(M));
  J.chest.add(P.buildChest(M));
  const neckGeo = P.buildNeck(M); J.neck.add(neckGeo);
  J.head.add(P.buildHead(M));
  // neck actuator (yaw) sitting in the chest top
  const na = P.actuator(M, 0.036, 0.03, 'y', { bolts: 0, caps: [1] }); na.position.set(0, D.neckUp - 0.004, 0); J.chest.add(na);
  // waist actuator, mostly hidden
  const wa = P.actuator(M, 0.06, 0.04, 'y', { bolts: 0 }); wa.position.set(0, 0.0, 0); J.waist.add(wa);

  const sides = { L: 1, R: -1 };
  const arms = {}, legs = {};
  for (const [S, s] of Object.entries(sides)) {
    // ---- arm
    const sh = joint(`shoulder_${S}`, J.chest, V(s * D.shoulderX, D.shoulderUp, 0), 'XZY');
    const el = joint(`elbow_${S}`, sh, V(0, -D.upperArm, 0), 'XYZ');
    const fa = joint(`forearm_${S}`, el, V(0, 0, 0), 'XYZ');
    const wr = joint(`wrist_${S}`, fa, V(0, -D.forearm, 0), 'XZY');
    const hand = joint(`hand_${S}`, wr, V(0, -0.012, 0));
    J[`shoulder_${S}`] = sh; J[`elbow_${S}`] = el; J[`forearm_${S}`] = fa; J[`wrist_${S}`] = wr; J[`hand_${S}`] = hand;
    lim[`shoulder_${S}`] = limitsFor('shoulder', s); lim[`elbow_${S}`] = limitsFor('elbow', s);
    lim[`forearm_${S}`] = limitsFor('forearm', s); lim[`wrist_${S}`] = limitsFor('wrist', s);

    // shoulder pitch actuator (on chest), cap shell and upper arm on the shoulder
    const spa = P.actuator(M, 0.056, 0.064, 'x', { bands: [-0.28], bolts: 8 }); spa.position.set(s * (D.shoulderX - 0.016), D.shoulderUp, 0); J.chest.add(spa);
    sh.add(P.buildShoulderCap(M, s));
    sh.add(P.buildUpperArm(M, s));
    const ea = P.actuator(M, 0.037, 0.078, 'x', { bands: [-0.3, 0.3] }); ea.position.set(0, -D.upperArm, -0.004); sh.add(ea);
    fa.add(P.buildForearm(M, s));
    const wa2 = P.actuator(M, 0.025, 0.05, 'z', { bolts: 4 }); wa2.position.set(0, -D.forearm, 0); fa.add(wa2);
    hand.add(P.buildPalm(M, s));
    if (s > 0) fa.add(P.indicator(M, V(s * 0.0285, -0.215, 0.012), V(1, 0, 0.3)));

    // fingers
    const fingers = [];
    for (const F of P.FINGERS) {
      let parent = hand;
      const chain = [];
      let y = -P.PALM_LEN;
      for (let k = 0; k < 3; k++) {
        const jn = joint(`${F.name}_${S}_${k + 1}`, parent, k === 0 ? V(0, y, F.z) : V(0, -F.len[k - 1], 0), 'XYZ');
        jn.add(P.buildPhalanx(M, s, F.len[k], F.r * (1 - k * 0.06), k === 2));
        J[jn.name] = jn; chain.push(jn); parent = jn;
      }
      fingers.push(chain);
    }
    // thumb: base sits at the radial side of the palm, angled forward and toward the palm
    const tb = joint(`thumb_${S}_0`, hand, V(-s * 0.007, -0.034, 0.033), 'YXZ');
    tb.rotation.set(-0.2, 0, 0);
    const tbase = P.pin(M, 0.011, 0.024, 'x'); tb.add(tbase);
    const thumb = [];
    let tp = tb;
    for (let k = 0; k < 3; k++) {
      const jn = joint(`thumb_${S}_${k + 1}`, tp, k === 0 ? V(0, -0.006, 0) : V(0, -P.THUMB.len[k - 1], 0), 'XYZ');
      jn.add(P.buildPhalanx(M, s, P.THUMB.len[k], P.THUMB.r * (1 - k * 0.07), k === 2));
      J[jn.name] = jn; thumb.push(jn); tp = jn;
    }
    const grip = joint(`grip_${S}`, hand, V(-s * 0.03, -0.112, 0.01));
    J[`grip_${S}`] = grip;
    arms[S] = { s, sh, el, fa, wr, hand, fingers, thumb, tb, grip };

    if (wheeled) continue;
    // ---- leg
    const hip = joint(`hip_${S}`, J.pelvis, V(s * D.hipX, -D.hipDown, 0), 'YZX');
    const knee = joint(`knee_${S}`, hip, V(0, -D.thigh, 0));
    const ankle = joint(`ankle_${S}`, knee, V(0, -D.shin, 0), 'XZY');
    J[`hip_${S}`] = hip; J[`knee_${S}`] = knee; J[`ankle_${S}`] = ankle;
    lim[`hip_${S}`] = limitsFor('hip', s); lim[`knee_${S}`] = limitsFor('knee', s); lim[`ankle_${S}`] = limitsFor('ankle', s);
    const ha = P.actuator(M, 0.052, 0.05, 'x', { bands: [0.25] }); ha.position.set(s * 0.04, 0, 0); hip.add(ha);
    const hyaw = P.actuator(M, 0.04, 0.04, 'y', { bolts: 0 }); hyaw.position.set(0, 0.03, 0); hip.add(hyaw);
    hip.add(P.buildThigh(M, s));
    const ka = P.actuator(M, 0.043, 0.088, 'x', { bands: [-0.3, 0.3] }); knee.add(ka);
    const kc = P.buildKneeCap(M); kc.position.set(0, -0.01, 0.032); knee.add(kc);
    knee.add(P.buildShin(M, s));
    const aa = P.actuator(M, 0.034, 0.084, 'x', { bolts: 5, bands: [-0.3, 0.3] }); ankle.add(aa);
    const foot = P.buildFoot(M, s); foot.position.set(0, -(D.ankleY - P.FOOT_HALF_H), 0.0); ankle.add(foot);
    J[`foot_${S}`] = foot;
    legs[S] = { s, hip, knee, ankle };
  }

  // default stance: relaxed arms, soft knees
  const height = wheeled ? lower.height : 1.72;
  if (wheeled) Object.assign(J, lower.joints);
  const sideKey = (side) => (side === 'left' || side === 'L' ? 'L' : 'R');
  const clampJoint = (name) => {
    const L = lim[name]; if (!L) return;
    const r = J[name].rotation;
    for (const k of Object.keys(L)) r[k] = THREE.MathUtils.clamp(r[k], L[k][0], L[k][1]);
  };
  function setJoint(name, x = 0, y = 0, z = 0) {
    J[name].rotation.set(x, y, z);
    clampJoint(name);
  }

  // --------------------------------------------------------- IK
  const L1 = D.upperArm, L2 = D.forearm;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const _e = new THREE.Euler();
  /**
   * Put grip point of `side` hand at worldPosition. worldQuaternion: orientation of the hand frame
   * (at identity: fingers -y, palm toward body midline, thumb +z). elbowHint: world direction the elbow
   * should point (default: outward-back-down).
   */
  function reachTo(side, worldPosition, worldQuaternion, elbowHint) {
    const S = sideKey(side), A = arms[S], s = A.s;
    root.updateMatrixWorld(true);
    const parent = A.sh.parent;
    const invP = _m.copy(parent.matrixWorld).invert();
    const pq = parent.getWorldQuaternion(new THREE.Quaternion());
    const Sloc = A.sh.position.clone();
    const Ploc = worldPosition.clone().applyMatrix4(invP);
    // grip offset in wrist frame
    const gripOff = A.grip.position.clone().add(A.hand.position);
    let Qloc;
    if (worldQuaternion) Qloc = pq.clone().invert().multiply(worldQuaternion);
    else {
      // natural hand: fingers continue the reach direction, thumb up
      const a = Ploc.clone().sub(Sloc).normalize();
      const yA = a.clone().negate();
      const zA = V(0, 1, 0).addScaledVector(a, -a.y).normalize();
      if (zA.lengthSq() < 1e-6) zA.set(0, 0, 1);
      const xA = new THREE.Vector3().crossVectors(yA, zA).normalize();
      zA.crossVectors(xA, yA).normalize();
      Qloc = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, yA, zA));
    }
    // Solve; if the wrist had to clamp, adopt the reachable hand orientation and re-solve the
    // position with it, so the palm lands on target with the nearest feasible orientation.
    for (let iter = 0; iter < 4; iter++) {
      const Wloc = Ploc.clone().sub(gripOff.clone().applyQuaternion(Qloc));
      const v = Wloc.clone().sub(Sloc);
      let Dd = v.length();
      const n = v.clone().normalize();
      Dd = THREE.MathUtils.clamp(Dd, Math.abs(L1 - L2) + 0.02, L1 + L2 - 1e-4);
      let pole;
      if (elbowHint) pole = elbowHint.clone().applyQuaternion(pq.clone().invert());
      else pole = V(s * 0.55, -0.35, -1.0);
      pole.addScaledVector(n, -pole.dot(n));
      if (pole.lengthSq() < 1e-8) pole = V(s, 0, 0).addScaledVector(n, -n.x * s);
      pole.normalize();
      const cosA = THREE.MathUtils.clamp((L1 * L1 + Dd * Dd - L2 * L2) / (2 * L1 * Dd), -1, 1);
      const sinA = Math.sqrt(1 - cosA * cosA);
      const u = n.clone().multiplyScalar(cosA).addScaledVector(pole, sinA).normalize();
      const E = Sloc.clone().addScaledVector(u, L1);
      const W2 = Sloc.clone().addScaledVector(n, Dd);
      const f = W2.clone().sub(E).normalize();
      const flex = Math.acos(THREE.MathUtils.clamp(u.dot(f), -1, 1));
      const yAx = u.clone().negate();
      let zAx = f.clone().addScaledVector(u, -u.dot(f));
      if (zAx.lengthSq() < 1e-8) zAx = pole.clone().negate();
      zAx.normalize();
      const xAx = new THREE.Vector3().crossVectors(yAx, zAx).normalize();
      const qS = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
      A.sh.quaternion.copy(qS); // sets Euler via onChange
      A.sh.rotation.reorder('XZY');
      clampJoint(A.sh.name);
      A.el.rotation.set(-flex, 0, 0); clampJoint(A.el.name);
      // forearm roll + wrist from desired hand orientation
      A.fa.rotation.set(0, 0, 0); A.wr.rotation.set(0, 0, 0);
      root.updateMatrixWorld(true);
      const qEl = A.el.getWorldQuaternion(_q);
      const qWorld = pq.clone().multiply(Qloc);
      const rel = qEl.clone().invert().multiply(qWorld);
      _e.setFromQuaternion(rel, 'YXZ');
      A.fa.rotation.y = _e.y; A.wr.rotation.x = _e.x; A.wr.rotation.z = _e.z;
      clampJoint(A.fa.name); clampJoint(A.wr.name);
      root.updateMatrixWorld(true);
      Qloc = pq.clone().invert().multiply(A.wr.getWorldQuaternion(new THREE.Quaternion()));
    }
    root.updateMatrixWorld(true);
    const got = A.grip.getWorldPosition(new THREE.Vector3());
    const err = got.distanceTo(worldPosition);
    return { reached: err < 0.015, error: err };
  }

  // --------------------------------------------------------- grip
  function setGrip(side, amount = 0, style = 'wrap') {
    const A = arms[sideKey(side)], s = A.s;
    const a = THREE.MathUtils.clamp(amount, 0, 1);
    const curl = (jn, c) => { jn.rotation.set(0, 0, -s * c); };
    const pinch = style === 'pinch';
    const base = [0.06, 0.1, 0.06]; // relaxed natural curl
    A.fingers.forEach((chain, i) => {
      let tgt;
      if (!pinch) tgt = [1.35, 1.45, 0.95];
      else if (i === 0) tgt = [0.78, 0.72, 0.42];
      else if (i === 1) tgt = [0.95, 1.0, 0.6];
      else tgt = [1.3, 1.45, 0.95];
      const spread = (1.5 - i) * 0.04 * (1 - a);
      chain.forEach((jn, k) => curl(jn, base[k] + (tgt[k] - base[k]) * a));
      chain[0].rotation.x = spread;
    });
    // thumb: pose solved once per style so the thumb tip opposes the index finger
    const T = thumbPose(pinch ? 'pinch' : 'wrap');
    const rest = [-0.2, 0.25, 0, 0.05, 0.05, 0.05];
    const p = rest.map((r, i) => r + (T[i] - r) * a);
    A.tb.rotation.set(p[0], s * p[1], s * p[2]);
    A.thumb.forEach((jn, k) => curl(jn, p[3 + k]));
  }

  const thumbCache = {};
  function thumbPose(style) {
    if (thumbCache[style]) return thumbCache[style];
    const A = arms.L, s = 1;
    // finger targets for this style at amount 1
    const saved = A.fingers.map((c) => c.map((j) => j.rotation.clone()));
    const savedT = [A.tb.rotation.clone(), ...A.thumb.map((j) => j.rotation.clone())];
    A.fingers.forEach((chain, i) => {
      const tgt = style === 'wrap' ? [1.35, 1.45, 0.95] : i === 0 ? [0.78, 0.72, 0.42] : i === 1 ? [0.95, 1.0, 0.6] : [1.3, 1.45, 0.95];
      chain.forEach((jn, k) => jn.rotation.set(0, 0, -s * tgt[k]));
    });
    const inv = new THREE.Matrix4();
    const evalCost = (p) => {
      A.tb.rotation.set(p[0], s * p[1], s * p[2]);
      A.thumb.forEach((jn, k) => jn.rotation.set(0, 0, -s * p[3 + k]));
      A.hand.updateMatrixWorld(true);
      inv.copy(A.hand.matrixWorld).invert();
      const tT = A.thumb[2].localToWorld(V(0, -P.THUMB.len[2] + 0.006, 0)).applyMatrix4(inv);
      let c = 0;
      if (style === 'pinch') {
        const tI = A.fingers[0][2].localToWorld(V(0, -0.016, 0)).applyMatrix4(inv);
        c += (tT.distanceTo(tI) - 0.024) ** 2 * 100;
      } else {
        const tI = A.fingers[0][1].localToWorld(V(0, -0.012, 0)).applyMatrix4(inv);
        c += (tT.distanceTo(tI) - 0.02) ** 2 * 100;
      }
      if (tT.x * s > -0.012) c += (tT.x * s + 0.012) ** 2 * 200; // stay on the palm side
      for (let i = 3; i < 6; i++) c += 0.0004 * p[i] * p[i];
      return c;
    };
    const lo = [-1.4, -0.4, -0.6, 0, 0, 0], hi = [0.3, 1.9, 0.9, 1.2, 1.3, 1.1];
    let p = [-0.6, 1.0, 0.2, 0.3, 0.4, 0.3], best = evalCost(p);
    for (let step = 0.3; step > 0.004; step *= 0.6) {
      let improved = true;
      for (let guard = 0; improved && guard < 40; guard++) {
        improved = false;
        for (let i = 0; i < 6; i++) for (const d of [-step, step]) {
          const q = p.slice(); q[i] = THREE.MathUtils.clamp(q[i] + d, lo[i], hi[i]);
          const c = evalCost(q);
          if (c < best - 1e-12) { best = c; p = q; improved = true; }
        }
      }
    }
    A.fingers.forEach((c, i) => c.forEach((j, k) => j.rotation.copy(saved[i][k])));
    A.tb.rotation.copy(savedT[0]); A.thumb.forEach((j, k) => j.rotation.copy(savedT[k + 1]));
    thumbCache[style] = p;
    return p;
  }

  function lookAt(worldPosition) {
    root.updateMatrixWorld(true);
    const p = worldPosition.clone().applyMatrix4(_m.copy(J.chest.matrixWorld).invert());
    const d = p.sub(J.neck.position).sub(V(0, D.headUp + 0.06, 0));
    const yaw = Math.atan2(d.x, d.z);
    const pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z));
    J.neck.rotation.set(pitch, yaw, 0);
    clampJoint('neck');
  }

  function setTorso(yaw = 0, lean = 0) {
    J.waist.rotation.set(lean, yaw, 0);
    clampJoint('waist');
  }

  const chestY = J.chest.position.y;
  function idle(t) {
    if (wheeled) lower.idle(t);
    const b = Math.sin((t / 3.8) * PI * 2);
    const b2 = Math.sin((t / 6.1) * PI * 2 + 1.3);
    J.chest.rotation.x = 0.006 * b;
    J.chest.rotation.z = 0.002 * b2;
    J.chest.position.y = chestY + 0.0012 * b;
    J.head.rotation.x = 0.004 * b2;
    J.head.rotation.y = 0.006 * Math.sin((t / 7.3) * PI * 2);
  }

  // --------------------------------------------------------- legs: planted-foot IK and stance
  const LT = D.thigh, LS = D.shin;
  const feet = { L: { pos: V(0.1, D.ankleY, 0.0), yaw: 0.07 }, R: { pos: V(-0.1, D.ankleY, 0.0), yaw: -0.07 } };
  /** Solve one leg so its ankle sits at pos (root-local) with the sole flat (yaw footYaw). Returns {reached, error}. */
  function solveLeg(S, worldPos, footYaw = 0, footPitch = 0) {
    const hip = J[`hip_${S}`], knee = J[`knee_${S}`], ankle = J[`ankle_${S}`];
    root.updateMatrixWorld(true);
    const v = root.localToWorld(worldPos.clone()).applyMatrix4(_m.copy(J.pelvis.matrixWorld).invert()).sub(hip.position);
    const roll = Math.atan2(v.x, -v.y);
    const vy = -Math.hypot(v.x, v.y);
    let d = Math.hypot(vy, v.z);
    d = THREE.MathUtils.clamp(d, 0.2, LT + LS - 1e-4);
    const cosK = THREE.MathUtils.clamp((LT * LT + LS * LS - d * d) / (2 * LT * LS), -1, 1);
    const kneeFlex = PI - Math.acos(cosK);
    const cosB = THREE.MathUtils.clamp((LT * LT + d * d - LS * LS) / (2 * LT * d), -1, 1);
    const phi = Math.atan2(v.z, -vy);
    hip.rotation.set(-(phi + Math.acos(cosB)), 0, roll); clampJoint(hip.name);
    knee.rotation.set(kneeFlex, 0, 0); clampJoint(knee.name);
    ankle.rotation.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const qk = knee.getWorldQuaternion(new THREE.Quaternion());
    const qr = root.getWorldQuaternion(new THREE.Quaternion());
    const qf = qr.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), footYaw));
    if (footPitch) qf.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), footPitch)); // heel up > 0
    _e.setFromQuaternion(qk.invert().multiply(qf), 'XZY');
    ankle.rotation.set(_e.x, _e.y, _e.z); clampJoint(ankle.name);
    root.updateMatrixWorld(true);
    const err = ankle.getWorldPosition(new THREE.Vector3()).distanceTo(root.localToWorld(worldPos.clone()));
    return { reached: err < 0.01, error: err };
  }
  let crouch = 0;
  /**
   * setStance(crouch 0..1): knees flex ~14 deg at 0 up to a deep squat at 1, hips go back,
   * pelvis tips forward; feet stay planted. Wheeled: maps to setLift(1 - crouch).
   */
  function setStance(c = 0, opts = {}) {
    crouch = THREE.MathUtils.clamp(c, 0, 1);
    if (wheeled) { lower.setLift(1 - crouch); return { reached: true, error: 0 }; }
    const kappa = 0.26 + crouch * 1.15;
    const pitch = 0.07 + crouch * 0.32;
    const zp = -(0.018 + crouch * 0.11) + (opts.shift ?? 0);
    const dLeg = Math.sqrt(LT * LT + LS * LS + 2 * LT * LS * Math.cos(kappa));
    const hipZ = zp - D.hipDown * Math.sin(pitch);
    const dz = feet.L.pos.z - hipZ;
    J.pelvis.position.set(opts.sway ?? 0, feet.L.pos.y + Math.sqrt(Math.max(1e-6, dLeg * dLeg - dz * dz)) + D.hipDown * Math.cos(pitch), zp);
    J.pelvis.rotation.set(pitch, opts.yaw ?? 0, 0);
    const a = solveLeg('L', feet.L.pos, feet.L.yaw), b = solveLeg('R', feet.R.pos, feet.R.yaw);
    return { reached: a.reached && b.reached, error: Math.max(a.error, b.error) };
  }
  /** Move the planted feet (root-local ankle positions) and re-solve the stance. */
  function setFeet(left, right) {
    if (left) feet.L.pos.copy(left);
    if (right) feet.R.pos.copy(right);
    return setStance(crouch);
  }

  /** relaxed arms; swing (-1..1) swings them fore/aft in opposition, as in walking */
  function relaxArms(swing = 0) {
    for (const S of ['L', 'R']) {
      const s = sides[S];
      setJoint(`shoulder_${S}`, -0.1 + s * 0.16 * swing, s * 0.12, s * 0.17);
      setJoint(`elbow_${S}`, -0.32 - 0.12 * Math.max(0, -s * swing), 0, 0);
      setJoint(`forearm_${S}`, 0, s * 0.3, 0);
      setJoint(`wrist_${S}`, 0, 0, -s * 0.1);
      setGrip(S, 0.32, 'wrap');
    }
  }

  function restPose() {
    relaxArms(0);
    setTorso(0, 0);
    J.neck.rotation.set(-0.04, 0, 0);
    if (wheeled) { lower.setLift(1); return; }
    setStance(0);
  }

  // --------------------------------------------------------- walking
  /**
   * walk(t, path, options): pose the legs, pelvis and waist for time t along a ground path.
   * path: keyframes [{t, x, z, yaw}] (root-local, yaw 0 faces +z) or a function t -> {x, z, yaw}
   * (then pass options.duration). Feet are planted by a footstep plan built from the whole path,
   * so the result is a pure function of (t, path, options). Options: crouch (0..1 extra bend), lean
   * (waist pitch), torsoYaw, arms (true: swing arms; false: leave arms alone), plus planner settings
   * stepTime, lift, maxStep, maxYaw, width. Returns { feet, contacts, w, pelvis }.
   */
  function walk(t, path, options = {}) {
    if (wheeled) throw new Error('walk() needs the legged robot');
    const plan = planSteps(path, options);
    const F = feetAt(plan, t);
    const w = F.w;
    const cr = THREE.MathUtils.clamp(options.crouch ?? 0, 0, 1);
    const L = F.L, R = F.R;
    const yawMid = L.yaw + wrapAngle(R.yaw - L.yaw) / 2;
    const fx = Math.sin(yawMid), fz = Math.cos(yawMid), lx = fz, lz = -fx; // forward, left
    const mx = (L.x + R.x) / 2, mz = (L.z + R.z) / 2;
    const fwdOf = (p) => (p.x - mx) * fx + (p.z - mz) * fz;
    const latOf = (p) => (p.x - mx) * lx + (p.z - mz) * lz;
    // lateral: lean over the stance foot (and onto the first stance foot before the first step)
    const lat = (options.sway ?? 0.7) * (F.sway.L * latOf(L) + F.sway.R * latOf(R));
    // fore-aft: the body moves along the path at its own pace, kept over the loaded feet. The target is
    // averaged over +-0.15 s (still a pure function of t) so it never lurches when a foot loads or unloads.
    let ax = 0, az = 0, aw = 0, lo = 0, hi = 0;
    for (let i = -4; i <= 4; i++) {
      const tau = t + i * 0.0375, wt = 5 - Math.abs(i);
      const G = i === 0 ? F : feetAt(plan, tau);
      const gy = G.L.yaw + wrapAngle(G.R.yaw - G.L.yaw) / 2, gfx = Math.sin(gy), gfz = Math.cos(gy);
      const gmx = (G.L.x + G.R.x) / 2, gmz = (G.L.z + G.R.z) / 2;
      const P = samplePath(path, tau);
      let f = (P.x - gmx) * gfx + (P.z - gmz) * gfz, l = Infinity, h = -Infinity;
      for (const S of ['L', 'R']) {
        // a foot counts fully once it carries half the weight, and fades out as it unloads
        const m = Math.min(1, 2 * G.load[S]), ff = (G[S].x - gmx) * gfx + (G[S].z - gmz) * gfz;
        l = Math.min(l, ff + FOOT.heel * 0.5 + 0.25 * (1 - m)); h = Math.max(h, ff + FOOT.toe * 0.6 - 0.25 * (1 - m));
      }
      f = THREE.MathUtils.clamp(f, Math.min(l, h), Math.max(l, h));
      if (i === 0) { lo = l; hi = h; }
      ax += (gmx + gfx * f) * wt; az += (gmz + gfz * f) * wt; aw += wt;
    }
    let fa = fwdOf({ x: ax / aw, z: az / aw });
    fa -= 0.012 + cr * 0.11; // hips back as the body bends
    const px = mx + fx * fa + lx * lat, pz = mz + fz * fa + lz * lat;
    // counter-rotation: pelvis yaws with the swinging leg, the chest the other way
    let swingSign = 0, swingPhase = 0, armAmt = 0;
    for (const S of ['L', 'R']) if (!F[S].contact) { swingSign = S === 'L' ? 1 : -1; swingPhase = F[S].phase; armAmt = THREE.MathUtils.clamp(F[S].travel / 0.5, -0.4, 1); }
    const wobble = 0.035 * w * Math.sin(PI * swingPhase) * swingSign;
    const pitch = 0.05 + cr * 0.32;
    const qp = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yawMid + wobble, 0, J.pelvis.rotation.order));
    // height: the loaded leg keeps its knee at about 19 deg (more when crouching); an unloaded leg may
    // straighten to ~10 deg (options.kneeMin). The foot roll (heel up behind, heel strike in front) supplies the reach.
    let py = Infinity;
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const lam = F.load[S], kFree = options.kneeMin ?? 0.17;
      const kap = cr * 1.15 + (1 - w) * 0.26 + w * (kFree + (0.33 - kFree) * lam);
      const dLeg = Math.sqrt(LT * LT + LS * LS + 2 * LT * LS * Math.cos(kap));
      const h = V(s * D.hipX, -D.hipDown, 0).applyQuaternion(qp);
      const a = F[S].ankle;
      const dh = Math.hypot(px + h.x - a.x, pz + h.z - a.z);
      py = Math.min(py, a.y + Math.sqrt(Math.max(1e-4, dLeg * dLeg - dh * dh)) - h.y);
    }
    J.pelvis.position.set(px, py, pz);
    J.pelvis.quaternion.copy(qp);
    for (const S of ['L', 'R']) { const a = F[S].ankle; solveLeg(S, V(a.x, a.y, a.z), F[S].yaw, F[S].pitch); }
    // torso stays upright: undo the pelvis tilt, keep the requested lean
    J.waist.rotation.set((options.lean ?? 0) - pitch * 0.6 * (1 - cr), (options.torsoYaw ?? 0) - wobble * 0.9, 0);
    clampJoint('waist');
    if (options.arms !== false) relaxArms(w * Math.sin(PI * swingPhase) * swingSign * 0.9 * armAmt); // arms swing with forward steps, hardly on turns or back steps
    return { feet: { L: { ...L }, R: { ...R } }, contacts: { L: L.contact, R: R.contact }, w, load: F.load, pelvis: J.pelvis.position.clone(), debug: { fa, lo, hi, lat, py } };
  }

  // --------------------------------------------------------- two-hand carry
  const _box = { q: new THREE.Quaternion(), p: new THREE.Vector3() };
  function bodyYawQuat() {
    root.updateMatrixWorld(true);
    const f = V(0, 0, 1).applyQuaternion(J.pelvis.getWorldQuaternion(new THREE.Quaternion()));
    return new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(f.x, f.z));
  }
  /**
   * where a box of `size` is held when carried: level, close to the body, turning with it. The near wall
   * sits `gap` (default 0.12 m) ahead of the chest axis, a few cm off the belly; the box centre `dy`
   * (default -0.15 m) below the chest joint, so its top edge is between navel and lower chest and the
   * forearms are about level with the upper arms hanging.
   */
  function carryPose(size = { x: 0.4, y: 0.25, z: 0.6 }, opts = {}) {
    const sz = Array.isArray(size) ? { x: size[0], y: size[1], z: size[2] } : size;
    const q = bodyYawQuat();
    root.updateMatrixWorld(true);
    const c = J.chest.getWorldPosition(new THREE.Vector3());
    const p = c.add(V(0, opts.dy ?? -0.15, (opts.gap ?? 0.12) + sz.z / 2).applyQuaternion(q));
    return { position: p, quaternion: q };
  }
  /**
   * carry(centre, size, opts): both palms flat on the two long sides of a box (size.x across the body),
   * fingers pointing forward and down, wrapped on the wall. centre: world position of the box centre, or
   * null to hold it at carryPose(). opts: quaternion (box orientation, default level and facing with the
   * body), open 0..1 (hands spread off the walls, for approach and release), grip (finger wrap, default
   * 0.6), handY / handZ (grip point on the wall, box frame, from the centre; defaults 0.03 / -0.05).
   * Returns the box pose { position, quaternion, reached } for the scene to attach the box to.
   */
  function carry(centre, size = { x: 0.4, y: 0.25, z: 0.6 }, opts = {}) {
    const sz = Array.isArray(size) ? { x: size[0], y: size[1], z: size[2] } : size;
    const pose = centre ? { position: centre.clone(), quaternion: (opts.quaternion ?? bodyYawQuat()).clone() } : carryPose(sz, opts);
    const q = pose.quaternion;
    let ok = true;
    const open = opts.open ?? 0;
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      // palm on the outside of the wall, grip point just inside the palm surface
      const local = V(s * (sz.x / 2 + (opts.handOut ?? 0.01) + 0.07 * open), opts.handY ?? 0.03, opts.handZ ?? -0.05);
      const target = local.applyQuaternion(q).add(pose.position);
      // fingers forward and ~35 deg down, palm toward the box, thumb up on the wall
      const hq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.handPitch ?? -0.95, 0, 0)));
      const r = reachTo(S, target, hq, V(s * 0.35, -1, -0.25).applyQuaternion(q));
      ok = ok && r.reached;
      setGrip(S, (opts.grip ?? 0.35) * (1 - open), 'wrap');
    }
    return { position: pose.position, quaternion: q, reached: ok };
  }
  /** crouch and lean that bring hands to a box whose bottom rests at `height` */
  function bendFor(height) {
    return {
      crouch: THREE.MathUtils.clamp((1.0 - height) * 0.75, 0, 0.9),
      lean: THREE.MathUtils.clamp((1.12 - height) * 0.85, 0, 0.75),
    };
  }
  function surfacePose(height, sz, opts) {
    const q = opts.quaternion ?? bodyYawQuat();
    root.updateMatrixWorld(true);
    const pv = J.pelvis.getWorldPosition(new THREE.Vector3());
    const p = opts.boxPosition ? opts.boxPosition.clone()
      : V(pv.x, height + sz.y / 2, pv.z).add(V(0, 0, opts.reach ?? (0.2 + sz.z / 2)).applyQuaternion(q));
    return { position: p, quaternion: q };
  }
  /**
   * pickUpFrom(height, amount, size, opts) / setDownAt(...): amount 0 = box held at carryPose,
   * 1 = box resting on a surface at `height` (its bottom). Knees, hips and waist share the bend.
   * The box first rises straight up by opts.clearance (default 0.12 m: a 3 cm lip plus 9 cm) during the
   * first opts.clearFrac (0.4) of the move, then travels to the held pose; setDown runs the same path
   * backwards (over the surface, then straight down). clearance 0 gives a straight blend.
   * Pass opts.walk = {t, path, options} to combine with walk(); otherwise it stands (setStance).
   * opts.boxPosition fixes where the box sits on the surface (world). opts.open/grip pass to carry.
   */
  function pickUpFrom(height, amount = 1, size = { x: 0.4, y: 0.25, z: 0.6 }, opts = {}) {
    const sz = Array.isArray(size) ? { x: size[0], y: size[1], z: size[2] } : size;
    const a = THREE.MathUtils.clamp(amount, 0, 1), u = 1 - a;
    const ez = (x) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const clear = opts.clearance ?? 0.12, c = clear > 0 ? (opts.clearFrac ?? 0.4) : 0;
    const rise = c ? ez(u / c) : 0, travel = c ? ez((u - c) / (1 - c)) : ez(u);
    const e = 1 - ez(u); // how much of the bend is still in
    const b = bendFor(height);
    if (opts.walk) walk(opts.walk.t, opts.walk.path, { ...opts.walk.options, crouch: b.crouch * e, lean: b.lean * e, arms: false });
    else { setStance(b.crouch * e); J.waist.rotation.set(b.lean * e, opts.torsoYaw ?? 0, 0); clampJoint('waist'); }
    const held = carryPose(sz, opts), rest = surfacePose(height, sz, opts);
    const p = rest.position.clone().add(V(0, clear * rise, 0)).lerp(held.position, travel);
    const q = rest.quaternion.clone().slerp(held.quaternion, travel);
    return carry(p, sz, { ...opts, quaternion: q });
  }
  const setDownAt = pickUpFrom;

  restPose();

  let tris = 0;
  root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });

  const api = { root, height, base: wheeled ? 'wheels' : 'legs', joints: J, limits: lim, reachTo, setGrip, lookAt, setTorso, idle, setJoint, restPose, setStance, setFeet, relaxArms, walk: wheeled ? undefined : walk, planSteps, feetAt: (path, t, opts = {}) => feetAt(planSteps(path, opts), t), pathFromWaypoints, samplePath, carry, carryPose, pickUpFrom, setDownAt, bendFor, solveLeg: wheeled ? undefined : solveLeg, triangles: tris };
  if (wheeled) Object.assign(api, { setLift: lower.setLift, setBasePose: lower.setBasePose, drive: lower.drive, getLift: lower.getLift, setLiftForward: lower.setLiftForward, getLiftForward: lower.getLiftForward });
  return api;
}
