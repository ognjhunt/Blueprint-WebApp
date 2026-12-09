// Scene helper for cafe-cups: fit the humanoid's fingers and thumb around a vertical cylinder held in the
// palm (a paper cup, a tap handle), so the fingers close onto its surface instead of curling through it.
// Works only through public joint rotations (bot.joints); the shared humanoid files are untouched.
import * as THREE from 'three';
import { FINGERS, THUMB } from '../humanoid/parts.js';

const NAMES = FINGERS.map((f) => f.name);

/**
 * Fit a wrap around a cylinder whose axis runs along the hand's z axis through (ax, ay) in the hand frame.
 * radius: cylinder radius at the fingers. thumbAngle: where the thumb tip should rest around the axis
 * (radians, in the hand x-y plane). Returns { fingers: [[c1,c2,c3] x4], thumb: [6] } (curl amounts in the
 * sign convention of setGrip for this side).
 */
export function fitWrap(bot, side, { ax, ay, radius, thumbAngle, thumbZ = 0.02 }) {
  const S = side, s = S === 'L' ? 1 : -1, J = bot.joints, hand = J[`hand_${S}`];
  const inv = new THREE.Matrix4(), p = new THREE.Vector3();
  const local = (obj, v) => { hand.updateMatrixWorld(true); inv.copy(hand.matrixWorld).invert(); return obj.localToWorld(p.copy(v)).applyMatrix4(inv); };
  const dist = (q) => Math.hypot(q.x - ax, q.y - ay);
  const save = new Map();
  hand.traverse((o) => save.set(o, o.rotation.clone()));
  const fingers = FINGERS.map((F, i) => {
    const chain = [1, 2, 3].map((k) => J[`${NAMES[i]}_${S}_${k}`]);
    const R = radius + F.r * 0.95;
    chain.forEach((j) => j.rotation.set(0, 0, 0));
    const c = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const end = () => (k < 2 ? local(chain[k + 1], new THREE.Vector3()) : local(chain[2], new THREE.Vector3(0, -F.len[2] + 0.003, 0))).clone();
      let lo = 0, hi = 1.7;
      chain[k].rotation.set(0, 0, 0);
      if (dist(end()) <= R) { c[k] = 0; continue; }
      for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; chain[k].rotation.set(0, 0, -s * mid); if (dist(end()) > R) lo = mid; else hi = mid; }
      c[k] = hi; chain[k].rotation.set(0, 0, -s * hi);
    }
    return c;
  });
  // thumb: coordinate descent on [tb.x, tb.y, tb.z, c1, c2, c3] to put the tip on the surface at thumbAngle
  const tb = hand.getObjectByName(`thumb_${S}_0`), th = [1, 2, 3].map((k) => J[`thumb_${S}_${k}`]);
  const Rt = radius + THUMB.r * 0.95;
  const target = new THREE.Vector3(ax + Rt * Math.cos(thumbAngle), ay + Rt * Math.sin(thumbAngle), thumbZ);
  const apply = (q) => { tb.rotation.set(q[0], s * q[1], s * q[2]); th.forEach((j, k) => j.rotation.set(0, 0, -s * q[3 + k])); };
  const cost = (q) => {
    apply(q);
    const pts = [local(th[1], new THREE.Vector3()).clone(), local(th[2], new THREE.Vector3()).clone(), local(th[2], new THREE.Vector3(0, -THUMB.len[2] + 0.004, 0)).clone()];
    let c = pts[2].distanceToSquared(target) * 100;
    for (const q2 of pts) { const d = dist(q2); if (d < Rt) c += (Rt - d) ** 2 * 400; }
    for (let i = 3; i < 6; i++) c += 0.0005 * q[i] * q[i];
    return c;
  };
  const lo = [-1.6, -0.6, -0.8, 0, 0, 0], hi = [0.6, 2.0, 1.2, 1.3, 1.4, 1.2];
  let q = [-0.4, 0.8, 0.2, 0.3, 0.3, 0.3], best = cost(q);
  for (let step = 0.3; step > 0.003; step *= 0.6) {
    let improved = true;
    for (let guard = 0; improved && guard < 60; guard++) {
      improved = false;
      for (let i = 0; i < 6; i++) for (const d of [-step, step]) {
        const q2 = q.slice(); q2[i] = THREE.MathUtils.clamp(q2[i] + d, lo[i], hi[i]);
        const c = cost(q2); if (c < best - 1e-12) { best = c; q = q2; improved = true; }
      }
    }
  }
  apply(q);
  const tip = local(th[2], new THREE.Vector3(0, -THUMB.len[2] + 0.004, 0)).clone();
  for (const [o, r] of save) o.rotation.copy(r);
  return { fingers, thumb: q, thumbErr: tip.distanceTo(target) };
}

/**
 * Pose a hand between open (setGrip(side, open, 'wrap') as the start) and the fitted wrap, amount 0..1.
 * Call after bot.setGrip(side, open, 'wrap') so the open pose and finger spread come from the rig.
 */
export function applyWrap(bot, side, fit, amount) {
  const S = side, s = S === 'L' ? 1 : -1, J = bot.joints, k = THREE.MathUtils.clamp(amount, 0, 1);
  if (k <= 0) return;
  FINGERS.forEach((F, i) => [1, 2, 3].forEach((n, j) => {
    const jn = J[`${NAMES[i]}_${S}_${n}`], cur = -s * jn.rotation.z;
    jn.rotation.z = -s * (cur + (fit.fingers[i][j] - cur) * k);
    if (j === 0) jn.rotation.x *= 1 - k;
  }));
  const tb = J[`hand_${S}`].getObjectByName(`thumb_${S}_0`), q = fit.thumb;
  tb.rotation.set(tb.rotation.x + (q[0] - tb.rotation.x) * k, tb.rotation.y + (s * q[1] - tb.rotation.y) * k, tb.rotation.z + (s * q[2] - tb.rotation.z) * k);
  [1, 2, 3].forEach((n, j) => { const jn = J[`thumb_${S}_${n}`], cur = -s * jn.rotation.z; jn.rotation.z = -s * (cur + (q[3 + j] - cur) * k); });
}
