/**
 * Motion and cord plan for "datacentre-cables": where the moved plug is, where each hand goes, and the shape of
 * the moved cord, all as pure functions of t (loop LOOP). No IK here; the scene applies it.
 *
 * Half cycle (HALF = 5.5 s), from port P0 to port P1 (A -> B, then B -> A):
 *   0.00-1.00  right hand from rest in front of P0 to the plug (curved approach, last 3.5 cm straight in)
 *   1.00-1.30  pinch closes on the plug body (thumb on the latch, index under the body)
 *   1.30-1.50  thumb presses the push latch
 *   1.50-2.00  pull straight out 30 mm
 *   2.00-3.40  carry, cord trailing: out to about 90 mm, across, to 35 mm in front of P1
 *   3.40-3.90  push home
 *   3.90-4.15  pinch opens
 *   4.15-4.45  hand slides back to the boot; 4.45-4.65 pinches it; 4.65-4.95 light tug (3 mm); 4.95-5.10 opens
 *   5.10-5.50  back to rest in front of P1
 */
import * as THREE from 'three';
import { minJerk, clamp, wrap, smooth } from '../stage/timeline.js';

export const LOOP = 11.0, HALF = LOOP / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const OPEN = 0.74;
const seg = (u, a, b) => minJerk((u - a) / (b - a));

export function createPlan({ A, B, grip, anchor, anchorDir, cordFree = 0.3, lead = 0.028, cordStart = 0.062, face, keepOut }) {
  const Z = V(0, 0, 1);
  const rest = (P) => P.clone().add(V(0.03, -0.02, 0.1));
  const pre = (P) => P.clone().add(grip).add(V(0, 0.004, 0.035));
  const graspAt = (P) => P.clone().add(grip);
  const bootAt = (P) => P.clone().add(V(0, 0.0003, 0.044));
  const ends = (t) => { const tt = wrap(t, LOOP), h = tt < HALF ? 0 : 1; return { u: tt - h * HALF, P0: h ? B : A, P1: h ? A : B, h }; };

  // carry path: Catmull-Rom through a few points, parameterised by arc length, timed by minimum jerk
  const carryCurve = {};
  function carry(h) {
    if (carryCurve[h]) return carryCurve[h];
    const P0 = h ? B : A, P1 = h ? A : B, d = P1.clone().sub(P0);
    const c = new THREE.CatmullRomCurve3([
      P0.clone().addScaledVector(Z, 0.03), P0.clone().add(V(d.x * 0.12, 0.006, 0.075)), P0.clone().add(V(d.x * 0.5, 0.014, 0.095)),
      P0.clone().add(V(d.x * 0.88, 0.006, 0.08)), P1.clone().addScaledVector(Z, 0.035)], false, 'centripetal');
    c.arcLengthDivisions = 400; return (carryCurve[h] = c);
  }
  const approachCurve = {};
  function approach(P, key) {
    if (approachCurve[key]) return approachCurve[key];
    const c = new THREE.CatmullRomCurve3([rest(P), rest(P).lerp(pre(P), 0.55).add(V(0.004, 0.006, 0.004)), pre(P), graspAt(P)], false, 'centripetal');
    c.arcLengthDivisions = 200; return (approachCurve[key] = c);
  }

  /** Plug origin (seat plane centre) and whether it is in a port. */
  function plug(t) {
    const { u, P0, P1, h } = ends(t);
    if (u < 1.5) return { pos: P0.clone(), seated: P0, out: 0 };
    if (u < 2.0) { const d = 0.03 * seg(u, 1.5, 2.0); return { pos: P0.clone().addScaledVector(Z, d), seated: d < 0.004 ? P0 : null, out: d }; }
    if (u < 3.4) return { pos: carry(h).getPointAt(seg(u, 2.0, 3.4)), seated: null, out: 1 };
    if (u < 3.9) { const d = 0.035 * (1 - seg(u, 3.4, 3.9)); return { pos: P1.clone().addScaledVector(Z, d), seated: d < 0.004 ? P1 : null, out: d }; }
    return { pos: P1.clone(), seated: P1, out: 0 };
  }

  /** Right hand: pinch-point target, pinch amount, which closed pinch it is placed for (0 plug, 1 boot), latch press. */
  function right(t) {
    const { u, P0, P1, h } = ends(t);
    let pos, amount = OPEN, which = 0, press = 0;
    if (u < 1.0) pos = approach(P0, 'a' + h).getPointAt(seg(u, 0, 1.0));
    else if (u < 3.9) pos = plug(t).pos.add(grip);
    else if (u < 4.15) pos = graspAt(P1);
    else if (u < 4.45) { const k = seg(u, 4.15, 4.45); pos = graspAt(P1).lerp(bootAt(P1), k).add(V(0, 0.004 * Math.sin(Math.PI * k), 0.006 * Math.sin(Math.PI * k))); which = k; }
    else if (u < 5.1) { pos = bootAt(P1).addScaledVector(Z, u > 4.65 && u < 4.95 ? 0.003 * Math.sin(Math.PI * (u - 4.65) / 0.3) : 0); which = 1; }
    else { const k = seg(u, 5.1, 5.5); pos = bootAt(P1).lerp(rest(P1), k); which = 1 - k; }
    // pinch amount
    if (u < 1.0) amount = OPEN; else if (u < 1.3) amount = OPEN + (0.94 - OPEN) * seg(u, 1.0, 1.3);
    else if (u < 3.9) amount = 0.94; else if (u < 4.15) amount = 0.94 - (0.94 - OPEN) * seg(u, 3.9, 4.15);
    else if (u < 4.45) amount = OPEN; else if (u < 4.65) amount = OPEN + (1 - OPEN) * seg(u, 4.45, 4.65);
    else if (u < 4.95) amount = 1.0; else if (u < 5.1) amount = 1.0 - (1 - OPEN) * seg(u, 4.95, 5.1); else amount = OPEN;
    if (u >= 1.3 && u < 2.15) press = u < 1.5 ? seg(u, 1.3, 1.5) : u < 2.0 ? 1 : 1 - seg(u, 2.0, 2.15);
    amount += 0.03 * press;
    return { pos, amount, which, press, u, h };
  }

  /** Where the robot looks. */
  function look(t) {
    const { u, P0, P1 } = ends(t), k = smooth((u - 1.9) / 1.2);
    const p = P0.clone().lerp(P1, k); p.y += 0.004; return p;
  }

  /** Left hand on the bundle: settles at the start of each half, eases off a little at its end. Returns offset 0..1 (1 = backed off). */
  function leftOff(t) { const { u } = ends(t); return u < 0.5 ? 1 - seg(u, 0, 0.5) : u > 5.0 ? seg(u, 5.0, 5.5) : 0; }

  /** Link light state of a port: dark while empty, back on `delay` s after the plug is seated. */
  function linkUp(P, t, delay = 0.85) {
    const { u, P0, P1 } = ends(t);
    if (P === P0) return u < 1.58; // goes dark as the plug leaves
    if (P === P1) return u > 3.9 + delay;
    return false;
  }

  // ---------------------------------------------------------- cord
  const leadEnd = (p) => p.clone().addScaledVector(Z, cordStart + lead);
  /** Swing of the free cord: damped pendulum response to the acceleration of the lead end (pure function of t). */
  const W = 6.2, ZETA = 0.22, WD = W * Math.sqrt(1 - ZETA * ZETA), DS = 1 / 90, NS = Math.round(2.6 / DS), HH = 1 / 240;
  function swing(t) {
    const x = V(0, 0, 0), a = V(0, 0, 0);
    for (let i = 1; i < NS; i++) {
      const s = i * DS, tt = t - s;
      const p0 = plug(tt - HH).pos, p1 = plug(tt).pos, p2 = plug(tt + HH).pos;
      a.copy(p0).add(p2).addScaledVector(p1, -2).multiplyScalar(1 / (HH * HH));
      if (a.lengthSq() === 0) continue;
      const hgt = Math.exp(-ZETA * W * s) * Math.sin(WD * s) / WD;
      x.addScaledVector(a, -hgt * DS);
    }
    return x;
  }
  const bez = (P0, P1, P2, P3, s, out) => {
    const k = 1 - s; return out.set(0, 0, 0).addScaledVector(P0, k * k * k).addScaledVector(P1, 3 * k * k * s).addScaledVector(P2, 3 * k * s * s).addScaledVector(P3, s * s * s);
  };
  const NF = 46, tmp = V(0, 0, 0);
  function bezLen(P0, P1, P2, P3) { let L = 0; const a = P0.clone(); for (let i = 1; i <= 40; i++) { bez(P0, P1, P2, P3, i / 40, tmp); L += tmp.distanceTo(a); a.copy(tmp); } return L; }

  /** Polyline of the moved cord from inside the boot to the anchor on the bundle. */
  function cord(t, out = []) {
    const p = plug(t).pos, S = leadEnd(p), sw = swing(t).multiplyScalar(0.9);
    const h1 = 0.05, h2 = 0.035;
    const make = (sag) => {
      const P1 = S.clone().addScaledVector(Z, h1).add(V(0, -sag, 0)).addScaledVector(sw, 0.8);
      const P2 = anchor.clone().addScaledVector(anchorDir, h2).add(V(0, -sag * 0.9, 0)).addScaledVector(sw, 0.8);
      return [S, P1, P2, anchor];
    };
    let lo = 0, hi = 0.6;
    for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (bezLen(...make(mid)) < cordFree) lo = mid; else hi = mid; }
    const ctrl = make(lo);
    const pts = [p.clone().addScaledVector(Z, cordStart - 0.008), p.clone().addScaledVector(Z, cordStart), p.clone().addScaledVector(Z, cordStart + lead * 0.5)];
    const free = [];
    for (let i = 0; i <= NF; i++) free.push(bez(...ctrl, i / NF, V(0, 0, 0)));
    // keep it in front of the rack face, the bar and bundle, and the curtain of other cords; ends stay put
    const n = free.length;
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < n; i++) {
        const q = free[i], fromEnd = (n - 1 - i) / (n - 1) * cordFree;
        const zmin = keepOut(q.x, q.y, fromEnd);
        if (q.z < zmin) q.z = zmin;
      }
      for (let i = 2; i < n - 2; i++) free[i].lerp(tmp.copy(free[i - 1]).add(free[i + 1]).multiplyScalar(0.5), 0.35);
    }
    return pts.concat(free);
  }

  return { plug, right, look, leftOff, linkUp, cord, swing, ends, pre, rest, graspAt, bootAt, NPTS: 3 + NF + 1 };
}
