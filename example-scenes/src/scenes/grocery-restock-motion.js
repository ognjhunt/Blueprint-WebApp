// Motion plan for "grocery-restock": a wheeled humanoid takes yogurt cups from the top crate on a dolly
// and restocks two shelves of the dairy case, one low (deck 0.66) and one high (deck 1.30), one cup each
// per loop. Pure function of t (no DOM): the scene and the node checks (shots/dev) both use it.
//
// Per item: hover over the crate, reach in, close the fingers, lift clear of the crate wall; drive (low
// item) or rise (high item: lift up, upper body carried forward with setLiftForward) to the shelf while
// carrying; set the cup down one slot deep in the gap, pull it to the front, open, lift the hand off,
// withdraw and go back to the crate. Hand targets are planned as the pose of the held cup in world space;
// the cup is carried at the planned grip pose (so it never slips); the IK error is the reach miss.
//
// Loop closure: the crate slots and the shelf fronts are reset once per loop, each at a moment when the
// robot hides that spot from the scene camera (VANISH / REFILL below; the times were found by ray-casting from the scene camera against the robot, the held cup and the crate).
import * as THREE from 'three';
import { cyclicTrack, cyclicMoves, wrap } from '../stage/timeline.js';
import { WORK_LOW, WORK_HIGH, DOLLY } from '../environments/grocery-night-layout.js';
import { CRATE, DAIRY, crateCups } from '../props/grocery.js';

export const LOOP = 11.0;
const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);

// Base stations (x; z and yaw fixed: the robot faces the case, -z). Wheels stay steered across (crab).
export const BASE = { pick: 0.23, low: -0.24, z: 0.43 };

const TB = 5.45; // the high item's start

export const PLAN = (() => {
  const crateY = DOLLY.top + (DOLLY.crates - 1) * CRATE.stackPitch;
  const cc = crateCups(1), sl = (i, j) => { const s = cc.slot(i, j); return V(DOLLY.x + s.x, crateY + s.y, DOLLY.z + s.z); };
  const cupYaw0 = 0.45, psiGrasp = 0.25, rel = cupYaw0 - psiGrasp, placeYaw = 0.04;
  const mk = (W, t0, slot, base, pitch, via, out, back) => ({
    W, t0, slot, base, pitch, x: W.colX(W.spot), deckY: W.deckY,
    zSet: W.slotZ(1), zFront: W.slotZ(0), via, out, back,
  });
  const items = [ // via: carry waypoint; out: withdrawn from under the shelf; back: on the way to the crate
    mk(WORK_LOW, 0, [1, 2], BASE.low, 0.3, V(0.25, 0.8, 0.1), V(-0.12, 0.73, 0.05), null),
    mk(WORK_HIGH, TB, [2, 3], BASE.pick, 0.12, V(0.56, 1.1, -0.04), V(0.66, 1.2, -0.06), V(0.66, 0.8, 0.22)),
  ];
  items.forEach((it) => { it.pickBase = sl(...it.slot); });
  items[1].peel = 0.07; // the high item's cup leaves its slot along the camera ray first
  items[1].pre = V(items[1].x + 0.05, 1.335, -0.15);
  return { items, cupYaw0, psiGrasp, rel, placeYaw, psiPlace: placeYaw - rel, crateY, crateRim: crateY + CRATE.h };
})();

const Q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)));
export const CUP_IN_HAND = V(0.013, -0.01, -0.005);
const CUP_H = DAIRY.cup.h;
// from a crate slot toward the scene camera: a cup moved along this hides the slot it came from
const TOWARD_CAMERA = V(1.01, 0.93, 1.04).normalize();

// Item timeline (s from the item start). hover over the crate slot, grasp, closed, lifted clear, via,
// above the set-down slot, down, pulled to the front, open, hand off, withdrawn.
const TK = { hover: 0, grasp: 0.42, closed: 0.72, peel: 0.86, lifted: 1.08, via: 1.75, pre: 2.15, above: 2.4, down: 2.58, front: 3.1, open: 3.3, off: 3.55, out: 4.05, back: 4.85 };
export const TIMES = TK;

export const GRIP = { closed: 0.24, style: 'wrap' };
export const PICK = { lift: 0.2, lean: 0.4, yaw: -0.26, fwd: 0 };
const AT = [ // body at the shelf, per item
  { lift: 0.28, lean: 0.5, yaw: 0.02, fwd: 0 },
  { lift: 0.82, lean: 0.0, yaw: -0.1, fwd: 0.2 },
];

// When the shelf cups placed last loop disappear and the crate slots fill again (s, loop time).
export const VANISH = [9.5, TB + 2.0];   // low cup (hidden behind the risen robot), high cup (behind the next cup lined up in front of it)
export const REFILL = [TB + 0.9, TB + 0.78]; // slot A (behind the arm reaching for B), slot B (behind its own cup leaving along the camera ray)

function buildHand() {
  const P = PLAN, keys = [];
  P.items.forEach((it) => {
    const T = it.t0, x = it.x, dy = it.deckY, pc = it.pitch;
    const k = (dt, p, yaw, pitch, stop = true) => keys.push({ t: T + dt, q: [p.x, p.y, p.z, yaw, pitch], stop });
    const pb = it.pickBase;
    k(TK.hover, pb.clone().add(V(0, 0.1, 0)), P.psiGrasp, 0.3);
    k(TK.grasp, pb, P.psiGrasp, 0.3);
    k(TK.closed, pb, P.psiGrasp, 0.3);
    if (it.peel) k(TK.peel, pb.clone().addScaledVector(TOWARD_CAMERA, it.peel), P.psiGrasp, 0.3, false);
    k(TK.lifted, pb.clone().add(V(-0.01, 0.18, -0.07)), P.psiGrasp, 0.3, false);
    k(TK.via, it.via, (P.psiGrasp + P.psiPlace) / 2, (0.3 + pc) / 2, false);
    if (it.pre) k(TK.pre, it.pre, P.psiPlace, pc); // lined up in front of the gap
    k(TK.above, V(x, dy + 0.025, it.zSet), P.psiPlace, pc);
    k(TK.down, V(x, dy, it.zSet), P.psiPlace, pc);
    k(TK.front, V(x, dy, it.zFront), P.psiPlace, pc);
    k(TK.open, V(x, dy, it.zFront), P.psiPlace, pc);
    k(TK.off, V(x, dy + 0.045, it.zFront - 0.01), P.psiPlace, pc * 0.5, false);
    k(TK.out, it.out, P.psiPlace * 0.5, 0.2, false);
    if (it.back) k(TK.back, it.back, P.psiGrasp, 0.3, false);
  });
  return cyclicTrack(keys, LOOP);
}

export function createMotion(bot) {
  const P = PLAN, hand = buildHand(), [A, B] = P.items;
  const body = (key) => cyclicMoves([
    { t0: A.t0 + 0.95, t1: A.t0 + 2.45, to: AT[0][key] }, { t0: A.t0 + 3.5, t1: B.t0 - 0.05, to: PICK[key] },
    { t0: B.t0 + 0.7, t1: B.t0 + 2.3, to: AT[1][key] }, { t0: B.t0 + 3.5, t1: LOOP - 0.05, to: PICK[key] },
  ], LOOP);
  const lift = body('lift'), lean = body('lean'), yaw = body('yaw'), fwd = body('fwd');
  const baseX = cyclicMoves([{ t0: A.t0 + 0.95, t1: A.t0 + 2.4, to: BASE.low }, { t0: A.t0 + 3.55, t1: B.t0 - 0.1, to: BASE.pick }], LOOP);
  const grip = cyclicMoves(P.items.flatMap((it) => [
    { t0: it.t0 + TK.grasp, t1: it.t0 + TK.closed, to: GRIP.closed }, { t0: it.t0 + TK.front, t1: it.t0 + TK.open, to: 0.0 },
  ]), LOOP);
  const headKeys = [];
  P.items.forEach((it) => {
    const T = it.t0, s = it.pickBase.clone().add(V(0, 0.03, 0)), g = V(it.x, it.deckY + 0.04, it.zSet);
    headKeys.push({ t: T - 0.35, q: s.toArray(), stop: true }, { t: T + 0.8, q: s.toArray(), stop: true },
      { t: T + 1.6, q: g.toArray(), stop: true }, { t: T + 3.6, q: g.toArray(), stop: true });
  });
  const head = cyclicTrack(headKeys, LOOP);

  const q = [0, 0, 0, 0, 0], h = [0, 0, 0];
  const qY = new THREE.Quaternion(), qX = new THREE.Quaternion(), UP = V(0, 1, 0), XA = V(1, 0, 0);
  const handTarget = (t) => {
    hand(t, q);
    const quat = qY.setFromAxisAngle(UP, q[3]).clone().multiply(qX.setFromAxisAngle(XA, -q[4])).multiply(Q0);
    const cup = V(q[0], q[1], q[2]);
    const p = cup.clone().add(V(0, CUP_H / 2, 0)).sub(CUP_IN_HAND.clone().applyQuaternion(quat));
    return { p, cup, yaw: q[3], pitch: q[4], quat };
  };
  const chestLocal = V(0.25, -0.43, 0.2);

  /** Pose the robot at t. Returns the planned hand target and the reach errors. */
  function pose(t) {
    t = wrap(t, LOOP);
    const bx = baseX(t), spin = -(bx - BASE.pick) / 0.068;
    bot.setBasePose(bx, BASE.z, PI, [0, 1, 2, 3].map(() => ({ steer: PI / 2, spin })));
    bot.setLiftForward(fwd(t));
    bot.setLift(lift(t));
    bot.setTorso(yaw(t), lean(t));
    head(t, h); bot.lookAt(V(h[0], h[1], h[2]));
    const ht = handTarget(t);
    const rR = bot.reachTo('R', ht.p, ht.quat);
    bot.setGrip('R', grip(t), GRIP.style);
    const chest = bot.joints.chest; bot.root.updateMatrixWorld(true);
    const lt = chest.localToWorld(chestLocal.clone());
    const cq = chest.getWorldQuaternion(new THREE.Quaternion());
    const rL = bot.reachTo('L', lt, null, V(1, -0.6, -0.5).applyQuaternion(cq));
    bot.setGrip('L', 0.3, 'wrap');
    return { hand: ht, errR: rR.error, errL: rL.error };
  }

  // is loop time t inside the cyclic window [a, b)?
  const inWin = (t, a, b) => { const d = wrap(t - a, LOOP), w = wrap(b - a, LOOP); return d < w; };

  /** Product states at t: the carried cup, the two crate slots, the two shelf cups. */
  function cups(t, ht = handTarget(t)) {
    t = wrap(t, LOOP);
    const out = { carried: null, crate: [], placed: [] };
    P.items.forEach((it, i) => {
      const g = it.t0 + TK.closed, o = it.t0 + TK.open;
      if (inWin(t, g, o)) out.carried = { pos: ht.cup.clone(), yaw: ht.yaw + P.rel };
      out.crate.push(!inWin(t, g, REFILL[i]));          // gone from the grasp until its refill
      out.placed.push(inWin(t, o, VANISH[i]) ? { pos: V(it.x, it.deckY, it.zFront), yaw: P.placeYaw } : null);
    });
    return out;
  }
  return { pose, cups, handTarget, LOOP };
}
