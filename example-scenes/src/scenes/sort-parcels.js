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
import { polybag, paddedMailer, smallBox, inductionBelt, chuteTray, stationPost, gaylord, cardboardScrap, colorMaterial } from '../props/index.js';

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
const TRAY = { front: -0.43, back: -1.05, z0: 0.02, z1: 0.6, lowY: 0.8, slope: 0.22, lip: 0.06, chuteAngle: 0.86, chuteLen: 2.3 };
const PICK = { edge: -0.462, z: 0.3 };     // the next parcel comes to rest with its near edge here, behind the lip
const PRESENT = V(-0.17, 1.03, 0.29);       // a mailer hangs here while the left hand takes it
const PLACE = { x: -0.11, z: 0.42 };        // belt coordinates of a laid parcel (before the belt carries it)
const RAMP = [-0.6, -0.25];
const SUPPORT = { w: 0.15, d: 0.1, h: 0.045, reach: 0.05 }; // small box under the pick spot
const DROP = 0.02;                          // mailers are let go this far above the belt                 // the lay follows the belt: its frame speeds up over this window
const R0 = 2.75;                            // release time of the first parcel
const VISIBLE_X = 4.3;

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
  const gay = gaylord({ seed: 4 }); place(gay, 1.35, 0, -0.75, 0, 0.12, 0); statics.add(gay);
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
  const ARR = { lead: T + 0.85, chuteT: 1.1, trayT: 0.24, settle: 0.18, from: 2.2 };
  function arrivalPose(P, u) { // u: seconds since the slide started
    const tilt = qAxis(Z, -chute.angle), base = P.isBox ? qAxis(Y, P.psi) : qAxis(Y, Math.PI / 2 + 0.1).multiply(qAxis(X, Math.PI));
    const qc = tilt.multiply(base);
    const top = chute.start.clone().addScaledVector(chute.dir, ARR.from).addScaledVector(nChute, P.rest + 0.003);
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
    if (a < t0) { st.visible = false; return st; }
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
  for (const P of plans) for (let n = 0; n < 2; n++) {
    const o = P.make(); o.group.userData.dynamic = true; stage.content.add(o.group);
    insts.push({ P, n, o, rel: relTimes[plans.indexOf(P)] });
  }
  const relA = (I, t) => wrap(t - I.rel + ARR.lead, LOOP) - ARR.lead + I.n * LOOP;

  // ---- the pile behind the pick spot (static), and a few strays
  const pile = new THREE.Group(); pile.name = 'pile'; statics.add(pile);
  const pileSpecs = [
    // [kind, along-slope x, z, layer, yaw, seed, extra]
    ['bag', -0.91, 0.16, 0, 0.3, 31, { color: 'white', w: 0.36, d: 0.27, t: 0.06 }],
    ['env', -0.86, 0.45, 0, -0.5, 32, { color: 'white' }],
    ['box', -0.93, 0.42, 1, 1.2, 33, { w: 0.2, d: 0.14, h: 0.09 }],
    ['bag', -0.79, 0.3, 1, 1.4, 34, { color: 'charcoal', w: 0.3, d: 0.22, t: 0.045 }],
    ['env', -0.73, 0.1, 0, 1.0, 35, {}],
    ['bag', -0.93, 0.25, 2, -0.3, 36, { color: 'grey', w: 0.28, d: 0.2, t: 0.04, sticker: true }],
    ['bag', -0.73, 0.5, 0, 1.75, 37, { color: 'pearl', w: 0.26, d: 0.19, t: 0.035 }],
    ['env', -0.83, 0.22, 2, 0.6, 38, { color: 'white', w: 0.24, d: 0.16 }],
    ['box', -0.97, 0.1, 1, 0.2, 39, { w: 0.16, d: 0.12, h: 0.08, tone: 1 }],
    ['env', -0.95, 0.38, 2, 2.1, 45, { color: 'kraft', w: 0.3, d: 0.2 }],
    ['bag', -0.82, 0.48, 1, 0.9, 46, { color: 'white', w: 0.25, d: 0.18, t: 0.03 }],
    ['bag', -1.0, 0.12, 2, 1.1, 47, { color: 'grey', w: 0.3, d: 0.22, t: 0.04 }],
    ['env', -0.78, 0.12, 1, -0.2, 48, { color: 'white', w: 0.22, d: 0.15 }],
  ];
  const layerH = [0, 0.045, 0.085];
  {
    const sb = smallBox({ w: SUPPORT.w, d: SUPPORT.d, h: SUPPORT.h, seed: 30, label: false, tone: 1 });
    const sx = PICK.edge - 0.12;
    sb.group.position.copy(V(sx, floorY(sx), PICK.z).addScaledVector(nFloor, SUPPORT.h / 2 + 0.001));
    sb.group.quaternion.copy(qAxis(Z, -slope).multiply(qAxis(Y, Math.PI / 2 + 0.05))); pile.add(sb.group);
  }
  for (const [kind, x, z, layer, yaw, seed, ex] of pileSpecs) {
    const o = kind === 'bag' ? polybag({ seed, ...ex }) : kind === 'env' ? paddedMailer({ seed, ...ex }) : smallBox({ seed, ...ex });
    const flip = seed % 2 === 0 && kind !== 'box';
    const rr = rng(seed);
    const q = qAxis(Z, -slope).multiply(qAxis(Y, yaw)).multiply(qAxis(X, (flip ? Math.PI : 0) + rr.range(-0.08, 0.08))).multiply(qAxis(Z, rr.range(-0.1, 0.1)));
    const p = V(x, floorY(x), z).addScaledVector(nFloor, o.rest + layerH[layer] + 0.002);
    o.group.position.copy(p); o.group.quaternion.copy(q); o.group.updateMatrixWorld(true);
    // keep it inside the tray walls (a pile settles against them)
    const bb = new THREE.Box3().setFromObject(o.group), m = 0.006;
    if (bb.max.z > TRAY.z1 - m) o.group.position.z -= bb.max.z - (TRAY.z1 - m);
    if (bb.min.z < TRAY.z0 + m) o.group.position.z += (TRAY.z0 + m) - bb.min.z;
    if (bb.min.x < TRAY.back + m) { const dx = (TRAY.back + m) - bb.min.x; o.group.position.x += dx; o.group.position.y -= dx * Math.tan(slope); }
    pile.add(o.group);
  }
  // rejects in the gaylord, a scrap and a stray label backing on the floor
  const ins = gay.userData.inside;
  [['bag', 0.1, 0.0, 41, 'white'], ['box', -0.18, 0.2, 42], ['env', 0.25, -0.25, 43], ['bag', -0.08, -0.2, 44, 'grey']].forEach(([kind, x, z, seed, color], i) => {
    const o = kind === 'bag' ? polybag({ seed, color }) : kind === 'env' ? paddedMailer({ seed }) : smallBox({ seed });
    o.group.position.set(x, ins.y + o.rest + i * 0.03, z); o.group.rotation.set(rng(seed)() * 0.3, seed, 0.15 * (i % 2)); gay.add(o.group);
  });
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
  const palmDown = (S) => { const s = S === 'L' ? 1 : -1; const palm = V(0, -1, 0), xh = palm.clone().multiplyScalar(-s), yh = V(-0.25, 0, -1).normalize(); return qBasis(xh, yh, xh.clone().cross(yh)); };
  const restQ = (pitch) => { const xh = V(1, 0, 0), yh = V(0, Math.sin(pitch), -Math.cos(pitch)); return qBasis(xh, yh, xh.clone().cross(yh)); };
  const readyL = (() => { bot.restPose(); bot.setStance(0.3); bot.setTorso(0, 0.15); const p = V(0.2, 0.97, 0.24); bot.reachTo('L', p); bot.root.updateMatrixWorld(true); const q = J.wrist_L.getWorldQuaternion(Q()); bot.restPose(); return { p, q }; })();

  // torso and head: [crouch, pelvis yaw, waist yaw, lean]; gaze points
  const body = (crouch, pyaw, wyaw, lean) => [crouch, pyaw, wyaw, lean];
  const torsoKeys = [];
  const gazeKeys = [];
  const gaze = (t, p, stop = false) => gazeKeys.push({ t, q: [p.x, p.y, p.z], stop });
  for (const k of [0, 1]) {
    const rr = rel[k], P = plans[k];
    torsoKeys.push({ t: rr - 2.35, q: k === 0 ? body(0.38, -0.24, -0.56, 0.32) : body(0.44, -0.27, -0.58, 0.38), stop: true });
    torsoKeys.push({ t: rr - 1.05, q: body(0.28, -0.05, -0.12, 0.1) });
    torsoKeys.push({ t: rr - 0.05, q: body(0.34, 0.0, 0.04, 0.24), stop: true });
    gaze(rr - 2.75, P.pickPos.clone().add(V(0.05, 0, 0))); gaze(rr - 2.1, P.pickPos.clone(), true);
    gaze(rr - 1.25, PRESENT.clone().add(V(0, -0.05, 0))); gaze(rr - 0.35, V(PLACE.x + 0.06, BELT.top, PLACE.z), true);
  }
  {
    const rr = rel[2], P = k2;
    torsoKeys.push({ t: rr - 1.65, q: body(0.46, -0.3, -0.78, 0.36), stop: true });
    torsoKeys.push({ t: rr - 1.05, q: body(0.4, -0.2, -0.5, 0.26) });
    torsoKeys.push({ t: rr - 0.6, q: body(0.34, -0.08, -0.2, 0.18) });
    torsoKeys.push({ t: rr - 0.02, q: body(0.38, 0.0, 0.02, 0.26), stop: true });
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
    const rr = rel[plans.indexOf(P)];
    const fR = followPose(P, rr, P.grasp.R), fL = followPose(P, rr, P.grasp.L);
    // right hand: pre-grasp above and outside the edge, down onto it, pinch, carry, let go after the handover
    const g0 = fR(rr - 2.3);
    key('R', rr - 2.5, offsetPose(g0, V(0.05, 0.06, 0.0)));
    addFollow('R', rr - 2.3, rr - 0.62, fR, true, true);
    const rel0 = fR(rr - 0.62);
    key('R', rr - 0.42, offsetPose(rel0, V(-0.09, 0.03, 0.0)));
    // left hand: approach from its side, pinch the end, lay the mailer on the belt, let go
    const l0 = fL(rr - 1.0);
    key('L', rr - 1.3, offsetPose(l0, V(0.07, 0.03, -0.04)));
    addFollow('L', rr - 1.0, rr + 0.0, fL, true, true);
    const lr = fL(rr + 0.0);
    key('L', rr + 0.14, offsetPose(lr, V(0.012 + BELT.v * 0.14, 0.03, -0.012)));
    key('L', rr + 0.4, offsetPose(lr, P.pat ? V(0.05 + BELT.v * 0.4, 0.08, -0.04) : V(-0.04, 0.09, -0.05)));
    if (P.pat) {
      const pat = (t) => { const ps = poseAt(P, rr, t); return { p: ps.p.clone().add(V(0.05, P.rest * ps.s.flatten + 0.016, 0)), q: palmDown('L') }; };
      const hv = pat(rr + PAT.hover); key('L', rr + PAT.hover, { p: hv.p.add(V(0, 0.05, 0)), q: hv.q });
      addFollow('L', rr + PAT.t0, rr + PAT.t1, pat, false, false);
      const up = pat(rr + PAT.up); key('L', rr + PAT.up, { p: up.p.add(V(0.0, 0.07, -0.04)), q: up.q });
    }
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
      key(S, rr + 0.34, offsetPose(e, out2));
    }
  }
  // left hand rests between jobs
  const restKey = (S, t, p) => {
    const q4 = [0, 0, 0, 0]; torso(t, q4); bot.setStance(q4[0], { yaw: q4[1] }); bot.setTorso(q4[2], q4[3]);
    bot.reachTo(S, p); bot.root.updateMatrixWorld(true);
    key(S, t, { p, q: J[`wrist_${S}`].getWorldQuaternion(Q()) });
  };
  restKey('L', rel[2] + 1.25, V(0.26, 0.93, 0.36));
  restKey('L', rel[0] + 1.6, V(0.26, 0.93, 0.36));
  key('R', rel[1] + 0.6, { p: V(-0.38, 1.0, 0.24), q: hands.R.keys.find((k) => Math.abs(k.t - (rel[1] - 0.42)) < 1e-6).q });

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
      { t0: rel[2] - 2.1, t1: rel[2] - 1.8, to: 0.08, style: 'wrap' }, { t0: rel[2] - 1.72, t1: rel[2] - 1.52, to: 0.42, style: 'wrap' },
      { t0: rel[2] + 0.0, t1: rel[2] + 0.12, to: 0.12, style: 'wrap' }, { t0: rel[2] + 0.2, t1: rel[2] + 0.45, to: 0.04, style: 'wrap' },
    ],
    L: [
      ...[0, 1].flatMap((k) => { const rr = rel[k]; return [
        { t0: rr - 1.35, t1: rr - 1.05, to: 0.3, style: 'pinch' }, { t0: rr - 1.0, t1: rr - 0.82, to: 1.0, style: 'pinch' },
        { t0: rr + 0.0, t1: rr + 0.16, to: 0.45, style: 'pinch' }, { t0: rr + 0.22, t1: rr + 0.42, to: 0.03, style: 'pinch' }]; }),
      { t0: rel[0] + 0.44, t1: rel[0] + 0.6, to: 0.04, style: 'wrap' },   // flat hand for the pat
      { t0: rel[0] + 1.0, t1: rel[0] + 1.4, to: 0.03, style: 'wrap' },
      { t0: rel[1] + 0.44, t1: rel[1] + 0.6, to: 0.05, style: 'wrap' },
      { t0: rel[2] - 2.1, t1: rel[2] - 1.8, to: 0.08, style: 'wrap' }, { t0: rel[2] - 1.72, t1: rel[2] - 1.52, to: 0.42, style: 'wrap' },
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
      const elbow = S === 'L' ? V(0.6, -0.6, -0.5) : V(-0.6, -0.6, -0.5);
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
    placeParcels(t);
  });
  stage.setTime(0);

  // ---------------------------------------------------------------- checks (tools and shots read these)
  const debug = {
    plans, pinch, hands,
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
    speeds(S, fps = 60) { const o = []; let p = null; const N = Math.round(LOOP * fps); for (let i = 0; i <= N; i++) { const t = i / fps; stage.setTime(t); const g = J[`grip_${S}`].getWorldPosition(V()); if (p) o.push([+t.toFixed(3), +(g.distanceTo(p) * fps).toFixed(3), +err[S].toFixed(3)]); p = g; } return o; },
  };
  return Object.assign(stage, { LOOP, debug, bot, hardware: HARDWARE });
}
