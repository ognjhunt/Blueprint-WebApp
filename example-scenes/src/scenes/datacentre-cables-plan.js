/**
 * Motion and cord plan for "datacentre-cables": where the moved plug is, where each hand goes, and the shape of
 * the moved cord, all as pure functions of t (loop LOOP). No IK here; the scene applies it.
 *
 * Half cycle (HALF = 5.5 s), from port P0 to port P1 (A -> B, then B -> A), the ports about 36 cm apart:
 *   0.00-0.90  right hand from rest (well back from P0) to the plug (curved approach, last 3.5 cm straight in)
 *   0.90-1.15  pinch closes on the plug body (thumb on the latch, index under the body)
 *   1.15-1.35  thumb presses the push latch
 *   1.35-1.75  pull straight out 30 mm
 *   1.75-3.95  carry in an arc out from the rack face, cord trailing, to 35 mm in front of P1
 *   3.95-4.40  push home
 *   4.40-4.60  pinch opens
 *   4.60-5.50  hand back to rest, well clear of P1
 */
import * as THREE from 'three';
import { minJerk, clamp, wrap, smooth } from '../stage/timeline.js';

export const LOOP = 11.0, HALF = LOOP / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const OPEN = 0.74;
const seg = (u, a, b) => clamp(minJerk((u - a) / (b - a)), 0, 1); // clamped: getPointAt must not see 1 + 1e-16

export function createPlan({ A, B, grip, anchor, anchorDir, cordFree = 0.3, lead = 0.028, cordStart = 0.062, face, keepOut }) {
  const Z = V(0, 0, 1);
  const rest = (P) => P.clone().add(V(0.06, -0.07, 0.16));
  const pre = (P) => P.clone().add(grip).add(V(0, 0.012, 0.035)); // a little high, so the open index passes over the cord
  const graspAt = (P) => P.clone().add(grip);
  const bootAt = (P) => P.clone().add(V(0, 0.0003, 0.044));
  const ends = (t) => { const tt = wrap(t, LOOP), h = tt < HALF ? 0 : 1; return { u: tt - h * HALF, P0: h ? B : A, P1: h ? A : B, h }; };

  // carry path: Catmull-Rom through a few points, parameterised by arc length, timed by minimum jerk
  const carryCurve = {};
  function carry(h) {
    if (carryCurve[h]) return carryCurve[h];
    const P0 = h ? B : A, P1 = h ? A : B, d = P1.clone().sub(P0);
    const c = new THREE.CatmullRomCurve3([
      P0.clone().addScaledVector(Z, 0.03), P0.clone().add(V(d.x * 0.1, d.y * 0.1 + 0.012, 0.09)), P0.clone().add(V(d.x * 0.5, d.y * 0.5 + 0.035, 0.15)),
      P0.clone().add(V(d.x * 0.9, d.y * 0.9 + 0.012, 0.09)), P1.clone().addScaledVector(Z, 0.035)], false, 'centripetal');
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
    if (u < 1.35) return { pos: P0.clone(), seated: P0, out: 0 };
    if (u < 1.75) { const d = 0.03 * seg(u, 1.35, 1.75); return { pos: P0.clone().addScaledVector(Z, d), seated: d < 0.004 ? P0 : null, out: d }; }
    if (u < 3.95) return { pos: carry(h).getPointAt(seg(u, 1.75, 3.95)), seated: null, out: 1 };
    if (u < 4.4) { const d = 0.035 * (1 - seg(u, 3.95, 4.4)); return { pos: P1.clone().addScaledVector(Z, d), seated: d < 0.004 ? P1 : null, out: d }; }
    return { pos: P1.clone(), seated: P1, out: 0 };
  }

  /** Right hand: pinch-point target, pinch amount, which closed pinch it is placed for (0 plug, 1 boot), latch press. */
  function right(t) {
    const { u, P0, P1, h } = ends(t);
    let pos, amount = OPEN, press = 0;
    const which = 0;
    if (u < 0.9) pos = approach(P0, 'a' + h).getPointAt(seg(u, 0, 0.9));
    else if (u < 4.4) pos = plug(t).pos.add(grip);
    else if (u < 4.6) pos = graspAt(P1);
    else { // back out of the rack first, then down: the hand stays clear of the bundle and the cord where it joins it
      const k = seg(u, 4.6, 5.5), kz = seg(u, 4.6, 5.35), g = graspAt(P1), r = rest(P1);
      pos = V(g.x + (r.x - g.x) * k, g.y + (r.y - g.y) * k, g.z + (r.z - g.z) * kz);
    }
    // pinch amount
    if (u < 0.9) amount = OPEN; else if (u < 1.15) amount = OPEN + (0.94 - OPEN) * seg(u, 0.9, 1.15);
    else if (u < 4.4) amount = 0.94; else if (u < 4.6) amount = 0.94 - (0.94 - OPEN) * seg(u, 4.4, 4.6); else amount = OPEN;
    if (u >= 1.15 && u < 1.9) press = u < 1.35 ? seg(u, 1.15, 1.35) : u < 1.75 ? 1 : 1 - seg(u, 1.75, 1.9);
    amount += 0.03 * press;
    return { pos, amount, which, press, u, h };
  }

  /** Where the robot looks: at the plug, ahead of the hand during the carry. */
  function look(t) {
    const { u, P1 } = ends(t);
    const p = plug(t + 0.25).pos; if (u > 4.6) p.lerp(P1, smooth((u - 4.6) / 0.6)); p.y += 0.004; return p;
  }

  /** Left hand on the bundle: settles at the start of each half, eases off a little at its end. Returns offset 0..1 (1 = backed off). */
  function leftOff(t) { const { u } = ends(t); return u < 0.5 ? 1 - seg(u, 0, 0.5) : u > 5.0 ? seg(u, 5.0, 5.5) : 0; }

  /** Link light state of a port: dark while empty, back on `delay` s after the plug is seated. */
  function linkUp(P, t, delay = 0.85) {
    const { u, P0, P1 } = ends(t);
    if (P === P0) return u < 1.43; // goes dark as the plug leaves
    if (P === P1) return u > 4.4 + delay;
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
