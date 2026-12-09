// Motion plan for "grocery-restock": a wheeled humanoid takes yogurt cups from the top crate on a dolly
// and places them in the shelf gap, two per loop. Pure function of t (no DOM): the scene and the node
// checks (shots/dev) both use it.
//
// Per item (5.5 s): look at the gap, hover over the crate, reach in, close the fingers (still), lift
// clear of the crate wall, carry to the gap while bending (lift down, lean in) and turning the cup face
// forward, set it on the deck front, slide it back against the stock, open, lift the fingers off, nudge
// the cup square with the fingertips, withdraw. The base shifts one facing along between items and back
// at the end, so robot and camera are exactly periodic. Hand targets are planned in world space; the cup
// is carried at the planned grip pose (so it never slips); the IK error is the reach miss.
import * as THREE from 'three';
import { cyclicTrack, cyclicMoves, wrap, clamp } from '../stage/timeline.js';
import { WORK, DOLLY } from '../environments/grocery-night-layout.js';
import { CRATE, DAIRY, crateCups } from '../props/grocery.js';

export const LOOP = 11.0;
const ITEM = LOOP / 2, PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);

export const PLAN = (() => {
  const crateY = DOLLY.top + (DOLLY.crates - 1) * CRATE.stackPitch;
  const slot = crateCups(1).slot(1, 1); // crate-local, top crate (long side along z)
  const pickBase = V(DOLLY.x + slot.x, crateY + slot.y, DOLLY.z + slot.z);
  const cupYaw0 = 0.45;            // the cup's yaw in the crate
  const psiGrasp = 0.25, rel = cupYaw0 - psiGrasp, placeYaw = 0.06;
  const psiPlace = placeYaw - rel;
  const items = [3, 4].map((col, i) => ({ col, x: WORK.colX(col), t0: i * ITEM, baseX: [-0.1, 0.0][i], slotZ: WORK.slotZ(WORK.fillSlot) }));
  return { pickBase, cupYaw0, psiGrasp, psiPlace, rel, placeYaw, items, baseZ: 0.43, crateRim: crateY + CRATE.h, deckY: WORK.deckY,
    short: 0.011,     // the cup is released this far short of its neighbour, then nudged home
    tipReach: 0.128,  // virtual cup centre to fingertip contact with the real cup's front face (open hand, fingers level)
    pitchCarry: 0.3 };
})();

// Claw grasp from above: palm on the lid, fingers forward over the far rim, thumb toward the midline.
// Hand frame (local -> world before yaw/pitch): palm normal (local +x) down, fingers (local -y) forward (-z),
// thumb (local +z) toward -x. CUP_IN_HAND: cup centre relative to the grip point, in hand-local axes.
const Q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)));
export const CUP_IN_HAND = V(0.013, -0.01, -0.005);
const CUP_H = DAIRY.cup.h;

// Item timeline (s from the item start): hover, grasp, closed, lifted, via, above slot 0, set down, slid,
// open, palm off, fingertips in front, pushed, out. The hand reaches the next hover at ITEM + hover.
const TK = { hover: 0.12, grasp: 0.55, closed: 0.88, lifted: 1.3, via: 1.92, above: 2.48, down: 2.65, slid: 3.25, open: 3.5 };
const TN = { off: 3.72, front: 4.05, push: 4.28, out: 4.82 };

// Keys are planned as the pose of the (real or virtual) cup held by the hand: [x, y (cup base), z, yaw, pitch].
function buildTracks() {
  const P = PLAN, keys = [], dy = P.deckY, pc = P.pitchCarry;
  const H = P.pickBase.clone().add(V(0, 0.1, 0));
  P.items.forEach((it) => {
    const T = it.t0, x = it.x;
    const k = (dt, p, yaw, pitch, stop = true) => keys.push({ t: T + dt, q: [p.x, p.y, p.z, yaw, pitch], stop });
    const s1 = it.slotZ + P.short;
    k(TK.hover, H, P.psiGrasp, pc);
    k(TK.grasp, P.pickBase, P.psiGrasp, pc);
    k(TK.closed, P.pickBase, P.psiGrasp, pc);
    k(TK.lifted, P.pickBase.clone().add(V(0, 0.175, 0)), P.psiGrasp, pc, false);
    k(TK.via, V(THREE.MathUtils.lerp(P.pickBase.x, x, 0.5), dy + 0.06, 0.05), (P.psiGrasp + P.psiPlace) / 2, pc, false);
    k(TK.above, V(x, dy + 0.022, WORK.slotZ(0)), P.psiPlace, pc);
    k(TK.down, V(x, dy, WORK.slotZ(0)), P.psiPlace, pc);
    k(TK.slid, V(x, dy, s1), P.psiPlace, pc);
    k(TK.open, V(x, dy, s1), P.psiPlace, pc);                                        // fingers open
    k(TN.off, V(x, dy + 0.05, s1 + 0.01), P.psiPlace, 0.1, false);                // palm off the lid
    k(TN.front, V(x, dy - 0.004, it.slotZ + P.tipReach + 0.007), 0, 0);              // fingertips 7 mm in front of the cup
    k(TN.push, V(x, dy - 0.004, it.slotZ + P.tipReach - P.short), 0, 0);           // push it home against the cup behind
    k(TN.out, V(x + 0.05, dy + 0.06, 0.03), (P.psiGrasp + 0) / 2, 0.15, false);
  });
  return cyclicTrack(keys, LOOP);
}

function itemMoves(make) { const m = []; PLAN.items.forEach((it) => m.push(...make(it.t0, it))); return m; }

export const GRIP = { closed: 0.24, style: 'wrap' };
export const PICK = { lift: 0.18, lean: 0.42, yaw: -0.3 };

export function createMotion(bot) {
  const P = PLAN, hand = buildTracks();
  const lift = cyclicMoves(itemMoves((T) => [{ t0: T + 1.15, t1: T + 2.45, to: 0.26 }, { t0: T + 4.05, t1: T + 5.3, to: PICK.lift }]), LOOP);
  const lean = cyclicMoves(itemMoves((T) => [{ t0: T + 1.15, t1: T + 2.45, to: 0.5 }, { t0: T + 4.05, t1: T + 5.3, to: PICK.lean }]), LOOP);
  const yaw = cyclicMoves(itemMoves((T) => [{ t0: T + 1.15, t1: T + 2.45, to: -0.1 }, { t0: T + 4.05, t1: T + 5.3, to: PICK.yaw }]), LOOP);
  const baseX = cyclicMoves([{ t0: 4.6, t1: 5.45, to: P.items[1].baseX }, { t0: 10.1, t1: 10.95, to: P.items[0].baseX }], LOOP);
  const steer = cyclicMoves([{ t0: 4.25, t1: 4.6, to: PI / 2 }, { t0: 5.45, t1: 5.8, to: 0 }, { t0: 9.75, t1: 10.1, to: PI / 2 }, { t0: 10.95, t1: 11.3, to: 0 }], LOOP);
  const grip = cyclicMoves(itemMoves((T) => [
    { t0: T + TK.grasp, t1: T + TK.closed, to: GRIP.closed }, { t0: T + TK.slid, t1: T + TK.open, to: 0.0 },
    { t0: T + TN.push, t1: T + TN.out, to: 0.18 }, { t0: T + 4.9, t1: T + 5.4, to: 0.0 },
  ]), LOOP);
  const headKeys = [];
  P.items.forEach((it, i) => {
    const T = it.t0, g = V(it.x, P.deckY + 0.04, WORK.slotZ(1)), nx = P.items[(i + 1) % 2], gn = V(nx.x, P.deckY + 0.04, WORK.slotZ(1));
    const c = P.pickBase.clone().add(V(0, 0.03, 0));
    headKeys.push({ t: T + 0.2, q: c.toArray(), stop: true }, { t: T + 0.95, q: c.toArray(), stop: true },
      { t: T + 1.7, q: g.toArray(), stop: true }, { t: T + 4.2, q: g.toArray(), stop: true }, { t: T + 4.9, q: gn.toArray(), stop: true });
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
    const bx = baseX(t), st = steer(t), spin = -(bx - P.items[0].baseX) / 0.068;
    bot.setBasePose(bx, P.baseZ, PI, [0, 1, 2, 3].map(() => ({ steer: st, spin })));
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

  /** Product states at t: the carried cup, the crate slot, the two cups placed this loop. */
  function cups(t, ht = handTarget(t)) {
    t = wrap(t, LOOP);
    const out = { carried: null, crateSlot: true, placed: [] };
    for (const it of P.items) {
      const tau = wrap(t - it.t0, LOOP);
      if (tau >= TK.closed && tau < TK.open) out.carried = { pos: ht.cup.clone(), yaw: ht.yaw + P.rel };
      // the crate slot is empty from the lift until the hand hovers over the crate again (next item)
      if (tau >= TK.closed && tau < ITEM + TK.hover - 0.02) out.crateSlot = false;
    }
    P.items.forEach((it) => {
      const since = t - it.t0;
      if (since < TK.open) { out.placed.push(null); return; }
      let off = P.short; // the fingertips push the cup home once they touch its front face
      if (since >= TN.push) off = 0;
      else if (since > TN.front) off = clamp(ht.cup.z - it.slotZ - P.tipReach + P.short, 0, P.short);
      out.placed.push({ pos: V(it.x, P.deckY, it.slotZ + off), yaw: P.placeYaw * off / P.short });
    });
    return out;
  }
  return { pose, cups, handTarget, LOOP };
}
