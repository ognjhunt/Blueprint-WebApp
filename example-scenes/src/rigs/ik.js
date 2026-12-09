// Numerical inverse kinematics (damped least squares) for any 6-joint chain with a tool point.
import * as THREE from 'three';
import { clamp } from '../stage/timeline.js';

function solve6(A, b) { // Gaussian elimination with partial pivoting
  const n = 6, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
/** [dx,dy,dz, rx,ry,rz] from the tool point's current world pose to target {p, q}. */
export function poseError(arm, target) {
  arm.root.updateMatrixWorld(true);
  const m = arm.tcp.matrixWorld; _p.setFromMatrixPosition(m); _q.setFromRotationMatrix(m);
  const dp = target.p.clone().sub(_p);
  const dq = target.q.clone().multiply(_q.clone().invert()); if (dq.w < 0) { dq.x *= -1; dq.y *= -1; dq.z *= -1; dq.w *= -1; }
  const s = Math.sqrt(1 - Math.min(1, dq.w * dq.w)), ang = 2 * Math.acos(Math.min(1, dq.w));
  const r = s < 1e-9 ? [0, 0, 0] : [dq.x / s * ang, dq.y / s * ang, dq.z / s * ang];
  return [dp.x, dp.y, dp.z, ...r];
}

/**
 * Solve joint angles that put the tool point at target {p: Vector3 (world), q: Quaternion (world)}.
 * seed: starting joints; rest: posture to drift toward early on (keeps elbow and wrist sensible).
 * Returns { q, err } (err = position error in metres). Leaves the arm at the solution.
 */
export function solveIK(arm, target, seed, { rest = null, iterations = 300, lambda = 0.02 } = {}) {
  let q = seed.slice();
  const set = arm.setJointsRaw || arm.setJoints; // no cable reshaping inside the loop
  for (let it = 0; it < iterations; it++) {
    set(q); const e = poseError(arm, target);
    if (Math.hypot(e[0], e[1], e[2]) + 0.1 * Math.hypot(e[3], e[4], e[5]) < 1e-6) break;
    const J = [];
    for (let i = 0; i < 6; i++) { const qq = q.slice(); qq[i] += 1e-5; set(qq); const e2 = poseError(arm, target); J.push(e.map((v, k) => (v - e2[k]) / 1e-5)); }
    const A = [...Array(6)].map((_, r) => [...Array(6)].map((_, c) => J.reduce((s, col) => s + col[r] * col[c], 0) + (r === c ? lambda * lambda : 0)));
    const y = solve6(A, e), dq = J.map((col) => col.reduce((s, v, k) => s + v * y[k], 0));
    for (let i = 0; i < 6; i++) q[i] += clamp(dq[i], -0.2, 0.2) + (rest && it < iterations / 2 ? 0.002 * (rest[i] - q[i]) : 0);
  }
  arm.setJoints(q);
  const e = poseError(arm, target);
  return { q, err: Math.hypot(e[0], e[1], e[2]) };
}

/** Target with the tool pointing straight down (world -Y) and the finger axis at `yaw` about world Y. */
export function downPose(p, yaw = 0) {
  const z = new THREE.Vector3(0, -1, 0), x = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), y = z.clone().cross(x);
  return { p: p.clone(), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
}
