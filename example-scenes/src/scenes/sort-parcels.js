/**
 * Scene "sort-parcels": a legged humanoid at the induction station of a parcel sorter. To its right a
 * gravity chute drops parcels into a sloped steel tray; in front an induction belt runs off toward the
 * sorter. Three parcels per loop (a poly mailer, a padded paper mailer, a small box), one every LOOP/3 s:
 * the head turns to the pile, the right hand pinches a mailer by its edge, lifts it so it hangs label
 * toward the robot, the left hand takes the end and lays it on the moving belt label up (and pats the
 * poly mailer flat); the box comes label up and is carried with both hands. The tray is topped up by
 * parcels sliding down the chute. Everything is a pure function of t (loop LOOP s).
 *
 * Choreography is written on the parcels: each parcel has a pose path, and a hand that holds it follows
 * a grasp frame fixed on the parcel, so hand and parcel never drift apart.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { wrap, clamp, smooth, minJerk, cyclicTrack, cyclicMoves } from '../stage/timeline.js';
import { rng } from '../stage/rng.js';
import { createHumanoid } from '../humanoid/index.js';
import { polybag, paddedMailer, smallBox, instanceHeap, inductionBelt, chuteTray, stationPost, cardboardScrap, colorMaterial } from '../props/index.js';

export const LOOP = 11.0;
export const HARDWARE = 'The humanoid is a generic, unbranded design modelled in code; no real robot is shown. Station, belt, chute, parcels and building are modelled in code; environment light and floor texture from Poly Haven (CC0). Full list: LICENSES.md.';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const qAxis = (ax, ang) => new THREE.Quaternion().setFromAxisAngle(ax, ang);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const qBasis = (bx, by, bz) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, by, bz));

// ---------------------------------------------------------------- layout (world, metres; robot faces +z)
const T = LOOP / 3;                         // one parcel per T
const BELT = { x0: -0.3, x1: 4.6, z: 0.52, width: 0.56, top: 0.8, v: 0.2 }; // spacing v*T = 0.733 m
const TRAY = { front: -0.43, back: -1.05, z0: -0.3, z1: 0.7, chuteZ: 0.31, chuteW: 0.58, lowY: 0.8, slope: 0.22, lip: 0.06, chuteAngle: 0.86, chuteLen: 2.3, drop: 0.1, gate: true };
const PICK = { edge: -0.462, z: 0.3 };     // the next parcel comes to rest with its near edge here, behind the lip
const PRESENT = V(-0.13, 1.04, 0.37);       // a mailer hangs here while the left hand takes it
const PLACE = { x: -0.11, z: 0.42 };        // belt coordinates of a laid parcel (before the belt carries it)
const RAMP = [-0.6, -0.25];
const SUPPORT = { w: 0.15, d: 0.1, h: 0.045, reach: 0.05 }; // small box under the pick spot
const DROP = 0.02;                          // mailers are let go this far above the belt                 // the lay follows the belt: its frame speeds up over this window
const R0 = 2.75;                            // release time of the first parcel
const VISIBLE_X = 4.3;
const ROBOT = { x: -0.15, z: 0.0, yaw: -0.35 }; // stands turned toward the tray, between pick and belt; feet stay planted

// belt-frame shift for a parcel at time a relative to its release (0 before RAMP, v*(a + const) after)
function beltShift(a) {
  const [ra, rb] = RAMP, v = BELT.v;
  if (a <= ra) return 0;
  if (a >= rb) return v * (a - rb + (rb - ra) / 2);
  const u = (a - ra) / (rb - ra); // integral of smoothstep ramp
  return v * (rb - ra) * (u * u * u - 0.5 * u * u * u * u);
}

/** Pose track: keys [{t, p:Vector3, q:Quaternion, stop}] -> (t) => {p, q}; cyclic over L. */
function poseTrack(keys, L = LOOP) {
  const K = keys.map((k) => ({ ...k, tw: wrap(k.t, L) })).sort((a, b) => a.tw - b.tw);
  for (let i = 1; i < K.length; i++) if (K[i].q.dot(K[i - 1].q) < 0) K[i].q = K[i].q.clone().set(-K[i].q.x, -K[i].q.y, -K[i].q.z, -K[i].q.w);
  if (K.length > 1 && K[0].q.dot(K[K.length - 1].q) < 0) console.warn('poseTrack: quaternion sign flips across the loop seam');
  const tr = cyclicTrack(K.map((k) => ({ t: k.tw, q: [k.p.x, k.p.y, k.p.z, k.q.x, k.q.y, k.q.z, k.q.w], stop: !!k.stop })), L);
  const o = new Array(7);
  return (t) => { tr(t, o); return { p: V(o[0], o[1], o[2]), q: new THREE.Quaternion(o[3], o[4], o[5], o[6]).normalize() }; };
}

/** A non-cyclic path (key times within (-5, 5)): evaluated on a shifted clock so it never wraps. */
function shiftedTrack(keys) { const tr = poseTrack(keys.map((k) => ({ ...k, t: k.t + 5 }))); return (a) => tr(a + 5); }

// ---------------------------------------------------------------- scene
export async function createSortParcels({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'parcel-induction', loop: LOOP,
    camera: { pos: [1.4, 1.6, 2.22], target: [-0.24, 0.97, 0.2], fov: 35, focus: [-0.15, 0.95, 0.3], drift: 0.6 },
    shadow: { centre: [-0.2, 0.8, 0.1], size: 2.4 },
  });
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // ---- station
  const belt = inductionBelt(BELT); stage.content.add(belt.group);
  const tray = chuteTray({ ...TRAY }); statics.add(tray.group);
  const floorY = tray.floorY, slope = TRAY.slope, nFloor = V(Math.sin(slope), Math.cos(slope), 0);
  const post = stationPost({ yaw: -0.5, seed: 3 }); place(post, 0.78, 0, -0.32, 0, -0.55, 0); statics.add(post);
  const r = rng(23);

  // ---- parcel kinds handled this loop (order: poly mailer, padded mailer, small box)
  const kinds = [
    { kind: 'bag', make: () => polybag({ w: 0.33, d: 0.245, t: 0.042, color: 'grey', seed: 11 }), bend: 0.05, pat: true },
    { kind: 'env', make: () => paddedMailer({ w: 0.27, d: 0.18, t: 0.016, color: 'kraft', seed: 12 }), bend: 0.012 },
    { kind: 'box', make: () => smallBox({ w: 0.22, d: 0.155, h: 0.1, seed: 13 }) },
  ];

  // ---- the robot
  const bot = createHumanoid({ base: 'legs' });
  stage.robotRoot.add(bot.root);
  bot.root.position.set(ROBOT.x, 0, ROBOT.z); bot.root.rotation.y = ROBOT.yaw;
  const J = bot.joints;
  bot.root.updateMatrixWorld(true);

  // pinch geometry in the wrist frame (thumb tip, index tip, grip point), measured once on the rig
  const pinch = {};
  for (const S of ['L', 'R']) {
    bot.restPose(); bot.setGrip(S, 1, 'pinch'); bot.root.updateMatrixWorld(true);
    const inv = J[`wrist_${S}`].matrixWorld.clone().invert();
    const th = J[`thumb_${S}_3`].localToWorld(V(0, -0.016, 0)).applyMatrix4(inv);
    const ix = J[`index_${S}_3`].localToWorld(V(0, -0.014, 0)).applyMatrix4(inv);
    const grip = J[`grip_${S}`].getWorldPosition(V()).applyMatrix4(inv);
    const p = th.clone().add(ix).multiplyScalar(0.5), a = ix.clone().sub(th).normalize();
    const rr = p.clone().addScaledVector(a, -a.dot(p)).normalize();
    pinch[S] = { p, a, r: rr, grip, gap: th.distanceTo(ix) };
  }
  bot.restPose();
  /** Grasp spec for a pinch on a parcel: edge point e, axis aP (thumb -> index), reach rP (local). */
  function pinchSpec(S, e, aP, rP) {
    const P = pinch[S];
    const qh = qBasis(P.a, P.r, P.a.clone().cross(P.r)), qp = qBasis(aP, rP, aP.clone().cross(rP));
    const q = qp.multiply(qh.invert());
    const off = e.clone().sub(P.p.clone().sub(P.grip).applyQuaternion(q));
    return { q, off };
  }
  /** Grasp spec for a palm flat on the end of a box (wrap), carry style. side s: +1 left hand at +x end. */
  function boxSpec(s, size, pitch = 0.55) {
    const xh = V(1, 0, 0), yh = V(0, Math.sin(pitch), -Math.cos(pitch)), zh = xh.clone().cross(yh);
    return { q: qBasis(xh, yh, zh), off: V(s * (size.w / 2 + 0.013), 0.02, 0.0) };
  }
  const handFrom = (pose, spec) => ({ p: pose.p.clone().add(spec.off.clone().applyQuaternion(pose.q)), q: pose.q.clone().multiply(spec.q) });

  // ---- parcels: per kind, the path relative to its release time a = 0
  const relTimes = [0, 1, 2].map((k) => R0 + k * T);
  const plans = kinds.map((K, k) => {
    const sample = K.make(), size = sample.size, rest = sample.rest;
    const isBox = K.kind === 'box';
    // resting pose in the tray: on the floor, long axis across the tray; mailers label down
    const tilt = qAxis(Z, -slope);
    let qPick, zs = 1, psi = 0, px;
    if (isBox) {
      const d = V(PICK.edge - 0.13, 0, PICK.z).normalize(); psi = Math.atan2(d.x, d.z) + 0.12;
      px = PICK.edge - (size.w / 2 * Math.abs(Math.cos(psi)) + size.d / 2 * Math.abs(Math.sin(psi)));
      qPick = tilt.clone().multiply(qAxis(Y, psi));
    } else {
      px = PICK.edge - size.d / 2;
      qPick = tilt.clone().multiply(qAxis(Y, Math.PI / 2 + (k ? 0.06 : 0.1))).multiply(qAxis(X, Math.PI));
      zs = V(0, 0, 1).applyQuaternion(qPick).x > 0 ? 1 : -1; // which long edge faces the robot
    }
    let pickPos = V(px, floorY(px), PICK.z).addScaledVector(nFloor, rest + 0.001);
    // it comes to rest tipped over a small box in the pile: far edge on the tray floor, near edge raised
    {
      const toward = isBox ? V(0, 0, -1).applyQuaternion(qPick) : V(0, 0, zs).applyQuaternion(qPick);
      toward.addScaledVector(nFloor, -toward.dot(nFloor)).normalize();
      const halfD = (isBox ? size.d : size.d) / 2, beta = Math.atan2(SUPPORT.h, halfD + SUPPORT.reach);
      const pivot = pickPos.clone().addScaledVector(toward, -halfD).addScaledVector(nFloor, -rest);
      const axis = nFloor.clone().cross(toward).normalize();
      let qa = qAxis(axis, beta);
      if (pickPos.clone().addScaledVector(toward, halfD).sub(pivot).applyQuaternion(qa).dot(nFloor) < 0) qa = qAxis(axis, -beta);
      pickPos = pickPos.clone().sub(pivot).applyQuaternion(qa).add(pivot);
      qPick = qa.multiply(qPick);
    }
    const qPlace = new THREE.Quaternion(); // on the belt: length along the belt, label up
    const placeBelt = V(PLACE.x, BELT.top + rest + 0.0005, PLACE.z);
    const keys = [];
    let grasp = {};
    if (!isBox) {
      // right-hand pinch on the robot-side long edge, thumb on top; left-hand pinch on the left end, thumb on the label
      const eR = V(0, 0, zs * (size.d / 2 - 0.012)), eL = V(zs * (size.w / 2 - 0.014), 0, 0);
      grasp.R = pinchSpec('R', eR, V(0, 1, 0), V(0, 0, -zs));
      grasp.L = pinchSpec('L', eL, V(0, -1, 0), V(-zs, 0, 0));
      // hanging: held edge on top, label toward the robot
      const qPres = qBasis(V(zs, 0, 0), V(0, 0, -1), V(0, zs, 0));
      const qLay = qAxis(X, Math.PI / 2).multiply(qPres.clone());
      // lift: rotate about the held edge so the free side hangs, then carry to the hanging pose
      const edgeW = eR.clone().applyQuaternion(qPick).add(pickPos), axis = V(1, 0, 0).applyQuaternion(qPick);
      const rotAbout = (ang) => { const qa = qAxis(axis, ang); return { p: pickPos.clone().sub(edgeW).applyQuaternion(qa).add(edgeW).add(V(0, 0.07, 0)), q: qa.multiply(qPick.clone()) }; };
      let s1 = rotAbout(0.45); if (s1.p.y > rotAbout(-0.45).p.y) s1 = rotAbout(-0.45);
      const hang = PRESENT.clone();
      const mid = { p: s1.p.clone().lerp(hang, 0.55).add(V(0, 0.06, 0)), q: s1.q.clone().slerp(qPres, 0.6) };
      keys.push({ t: -2.12, p: pickPos, q: qPick, stop: true });
      keys.push({ t: -1.86, p: s1.p, q: s1.q });
      keys.push({ t: -1.45, p: mid.p, q: mid.q });
      keys.push({ t: -1.0, p: hang, q: qPres, stop: true });
      keys.push({ t: -0.62, p: hang, q: qPres, stop: true });
      // lay: tip forward over the belt (belt frame, see beltShift)
      const tip = { p: V(PLACE.x + 0.005, BELT.top + size.d * 0.5 * Math.sin(0.75) + 0.05, PLACE.z - 0.07), q: qAxis(X, Math.PI / 4).multiply(qPres.clone()) };
      keys.push({ t: -0.3, p: tip.p, q: tip.q });
      keys.push({ t: 0, p: placeBelt.clone().add(V(0, DROP, 0)), q: qLay, stop: true });
      grasp.pat = true;
      return { ...K, size, rest, isBox, pickPos, qPick, zs, qPlace: qLay, placeBelt, keys, grasp, track: shiftedTrack(keys), first: -2.12 };
    }
    grasp.L = boxSpec(1, size); grasp.R = boxSpec(-1, size);
    const lifted = { p: pickPos.clone().add(V(0.04, 0.075, 0.01)), q: qAxis(Y, psi * 1.0) };
    const midP = pickPos.clone().lerp(V(PLACE.x, 0.97, PLACE.z), 0.56).add(V(0.04, 0, -0.05)); midP.y = 0.99;
    keys.push({ t: -1.52, p: pickPos, q: qPick, stop: true });
    keys.push({ t: -1.22, p: lifted.p, q: lifted.q });
    keys.push({ t: -0.26, p: placeBelt.clone().add(V(0, 0.04, 0)), q: qPlace });
    keys.push({ t: 0, p: placeBelt, q: qPlace, stop: true });
    return { ...K, size, rest, isBox, pickPos, qPick, zs, psi, qPlace, placeBelt, keys, grasp, track: shiftedTrack(keys), first: -1.52 };
  });

  // chute arrival: the next parcel of each kind slides down while the previous one is lifted away
  const chute = tray.chute, nChute = V(Math.sin(chute.angle), Math.cos(chute.angle), 0);
  const ARR = { lead: T + 0.85, chuteT: 0.35, trayT: 0.26, settle: 0.18 };
  // the chute is backed up: parcels wait in slots behind the flap; each time one is let go the queue moves down a slot
  const QUEUE = { d1: 0.17, gap: 0.3, D: 0.45, lag: 0.15, hide: 1.8 };
  const chuteQ = (P) => qAxis(Z, -chute.angle).multiply(P.isBox ? qAxis(Y, P.psi) : qAxis(Y, Math.PI / 2 + 0.1).multiply(qAxis(X, Math.PI)));
  const onChute = (P, d) => chute.start.clone().addScaledVector(chute.dir, d).addScaledVector(nChute, P.rest + 0.003);
  function queueDist(b) { // b: seconds until this parcel is let go (> 0)
    const c = b + QUEUE.lag, k = Math.floor(c / T), f = c - k * T, slot = (j) => QUEUE.d1 + (j - 1) * QUEUE.gap;
    if (f <= T - QUEUE.D) return slot(k + 1);
    return slot(k + 2) + (slot(k + 1) - slot(k + 2)) * smooth((T - f) / QUEUE.D); // moving down one slot
  }
  const gateOpen = (t) => { const ph = wrap(t - (relTimes[0] - ARR.lead) + 0.14, T); return smooth(ph / 0.14) * (1 - smooth((ph - 0.14 - ARR.chuteT - ARR.trayT - 0.1) / 0.22)); };
  function arrivalPose(P, u) { // u: seconds since the slide started
    const qc = chuteQ(P);
    const top = onChute(P, QUEUE.d1);
    const bottom = chute.start.clone().addScaledVector(nChute, P.rest + 0.003).add(V(0.02, 0, 0));
    if (u < ARR.chuteT) { const s = (u / ARR.chuteT) ** 2; return { p: top.clone().lerp(bottom, s), q: qc }; }
    const w = clamp((u - ARR.chuteT) / ARR.trayT), s = 1 - (1 - w) ** 2;
    const p = bottom.clone().lerp(P.pickPos, s), q = qc.clone().slerp(P.qPick, smooth(w));
    const k = clamp((u - ARR.chuteT - ARR.trayT) / ARR.settle);
    if (k > 0 && k < 1) p.y += 0.006 * Math.sin(Math.PI * k) * (1 - k); // small bounce as it lands
    return { p, q };
  }
  const gDown = V(0, -1, 0);
  /** Parcel state for a kind at time a relative to its release. */
  function parcelState(P, a) {
    const st = { visible: true, p: null, q: null, bend: 0, axis: 'z', from: 0, flatten: 1 };
    const t0 = -ARR.lead;
    if (a < t0) {
      const d = queueDist(t0 - a);
      if (d > QUEUE.hide) { st.visible = false; return st; }
      st.p = onChute(P, d); st.q = chuteQ(P); return st;
    }
    if (a < t0 + ARR.chuteT + ARR.trayT + ARR.settle) {
      const ap = arrivalPose(P, a - t0); st.p = ap.p; st.q = ap.q;
    } else if (a < P.first) { st.p = P.pickPos.clone(); st.q = P.qPick.clone(); }
    else if (a <= 0) { const k = P.track(a); st.p = k.p.add(V(beltShift(a), 0, 0)); st.q = k.q; }
    else {
      st.p = P.placeBelt.clone().add(V(beltShift(a), 0, 0)); st.q = P.qPlace.clone();
      if (!P.isBox) { const tf = Math.sqrt(2 * DROP / 9.81), u = Math.min(1, a / tf); st.p.y += DROP * (1 - u * u); }
    }
    if (!P.isBox) {
      const hold = smooth((a - P.first) / 0.3) * (1 - smooth((a + 0.12) / 0.12));
      const gl = gDown.clone().applyQuaternion(st.q.clone().invert());
      st.bend = P.bend * hold * (Math.max(-1, Math.min(1, gl.y)) + 0.35 * (1 - Math.abs(gl.y)));
      if (a < -0.8) { st.axis = 'z'; st.from = P.zs * P.size.d / 2; } else { st.axis = 'x'; st.from = P.zs * P.size.w / 2; }
      if (P.pat) {
        const f = 1 - 0.2 * smooth((a - PAT.t0) / (PAT.t1 - PAT.t0 - 0.03));
        st.flatten = f; if (a > 0) st.p.y = BELT.top + P.rest * f + 0.0005;
      }
    }
    if (st.p.x > VISIBLE_X) st.visible = false;
    return st;
  }
  const PAT = { hover: 0.62, t0: 0.76, t1: 0.9, up: 1.12 };

  // two instances per kind: the one being handled (and riding the belt) and the one from the loop before
  const insts = [];
  for (const P of plans) for (const n of [-2, -1, 0, 1]) {
    const o = P.make(); o.group.userData.dynamic = true; stage.content.add(o.group);
    insts.push({ P, n, o, rel: relTimes[plans.indexOf(P)] });
  }
  const relA = (I, t) => wrap(t - I.rel + ARR.lead, LOOP) - ARR.lead + I.n * LOOP;

  // ---- the pile behind the pick spot (static), and a few strays
  const pile = new THREE.Group(); pile.name = 'pile'; statics.add(pile);
  {
    const sb = smallBox({ w: SUPPORT.w, d: SUPPORT.d, h: SUPPORT.h, seed: 30, label: false, tone: 1 });
    const sx = PICK.edge - 0.12;
    sb.group.position.copy(V(sx, floorY(sx), PICK.z).addScaledVector(nFloor, SUPPORT.h / 2 + 0.001));
    sb.group.quaternion.copy(qAxis(Z, -slope).multiply(qAxis(Y, Math.PI / 2 + 0.05))); pile.add(sb.group);
  }
  // the heap: dropped one by one onto a height field over the tray floor (no overlaps), then drawn instanced.
  // Kept clear: the pick spot and the hands' room around it (x > HEAP.pickX in the lane), and the lane the next parcel
  // takes from the chute lip to the pick spot (low there, under its path).
  const HEAP = { n: 40, pickX: -0.765, lane: [0.095, 0.505], cell: 0.01 };
  // how high the heap may stand: low on the camera side, lower beside the pick spot (hands), up to the wall tops at the back
  const heapMax = (x, z) => (z > HEAP.lane[1] ? 0.075 : z < HEAP.lane[0] && x > -0.62 ? 0.12 : 0.2);
  const heapTpl = [
    polybag({ w: 0.33, d: 0.245, t: 0.042, color: 'grey', seed: 51 }), polybag({ w: 0.36, d: 0.27, t: 0.055, color: 'white', seed: 52 }),
    polybag({ w: 0.28, d: 0.2, t: 0.035, color: 'charcoal', seed: 53 }), polybag({ w: 0.25, d: 0.19, t: 0.03, color: 'pearl', seed: 54, sticker: true }),
    paddedMailer({ w: 0.27, d: 0.18, t: 0.016, color: 'kraft', seed: 55 }), paddedMailer({ w: 0.24, d: 0.16, t: 0.016, color: 'white', seed: 56 }),
    paddedMailer({ w: 0.32, d: 0.23, t: 0.018, color: 'kraft', seed: 57 }), smallBox({ w: 0.22, d: 0.155, h: 0.1, seed: 58 }),
    smallBox({ w: 0.16, d: 0.12, h: 0.08, seed: 59, tone: 1 }), smallBox({ w: 0.26, d: 0.18, h: 0.12, seed: 60 }),
    polybag({ w: 0.3, d: 0.22, t: 0.045, color: 'grey', seed: 61, label: false }), paddedMailer({ w: 0.22, d: 0.15, t: 0.014, color: 'white', seed: 62, label: false }),
  ];
  const heapItems = [], heapBoxes = [];
  {
    const hr = rng(47), cx = (x) => Math.round((x - TRAY.back) / HEAP.cell), cz = (z) => Math.round((z - TRAY.z0) / HEAP.cell);
    const NX = cx(TRAY.front) + 1, NZ = cz(TRAY.z1) + 1, hf = new Float32Array(NX * NZ);
    const laneMax = (x) => Math.max(0, 0.26 * (HEAP.pickX - 0.015 - x)); // top of the heap allowed under the incoming parcel's path
    const weights = [3, 2, 2, 2, 3, 2, 2, 2, 2, 1, 2, 2];
    const pickT = () => { let u = hr() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { u -= weights[i]; if (u <= 0) return i; } return 0; };
    for (let tries = 0; tries < 60000 && heapItems.length < HEAP.n; tries++) {
      const ti = pickT(), tp = heapTpl[ti], isBox = tp.kind === 'box';
      const side = isBox && hr() < 0.4; // some boxes lie on their side
      const L = tp.size.w, Wd = side ? tp.size.t : tp.size.d, th = side ? tp.size.d : 2 * tp.rest;
      const yaw = hr.range(-Math.PI, Math.PI), tiltA = hr.range(-0.07, 0.07), tiltB = hr.range(-0.07, 0.07);
      const x = hr.range(TRAY.back + 0.02, TRAY.front - 0.02), z = hr.range(TRAY.z0 + 0.02, TRAY.z1 - 0.02);
      const c = Math.cos(yaw), sn = Math.sin(yaw), ex = Math.abs(c) * L / 2 + Math.abs(sn) * Wd / 2, ez = Math.abs(sn) * L / 2 + Math.abs(c) * Wd / 2;
      if (x - ex < TRAY.back + 0.004 || x + ex > TRAY.front - 0.012 || z - ez < TRAY.z0 + 0.004 || z + ez > TRAY.z1 - 0.004) continue;
      // footprint cells (rotated rectangle) and the height it lands at
      const cells = []; let base = 0, ok = true;
      for (let i = cx(x - ex); i <= cx(x + ex); i++) for (let j = cz(z - ez); j <= cz(z + ez); j++) {
        const px = TRAY.back + i * HEAP.cell - x, pz = TRAY.z0 + j * HEAP.cell - z;
        const lu = c * px - sn * pz, lv = sn * px + c * pz;
        if (Math.abs(lu) > L / 2 + 0.004 || Math.abs(lv) > Wd / 2 + 0.004) continue;
        const wx = TRAY.back + i * HEAP.cell, wz = TRAY.z0 + j * HEAP.cell;
        if (wz > HEAP.lane[0] && wz < HEAP.lane[1] && wx > HEAP.pickX) { ok = false; break; }
        cells.push([i, j, wx, wz]); base = Math.max(base, hf[i * NZ + j]);
      }
      if (!ok || !cells.length) continue;
      const tiltLift = (Math.abs(tiltA) * L + Math.abs(tiltB) * Wd) / 2;
      const top = base + th + tiltLift;
      if (cells.some(([, , wx, wz]) => top > heapMax(wx, wz))) continue;
      if (cells.some(([, , wx, wz]) => wz > HEAP.lane[0] - 0.01 && wz < HEAP.lane[1] + 0.01 && top > laneMax(wx))) continue;
      for (const [i, j] of cells) hf[i * NZ + j] = top;
      const q = qAxis(Z, -slope).multiply(qAxis(Y, yaw)).multiply(qAxis(X, tiltA)).multiply(qAxis(Z, tiltB));
      if (side) q.multiply(qAxis(X, Math.PI / 2));
      else if (!isBox && hr() < 0.5) q.multiply(qAxis(X, Math.PI)); // label down
      const pos = V(x, floorY(x), z).addScaledVector(nFloor, base + th / 2 + tiltLift / 2 + 0.001);
      heapItems.push({ t: ti, m: new THREE.Matrix4().compose(pos, q, V(1, 1, 1)) });
      heapBoxes.push({ c: pos, q, h: V(tp.size.w / 2, tp.rest, tp.size.d / 2) });
    }
  }
  const heap = instanceHeap(heapTpl.map((tp) => tp.group), heapItems); stage.content.add(heap);
  // a scrap and a stray label backing on the floor
  for (const [x, z, sd] of [[0.55, 0.95, 5], [-1.3, 1.0, 6], [1.0, -0.2, 7]]) { const sc = cardboardScrap({ seed: sd, size: 0.12 }); place(sc, x, 0, z, 0, x * 3, 0); statics.add(sc); }
  const backing = mesh(new THREE.BoxGeometry(0.1, 0.0008, 0.15), colorMaterial(0xe9e3c8, { roughness: 0.35 }), { cast: false }); place(backing, 0.35, 0.0006, 0.75, 0, 0.7, 0); statics.add(backing);
  void r;
  bakeStatic(statics);

  // ---------------------------------------------------------------- motion
  const k0 = plans[0], k1 = plans[1], k2 = plans[2];
  const rel = relTimes;
  // world pose of kind P at absolute time t, using the instance handled around release time rr
  const poseAt = (P, rr, t) => { const a = t - rr; const s = parcelState(P, a); return { p: s.p, q: s.q, s }; };
  const followPose = (P, rr, spec) => (t) => handFrom(poseAt(P, rr, t), spec);
  const offsetPose = (pose, dp, q) => ({ p: pose.p.clone().add(dp), q: q ? q.clone() : pose.q.clone() });
  const TUNE = { tilt: 0.0, lift: 0.008 };
  // flat hand, palm toward the belt; tilt lowers the fingertips below the wrist (rad)
  const palmDown = (S, tilt = 0) => { const s = S === 'L' ? 1 : -1; const palm = V(0, -1, 0), xh0 = palm.clone().multiplyScalar(-s); const yh = V(-0.25, -Math.sin(tilt) * 1.03, -Math.cos(tilt)).normalize(); const xh = xh0.clone().addScaledVector(yh, -xh0.dot(yh)).normalize(); return qBasis(xh, yh, xh.clone().cross(yh)); };
  const restQ = (pitch) => { const xh = V(1, 0, 0), yh = V(0, Math.sin(pitch), -Math.cos(pitch)); return qBasis(xh, yh, xh.clone().cross(yh)); };
  const readyL = (() => { bot.restPose(); bot.setStance(0.3); bot.setTorso(0, 0.15); const p = V(0.2, 0.97, 0.24); bot.reachTo('L', p); bot.root.updateMatrixWorld(true); const q = J.wrist_L.getWorldQuaternion(Q()); bot.restPose(); return { p, q }; })();

  // torso and head: [crouch, pelvis yaw, waist yaw, lean]; gaze points
  const body = (crouch, pyaw, wyaw, lean) => [crouch, pyaw, wyaw, lean];
  const torsoKeys = [];
  const gazeKeys = [];
  const gaze = (t, p, stop = false) => gazeKeys.push({ t, q: [p.x, p.y, p.z], stop });
  for (const k of [0, 1]) {
    const rr = rel[k], P = plans[k];
    torsoKeys.push({ t: rr - 2.35, q: k === 0 ? body(0.36, -0.18, -0.22, 0.26) : body(0.4, -0.2, -0.24, 0.3), stop: true });
    torsoKeys.push({ t: rr - 1.05, q: body(0.28, 0.1, 0.22, 0.1) });
    torsoKeys.push({ t: rr - 0.05, q: body(0.34, 0.15, 0.24, 0.22), stop: true });
    gaze(rr - 2.75, P.pickPos.clone().add(V(0.05, 0, 0))); gaze(rr - 2.1, P.pickPos.clone(), true);
    gaze(rr - 1.25, PRESENT.clone().add(V(0, -0.05, 0))); gaze(rr - 0.35, V(PLACE.x + 0.06, BELT.top, PLACE.z), true);
  }
  {
    const rr = rel[2], P = k2;
    torsoKeys.push({ t: rr - 1.65, q: body(0.44, -0.22, -0.3, 0.3), stop: true });
    torsoKeys.push({ t: rr - 1.05, q: body(0.4, -0.14, -0.18, 0.24) });
    torsoKeys.push({ t: rr - 0.6, q: body(0.34, 0.03, 0.05, 0.18) });
    torsoKeys.push({ t: rr - 0.02, q: body(0.38, 0.15, 0.22, 0.26), stop: true });
    gaze(rr - 2.4, P.pickPos.clone().add(V(0.08, 0, 0))); gaze(rr - 1.8, P.pickPos.clone(), true);
    gaze(rr - 0.5, V(PLACE.x + 0.05, BELT.top, PLACE.z), true);
    gaze(rr + 0.5, V(PLACE.x + 0.25, BELT.top, PLACE.z));
  }
  gaze(rel[0] + 0.45, V(PLACE.x + 0.2, BELT.top, PLACE.z)); gaze(rel[0] + 0.85, V(PLACE.x + 0.3, BELT.top, PLACE.z), true);
  gaze(rel[1] + 0.4, V(PLACE.x + 0.2, BELT.top, PLACE.z));
  const torso = cyclicTrack(torsoKeys, LOOP), gazeTr = cyclicTrack(gazeKeys, LOOP);

  // per hand: follow windows (exact poses) and free keys (smooth track between them)
  const hands = { L: { follow: [], keys: [] }, R: { follow: [], keys: [] } };
  const addFollow = (S, t0, t1, fn, k0s = true, k1s = true) => {
    hands[S].follow.push({ t0, t1, fn });
    const a = fn(t0), b = fn(t1);
    hands[S].keys.push({ t: t0, p: a.p, q: a.q, stop: k0s }, { t: t1, p: b.p, q: b.q, stop: k1s });
  };
  const key = (S, t, pose, stop = false) => hands[S].keys.push({ t, p: pose.p.clone(), q: pose.q.clone(), stop });

  // mailers (kinds 0 and 1)
  for (const P of [k0, k1]) {
    const k = plans.indexOf(P), rr = rel[k];
    const fR = followPose(P, rr, P.grasp.R), fL = followPose(P, rr, P.grasp.L);
    // right hand: pre-grasp above and outside the edge, down onto it, pinch, carry, let go after the handover
    const g0 = fR(rr - 2.3);
    key('R', rr - 2.5, offsetPose(g0, V(0.05, 0.06, 0.0)));
    addFollow('R', rr - 2.3, rr - 0.62, fR, true, true);
    const rel0 = fR(rr - 0.62);
    key('R', rr - 0.42, offsetPose(rel0, V(-0.04, 0.03, 0.0)));
    key('R', rr + 0.1, offsetPose(rel0, V(-0.05, -0.02, 0.0)));
    // left hand: approach from its side, pinch the end, lay the mailer on the belt, let go
    const l0 = fL(rr - 1.0);
    // the second mailer's approach starts low and out to the side (the clip camera sees the belly there), the first one's from the old spot
    key('L', rr - 1.3, offsetPose(l0, k === 1 ? V(0.26, -0.1, -0.07) : V(0.07, 0.03, -0.04)));
    addFollow('L', rr - 1.0, rr + 0.0, fL, true, true);
    const lr = fL(rr + 0.0);
    // let go, then straight up and away: lift first (fingers open on the way), the flat hand comes later
    key('L', rr + 0.07, offsetPose(lr, V(0.006 + BELT.v * 0.07, 0.05, -0.006)));
    key('L', rr + 0.16, offsetPose(lr, V(0.012 + BELT.v * 0.16, 0.09, -0.012)));
    if (P.pat) {
      const pat = (t) => { const ps = poseAt(P, rr, t); return { p: ps.p.clone().add(V(0.05, P.rest * ps.s.flatten + TUNE.lift, 0)), q: palmDown('L', TUNE.tilt) }; };
      const hv = pat(rr + PAT.hover);
      key('L', rr + 0.4, { p: offsetPose(lr, V(0.05 + BELT.v * 0.4, 0.14, -0.04)).p, q: hv.q });
      key('L', rr + PAT.hover, { p: hv.p.add(V(0, 0.06, 0)), q: hv.q });
      addFollow('L', rr + PAT.t0, rr + PAT.t1, pat, false, false);
      const up = pat(rr + PAT.up); key('L', rr + PAT.up, { p: up.p.add(V(0.02, 0.09, 0.0)), q: up.q });
    } else key('L', rr + 0.4, offsetPose(lr, V(-0.04, 0.12, -0.05)));
  }
  // box (kind 2): both hands
  {
    const P = k2, rr = rel[2];
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? 1 : -1, f = followPose(P, rr, P.grasp[S]);
      const g0 = f(rr - 1.72);
      const out = V(s * 0.06, 0, 0).applyQuaternion(P.qPick).add(V(0, 0.04, 0));
      key(S, rr - 1.95, offsetPose(g0, out));
      addFollow(S, rr - 1.72, rr + 0.12, f, true, false);
      const e = f(rr + 0.12), out2 = V(s * 0.05 + BELT.v * 0.2, 0.08, -0.02);
      key(S, rr + 0.42, offsetPose(e, out2));
    }
  }
  // left hand rests between jobs
  const restKey = (S, t, p) => {
    const q4 = [0, 0, 0, 0]; torso(t, q4); bot.setStance(q4[0], { yaw: q4[1] }); bot.setTorso(q4[2], q4[3]);
    bot.reachTo(S, p); bot.root.updateMatrixWorld(true);
    key(S, t, { p, q: J[`wrist_${S}`].getWorldQuaternion(Q()) });
  };
  // rest out to the side of the hip, in front of the body, and a via on the way to the next mailer: the hand never passes close to the waist or hip
  const REST = V(0.22, 0.98, 0.47);
  restKey('L', rel[2] + 1.25, REST);
  restKey('L', rel[0] + 1.6, V(0.32, 0.9, 0.25)); // after the pat: hangs out beside the outer thigh, clear of the belly and waist in the clip camera
  restKey('L', rel[1] + 0.85, V(0.32, 0.9, 0.25));
  key('R', rel[1] + 0.6, { p: V(-0.36, 1.1, 0.33), q: hands.R.keys.find((k) => Math.abs(k.t - (rel[1] - 0.42)) < 1e-6).q });

  for (const S of ['L', 'R']) {
    const H = hands[S];
    H.track = poseTrack(H.keys);
    H.follow.forEach((f) => { f.t0w = wrap(f.t0, LOOP); f.len = f.t1 - f.t0; });
  }
  function handTarget(S, t) {
    const H = hands[S];
    for (const f of H.follow) { const d = wrap(t - f.t0, LOOP); if (d <= f.len) return f.fn(f.t0 + d); }
    return H.track(t);
  }

  // fingers: amount and style per hand
  const gripMoves = {
    R: [
      ...[0, 1].flatMap((k) => { const rr = rel[k]; return [
        { t0: rr - 2.55, t1: rr - 2.32, to: 0.3, style: 'pinch' }, { t0: rr - 2.3, t1: rr - 2.12, to: 1.0, style: 'pinch' },
        { t0: rr - 0.82, t1: rr - 0.64, to: 0.25, style: 'pinch' }, { t0: rr - 0.4, t1: rr + 0.0, to: 0.05, style: 'pinch' }]; }),
      { t0: rel[2] - 2.1, t1: rel[2] - 1.8, to: 0.08, style: 'wrap' }, { t0: rel[2] - 1.72, t1: rel[2] - 1.52, to: 0.1, style: 'wrap' },
      { t0: rel[2] + 0.0, t1: rel[2] + 0.12, to: 0.12, style: 'wrap' }, { t0: rel[2] + 0.2, t1: rel[2] + 0.45, to: 0.04, style: 'wrap' },
    ],
    L: [
      ...[0, 1].flatMap((k) => { const rr = rel[k]; return [
        { t0: rr - 1.35, t1: rr - 1.05, to: 0.3, style: 'pinch' }, { t0: rr - 1.0, t1: rr - 0.82, to: 1.0, style: 'pinch' },
        { t0: rr + 0.0, t1: rr + 0.1, to: 0.3, style: 'pinch' }, { t0: rr + 0.12, t1: rr + 0.32, to: 0.03, style: 'pinch' }]; }),
      { t0: rel[0] + 0.44, t1: rel[0] + 0.6, to: 0.0, style: 'wrap' },   // flat hand for the pat
      { t0: rel[0] + 1.0, t1: rel[0] + 1.4, to: 0.03, style: 'wrap' },
      { t0: rel[1] + 0.44, t1: rel[1] + 0.6, to: 0.05, style: 'wrap' },
      { t0: rel[2] - 2.1, t1: rel[2] - 1.8, to: 0.08, style: 'wrap' }, { t0: rel[2] - 1.72, t1: rel[2] - 1.52, to: 0.1, style: 'wrap' },
      { t0: rel[2] + 0.0, t1: rel[2] + 0.12, to: 0.12, style: 'wrap' }, { t0: rel[2] + 0.2, t1: rel[2] + 0.45, to: 0.05, style: 'wrap' },
      { t0: rel[2] + 0.5, t1: rel[2] + 1.0, to: 0.03, style: 'pinch' },
    ],
  };
  const grips = {};
  for (const S of ['L', 'R']) {
    const M = gripMoves[S].map((m) => ({ ...m, t0: wrap(m.t0, LOOP), t1: wrap(m.t0, LOOP) + (m.t1 - m.t0) })).sort((a, b) => a.t0 - b.t0);
    const amount = cyclicMoves(M, LOOP);
    const style = (t) => { t = wrap(t, LOOP); let s = M[M.length - 1].style; for (const m of M) if (t >= m.t0) s = m.style; return s; };
    grips[S] = { amount, style };
  }


  // ---------------------------------------------------------------- per frame
  const tq = [0, 0, 0, 0], gq = [0, 0, 0];
  const err = { L: 0, R: 0 };
  function poseRobot(t) {
    torso(t, tq);
    bot.setStance(tq[0], { yaw: tq[1] });
    bot.setTorso(tq[2] - tq[1] * 0, tq[3]);
    const b = Math.sin((2 * Math.PI * t * 4) / LOOP); // breathing, 4 per loop
    J.chest.rotation.x = 0.005 * b; J.chest.position.y = J.chest.position.y;
    gazeTr(t, gq); bot.lookAt(V(gq[0], gq[1], gq[2]));
    for (const S of ['L', 'R']) {
      const h = handTarget(S, t);
      const elbow = (S === 'L' ? V(0.6, -0.6, -0.5) : V(-0.6, -0.6, -0.5)).applyAxisAngle(Y, ROBOT.yaw);
      err[S] = bot.reachTo(S, h.p, h.q, elbow).error;
      bot.setGrip(S, grips[S].amount(t), grips[S].style(t));
    }
  }
  function placeParcels(t) {
    for (const I of insts) {
      const a = relA(I, t), st = parcelState(I.P, a);
      I.o.group.visible = st.visible;
      if (!st.visible) continue;
      I.o.group.position.copy(st.p); I.o.group.quaternion.copy(st.q);
      I.o.shape({ bend: st.bend, axis: st.axis, from: st.from, flatten: st.flatten });
    }
  }
  stage.onTime((t) => {
    poseRobot(t);
    stage.robotRoot.updateMatrixWorld(true);
    // tail drum: a whole number of turns per loop (8 turns, within 3% of the belt speed) so the seam is exact
    belt.drum.rotation.z = -2 * Math.PI * 8 * wrap(t, LOOP) / LOOP;
    if (chute.gate) chute.gate.rotation.z = 1.3 * gateOpen(t);
    placeParcels(t);
  });
  stage.setTime(0);

  // ---------------------------------------------------------------- checks (tools and shots read these)
  const debug = {
    plans, pinch, hands, TUNE,
    patProbe(t) { // lowest finger/wrist point of the left hand against the top of the mailer being patted, and achieved finger direction
      stage.setTime(t); bot.root.updateMatrixWorld(true);
      let low = 9, who = ''; for (const nm of ['index', 'middle', 'ring', 'little', 'thumb']) for (const k of [1, 2, 3]) for (const y of [0, -0.015, -0.03]) { const p = J[`${nm}_L_${k}`].localToWorld(V(0, y, 0)); if (p.y - 0.008 < low) { low = p.y - 0.008; who = nm + k; } }
      const w = J.wrist_L.getWorldPosition(V()), wl = w.y - 0.03;
      const m = J.middle_L_3.getWorldPosition(V()), fd = m.sub(w).normalize();
      const I = insts.find((I) => I.P.pat && relA(I, t) > 0 && relA(I, t) < 2 && I.o.group.visible);
      const top = I ? I.o.group.position.y + I.o.rest * (parcelState(I.P, relA(I, t)).flatten ?? 1) : BELT.top;
      return { t, fingerAbove: +(low - top).toFixed(4), who, wristAbove: +(wl - top).toFixed(4), fingerDirY: +fd.y.toFixed(2) };
    },
    measure(fps = 60) {
      const N = Math.round(LOOP * fps), out = { maxErr: { L: 0, R: 0 }, errAt: { L: 0, R: 0 }, maxSpeed: { L: 0, R: 0 }, speedAt: { L: 0, R: 0 }, seam: 0, worst: [] };
      const gp = (S) => J[`grip_${S}`].getWorldPosition(V());
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * LOOP; stage.setTime(t);
        const cur = { L: gp('L'), R: gp('R') };
        for (const S of ['L', 'R']) {
          if (err[S] > out.maxErr[S]) { out.maxErr[S] = err[S]; out.errAt[S] = t; }
          if (prev) { const sp = cur[S].distanceTo(prev[S]) * fps; if (sp > out.maxSpeed[S]) { out.maxSpeed[S] = sp; out.speedAt[S] = t; } }
          if (err[S] > 0.015) out.worst.push([S, +t.toFixed(3), +err[S].toFixed(3)]);
        }
        if (i === 0) out.start = cur;
        if (i === N) out.seam = Math.max(cur.L.distanceTo(out.start.L), cur.R.distanceTo(out.start.R));
        prev = cur;
      }
      out.worst = out.worst.filter((_, i) => i % 6 === 0).slice(0, 60); delete out.start;
      return out;
    },
    fingers(fps = 30) { // lowest finger point over the belt and over the tray floor, per hand
      const out = {}, N = Math.round(LOOP * fps), names = ['index', 'middle', 'ring', 'little'];
      for (const S of ['L', 'R']) {
        let belt = { y: 9, t: 0 }, trayM = { d: 9, t: 0 };
        for (let i = 0; i < N; i++) {
          const t = i / fps; stage.setTime(t);
          const pts = [...names.map((n) => J[`${n}_${S}_3`].localToWorld(V(0, -0.02, 0))), J[`thumb_${S}_3`].localToWorld(V(0, -0.02, 0))];
          for (const p of pts) {
            if (p.x > BELT.x0 && p.z > BELT.z - BELT.width / 2 && p.z < BELT.z + BELT.width / 2 && p.y - BELT.top < belt.y) belt = { y: +(p.y - BELT.top).toFixed(4), t: +t.toFixed(2) };
            if (p.x < TRAY.front && p.x > TRAY.back && p.z > TRAY.z0 && p.z < TRAY.z1) { const d = (p.y - floorY(p.x)) * Math.cos(slope); if (d < trayM.d) trayM = { d: +d.toFixed(4), t: +t.toFixed(2) }; }
          }
        }
        out[S] = { belt, tray: trayM };
      }
      return out;
    },
    trace(S, t0, t1, dt = 0.05) {
      const o = [];
      for (let t = t0; t <= t1 + 1e-9; t += dt) {
        stage.setTime(t); const h = handTarget(S, t), sh = J[`shoulder_${S}`].getWorldPosition(V());
        o.push([+t.toFixed(2), h.p.toArray().map((v) => +v.toFixed(3)).join(','), +h.p.distanceTo(sh).toFixed(3), +err[S].toFixed(3)].join(' '));
      }
      return o;
    },
    body(fps = 30) { // chest tilt from vertical (total, sideways relative to the chest's facing), twist over the feet, foot drift
      const N = Math.round(LOOP * fps), o = { tilt: 0, tiltAt: 0, side: 0, sideAt: 0, twist: 0, twistAt: 0, footDrift: 0 };
      const ank = (S) => J[`ankle_${S}`].getWorldPosition(V());
      stage.setTime(0); const a0 = { L: ank('L'), R: ank('R') };
      const fwdFeet = V(0, 0, 1).applyQuaternion(bot.root.getWorldQuaternion(Q()));
      for (let i = 0; i <= N; i++) {
        const t = i / fps; stage.setTime(t);
        const qc = J.chest.getWorldQuaternion(Q()), up = V(0, 1, 0).applyQuaternion(qc), xc = V(1, 0, 0).applyQuaternion(qc), zc = V(0, 0, 1).applyQuaternion(qc);
        const tilt = Math.acos(Math.min(1, up.y)), side = Math.abs(Math.asin(xc.y));
        const tw = Math.abs(Math.atan2(zc.clone().cross(fwdFeet).y, zc.x * fwdFeet.x + zc.z * fwdFeet.z));
        if (tilt > o.tilt) { o.tilt = tilt; o.tiltAt = t; }
        if (side > o.side) { o.side = side; o.sideAt = t; }
        if (tw > o.twist) { o.twist = tw; o.twistAt = t; }
        for (const S of ['L', 'R']) o.footDrift = Math.max(o.footDrift, ank(S).distanceTo(a0[S]));
      }
      for (const k of ['tilt', 'side', 'twist']) o[k + 'Deg'] = +(o[k] * 180 / Math.PI).toFixed(1);
      return o;
    },
    heap(fps = 20) { // points of moving parcels and fingers that end up inside a heap item (and how deep)
      const inv = heapBoxes.map((b) => ({ ...b, qi: b.q.clone().invert() }));
      const depth = (p) => { let worst = 0, who = -1; inv.forEach((b, i) => { const l = p.clone().sub(b.c).applyQuaternion(b.qi); const d = Math.min(b.h.x - Math.abs(l.x), b.h.y - Math.abs(l.y), b.h.z - Math.abs(l.z)) - 0.002; if (d > worst) { worst = d; who = i; } }); return [worst, who]; };
      const o = { items: heapBoxes.length, parcel: { d: 0 }, finger: { d: 0 }, hits: [] }, N = Math.round(LOOP * fps), names = ['index', 'middle', 'ring', 'little', 'thumb'];
      for (let i = 0; i < N; i++) {
        const t = i / fps; stage.setTime(t);
        for (const I of insts) {
          if (!I.o.group.visible) continue;
          const sz = I.o.size, h = V(sz.w / 2 - 0.004, I.o.rest - 0.002, sz.d / 2 - 0.004);
          for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 1]) {
            const p = V(a * h.x, c * h.y, b * h.z).applyQuaternion(I.o.group.quaternion).add(I.o.group.position);
            const [d, w] = depth(p); if (d > o.parcel.d) o.parcel = { d: +d.toFixed(4), t: +t.toFixed(2), kind: I.P.kind, n: I.n, item: w };
            if (d > 0.004 && o.hits.length < 30) o.hits.push(['p', I.P.kind, I.n, +t.toFixed(2), +d.toFixed(3), w]);
          }
        }
        for (const S of ['L', 'R']) for (const nm of names) for (const k of [1, 2, 3]) {
          const p = J[`${nm}_${S}_${k}`].localToWorld(V(0, -0.01, 0)); const [d, w] = depth(p);
          if (d > o.finger.d) o.finger = { d: +d.toFixed(4), t: +t.toFixed(2), S, nm, item: w };
        }
      }
      return o;
    },
    clearance(fps = 24) { // per frame, per hand: min distance (m) from hand and finger points to the body (pelvis, torso, head, legs) and the depth they sink into parcels, heap, belt and tray
      const armSet = new Set(); for (const S of ['L', 'R']) J[`shoulder_${S}`].traverse((o) => armSet.add(o));
      const bodyBoxes = [];
      bot.root.traverse((o) => {
        if (!o.isMesh || !o.geometry || armSet.has(o)) return;
        o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, sz = b.getSize(V());
        if (Math.max(sz.x, sz.y, sz.z) < 0.05) return;
        bodyBoxes.push({ o, b, name: (o.parent && o.parent.name) || o.name || '?' });
      });
      const bodyMeshes = bodyBoxes.map((B) => B.o), bodyN = bodyMeshes.reduce((a, o) => a + o.geometry.attributes.position.count, 0), world = new Float32Array(bodyN * 3), v3 = V();
      const boxSd = (p, o, b) => { // signed distance of world point p to the mesh's local box (negative inside)
        const l = o.worldToLocal(p.clone()), c = b.getCenter(V()), h = b.getSize(V()).multiplyScalar(0.5);
        const sc = V(1, 1, 1).setFromMatrixScale(o.matrixWorld).x;
        const q = V(Math.abs(l.x - c.x) - h.x, Math.abs(l.y - c.y) - h.y, Math.abs(l.z - c.z) - h.z);
        return (Math.hypot(Math.max(q.x, 0), Math.max(q.y, 0), Math.max(q.z, 0)) + Math.min(Math.max(q.x, q.y, q.z), 0)) * sc;
      };
      const invH = heapBoxes.map((b) => ({ ...b, qi: b.q.clone().invert() }));
      const names = ['index', 'middle', 'ring', 'little', 'thumb'];
      const N = Math.round(LOOP * fps), out = [];
      for (let i = 0; i < N; i++) {
        const t = i / fps; stage.setTime(t); bot.root.updateMatrixWorld(true);
        const fr = { i, t: +t.toFixed(3) };
        { let k = 0; for (const o of bodyMeshes) { const a = o.geometry.attributes.position; for (let n = 0; n < a.count; n++) { v3.fromBufferAttribute(a, n).applyMatrix4(o.matrixWorld); world[k++] = v3.x; world[k++] = v3.y; world[k++] = v3.z; } } }
        const vertD = (p) => { let m = 9e9; const px = p.x, py = p.y, pz = p.z; for (let k = 0; k < world.length; k += 3) { const dx = world[k] - px, dy = world[k + 1] - py, dz = world[k + 2] - pz, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } return Math.sqrt(m); };
        for (const S of ['L', 'R']) {
          const pts = [['wrist', J[`wrist_${S}`].getWorldPosition(V()), 0.03], ['hand', J[`hand_${S}`].getWorldPosition(V()), 0.03], ['grip', J[`grip_${S}`].getWorldPosition(V()), 0.01]];
          for (const nm of names) for (const k of [1, 2, 3]) { const j = J[`${nm}_${S}_${k}`]; if (!j) continue; for (const y of k === 3 ? [0, -0.015, -0.03] : [0, -0.015]) pts.push([`${nm}${k}`, j.localToWorld(V(0, y, 0)), 0.008]); }
          let body = { d: 9, w: '' }, boxMin = { d: 9, w: '' }, pen = { d: 0, w: '' };
          for (const [nm, p, r] of pts) {
            { const d = vertD(p) - r; if (d < body.d) body = { d, w: nm }; }
            for (const B of bodyBoxes) { const d = boxSd(p, B.o, B.b) - r; if (d < boxMin.d) boxMin = { d, w: `${nm}>${B.name}` }; }
            const pd = (kind, d) => { if (d > pen.d) pen = { d, w: `${nm}>${kind}` }; };
            if (p.x > BELT.x0 && p.x < BELT.x1 && Math.abs(p.z - BELT.z) < BELT.width / 2) pd('belt', BELT.top - (p.y - r));
            if (p.x < TRAY.front && p.x > TRAY.back && p.z > TRAY.z0 && p.z < TRAY.z1) pd('tray', -((p.y - floorY(p.x)) * Math.cos(slope) - r));
            for (const I of insts) {
              if (!I.o.group.visible) continue;
              const sz = I.o.size, hy = I.o.rest * (parcelState(I.P, relA(I, t)).flatten ?? 1);
              const l = p.clone().sub(I.o.group.position).applyQuaternion(I.o.group.quaternion.clone().invert());
              pd(`parcel${I.P.kind}.${I.n}[${[l.x, l.y, l.z].map((v) => v.toFixed(3))}|${[sz.w / 2, hy, sz.d / 2].map((v) => v.toFixed(3))}]`, Math.min(sz.w / 2 - Math.abs(l.x), hy - Math.abs(l.y), sz.d / 2 - Math.abs(l.z)) + r);
            }
            for (let h = 0; h < invH.length; h++) { const b = invH[h], l = p.clone().sub(b.c).applyQuaternion(b.qi); pd(`heap${h}`, Math.min(b.h.x - Math.abs(l.x), b.h.y - Math.abs(l.y), b.h.z - Math.abs(l.z)) + r); }
          }
          fr[S] = { body: +body.d.toFixed(4), bodyW: body.w, box: +boxMin.d.toFixed(4), boxW: boxMin.w, pen: +pen.d.toFixed(4), penW: pen.w };
        }
        out.push(fr);
      }
      return out;
    },
    screen(fps = 24, camSpec = { pos: [1.4, 1.6, 2.22], target: [-0.24, 0.97, 0.2], fov: 35, aspect: 730 / 450 }) { // hand points that land inside the 2D convex hull of the torso and pelvis, seen from the clip camera
      const cam = new THREE.PerspectiveCamera(camSpec.fov, camSpec.aspect, 0.05, 50);
      cam.position.fromArray(camSpec.pos); cam.lookAt(V(...camSpec.target)); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      const skip = new Set(); for (const n of ['L', 'R']) for (const k of ['shoulder', 'hip']) J[`${k}_${n}`].traverse((o) => skip.add(o));
      const inSet = (root, set) => root.traverse((o) => { if (o.isMesh && !skip.has(o)) { let a = o, bad = false; while (a) { if (a === J.neck || a === J.head) bad = true; a = a.parent; } if (!bad) set.push(o); } });
      const upperMeshes = [], pelvisMeshes = []; inSet(J.chest, upperMeshes); inSet(J.waist, upperMeshes);
      J.pelvis.traverse((o) => { if (o.isMesh && !skip.has(o) && !upperMeshes.includes(o)) { let a = o, under = false; while (a) { if (a === J.waist) under = true; a = a.parent; } if (!under) pelvisMeshes.push(o); } });
      const W = 365, H = 225, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true });
      const names = ['index', 'middle', 'ring', 'little', 'thumb'], v = V(), out = [];
      const N = Math.round(LOOP * fps);
      for (let i = 0; i < N; i++) {
        const t = i / fps; stage.setTime(t); bot.root.updateMatrixWorld(true);
        const fr = { i, t: +t.toFixed(3) }, A = V(), B = V(), C = V();
        const mask = (list) => {
          cx.clearRect(0, 0, W, H);
          for (const o of list) {
            const g = o.geometry, pa = g.attributes.position, ix = g.index, nT = ix ? ix.count / 3 : pa.count / 3, w = (x) => (x * 0.5 + 0.5) * W, hh = (y) => (0.5 - y * 0.5) * H;
            for (let k = 0; k < nT; k += 2) {
              const ia = ix ? ix.getX(k * 3) : k * 3, ib = ix ? ix.getX(k * 3 + 1) : k * 3 + 1, ic = ix ? ix.getX(k * 3 + 2) : k * 3 + 2;
              A.fromBufferAttribute(pa, ia).applyMatrix4(o.matrixWorld).project(cam); B.fromBufferAttribute(pa, ib).applyMatrix4(o.matrixWorld).project(cam); C.fromBufferAttribute(pa, ic).applyMatrix4(o.matrixWorld).project(cam);
              cx.beginPath(); cx.moveTo(w(A.x), hh(A.y)); cx.lineTo(w(B.x), hh(B.y)); cx.lineTo(w(C.x), hh(C.y)); cx.closePath(); cx.fill(); cx.stroke();
            }
          }
          const d = cx.getImageData(0, 0, W, H).data;
          return (x, y) => { const px = Math.round((x * 0.5 + 0.5) * W - 0.5), py = Math.round((0.5 - y * 0.5) * H - 0.5); return px >= 0 && py >= 0 && px < W && py < H && d[(py * W + px) * 4 + 3] > 128; };
        };
        cx.fillStyle = '#000'; cx.strokeStyle = '#000'; cx.lineWidth = 1;
        const inUpper = mask(upperMeshes), inPelvis = mask(pelvisMeshes);
        for (const S of ['L', 'R']) {
          const hp = [J[`wrist_${S}`], J[`hand_${S}`]].map((o) => o.getWorldPosition(V()));
          for (const nm of names) for (const k of [1, 2, 3]) { const j = J[`${nm}_${S}_${k}`]; hp.push(j.localToWorld(V(0, 0, 0)), j.localToWorld(V(0, -0.03, 0))); }
          let n = 0, m = 0; for (const p of hp) { v.copy(p).project(cam); if (inUpper(v.x, v.y)) n++; else if (inPelvis(v.x, v.y)) m++; }
          fr[S] = { in: n, pelvis: m, of: hp.length };
        }
        out.push(fr);
      }
      return out;
    },
    scanRest(t, cands, camSpec = { pos: [1.4, 1.6, 2.22], target: [-0.24, 0.97, 0.2], fov: 35, aspect: 730 / 450 }) { // try left-hand rest points p at time t: IK error, hand points inside the torso and pelvis silhouettes, closest body vertex
      const cam = new THREE.PerspectiveCamera(camSpec.fov, camSpec.aspect, 0.05, 50);
      cam.position.fromArray(camSpec.pos); cam.lookAt(V(...camSpec.target)); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      stage.setTime(t); bot.root.updateMatrixWorld(true);
      const skip = new Set(); for (const n of ['L', 'R']) for (const k of ['shoulder', 'hip']) J[`${k}_${n}`].traverse((o) => skip.add(o));
      const under = (o, r) => { while (o) { if (o === r) return true; o = o.parent; } return false; };
      const up = [], pv = [], all = [];
      bot.root.traverse((o) => { if (!o.isMesh) return; if (!skip.has(o) && !under(o, J.neck) && !under(o, J.head)) { if (under(o, J.chest) || under(o, J.waist)) up.push(o); else if (under(o, J.pelvis)) pv.push(o); } });
      const arm = new Set(); J.shoulder_L.traverse((o) => arm.add(o)); J.shoulder_R.traverse((o) => arm.add(o));
      bot.root.traverse((o) => { if (o.isMesh && !arm.has(o)) all.push(o); });
      const W = 365, H = 225, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.fillStyle = '#000'; cx.strokeStyle = '#000'; const A = V(), B = V(), C = V();
      const mask = (list) => { cx.clearRect(0, 0, W, H); for (const o of list) { const g = o.geometry, pa = g.attributes.position, ix = g.index, nT = ix ? ix.count / 3 : pa.count / 3; for (let k = 0; k < nT; k += 2) { const f = (n) => ix ? ix.getX(k * 3 + n) : k * 3 + n; A.fromBufferAttribute(pa, f(0)).applyMatrix4(o.matrixWorld).project(cam); B.fromBufferAttribute(pa, f(1)).applyMatrix4(o.matrixWorld).project(cam); C.fromBufferAttribute(pa, f(2)).applyMatrix4(o.matrixWorld).project(cam); cx.beginPath(); cx.moveTo((A.x * 0.5 + 0.5) * W, (0.5 - A.y * 0.5) * H); cx.lineTo((B.x * 0.5 + 0.5) * W, (0.5 - B.y * 0.5) * H); cx.lineTo((C.x * 0.5 + 0.5) * W, (0.5 - C.y * 0.5) * H); cx.closePath(); cx.fill(); cx.stroke(); } } const d = cx.getImageData(0, 0, W, H).data; return (x, y) => { const px = Math.round((x * 0.5 + 0.5) * W - 0.5), py = Math.round((0.5 - y * 0.5) * H - 0.5); return px >= 0 && py >= 0 && px < W && py < H && d[(py * W + px) * 4 + 3] > 128; }; };
      const inUp = mask(up), inPv = mask(pv);
      const verts = []; for (const o of all) { const a = o.geometry.attributes.position; for (let n = 0; n < a.count; n += 2) verts.push(V().fromBufferAttribute(a, n).applyMatrix4(o.matrixWorld)); }
      const names = ['index', 'middle', 'ring', 'little', 'thumb'], res = [];
      const elbow = V(0.6, -0.6, -0.5).applyAxisAngle(Y, ROBOT.yaw);
      for (const c of cands) {
        const p = V(...c), r = bot.reachTo('L', p, undefined, elbow); bot.setGrip('L', 0.15, 'wrap'); bot.root.updateMatrixWorld(true);
        const hp = [J.wrist_L, J.hand_L].map((o) => o.getWorldPosition(V()));
        for (const nm of names) for (const k of [1, 2, 3]) { const j = J[`${nm}_L_${k}`]; hp.push(j.localToWorld(V(0, 0, 0)), j.localToWorld(V(0, -0.03, 0))); }
        let nu = 0, np = 0, dmin = 9; const v = V();
        for (const q of hp) { v.copy(q).project(cam); if (inUp(v.x, v.y)) nu++; else if (inPv(v.x, v.y)) np++; for (const w of verts) { const d = w.distanceTo(q); if (d < dmin) dmin = d; } }
        res.push([c.join(','), +r.error.toFixed(4), nu, np, +dmin.toFixed(3)]);
      }
      stage.setTime(t);
      return res;
    },
    speeds(S, fps = 60) { const o = []; let p = null; const N = Math.round(LOOP * fps); for (let i = 0; i <= N; i++) { const t = i / fps; stage.setTime(t); const g = J[`grip_${S}`].getWorldPosition(V()); if (p) o.push([+t.toFixed(3), +(g.distanceTo(p) * fps).toFixed(3), +err[S].toFixed(3)]); p = g; } return o; },
  };
  return Object.assign(stage, { LOOP, debug, bot, hardware: HARDWARE });
}
