/**
 * Choreography helpers for arm rigs. All results are pure functions of t on a loop of length L.
 *
 *   solvePoses(arm, poses, order, {rest})   key poses (world {p,q}) -> joint angles, solved in order
 *   sequence(arm, start, steps, L)          [{dt, key, stop, mark}] -> { track(t,out), events }
 *   gripSchedule(moves, L)                  [{t0, t1, to}] -> g(t)  (finger angle or vacuum)
 *   attach(arm, itemMatrixWorld)            -> offset; carried(arm, offset, out) gives the item matrix
 *   settle(from, to, s)                     item drop after release: {pos, yaw, tilt} at time s since release
 */
import * as THREE from 'three';
import { cyclicTrack, cyclicMoves, wrap, clamp } from '../stage/timeline.js';

const TAU = Math.PI * 2;

/**
 * Solve a set of named world poses to joint space, each seeded from the previous so the arm stays on one
 * branch. The first pose is tried from several base angles and the best kept. Angles are unwrapped so
 * every move in `order` takes the short way round, including the last back to the first.
 */
export function solvePoses(arm, poses, order, { rest, tolerance = 2e-3, tries = 4, log = console.warn } = {}) {
  const Q = {};
  let best = null;
  for (let k = -tries; k <= tries; k++) { const sd = rest.slice(); sd[0] += k * 0.4; const r = arm.solveIK(poses[order[0]].p, poses[order[0]].q, sd, { rest }); if (!best || r.err < best.err) best = r; }
  Q[order[0]] = best.q; let seed = best.q;
  for (const k of order.slice(1)) {
    const r = arm.solveIK(poses[k].p, poses[k].q, poses[k].seedFrom ? Q[poses[k].seedFrom] : seed, { rest });
    Q[k] = r.q; seed = r.q;
    if (r.err > tolerance && log) log('IK', arm.model, k, r.err.toFixed(4));
  }
  for (let i = 1; i < order.length; i++) Q[order[i]] = Q[order[i]].map((v, j) => v + Math.round((Q[order[i - 1]][j] - v) / TAU) * TAU);
  return Q;
}

/**
 * Build a cyclic joint track from a list of steps starting at time `start` at the last step's key:
 *   { dt, key, stop = true, mark, markBefore }   move to Q[key] over dt seconds. `mark` records the arrival
 *   time in events[mark], `markBefore` the departure time. A step to the same key is a hold. The steps
 *   must end where they began (the last key) and take at most L seconds; the rest is a hold.
 */
export function sequence(Q, start, steps, L) {
  let t = start; const K = [{ t, q: Q[steps[steps.length - 1].key], stop: true }], events = { start }; // the loop starts where it ends
  for (const s of steps) {
    if (s.markBefore) events[s.markBefore] = t;
    t += s.dt; K.push({ t, q: Q[s.key], stop: s.stop !== false });
    if (s.mark) events[s.mark] = t;
  }
  const span = t - start;
  if (span > L + 1e-6) throw new Error(`sequence is ${span.toFixed(2)} s, longer than the loop (${L} s)`);
  if (Math.abs(span - L) < 1e-6) K.pop(); // last key lands on the first: same time after wrapping
  return { track: cyclicTrack(K, L), events, end: t };
}

/** Scalar schedule (finger angle, vacuum level...) from moves; periodic in L; moves may cross the wrap. */
export function gripSchedule(moves, L) {
  return cyclicMoves(moves.map((e) => ({ t0: wrap(e.t0, L), t1: wrap(e.t0, L) + (e.t1 - e.t0), to: e.to })), L);
}

/** Offset of an item from the tool point at the moment of grasp (call with the arm at the grasp pose). */
export function attach(arm, itemMatrixWorld) {
  arm.root.updateMatrixWorld(true);
  return new THREE.Matrix4().copy(arm.tcp.matrixWorld).invert().multiply(itemMatrixWorld);
}
/** World matrix of a carried item. */
export function carried(arm, offset, out = new THREE.Matrix4()) { return out.multiplyMatrices(arm.tcp.matrixWorld, offset); }

/**
 * Item settling after release, s seconds after it. from/to: {pos: Vector3, yaw}. It drops (accelerating) over
 * `fall` seconds, then rocks a little and stops. Returns {pos, yaw, tilt}.
 */
export function settle(from, to, s, { fall = 0.3, rock = 0.035 } = {}) {
  const u = clamp(s / fall), y = from.pos.y + (to.pos.y - from.pos.y) * u * u;
  const tilt = s > fall * 0.4 ? rock * Math.exp(-s * 12) * Math.sin(s * 40) : 0;
  return { pos: new THREE.Vector3(from.pos.x + (to.pos.x - from.pos.x) * u, y, from.pos.z + (to.pos.z - from.pos.z) * u), yaw: from.yaw + (to.yaw - from.yaw) * u, tilt };
}
