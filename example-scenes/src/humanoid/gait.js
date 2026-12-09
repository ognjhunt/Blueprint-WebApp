// Footstep planner and gait for the generic humanoid (legs). Everything is a pure function of the
// path and the options: the plan is rebuilt (and cached) from them; walk(t) only reads it.
import * as THREE from 'three';

const PI = Math.PI;
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (s) => s * s * (3 - 2 * s);

/**
 * Turn waypoints into timed keyframes. waypoints: [{x, z, yaw?, wait?}]. The body first turns in
 * place to face the next segment (or to the waypoint's yaw), then walks it at `speed`.
 */
export function pathFromWaypoints(waypoints, { speed = 0.5, turnRate = 0.7, start = 0 } = {}) {
  const keys = [];
  let t = start;
  let cur = { x: waypoints[0].x, z: waypoints[0].z, yaw: waypoints[0].yaw ?? 0 };
  keys.push({ t, ...cur });
  if (waypoints[0].wait) { t += waypoints[0].wait; keys.push({ t, ...cur }); }
  for (let i = 1; i < waypoints.length; i++) {
    const w = waypoints[i];
    const dx = w.x - cur.x, dz = w.z - cur.z, dist = Math.hypot(dx, dz);
    if (dist > 1e-4) {
      const head = Math.atan2(dx, dz);
      const dy = wrap(head - cur.yaw);
      if (Math.abs(dy) > 0.02) { t += Math.abs(dy) / turnRate; cur = { ...cur, yaw: cur.yaw + dy }; keys.push({ t, ...cur }); }
      t += dist / speed; cur = { x: w.x, z: w.z, yaw: cur.yaw }; keys.push({ t, ...cur });
    }
    if (w.yaw !== undefined) {
      const dy = wrap(w.yaw - cur.yaw);
      if (Math.abs(dy) > 0.02) { t += Math.abs(dy) / turnRate; cur = { ...cur, yaw: cur.yaw + dy }; keys.push({ t, ...cur }); }
    }
    if (w.wait) { t += w.wait; keys.push({ t, ...cur }); }
  }
  return keys;
}

/** body pose at time t from keyframes [{t, x, z, yaw}] (yaw unwrapped) or a function */
export function samplePath(path, t) {
  if (typeof path === 'function') return path(t);
  if (t <= path[0].t) return { ...path[0] };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    if (t <= b.t) {
      const s = b.t > a.t ? ease((t - a.t) / (b.t - a.t)) : 1;
      return { t, x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s, yaw: a.yaw + wrap(b.yaw - a.yaw) * s };
    }
  }
  return { ...path[path.length - 1], t };
}

const DEF = {
  stepTime: 0.72, swing: 0.7, lift: 0.05, maxStep: 0.36, maxBack: 0.18, maxYaw: 0.4,
  width: 0.105, minWidth: 0.15, maxWidth: 0.3, toeOut: 0.07, lead: 1.25, posTol: 0.03, yawTol: 0.07,
};

function footTarget(pose, s, o) {
  const c = Math.cos(pose.yaw), sn = Math.sin(pose.yaw);
  // robot's left is +x at yaw 0; heading vector (sin, cos)
  return { x: pose.x + c * s * o.width, z: pose.z - sn * s * o.width, yaw: pose.yaw + s * o.toeOut };
}
function toLocal(p, ref) {
  const dx = p.x - ref.x, dz = p.z - ref.z, c = Math.cos(ref.yaw), s = Math.sin(ref.yaw);
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}
function fromLocal(l, ref) {
  const c = Math.cos(ref.yaw), s = Math.sin(ref.yaw);
  return { x: ref.x + c * l.x + s * l.z, z: ref.z - s * l.x + c * l.z };
}

const planCache = new WeakMap();
export function planSteps(path, opts = {}) {
  const o = { ...DEF, ...opts };
  const key = JSON.stringify(o);
  const cached = planCache.get(path);
  if (cached && cached.key === key) return cached.plan;
  const T = typeof path === 'function' ? (o.duration ?? 10) : path[path.length - 1].t;
  const t0 = typeof path === 'function' ? 0 : path[0].t;
  const p0 = samplePath(path, t0);
  const init = { L: footTarget(p0, 1, o), R: footTarget(p0, -1, o) };
  const feet = { L: { ...init.L }, R: { ...init.R } };
  const steps = [];
  let last = null;
  const Ts = o.stepTime;
  for (let t = t0; t < T + 4 * Ts; t += Ts) {
    const look = samplePath(path, Math.min(T, t + Ts * o.lead));
    const need = {};
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const tg = footTarget(look, s, o);
      need[S] = Math.hypot(tg.x - feet[S].x, tg.z - feet[S].z) > o.posTol || Math.abs(wrap(tg.yaw - feet[S].yaw)) > o.yawTol;
    }
    if (!need.L && !need.R) { last = null; continue; }
    let S;
    const alt = last === 'L' ? 'R' : last === 'R' ? 'L' : null;
    if (alt) S = alt; // once walking, always alternate: the trailing foot catches up
    else {
      // starting: lead with the foot on the side of the turn / the foot further from its target
      const tgL = footTarget(look, 1, o), tgR = footTarget(look, -1, o);
      const turn = wrap(look.yaw - (feet.L.yaw + feet.R.yaw) / 2);
      if (Math.abs(turn) > 0.1) S = turn > 0 ? 'L' : 'R';
      else S = Math.hypot(tgL.x - feet.L.x, tgL.z - feet.L.z) >= Math.hypot(tgR.x - feet.R.x, tgR.z - feet.R.z) ? 'L' : 'R';
    }
    const s = S === 'L' ? 1 : -1;
    const stance = feet[S === 'L' ? 'R' : 'L'];
    const tg = footTarget(look, s, o);
    // clamp in the stance foot's frame: no crossing, bounded stride and turn
    const dyaw = THREE.MathUtils.clamp(wrap(tg.yaw - stance.yaw), -o.maxYaw + 2 * s * o.toeOut, o.maxYaw + 2 * s * o.toeOut);
    const yaw = stance.yaw + dyaw;
    const ref = { x: stance.x, z: stance.z, yaw: (stance.yaw + yaw) / 2 };
    const l = toLocal(tg, ref);
    l.x = s * THREE.MathUtils.clamp(s * l.x, o.minWidth, o.maxWidth);
    l.z = THREE.MathUtils.clamp(l.z, -o.maxBack, o.maxStep);
    const p = fromLocal(l, ref);
    const to = { x: p.x, z: p.z, yaw };
    steps.push({ side: S, t0: t, t1: t + Ts * o.swing, from: { ...feet[S] }, to });
    feet[S] = to;
    last = S;
  }
  const plan = { steps, init, T, t0, o };
  planCache.set(path, { key, plan });
  return plan;
}

/** state of both feet at time t: positions (ground), yaw, lift, contact, swing phase */
export function feetAt(plan, t) {
  const out = {};
  for (const S of ['L', 'R']) {
    let st = { x: plan.init[S].x, z: plan.init[S].z, yaw: plan.init[S].yaw, lift: 0, contact: true, phase: -1 };
    for (const k of plan.steps) {
      if (k.side !== S || k.t0 > t) continue;
      if (t >= k.t1) st = { ...k.to, lift: 0, contact: true, phase: -1 };
      else {
        const s = (t - k.t0) / (k.t1 - k.t0), e = ease(s);
        st = {
          x: k.from.x + (k.to.x - k.from.x) * e, z: k.from.z + (k.to.z - k.from.z) * e,
          yaw: k.from.yaw + wrap(k.to.yaw - k.from.yaw) * e,
          lift: plan.o.lift * Math.sin(PI * s) ** 1.5, contact: false, phase: s,
        };
      }
    }
    out[S] = st;
  }
  // walking weight: 1 while stepping, fades over ~0.5 s either side
  let w = 0;
  for (const k of plan.steps) {
    const d = t < k.t0 ? k.t0 - t : t > k.t1 ? t - k.t1 : 0;
    w = Math.max(w, 1 - smooth(0, 0.55, d));
  }
  out.w = w;
  return out;
}

export { wrap, smooth };
