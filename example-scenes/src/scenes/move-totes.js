/**
 * Scene "move-totes": a legged humanoid moves divided totes from a gravity flow lane onto a belt conveyor
 * at a tote transfer point. Per 11.0 s loop: bend, hands come in open, fingers curl through the end
 * hand-holds, lift clear of the stop bar, a quarter turn made of steps and two short steps, set the tote
 * down at the near edge of the belt, let go, step back while the belt indexes the tote away and the next
 * tote rolls into the pick slot. Everything is a pure function of t, periodic in LOOP (robot, totes,
 * rollers, drums, flaps, camera).
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { createHumanoid } from '../humanoid/index.js';
import { colorMaterial, closedCarton, flatPack, cardboardScrap, scatter } from '../props/index.js';
import { rng } from '../stage/rng.js';
import {
  dividedTote, toteStack, bagGeometry, TOTE_PLASTIC, DIVIDED_TOTE, flowLaneCart, beltLine, autonomousCart, fiducialTag, guardRail, photoEye, scanTunnel,
} from '../props/transfer.js';

export const LOOP = 11.0;
const PHASE = 2.7; // the loop starts mid-carry (scene time 2.7 s), so the first frames show a robot walking with a tote
export const HARDWARE = 'No maker’s robot is shown: the legged humanoid is a generic design modelled in code, and so are the building, racking, flow lane, belt conveyor, cart, totes and goods; environment light and floor texture from Poly Haven (CC0, empty_warehouse_01, smooth_concrete_floor). Full list: LICENSES.md.';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ph = (t, a, b) => clamp01((t - a) / (b - a));
const sm = (x) => x * x * (3 - 2 * x);

// ---------------------------------------------------------------- layout (world, metres)
const SIZE = { x: DIVIDED_TOTE.w, y: DIVIDED_TOTE.h, z: DIVIDED_TOTE.d }; // carried with the long side across the body
const HOLD = { handY: 0.08, handZ: -0.009, handOut: 0.003, handPitch: -1.0, grip: 0.5 }; // fingers through the end hand-holds
const SLOT = 0.62; // tote pitch on the flow lane
const GAP = 0.16; // extra space the escapement keeps behind the pick slot
const LANE = { x1: 0.33, x0: -2.75, z: 0.47, width: 0.46, top: 0.75, slope: 0.03 };
const PICK_X = 0;
const B = { x: 0.45, z: 0 }; // place stance: a quarter turn left and two short steps
const YAW_B = Math.PI / 2;
const PLACE_OUT = 0.4; // tote centre ahead of the pelvis at the set-down (near wall 0.2 m out)
const BELT = { x: B.x + PLACE_OUT + 0.025, top: 0.8, width: 0.5, z0: 0.62, z1: -6.6, step: 1.6, tunnelZ: -4.4 };
// roller / drum radii chosen so one index turns them a whole number of times (seamless loop)
const LANE_RR = SLOT / (2 * Math.PI * 5);
const DRUM_R = BELT.step / (2 * Math.PI * 6), RETURN_R = BELT.step / (2 * Math.PI * 10);
const TM = { bend0: 0.3, bend1: 0.95, close0: 0.95, close1: 1.4, lift0: 1.4, lift1: 2.4, down0: 4.85, down1: 5.85, open1: 6.25, rise1: 7.0, retract1: 7.0, relax0: 7.5, relax1: 8.3 };
const BELT_T = [7.05, 10.75], QUEUE_T = [9.1, 10.25];
const BEND = { pick: { crouch: 0.2, lean: 0.24 }, place: { crouch: 0.13, lean: 0.13 } };

export async function createMoveTotes({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'warehouse-transfer', loop: LOOP,
    camera: { pos: [3.05, 1.9, 1.95], target: [0.22, 0.92, 0.02], fov: 26, focus: [0.25, 1.0, 0.05], drift: 0.6 },
    shadow: { centre: [0.2, 0.8, -0.4], size: 3.4 },
  });
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);
  const dyn = new THREE.Group(); dyn.name = 'dynamic'; dyn.userData.dynamic = true; stage.content.add(dyn);

  // ---------------------------------------------------------------- station
  const lane = flowLaneCart({ ...LANE, rr: LANE_RR, seed: 3 });
  stage.content.add(lane.group);
  const laneTag = fiducialTag({ size: 0.1, seed: 12 }); place(laneTag, -1.2, lane.laneY(-1.2) - 0.07, LANE.z - LANE.width / 2 - 0.0045, 0, Math.PI, 0); statics.add(laneTag);
  // empties on the return lane
  { const xc = (LANE.x0 + LANE.x1) / 2 - 0.05, ry = (x) => 0.36 + 0.01 + LANE_RR + (x - xc) * LANE.slope;
    [-2.35, -1.7, -1.06].forEach((x, i) => { const e = dividedTote({ color: i === 1 ? TOTE_PLASTIC.grey : TOTE_PLASTIC.lightBlue, seed: 70 + i, goods: false, dividers: i !== 2 }); place(e, x, ry(x), LANE.z + 0.03, 0, 0, Math.atan(LANE.slope)); statics.add(e); }); }

  // escapement: a pop-up stop blade that holds the first waiting tote GAP behind the pick slot
  const ESC_X = PICK_X - SIZE.x / 2 - GAP - 0.012;
  const esc = new THREE.Group(); esc.userData.dynamic = true; place(esc, ESC_X, lane.laneY(ESC_X) - 0.012, LANE.z, 0, 0, -Math.atan(LANE.slope)); stage.content.add(esc);
  const escBlade = new THREE.Group(); esc.add(escBlade);
  escBlade.add(place(mesh(rbox(0.01, 0.07, 0.3, 0.002, 1), colorMaterial(0xd6a925, { roughness: 0.5, wear: 0.6, seed: 14 })), 0, 0.035, 0));
  esc.add(place(mesh(rbox(0.05, 0.04, 0.34, 0.004, 1), colorMaterial(0x3d4246, { roughness: 0.5, metalness: 0.3 })), 0.01, -0.03, 0)); // actuator housing under the rollers
  const belt = beltLine({ x: BELT.x, z0: BELT.z0, z1: BELT.z1, width: BELT.width, top: BELT.top, seed: 2, drumR: DRUM_R, returnR: RETURN_R });
  stage.content.add(belt.group);
  const tun = scanTunnel({ width: BELT.width, beltTop: BELT.top, ih: 0.34, length: 1.0 }); place(tun.group, BELT.x, 0, BELT.tunnelZ); stage.content.add(tun.group);
  const eye = photoEye(); place(eye, BELT.x + BELT.width / 2 + 0.012, BELT.top - 0.02, -0.45, 0, Math.PI, 0); statics.add(eye);
  const eye2 = photoEye(); place(eye2, BELT.x - BELT.width / 2 - 0.012, BELT.top - 0.02, -0.45, 0, 0, 0); statics.add(eye2);
  for (const [z, s] of [[-1.3, 31], [-3.2, 32]]) { const tg = fiducialTag({ size: 0.12, seed: s }); place(tg, BELT.x + BELT.width / 2 + 0.006, BELT.top - 0.065, z, 0, Math.PI / 2, 0); statics.add(tg); }
  // yellow guard rail along the far side of the belt (the walkway side), and a short one across the belt's head
  const gr = guardRail({ x0: -3.4, x1: -0.7, posts: 1.35, seed: 6 }); place(gr, BELT.x + 0.62, 0, 0, 0, -Math.PI / 2, 0); statics.add(gr);
  // control box with a stack light on the belt's far side, near the head
  const cb = new THREE.Group(); place(cb, BELT.x + BELT.width / 2 + 0.09, 0, -0.95, 0, -Math.PI / 2, 0); statics.add(cb);
  cb.add(place(mesh(rbox(0.05, 1.05, 0.05, 0.004, 1), colorMaterial(0x9ea4a8, { roughness: 0.45, metalness: 0.4 })), 0, 0.525, -0.04));
  cb.add(place(mesh(rbox(0.3, 0.38, 0.16, 0.012, 2), colorMaterial(0xc9cbc6, { roughness: 0.5, wear: 0.4, seed: 30 })), 0, 0.95, 0.05));
  cb.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 20).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xa31d16, roughness: 0.3, clearcoat: 0.6 })), 0.07, 1.02, 0.14));
  cb.add(place(mesh(rbox(0.08, 0.08, 0.012, 0.005, 2), colorMaterial(0xd6a925, { roughness: 0.5 })), 0.07, 1.02, 0.13));
  cb.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.015, 16).rotateX(Math.PI / 2), colorMaterial(0x2f7d4a, { roughness: 0.4 })), -0.07, 1.04, 0.137));
  cb.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.015, 16).rotateX(Math.PI / 2), colorMaterial(0x2b2d30, { roughness: 0.4 })), -0.07, 0.97, 0.137));
  [[0x2f9a55, 0.9], [0xc9a43a, 0], [0x9c3a30, 0]].forEach(([c, e], i) => cb.add(place(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, emissive: c, emissiveIntensity: e })), 0, 1.17 + i * 0.051, 0.05)));

  // parked autonomous cart in its taped spot, carrying a stack of totes, and a second one further back
  const cartA = autonomousCart({ seed: 2 }); place(cartA.group, -1.35, 0, -1.35, 0, 0.04, 0); statics.add(cartA.group);
  const onCart = toteStack({ n: 2, seed: 81, topGoods: 0.8 }); place(onCart, 0, cartA.shelfY, 0, 0, 0.02, 0); cartA.group.add(onCart);
  const cartB = autonomousCart({ seed: 5 }); place(cartB.group, -1.4, 0, -2.45, 0, -0.03, 0); statics.add(cartB.group);
  const onCartB = dividedTote({ seed: 83, goods: false }); place(onCartB, 0.02, cartB.shelfY, 0.01, 0, -0.04, 0); cartB.group.add(onCartB);

  // stacks by the station: full totes waiting, empties, a carton or two, a strip of floor mess
  const r = rng(404);
  const st1 = toteStack({ n: 3, seed: 91, topGoods: 0.9 }); place(st1, 1.6, 0, -1.45, 0, 1.62, 0); statics.add(st1);
  const st2 = toteStack({ n: 2, seed: 92, topGoods: 0.5, mixed: true }); place(st2, -0.75, 0, -0.55, 0, 0.12, 0); statics.add(st2);
  // stacks of full and empty totes around the station, not quite square
  [[-2.25, -0.35, 5, 0.6], [-2.23, 0.1, 4, 0], [-2.9, -0.15, 6, 0], [-0.55, -2.55, 4, 0.5], [0.15, -1.6, 3, 0.7]].forEach(([x, z, n, goods], i) => {
    const st = toteStack({ n, seed: 50 + i, topGoods: goods, mixed: i % 2 === 1 }); place(st, x, 0, z, 0, r.range(-0.08, 0.08) + (i === 2 ? Math.PI / 2 : 0), 0); statics.add(st);
  });
  const flip = dividedTote({ seed: 3, goods: false, dividers: false }); place(flip, -1.95, 0.25, 0.85, Math.PI, 0.3, 0); statics.add(flip);
  const leanTote = dividedTote({ seed: 95, goods: { seed: 95, fill: 0.45 } }); place(leanTote, -0.95, 0, 1.05, 0, 0.35, 0); statics.add(leanTote);
  const ct = closedCarton({ w: 0.4, d: 0.3, h: 0.25, label: true, seed: 12 }); place(ct, -0.6, 0, 1.25, 0, -0.4, 0); statics.add(ct);
  const fp = flatPack({ w: 0.6, d: 0.4, count: 7, seed: 9 }); place(fp, 1.55, 0, -0.55, 0, 0.2, 0); statics.add(fp);
  for (const p of scatter(77, 5, { x: [-1.0, 2.0], z: [-1.6, 1.6], minDist: 0.5 })) {
    if (Math.abs(p.x - 0.2) < 0.7 && Math.abs(p.z) < 0.7) continue; // keep the robot's floor clear
    if (Math.abs(p.x - BELT.x) < 0.4) continue;
    const sc = cardboardScrap({ seed: p.i + 21, size: r.range(0.08, 0.15) }); place(sc, p.x, 0, p.z, 0, p.ry, 0); statics.add(sc);
  }
  // a dropped polybag by the lane cart's leg
  const bag = new THREE.Group(); place(bag, -0.55, 0.0, 0.78, 0, 0.6, 0); statics.add(bag);
  bag.add(place(mesh(bagGeometry(0.2, 0.03, 0.15, 5), new THREE.MeshPhysicalMaterial({ color: 0x5f6468, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 })), 0, 0.012, 0, 0.05, 0, -0.04));
  bakeStatic(statics);
  for (const g of [lane.group, belt.group, tun.group]) bakeStatic(g); // their turning parts are flagged dynamic and stay separate

  // ---------------------------------------------------------------- moving totes (all alike: the chain swaps at the seam)
  const chainTote = (i) => { const g = new THREE.Group(); const t = dividedTote({ color: TOTE_PLASTIC.lightBlue, seed: 7, goods: { seed: 7, fill: 1, endMax: 0.14 } }); t.position.y = -SIZE.y / 2; g.add(t); g.name = 'tote' + i; dyn.add(g); return g; };
  const carried = chainTote('C');
  const queue = [1, 2, 3, 4, 5].map((i) => chainTote('Q' + i));
  const onBelt = [1, 2, 3].map((i) => chainTote('B' + i));

  // ---------------------------------------------------------------- robot
  const bot = createHumanoid({ base: 'legs' });
  stage.robotRoot.add(bot.root);
  const J = bot.joints;
  const ARM = ['shoulder', 'elbow', 'forearm', 'wrist'];
  const FING = Object.keys(J).filter((n) => /^(index|middle|ring|little|thumb)_/.test(n));
  const grabArms = () => { const o = {}; for (const S of ['L', 'R']) for (const n of ARM) o[`${n}_${S}`] = J[`${n}_${S}`].quaternion.clone(); for (const n of FING) o[n] = J[n].quaternion.clone(); return o; };
  const blendArms = (a, b, k) => { for (const n in a) J[n].quaternion.copy(a[n]).slerp(b[n], k); };

  const laneAng = Math.atan(LANE.slope);
  const laneQ = new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), -laneAng);
  const laneCentre = (x) => V3(x, lane.laneY(x), LANE.z).add(V3(Math.sin(laneAng), Math.cos(laneAng), 0).multiplyScalar(SIZE.y / 2));
  const PICK = laneCentre(PICK_X);
  const PLACE = V3(B.x + PLACE_OUT, BELT.top + SIZE.y / 2 + 0.002, B.z);
  const placeQ = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), YAW_B);

  const path = [
    { t: 0, x: 0, z: 0, yaw: 0 },
    { t: 1.95, x: 0, z: 0, yaw: 0 },
    { t: 3.2, x: B.x * 0.35, z: B.z - 0.08, yaw: YAW_B * 0.5 }, // turning, the hip keeps clear of the lane's end
    { t: 4.45, x: B.x, z: B.z, yaw: YAW_B },
    { t: 6.95, x: B.x, z: B.z, yaw: YAW_B },
    { t: 8.0, x: 0.2, z: B.z - 0.12, yaw: 1.15 }, // step back from the belt, starting to turn
    { t: 9.3, x: 0.04, z: B.z - 0.12, yaw: 0 }, // turn to face the lane, clear of the lane rollers
    { t: 10.0, x: 0, z: 0, yaw: 0 }, // a last step up to the pick spot
    { t: LOOP, x: 0, z: 0, yaw: 0 },
  ];
  let GAIT = { stepTime: 0.58, maxStep: 0.34, lead: 1.2 };
  for (let i = 0; i < 3; i++) GAIT = { ...GAIT, initFeet: bot.planSteps(path, GAIT).end };

  /** pickUpFrom with a chosen bend (the library's uses bendFor(height), too deep for a near set-down). */
  function liftMove(t, amount, boxPosition, quaternion, bend, opts = {}) {
    const u = 1 - clamp01(amount), clear = opts.clearance ?? 0.1, c = opts.clearFrac ?? 0.4;
    const rise = sm(clamp01(u / c)), travel = sm(clamp01((u - c) / (1 - c))), e = 1 - sm(u);
    bot.walk(t, path, { ...GAIT, crouch: bend.crouch * e, lean: bend.lean * e, arms: false });
    const held = bot.carryPose(SIZE);
    const p = boxPosition.clone().add(V3(0, clear * rise, 0)).lerp(held.position, travel);
    const q = quaternion.clone().slerp(held.quaternion, travel);
    return bot.carry(p, SIZE, { ...HOLD, quaternion: q });
  }

  /** hands hanging a little back at the sides (clear of the lane's front edge), k 0..1 from the plain hang */
  function tuckArms(k) { for (const [S, sg] of [['L', 1], ['R', -1]]) { bot.setJoint(`shoulder_${S}`, -0.1 + 0.16 * k, sg * 0.12, sg * 0.17); bot.setJoint(`elbow_${S}`, -0.32 + 0.1 * k, 0, 0); } }
  const beltMove = (t) => sm(ph(t, BELT_T[0], BELT_T[1]));
  const queueMove = (t) => sm(ph(t, QUEUE_T[0], QUEUE_T[1]));
  const reach = { misses: 0, frames: 0 };

  function poseRobot(t) {
    let boxPose;
    const kb = t < TM.bend1 ? sm(ph(t, TM.bend0, TM.bend1)) : 0, kr = t >= TM.open1 ? 1 - sm(ph(t, TM.open1, TM.rise1)) : 0;
    const relaxCrouch = BEND.pick.crouch * kb + BEND.place.crouch * kr, relaxLean = BEND.pick.lean * kb + BEND.place.lean * kr;
    if (t < TM.close1) {
      bot.walk(t, path, { ...GAIT, crouch: t < TM.bend1 ? relaxCrouch : BEND.pick.crouch, lean: t < TM.bend1 ? relaxLean : BEND.pick.lean });
      tuckArms(1);
      const relaxed = grabArms();
      const open = 1 - sm(ph(t, TM.close0, TM.close1));
      // hands come up and over first, then down outside the tote's ends (a straight line above the lane)
      const kB = sm(ph(t, 0.5, TM.bend1));
      const approach = PICK.clone().add(V3(0, 0.15 * (1 - kB), -0.1 * (1 - kB)));
      const res = bot.carry(approach, SIZE, { ...HOLD, open, quaternion: laneQ });
      if (t > TM.bend1) { reach.frames++; if (!res.reached) reach.misses++; }
      blendArms(relaxed, grabArms(), sm(ph(t, 0.05, 0.6)));
      boxPose = { position: PICK, quaternion: laneQ };
    } else if (t < TM.lift1) {
      boxPose = liftMove(t, 1 - ph(t, TM.lift0, TM.lift1), PICK, laneQ, BEND.pick, { clearance: 0.075 });
    } else if (t < TM.down0) {
      bot.walk(t, path, { ...GAIT, arms: false });
      boxPose = bot.carry(null, SIZE, HOLD);
    } else if (t < TM.down1) {
      boxPose = liftMove(t, ph(t, TM.down0, TM.down1), PLACE, placeQ, BEND.place, { clearance: 0.06 });
    } else {
      // walking back with the arms hanging still (no swing: the lane and the belt are close at hand height)
      bot.walk(t, path, { ...GAIT, crouch: t < TM.open1 ? BEND.place.crouch : relaxCrouch, lean: t < TM.open1 ? BEND.place.lean : relaxLean, arms: false });
      bot.relaxArms(0);
      tuckArms(sm(ph(t, TM.relax0, TM.relax1)));
      const relaxed = grabArms();
      // open, then draw the hands up and back toward the body (clear of the belt) before they drop
      const kq = sm(ph(t, TM.open1, TM.retract1));
      const held = bot.carryPose(SIZE, { gap: -0.1, dy: -0.24 });
      const handsAt = PLACE.clone().add(V3(0, 0.04 * Math.sin(Math.PI * Math.min(1, kq * 1.6)), 0)).lerp(held.position, kq);
      const res = bot.carry(handsAt, { ...SIZE, x: SIZE.x - 0.16 * kq }, { ...HOLD, open: sm(ph(t, TM.down1, TM.open1)), quaternion: placeQ.clone().slerp(held.quaternion, kq) });
      if (t < TM.open1) { reach.frames++; if (!res.reached) reach.misses++; }
      blendArms(grabArms(), relaxed, sm(ph(t, TM.relax0, TM.relax1)));
      boxPose = null;
    }
    if (boxPose && boxPose.reached === false && t >= TM.close1) reach.misses++;
    if (boxPose && t >= TM.close1) reach.frames++;
    return boxPose;
  }

  function gaze(t) {
    bot.root.updateMatrixWorld(true);
    const p = J.pelvis.getWorldPosition(new THREE.Vector3());
    const f = V3(0, 0, 1).applyQuaternion(J.pelvis.getWorldQuaternion(new THREE.Quaternion())); f.y = 0; f.normalize();
    const ahead = p.clone().add(f.multiplyScalar(1.6)).setY(0.85);
    const kCart = Math.min(1, 1 - sm(ph(t, 1.9, 2.6)) + sm(ph(t, 8.0, 9.0)));
    const kConv = sm(ph(t, 3.6, 4.4)) * (1 - sm(ph(t, 6.4, 7.2)));
    bot.lookAt(ahead.clone().lerp(PICK.clone().setY(PICK.y - 0.05), kCart).lerp(PLACE, kConv));
    bot.root.updateMatrixWorld(true);
  }

  const rot = new THREE.Quaternion();
  function update(t) {
    t = (((t + PHASE) % LOOP) + LOOP) % LOOP; // scene time: t = 0 shows the robot already walking with a tote
    const boxPose = poseRobot(t);
    gaze(t);
    const bm = beltMove(t), qm = queueMove(t);
    if (boxPose) { carried.position.copy(boxPose.position); carried.quaternion.copy(boxPose.quaternion); }
    else { carried.position.copy(PLACE).add(V3(0, 0, -BELT.step * bm)); carried.quaternion.copy(placeQ); }
    queue.forEach((q, i) => {
      // the escapement holds the first waiting tote back by GAP, so a hand fits between the totes
      const x = PICK_X - SLOT * i - (SLOT + GAP) + (i === 0 ? SLOT + GAP : SLOT) * qm;
      q.position.copy(laneCentre(x)); q.quaternion.copy(laneQ);
      q.visible = x - SIZE.x / 2 > LANE.x0 + 0.02;
    });
    onBelt.forEach((q, i) => {
      q.position.copy(PLACE).add(V3(0, 0, -BELT.step * (i + 1) - BELT.step * bm)); q.quaternion.copy(placeQ);
      q.visible = q.position.z > BELT.tunnelZ - 0.5;
    });
    lane.setRoll(SLOT * qm);
    // blade drops before the release and pops up once the released tote has passed and before the next arrives
    const down = sm(ph(t, QUEUE_T[0] - 0.2, QUEUE_T[0])) * (1 - sm(clamp01((qm - 0.8) / 0.12)));
    escBlade.rotation.z = -1.35 * down;
    belt.setTravel(BELT.step * bm);
    // flap curtain: opens as a tote passes the entry
    let k = 0;
    for (const q of [carried, ...onBelt]) { if (!q.visible) continue; const d = q.position.z - BELT.tunnelZ; if (d < 0.35 && d > -0.8) k = Math.max(k, clamp01((0.35 - d) / 0.3) * clamp01((d + 0.8) / 0.3)); }
    tun.setFlaps(sm(k));
    void rot;
  }
  stage.onTime(update);
  stage.setTime(0);

  // ---------------------------------------------------------------- checks (tools/move-totes-check.mjs)
  const FOOT = { toe: 0.135, heel: -0.075, ankleY: 0.085 };
  /** distance of q outside the convex hull of pts (0 inside), as in preview/humanoid-carry.js */
  function outsideHull(pts, q) {
    if (pts.length < 3) return 0;
    const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const h = lo.slice(0, -1).concat(up.slice(0, -1));
    let inside = true, best = Infinity;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      if (cr(a, b, q) < 0) inside = false;
      const ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] ** 2 + ab[1] ** 2;
      const u = Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2));
      best = Math.min(best, Math.hypot(q[0] - a[0] - u * ab[0], q[1] - a[1] - u * ab[1]));
    }
    return inside ? 0 : best;
  }
  const debug = {
    bot, path, GAIT, PICK, PLACE, reach,
    /** planted-foot drift, knee rate, torso tilt, reach misses, finger-in-wall, seam of every moving thing. */
    measure(fps = 30) {
      const res = { drift: { toe: 0, heel: 0 }, driftAt: {}, kneeMaxDeltaDegPerFrame: 0, torsoTiltMaxDeg: 0, finger: { inWallMaxMm: 0, at: null, frames: 0, throughOpening: 0 } };
      const anchors = { L: {}, R: {} }; let prevK = null;
      reach.misses = 0; reach.frames = 0;
      const sole = (S, f) => J[`ankle_${S}`].localToWorld(V3(0, -FOOT.ankleY, f));
      const hold = DIVIDED_TOTE.hold;
      const fingerMeshes = [], robotMeshes = []; bot.root.traverse((o) => { if (o.isMesh) robotMeshes.push(o); });
      res.clash = { maxMm: 0, at: null };
      res.support = { frames: 0, outside: 0, maxMm: 0, at: null, list: [] };
      const solids = [
        { name: 'laneRollers', min: [LANE.x0, lane.laneY(LANE.x1) - 0.07, LANE.z - LANE.width / 2 - 0.005], max: [LANE.x1, lane.laneY(0) + 0.002, LANE.z + LANE.width / 2 + 0.035] },
        { name: 'laneGuide', min: [LANE.x0 + 0.1, lane.laneY(0) + 0.03, LANE.z - LANE.width / 2 - 0.033], max: [LANE.x1 - 0.1, lane.laneY(0) + 0.07, LANE.z - LANE.width / 2 - 0.027] },
        { name: 'stopBar', min: [LANE.x1 - 0.015, lane.laneY(LANE.x1) - 0.03, LANE.z - LANE.width / 2 + 0.06], max: [LANE.x1 + 0.025, lane.laneY(LANE.x1) + 0.032, LANE.z + LANE.width / 2 - 0.06] },
        { name: 'laneLegs', min: [LANE.x0, 0, LANE.z - LANE.width / 2 - 0.01], max: [LANE.x1, 0.7, LANE.z - LANE.width / 2 + 0.03] },
        { name: 'belt', min: [BELT.x - BELT.width / 2 - 0.02, BELT.top - 0.14, BELT.z1], max: [BELT.x + BELT.width / 2 + 0.02, BELT.top + 0.002, BELT.z0] },
        { name: 'beltGuide', min: [BELT.x - BELT.width / 2 - 0.012, BELT.top + 0.02, BELT.z1], max: [BELT.x - BELT.width / 2 - 0.008, BELT.top + 0.063, BELT.z0 - 0.15] },
      ];
      for (const S of ['L', 'R']) J[`hand_${S}`].traverse((o) => { if (!o.isMesh) return; let p = o, f = false; while (p && p !== J[`hand_${S}`]) { if (/^(index|middle|ring|little)_/.test(p.name)) f = true; p = p.parent; } if (f) fingerMeshes.push(o); });
      for (let i = 0; i <= Math.round(LOOP * fps); i++) {
        const t = i / fps; stage.setTime(t - PHASE); stage.scene.updateMatrixWorld(true);
        const F = bot.feetAt(path, t, GAIT);
        for (const S of ['L', 'R']) {
          const st = F[S];
          for (const [name, f, ok] of [['toe', FOOT.toe, st.contact && st.pitch >= -1e-9], ['heel', FOOT.heel, st.contact && st.pitch <= 1e-9]]) {
            const p = sole(S, f);
            if (!ok) { anchors[S][name] = null; continue; }
            if (!anchors[S][name]) { anchors[S][name] = p.clone(); continue; }
            const d = p.distanceTo(anchors[S][name]);
            if (d > res.drift[name]) { res.drift[name] = d; res.driftAt[name] = `${S}@${t.toFixed(2)}`; }
          }
        }
        // pelvis over the support area (convex hull of the feet in contact) while walking
        if ((t >= TM.lift1 && t <= TM.down0) || (t >= 7.0 && t <= 9.7)) {
          const pv = J.pelvis.getWorldPosition(new THREE.Vector3()), pts = [];
          for (const S of ['L', 'R']) if (F[S].contact) for (const f of [FOOT.toe, FOOT.heel]) for (const sx of [-1, 1]) { const q = J[`ankle_${S}`].localToWorld(V3(sx * 0.045, -FOOT.ankleY, f)); pts.push([q.x, q.z]); }
          const out = outsideHull(pts, [pv.x, pv.z]);
          res.support.frames++; if (out > 0.005) { res.support.outside++; res.support.list.push(`${t.toFixed(2)}:${(out * 1000).toFixed(0)}`); }
          if (out > res.support.maxMm / 1000) { res.support.maxMm = +(out * 1000).toFixed(1); res.support.at = t.toFixed(2); }
        }
        const k = [J.knee_L.rotation.x, J.knee_R.rotation.x];
        if (prevK) { const dk = Math.max(Math.abs(k[0] - prevK[0]), Math.abs(k[1] - prevK[1])) * 57.2958; if (dk > res.kneeMaxDeltaDegPerFrame) { res.kneeMaxDeltaDegPerFrame = +dk.toFixed(2); res.kneeAt = t.toFixed(3); } }
        prevK = k;
        // fingers vs the carried tote's walls while gripping (closed hands)
        const gripping = (t >= TM.close1 && t < TM.down1);
        if (gripping) {
          res.finger.frames++;
          const inv = carried.matrixWorld.clone().invert(); const v = new THREE.Vector3(); let worst = 0, through = false;
          for (const o of fingerMeshes) {
            const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), pos = o.geometry.attributes.position;
            for (let j = 0; j < pos.count; j += 4) {
              v.fromBufferAttribute(pos, j).applyMatrix4(M);
              const ax = Math.abs(v.x), wallX = v.y > SIZE.y / 2 - 0.024 ? SIZE.x / 2 : DIVIDED_TOTE.body.w / 2;
              if (ax >= wallX || v.y > SIZE.y / 2) continue;
              const yb = v.y + SIZE.y / 2, inOpen = Math.abs(v.z) < hold.w / 2 && yb > hold.y0 && yb < hold.y1;
              if (inOpen) { through = true; continue; }
              if (ax > wallX - 0.03 && Math.abs(v.z) < SIZE.z / 2) worst = Math.max(worst, wallX - ax); // through the wall, not the opening
            }
          }
          if (through) res.finger.throughOpening++;
          if (worst * 1000 > res.finger.inWallMaxMm) { res.finger.inWallMaxMm = worst * 1000; res.finger.at = t.toFixed(2); }
        }
        // robot vs the lane cart and the belt (axis-aligned boxes of their solid parts)
        if (i % 2 === 0) {
          const v = new THREE.Vector3();
          for (const o of robotMeshes) {
            const pos = o.geometry.attributes.position;
            for (let j = 0; j < pos.count; j += 7) {
              v.fromBufferAttribute(pos, j).applyMatrix4(o.matrixWorld);
              for (const b of solids) {
                if (v.x > b.min[0] && v.x < b.max[0] && v.y > b.min[1] && v.y < b.max[1] && v.z > b.min[2] && v.z < b.max[2]) {
                  const d = Math.min(v.x - b.min[0], b.max[0] - v.x, v.y - b.min[1], b.max[1] - v.y, v.z - b.min[2], b.max[2] - v.z);
                  if (d * 1000 > res.clash.maxMm) { res.clash.maxMm = +(d * 1000).toFixed(1); let q = o; while (q && !q.name) q = q.parent; res.clash.at = `${b.name}@${t.toFixed(2)}:${q?.name}`; }
                }
              }
            }
          }
        }
        if (t > TM.lift1 && t < TM.down0) {
          const up = V3(0, 1, 0).applyQuaternion(J.chest.getWorldQuaternion(new THREE.Quaternion()));
          res.torsoTiltMaxDeg = Math.max(res.torsoTiltMaxDeg, Math.acos(Math.min(1, up.y)) * 57.2958);
        }
      }
      res.reach = { misses: reach.misses, frames: reach.frames };
      res.drift = { toe_mm: +(res.drift.toe * 1000).toFixed(3), heel_mm: +(res.drift.heel * 1000).toFixed(3) };
      res.finger.inWallMaxMm = +res.finger.inWallMaxMm.toFixed(1);
      res.seam = debug.seam();
      return res;
    },
    /** compare t = 0 with t = LOOP: joints, every visible tote (as a set), rollers, drums, camera. */
    seam() {
      const snap = (t) => {
        stage.setTime(t); stage.scene.updateMatrixWorld(true);
        const joints = Object.keys(J).filter((n) => J[n].isObject3D).map((n) => J[n].matrixWorld.clone());
        const totes = [carried, ...queue, ...onBelt].filter((o) => o.visible).map((o) => o.matrixWorld.clone());
        const parts = []; for (const root of [belt.group, tun.group, lane.group, esc]) root.traverse((o) => { if (o.userData.dynamic || o.parent?.userData.dynamic) parts.push(o); });
        const inst = []; lane.rollers.updateMatrixWorld(); for (let i = 0; i < lane.rollers.count; i++) { const m = new THREE.Matrix4(); lane.rollers.getMatrixAt(i, m); inst.push(m); }
        return { joints, totes, parts: parts.map((o) => o.matrixWorld.clone()), inst, cam: stage.camera.matrixWorld.clone() };
      };
      const diff = (a, b) => { const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), pb = new THREE.Vector3(), qb = new THREE.Quaternion(), s = new THREE.Vector3(); a.decompose(pa, qa, s); b.decompose(pb, qb, s); return [pa.distanceTo(pb), qa.angleTo(qb)]; };
      const a = snap(0), b = snap(LOOP - 1e-6);
      const max = (arrA, arrB) => arrA.reduce((m, x, i) => { const [d, r] = diff(x, arrB[i]); return [Math.max(m[0], d), Math.max(m[1], r)]; }, [0, 0]);
      const toteSet = a.totes.length === b.totes.length ? a.totes.reduce((m, x) => { let best = [9, 9]; for (const y of b.totes) { const d = diff(x, y); if (d[0] < best[0]) best = d; } return [Math.max(m[0], best[0]), Math.max(m[1], best[1])]; }, [0, 0]) : ['count', a.totes.length, b.totes.length];
      const fmt = ([d, r]) => (typeof d === 'number' ? { mm: +(d * 1000).toFixed(3), deg: +(r * 57.2958).toFixed(3) } : [d, r]);
      return { joints: fmt(max(a.joints, b.joints)), totes: fmt(toteSet), parts: fmt(max(a.parts, b.parts)), laneRollers: fmt(max(a.inst, b.inst)), camera: fmt(diff(a.cam, b.cam)) };
    },
  };
  return Object.assign(stage, { LOOP, hardware: HARDWARE, debug });
}
