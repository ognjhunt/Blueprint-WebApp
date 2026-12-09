// Footstep planner and gait for the generic humanoid (legs). Everything is a pure function of the
// path and the options: the plan is rebuilt (and cached) from them; walk(t) only reads it.
import * as THREE from 'three';

const PI = Math.PI;
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (s) => s * s * (3 - 2 * s);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// sole geometry, in the foot frame (forward +z, ankle above the sole)
export const FOOT = { ankleY: 0.085, toe: 0.135, heel: -0.075, halfWidth: 0.045 };

/**
 * Turn waypoints into timed keyframes. waypoints: [{x, z, yaw?, wait?}]. The body first turns in
 * place to face the next segment (or to the waypoint's yaw), then walks it at `speed`.
 * Moves shorter than `sideStep` (default 0.3 m) are made without turning: side or back steps.
 */
export function pathFromWaypoints(waypoints, { speed = 0.5, turnRate = 0.7, start = 0, sideStep = 0.3 } = {}) {
  const keys = [];
  let t = start;
  let cur = { x: waypoints[0].x, z: waypoints[0].z, yaw: waypoints[0].yaw ?? 0 };
  keys.push({ t, ...cur });
  if (waypoints[0].wait) { t += waypoints[0].wait; keys.push({ t, ...cur }); }
  for (let i = 1; i < waypoints.length; i++) {
    const w = waypoints[i];
    const dx = w.x - cur.x, dz = w.z - cur.z, dist = Math.hypot(dx, dz);
    if (dist > 1e-4) {
      if (dist < sideStep) {
        // short move: keep facing, step sideways/back at a slower pace
        t += dist / (speed * 0.6); cur = { x: w.x, z: w.z, yaw: cur.yaw }; keys.push({ t, ...cur });
      } else {
        const head = Math.atan2(dx, dz);
        const dy = wrap(head - cur.yaw);
        if (Math.abs(dy) > 0.02) { t += Math.abs(dy) / turnRate; cur = { ...cur, yaw: cur.yaw + dy }; keys.push({ t, ...cur }); }
        t += dist / speed; cur = { x: w.x, z: w.z, yaw: cur.yaw }; keys.push({ t, ...cur });
      }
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
  minLen: 0.04, minTurn: 0.1, heelUp: 0.36, heelStrike: 0.1, strikeTime: 0.14, firstShift: 0.35,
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
  // opts.initFeet {L, R: {x, z, yaw}} starts the feet somewhere else than squared under the first pose
  // (a seamless loop passes the feet where the plan ends)
  const init = o.initFeet ? { L: { ...o.initFeet.L }, R: { ...o.initFeet.R } } : { L: footTarget(p0, 1, o), R: footTarget(p0, -1, o) };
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
    const tgL = footTarget(look, 1, o), tgR = footTarget(look, -1, o);
    const alt = last === 'L' ? 'R' : last === 'R' ? 'L' : null;
    let order;
    if (alt) order = [alt, last]; // once walking, alternate; but never force a foot that has nothing to do
    else {
      // starting: lead with the foot on the side of the turn / the foot further from its target
      const turn = wrap(look.yaw - (feet.L.yaw + feet.R.yaw) / 2);
      let S;
      if (Math.abs(turn) > 0.1) S = turn > 0 ? 'L' : 'R';
      else S = Math.hypot(tgL.x - feet.L.x, tgL.z - feet.L.z) >= Math.hypot(tgR.x - feet.R.x, tgR.z - feet.R.z) ? 'L' : 'R';
      order = [S, S === 'L' ? 'R' : 'L'];
    }
    let placed = null;
    for (const S of order) {
      if (!need[S]) continue;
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
      const len = Math.hypot(to.x - feet[S].x, to.z - feet[S].z), turnAmt = Math.abs(wrap(to.yaw - feet[S].yaw));
      if (len < o.minLen && turnAmt < o.minTurn) continue; // a step that would not move the foot: skip it
      placed = { side: S, t0: t, t1: t + Ts * o.swing, from: { ...feet[S] }, to, len, stance: { ...stance } };
      break;
    }
    if (!placed) { last = null; continue; }
    steps.push(placed);
    feet[placed.side] = placed.to;
    last = placed.side;
  }
  // per-step timing and foot-roll amounts
  for (let i = 0; i < steps.length; i++) {
    const k = steps[i], prev = steps[i - 1], next = steps[i + 1];
    k.first = !prev || k.t0 - prev.t1 > Ts;
    k.last = !next || next.t0 - k.t0 > Ts * 1.05;
    if (k.last) k.t1 = k.t0 + Ts * o.swing * 1.3; // the closing step settles more slowly
    k.pre = k.first ? o.firstShift : Math.max(0.06, k.t0 - prev.t1);
    k.post = k.last ? 0.35 : Math.max(0.06, next.t0 - k.t1);
    k.lift = Math.min(o.lift, 0.024 + 0.06 * k.len);
    // heel-off: how far the stepping foot trails the stance foot at lift-off; heel strike: how far it reaches ahead
    const hs = k.stance.yaw, fx = Math.sin(hs), fz = Math.cos(hs);
    const behind = (k.stance.x - k.from.x) * fx + (k.stance.z - k.from.z) * fz;
    const ahead = (k.to.x - k.stance.x) * fx + (k.to.z - k.stance.z) * fz;
    k.roll = o.heelUp * clamp01((behind - 0.04) / 0.14);
    k.strike = o.heelStrike * clamp01((ahead - 0.04) / 0.14);
  }
  // heel-rise window: inside this foot's own stance, after its last landing has settled
  const lastLand = { L: t0 - 10, R: t0 - 10 };
  for (const k of steps) {
    k.rollStart = Math.max(k.t0 - 0.45 * Ts, lastLand[k.side] + o.strikeTime + 0.02);
    if (k.rollStart > k.t0 - 0.08) k.roll = 0;
    lastLand[k.side] = k.t1;
  }
  const plan = { steps, init, T, t0, o, end: { L: { ...feet.L }, R: { ...feet.R } } };
  planCache.set(path, { key, plan });
  return plan;
}

/** ankle offset from its flat position when the foot pitches by p (heel up > 0, about the toe; < 0 about the heel) */
function rollOffset(p, yaw) {
  if (Math.abs(p) < 1e-12) return { x: 0, y: 0, z: 0 };
  const f0 = p > 0 ? -FOOT.toe : -FOOT.heel, u0 = FOOT.ankleY;
  const f = f0 * Math.cos(p) + u0 * Math.sin(p), u = u0 * Math.cos(p) - f0 * Math.sin(p);
  return { x: Math.sin(yaw) * (f - f0), y: u - u0, z: Math.cos(yaw) * (f - f0) };
}
/** world point of the sole at forward offset f for an ankle at a with yaw and pitch */
function solePoint(a, yaw, p, f) {
  const df = f * Math.cos(p) - FOOT.ankleY * Math.sin(p), du = -FOOT.ankleY * Math.cos(p) - f * Math.sin(p);
  return { x: a.x + Math.sin(yaw) * df, y: a.y + du, z: a.z + Math.cos(yaw) * df };
}

/**
 * state of both feet at time t. Per foot: x, z, yaw (flat footprint of the ankle), pitch (heel up > 0),
 * ankle {x, y, z} (where the ankle joint goes, roll included), lift, contact, phase (swing 0..1, -1 planted),
 * pivot ('toe' | 'heel' | 'flat'). Also w (0 standing .. 1 walking) and the support weights used for the
 * pelvis: load {L, R} (0..1, 1 = carries the body) and sway {L, R} (how far the pelvis leans over that foot).
 */
export function feetAt(plan, t) {
  const o = plan.o;
  const out = {};
  for (const S of ['L', 'R']) {
    const mine = plan.steps.filter((k) => k.side === S);
    let prev = null, cur = null, next = null;
    for (const k of mine) {
      if (k.t1 <= t) prev = k;
      else if (k.t0 <= t) cur = k;
      else { next = k; break; }
    }
    let st;
    if (cur) {
      const s = (t - cur.t0) / (cur.t1 - cur.t0), e = ease(s), b = ease(s);
      const pitch = cur.roll * (1 - b) - cur.strike * b;
      const o0 = rollOffset(cur.roll, cur.from.yaw), o1 = rollOffset(-cur.strike, cur.to.yaw);
      const x = cur.from.x + (cur.to.x - cur.from.x) * e, z = cur.from.z + (cur.to.z - cur.from.z) * e;
      const yaw = cur.from.yaw + wrap(cur.to.yaw - cur.from.yaw) * e;
      const lift = cur.lift * Math.sin(PI * s) ** 1.5;
      const ankle = { x: x + o0.x * (1 - b) + o1.x * b, y: FOOT.ankleY + lift + o0.y * (1 - b) + o1.y * b, z: z + o0.z * (1 - b) + o1.z * b };
      // keep the sole out of the floor while the foot changes pitch
      const lo = Math.min(solePoint(ankle, yaw, pitch, FOOT.toe).y, solePoint(ankle, yaw, pitch, FOOT.heel).y);
      const pad = Math.max(0, -lo) * Math.sin(PI * s);
      ankle.y += pad;
      const hs = cur.stance.yaw, travel = (cur.to.x - cur.from.x) * Math.sin(hs) + (cur.to.z - cur.from.z) * Math.cos(hs);
      st = { x, z, yaw, pitch, ankle, lift, contact: false, phase: s, pivot: 'air', travel };
    } else {
      const base = prev ? prev.to : plan.init[S];
      let pitch = 0;
      if (next && next.roll > 0) pitch = next.roll * smooth(next.rollStart, next.t0, t);
      if (prev && prev.strike > 0 && t < prev.t1 + o.strikeTime) pitch = -prev.strike * (1 - smooth(prev.t1, prev.t1 + o.strikeTime, t));
      const off = rollOffset(pitch, base.yaw);
      st = {
        x: base.x, z: base.z, yaw: base.yaw, pitch, lift: 0, contact: true, phase: -1,
        ankle: { x: base.x + off.x, y: FOOT.ankleY + off.y, z: base.z + off.z },
        pivot: pitch > 0 ? 'toe' : pitch < 0 ? 'heel' : 'flat',
      };
    }
    out[S] = st;
  }
  // walking weight: 1 while stepping, fades over ~0.5 s either side
  let w = 0;
  const load = { L: 0, R: 0 }, sway = { L: 0, R: 0 };
  for (const k of plan.steps) {
    const d = t < k.t0 ? k.t0 - t : t > k.t1 ? t - k.t1 : 0;
    w = Math.max(w, 1 - smooth(0, 0.55, d));
    const other = k.side === 'L' ? 'R' : 'L';
    const dur = k.t1 - k.t0;
    // load: all on the stance foot from lift-off to touch-down, shared in double support
    load[other] += smooth(k.t0 - k.pre, k.t0, t) * (1 - smooth(k.t1, k.t1 + k.post, t));
    // lateral lean over the stance foot: starts before lift-off (weight shift), eases out after landing
    sway[other] += smooth(k.t0 - k.pre - 0.1 * dur, k.t0 + 0.3 * dur, t) * (1 - smooth(k.t1 - 0.3 * dur, k.t1 + k.post + 0.1 * dur, t));
  }
  out.w = w;
  out.load = { L: clamp01(0.5 + 0.5 * (load.L - load.R)), R: clamp01(0.5 + 0.5 * (load.R - load.L)) };
  out.sway = { L: clamp01(sway.L), R: clamp01(sway.R) };
  return out;
}

export { wrap, smooth, solePoint };
