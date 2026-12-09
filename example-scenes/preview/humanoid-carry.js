// Tote carry demo for the generic humanoid.
//   default (?layout=loop): seamless 11.0 s loop. Pick a tote from a gravity roller cart, lift it clear of
//     the lip, a quarter turn and two steps to an indexing conveyor, set it down, let go, turn back, ready.
//     The next tote rolls into place on the cart; the belt carries the placed tote away.
//   ?layout=long: the earlier ~21 s version (cart, 2 m walk, conveyor, turn back).
// window.renderAt(t) draws one frame; window.measure(fps) returns the gait/carry measurements.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createHumanoid } from '../src/humanoid/index.js';

const qs = new URLSearchParams(location.search);
const LAYOUT = qs.get('layout') ?? 'loop';
const W = +(qs.get('w') ?? 730), H = +(qs.get('h') ?? 450);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(+(qs.get('dpr') ?? 1));
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
RectAreaLightUniformsLib.init();
const scene = new THREE.Scene();
const BG = '#8f8d89';
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 6, 14);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.26;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#a3a19c', roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const KEY = new THREE.Vector3(-1.2, 3.4, 3.2);
const soft = new THREE.RectAreaLight('#fff6ec', 2.6, 2, 2); soft.position.copy(KEY).add(new THREE.Vector3(1, 0, 0)); soft.lookAt(1, 0.9, 0); scene.add(soft);
const key = new THREE.DirectionalLight('#fff4e8', 1.25);
key.position.copy(KEY).add(new THREE.Vector3(1, 0, 0)); key.target.position.set(1, 0, 0); scene.add(key.target);
key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 5; key.shadow.bias = -0.0003; key.shadow.normalBias = 0.01;
Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -1.5, near: 0.5, far: 14 });
scene.add(key);
const fill = new THREE.DirectionalLight('#f0f3ff', 0.45); fill.position.set(4, 1.2, 2.2); scene.add(fill);
const rim = new THREE.DirectionalLight('#e6eeff', 2.0); rim.position.set(2.8, 2.8, -3.2); scene.add(rim);

// ---- props
const steel = new THREE.MeshStandardMaterial({ color: '#6d7176', roughness: 0.45, metalness: 0.6 });
const deck = new THREE.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.7 });
const belt = new THREE.MeshStandardMaterial({ color: '#232427', roughness: 0.85 });
const roller = new THREE.MeshStandardMaterial({ color: '#9a9ea4', roughness: 0.3, metalness: 0.7 });
const box = (w, h, d, m, x, y, z, r = 0.006, parent = scene) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const cyl = (r, len, m, x, y, z, axis) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), m); if (axis === 'x') o.rotation.z = Math.PI / 2; if (axis === 'z') o.rotation.x = Math.PI / 2; o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };

// tote 0.4 (across) x 0.25 x 0.6 (long)
const SIZE = { x: 0.4, y: 0.25, z: 0.6 };
const toteMat = new THREE.MeshStandardMaterial({ color: '#3f6a8f', roughness: 0.6 });
const parcelMat = new THREE.MeshStandardMaterial({ color: '#b89a6e', roughness: 0.8 });
function makeTote(variant = 0) {
  const g = new THREE.Group();
  const t = 0.012;
  for (const [a, b, c, x, y, z] of [[SIZE.x, t, SIZE.z, 0, -SIZE.y / 2 + t / 2, 0], [t, SIZE.y, SIZE.z, -SIZE.x / 2 + t / 2, 0, 0], [t, SIZE.y, SIZE.z, SIZE.x / 2 - t / 2, 0, 0],
    [SIZE.x, SIZE.y, t, 0, 0, -SIZE.z / 2 + t / 2], [SIZE.x, SIZE.y, t, 0, 0, SIZE.z / 2 - t / 2]]) box(a, b, c, toteMat, x, y, z, 0.004, g);
  const sets = [
    [[-0.08, -0.12, 0.16, 0.2, 0.12], [0.09, 0.1, 0.15, 0.22, 0.1], [-0.07, 0.15, 0.14, 0.16, 0.08]],
    [[0.07, -0.13, 0.18, 0.18, 0.1], [-0.08, 0.06, 0.16, 0.26, 0.13]],
    [[-0.06, -0.15, 0.2, 0.16, 0.09], [0.08, 0.02, 0.14, 0.14, 0.12], [-0.05, 0.16, 0.18, 0.15, 0.07]],
  ];
  for (const [x, z, w, d, h] of sets[variant % 3]) box(w, h, d, parcelMat, x, -SIZE.y / 2 + 0.012 + h / 2, z, 0.006, g);
  scene.add(g);
  return g;
}

const bot = createHumanoid();
scene.add(bot.root);
window.bot = bot; window.THREE = THREE;
const J = bot.joints;
const ph = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const sm = (x) => x * x * (3 - 2 * x);
const ARM = ['shoulder', 'elbow', 'forearm', 'wrist'];
const FING = Object.keys(J).filter((n) => /^(index|middle|ring|little|thumb)_/.test(n));
const grabArms = () => { const o = {}; for (const S of ['L', 'R']) for (const n of ARM) o[`${n}_${S}`] = J[`${n}_${S}`].quaternion.clone(); for (const n of FING) o[n] = J[n].quaternion.clone(); return o; };
const blendArms = (a, b, k) => { for (const n in a) J[n].quaternion.copy(a[n]).slerp(b[n], k); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// =====================================================================================================
// loop layout: 11.0 s, ends in the pose it starts in
// =====================================================================================================
function loopScenario() {
  const T_END = 11.0;
  const CART_TOP = 0.75, LIP = 0.03, CONV_TOP = 0.8, SLOT = 0.56;
  const PICK = V3(0, CART_TOP + SIZE.y / 2, +(qs.get('pickz') ?? 0.56)); // tote centre on the cart, in front of the start pose
  const B = { x: +(qs.get('bx') ?? 0.45), z: +(qs.get('bz') ?? 0.0) }; // place pose: a quarter turn left and two steps
  const YAW_B = Math.PI / 2;
  const PLACE = V3(B.x + 0.56, CONV_TOP + SIZE.y / 2 + 0.002, B.z);
  const placeQ = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), YAW_B);
  const CONV_X = PLACE.x + 0.02;

  // gravity roller cart along x (queue runs off to -x), lips along the front and back edges
  const cartLen = 2.3, cartX0 = 0.3, cartX1 = cartX0 - cartLen, cx = (cartX0 + cartX1) / 2;
  box(cartLen, 0.04, 0.7, deck, cx, CART_TOP - 0.035, PICK.z, 0.006);
  for (let x = cartX0 - 0.06; x > cartX1; x -= 0.11) cyl(0.018, 0.64, roller, x, CART_TOP - 0.004, PICK.z, 'z');
  for (const dz of [-0.36, 0.36]) box(cartLen, LIP + 0.03, 0.025, steel, cx, CART_TOP + LIP / 2 - 0.015, PICK.z + dz, 0.004);
  for (const x of [cartX0 - 0.05, cartX0 - 0.95, cartX0 - 1.85]) for (const dz of [-0.32, 0.32]) box(0.035, CART_TOP - 0.05, 0.035, steel, x, (CART_TOP - 0.05) / 2, PICK.z + dz, 0.004);
  // indexing conveyor along z, belt top at 0.8; the belt runs toward -z
  const beltZ0 = 0.42, beltZ1 = -3.8, bz = (beltZ0 + beltZ1) / 2, bl = beltZ0 - beltZ1;
  box(0.62, 0.04, bl, belt, CONV_X, CONV_TOP - 0.02, bz, 0.01);
  box(0.04, 0.1, bl, steel, CONV_X - 0.33, CONV_TOP - 0.03, bz, 0.004);
  box(0.04, 0.1, bl, steel, CONV_X + 0.33, CONV_TOP - 0.03, bz, 0.004);
  for (const z of [0.3, -1.1, -2.4, -3.6]) for (const dx of [-0.3, 0.3]) box(0.04, CONV_TOP - 0.06, 0.04, steel, CONV_X + dx, (CONV_TOP - 0.06) / 2, z, 0.004);

  const carried = makeTote(0);
  const queue = [1, 2, 3, 4, 5].map((i) => makeTote(i));
  const onBelt = [1, 2].map((i) => makeTote(i + 1));

  const path = [
    { t: 0, x: 0, z: 0, yaw: 0 },
    { t: 1.95, x: 0, z: 0, yaw: 0 },
    { t: 4.45, x: B.x, z: B.z, yaw: YAW_B },
    { t: 6.95, x: B.x, z: B.z, yaw: YAW_B },
    // on the way back the body keeps clear of the waiting tote while it turns, then steps into place
    { t: 8.2, x: B.x * 0.55, z: B.z - (+(qs.get('detour') ?? 0.12)), yaw: YAW_B * 0.45 },
    { t: 9.35, x: 0, z: 0, yaw: 0 },
    { t: T_END, x: 0, z: 0, yaw: 0 },
  ];
  // seamless: start the feet where the plan ends (repeat until it settles)
  let GAIT = { stepTime: 0.58, maxStep: 0.34, lead: 1.2 };
  for (let i = 0; i < 3; i++) { const end = bot.planSteps(path, GAIT).end; GAIT = { ...GAIT, initFeet: end }; }

  const bendCart = bot.bendFor(CART_TOP), bendConv = bot.bendFor(CONV_TOP);
  const TM = { bend0: 0.15, bend1: 0.9, close0: 0.9, close1: 1.3, lift0: 1.3, lift1: 2.35, down0: 4.85, down1: 5.85, open1: 6.2, rise1: 7.0, relax1: 7.15 };
  const beltMove = (t) => sm(ph(t, 7.3, 10.7)); // the belt indexes once the hands are clear
  const BELT_STEP = 2.2;
  const queueMove = (t) => sm(ph(t, +(qs.get('q0') ?? 9.1), +(qs.get('q1') ?? 10.2))); // the rack's stop releases the next tote as the robot comes back

  function poseAt(t) {
    const walkArgs = { t, path, options: GAIT };
    let boxPose;
    // relaxed arms (with the walking swing) are the blend partner at both ends
    const kb = t < TM.bend1 ? sm(ph(t, TM.bend0, TM.bend1)) : 0, kr = t >= TM.open1 ? 1 - sm(ph(t, TM.open1, TM.rise1)) : 0;
    const relaxCrouch = bendCart.crouch * kb + bendConv.crouch * kr, relaxLean = bendCart.lean * kb + bendConv.lean * kr;
    if (t < TM.close1) {
      // bend toward the tote, hands come in open, then close on its long sides (a visible pause)
      bot.walk(t, path, { ...GAIT, crouch: t < TM.bend1 ? relaxCrouch : bendCart.crouch, lean: t < TM.bend1 ? relaxLean : bendCart.lean });
      const relaxed = grabArms();
      const open = 1 - sm(ph(t, TM.close0, TM.close1));
      bot.carry(PICK, SIZE, { open, quaternion: new THREE.Quaternion() });
      blendArms(relaxed, grabArms(), sm(ph(t, TM.bend0 + 0.05, TM.bend1)));
      boxPose = { position: PICK, quaternion: new THREE.Quaternion() };
    } else if (t < TM.lift1) {
      boxPose = bot.pickUpFrom(CART_TOP, 1 - ph(t, TM.lift0, TM.lift1), SIZE, { walk: walkArgs, boxPosition: PICK, quaternion: new THREE.Quaternion() });
    } else if (t < TM.down0) {
      bot.walk(t, path, { ...GAIT, arms: false });
      boxPose = bot.carry(null, SIZE);
    } else if (t < TM.down1) {
      boxPose = bot.setDownAt(CONV_TOP, ph(t, TM.down0, TM.down1), SIZE, { walk: walkArgs, boxPosition: PLACE, quaternion: placeQ });
    } else {
      // let go, straighten, arms down, walk back, ready
      bot.walk(t, path, { ...GAIT, crouch: t < TM.open1 ? bendConv.crouch : relaxCrouch, lean: t < TM.open1 ? bendConv.lean : relaxLean });
      const relaxed = grabArms();
      bot.carry(PLACE, SIZE, { open: sm(ph(t, TM.down1, TM.open1)), quaternion: placeQ });
      blendArms(grabArms(), relaxed, sm(ph(t, TM.open1 + 0.05, TM.relax1)));
      boxPose = null;
    }
    // totes: the carried one, the queue on the cart, the ones on the belt
    const bm = beltMove(t);
    if (boxPose) { carried.position.copy(boxPose.position); carried.quaternion.copy(boxPose.quaternion); }
    else { carried.position.copy(PLACE).add(V3(0, 0, -BELT_STEP * bm)); carried.quaternion.copy(placeQ); }
    queue.forEach((q, i) => { q.position.set(PICK.x - SLOT * (i + 1) + SLOT * queueMove(t), PICK.y, PICK.z); q.quaternion.identity(); q.visible = q.position.x > cartX1 + 0.2; });
    onBelt.forEach((q, i) => { q.position.copy(PLACE).add(V3(0, 0, -BELT_STEP * (i + 1) - BELT_STEP * bm)); q.quaternion.copy(placeQ); q.visible = q.position.z - 0.2 > beltZ1; });
    // gaze: the tote on the cart, then where the body is heading, then the belt, then back; blended
    bot.root.updateMatrixWorld(true);
    const p = J.pelvis.getWorldPosition(new THREE.Vector3());
    const f = V3(0, 0, 1).applyQuaternion(J.pelvis.getWorldQuaternion(new THREE.Quaternion())); f.y = 0; f.normalize();
    const ahead = p.clone().add(f.multiplyScalar(1.6)).setY(0.85);
    const kCart = Math.min(1, 1 - sm(ph(t, 1.9, 2.6)) + sm(ph(t, 9.3, 10.3)));
    const kConv = sm(ph(t, 3.6, 4.4)) * (1 - sm(ph(t, 6.4, 7.2)));
    bot.lookAt(ahead.clone().lerp(PICK.clone().setY(PICK.y - 0.05), kCart).lerp(PLACE, kConv));
    bot.root.updateMatrixWorld(true);
    return boxPose;
  }
  // fixed three-quarter camera that sees the hands at the pick and at the place
  const cam = new THREE.PerspectiveCamera(+(qs.get('fov') ?? 26), W / H, 0.05, 60);
  const cp = (qs.get('campos') ?? '2.3,1.8,3.0').split(',').map(Number), ct = (qs.get('camtgt') ?? '0.3,0.93,0.05').split(',').map(Number);
  cam.position.set(...cp);
  cam.lookAt(...ct);
  return { T_END, path, GAIT, poseAt, cam: () => cam, walkWindows: [[TM.lift1, TM.down0], [TM.relax1, T_END]], totes: () => [carried, ...queue, ...onBelt].filter((o) => o.visible), carried };
}

// =====================================================================================================
// long layout (earlier version): 2 m walk between a cart and a conveyor
// =====================================================================================================
function longScenario() {
  const CART_TOP = 0.75, CART_Z = 0.58;
  box(0.5, 0.025, 0.72, deck, 0, CART_TOP - 0.0125, CART_Z);
  for (const [x, z] of [[-0.22, CART_Z - 0.33], [0.22, CART_Z - 0.33], [-0.22, CART_Z + 0.33], [0.22, CART_Z + 0.33]]) box(0.025, CART_TOP - 0.1, 0.025, steel, x, (CART_TOP - 0.1) / 2 + 0.1, z, 0.004);
  box(0.5, 0.02, 0.72, deck, 0, 0.13, CART_Z);
  const CONV_TOP = 0.8, CONV_X = 2.62;
  box(0.62, 0.04, 3.2, belt, CONV_X, CONV_TOP - 0.02, 0, 0.01);
  box(0.04, 0.1, 3.2, steel, CONV_X - 0.33, CONV_TOP - 0.03, 0, 0.004);
  box(0.04, 0.1, 3.2, steel, CONV_X + 0.33, CONV_TOP - 0.03, 0, 0.004);
  for (const z of [-1.4, 0, 1.4]) for (const dx of [-0.3, 0.3]) box(0.04, CONV_TOP - 0.06, 0.04, steel, CONV_X + dx, (CONV_TOP - 0.06) / 2, z, 0.004);
  const tote = makeTote(0);
  const YAW_C = Math.PI / 2;
  const path = [
    { t: 0, x: 0, z: 0, yaw: 0 }, { t: 4.0, x: 0, z: 0, yaw: 0 }, { t: 6.4, x: 0, z: 0, yaw: YAW_C },
    { t: 10.6, x: 2.0, z: 0, yaw: YAW_C }, { t: 15.2, x: 2.0, z: 0, yaw: YAW_C }, { t: 18.6, x: 2.0, z: 0, yaw: YAW_C + Math.PI - 0.02 },
  ];
  const T_END = 21;
  const GAIT = { stepTime: 0.72 };
  const cartPos = V3(0, CART_TOP + SIZE.y / 2, 0.47);
  const convPos = V3(2.45, CONV_TOP + SIZE.y / 2 + 0.002, 0);
  const convQ = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), YAW_C);
  const bend = bot.bendFor(CART_TOP), bend2 = bot.bendFor(CONV_TOP);
  function poseAt(t) {
    const walkArgs = { t, path, options: GAIT };
    let boxPose;
    if (t < 2.1) {
      const e = sm(ph(t, 0.4, 1.6));
      bot.walk(t, path, { ...GAIT, crouch: bend.crouch * e, lean: bend.lean * e });
      const relaxed = grabArms();
      bot.carry(cartPos, SIZE, { open: 1 - sm(ph(t, 1.6, 2.1)), quaternion: new THREE.Quaternion() });
      blendArms(relaxed, grabArms(), sm(ph(t, 0.2, 1.4)));
      boxPose = { position: cartPos, quaternion: new THREE.Quaternion() };
    } else if (t < 3.3) {
      boxPose = bot.pickUpFrom(CART_TOP, 1 - ph(t, 2.1, 3.3), SIZE, { walk: walkArgs, boxPosition: cartPos, quaternion: new THREE.Quaternion(), clearance: 0.09 });
    } else if (t < 11.4) {
      bot.walk(t, path, { ...GAIT, arms: false });
      boxPose = bot.carry(null, SIZE);
    } else if (t < 12.6) {
      boxPose = bot.setDownAt(CONV_TOP, ph(t, 11.4, 12.6), SIZE, { walk: walkArgs, boxPosition: convPos, quaternion: convQ, clearance: 0.09 });
    } else {
      const rise = sm(ph(t, 13.0, 14.0));
      bot.walk(t, path, { ...GAIT, crouch: bend2.crouch * (1 - rise), lean: bend2.lean * (1 - rise) });
      const relaxed = grabArms();
      bot.carry(convPos, SIZE, { open: sm(ph(t, 12.6, 13.0)), quaternion: convQ });
      blendArms(grabArms(), relaxed, sm(ph(t, 13.2, 14.4)));
      boxPose = { position: convPos, quaternion: convQ };
    }
    tote.position.copy(boxPose.position); tote.quaternion.copy(boxPose.quaternion);
    bot.lookAt(t < 3.3 ? cartPos : t > 10.6 && t < 13.2 ? convPos : (() => {
      bot.root.updateMatrixWorld(true);
      const p = J.pelvis.getWorldPosition(new THREE.Vector3());
      const f = V3(0, 0, 1).applyQuaternion(J.pelvis.getWorldQuaternion(new THREE.Quaternion())); f.y = 0; f.normalize();
      return p.add(f.multiplyScalar(2)).setY(0.9);
    })());
    bot.idle(t);
    bot.root.updateMatrixWorld(true);
    return boxPose;
  }
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 60);
  const camFn = () => {
    bot.root.updateMatrixWorld(true);
    const p = J.pelvis.getWorldPosition(new THREE.Vector3());
    const c = V3(Math.min(Math.max(p.x, 0.3), 1.8), 0.8, 0.15);
    cam.position.copy(c).add(V3(-0.9, 1.55, 3.5)); cam.lookAt(c);
    return cam;
  };
  return { T_END, path, GAIT, poseAt, cam: camFn, walkWindows: [[3.3, 11.4], [14.4, T_END]] };
}

const scenario = LAYOUT === 'long' ? longScenario() : loopScenario();

let composer = null, composerCam = null;
function draw(cam) {
  if (qs.get('ao') === '0') { renderer.render(scene, cam); return; }
  if (!composer || composerCam !== cam) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, cam));
    const ao = new GTAOPass(scene, cam, W, H);
    ao.updateGtaoMaterial({ radius: 0.12, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
    ao.blendIntensity = 0.85;
    composer.addPass(ao);
    composer.addPass(new OutputPass());
    composerCam = cam;
  }
  composer.render();
}
window.renderAt = (t) => {
  scenario.poseAt(t);
  draw(scenario.cam(t));
  return true;
};

// ---- measurements
// contact-point drift: the toe point of a planted foot must not move while the heel is down or rising
// (pitch >= 0), the heel point must not move while the toe is down or coming down (pitch <= 0).
const FOOT = { toe: 0.135, heel: -0.075, ankleY: 0.085 };
function outsideHull(pts, q) {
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
    const s = Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2));
    best = Math.min(best, Math.hypot(q[0] - a[0] - s * ab[0], q[1] - a[1] - s * ab[1]));
  }
  return inside ? 0 : best;
}
const jointSnapshot = () => Object.keys(J).filter((n) => J[n].isObject3D).map((n) => [n, J[n].quaternion.clone(), J[n].position.clone()]);
window.measure = (fps = 60) => {
  const { path, GAIT, T_END } = scenario;
  const plan = bot.planSteps(path, GAIT);
  const res = {
    layout: LAYOUT, T_END, stepTime: GAIT.stepTime, steps: plan.steps.length,
    drift: { toe: 0, heel: 0 }, driftAt: {}, kneeMaxDelta: 0, kneeMaxDeltaAt: 0, kneeRange: [9, -9],
    stanceKneeMid: [], torsoTiltMaxDeg: 0, torsoTiltAt: 0, heelUpMaxDeg: 0, heelStrikeMaxDeg: 0,
    supportOutside: 0, supportOutsideMax: 0, supportOutsideAt: 0, supportFrames: 0,
  };
  const anchors = { L: {}, R: {} };
  let prevK = null;
  const sole = (S, f) => J[`ankle_${S}`].localToWorld(V3(0, -FOOT.ankleY, f));
  const inWalk = (t) => scenario.walkWindows.some(([a, b]) => t >= a && t <= b);
  let first = null, prevPv = null;
  res.pelvisSpeedMax = 0; res.pelvisSpeedAt = 0;
  for (let i = 0; i <= Math.round(T_END * fps); i++) {
    const t = i / fps;
    scenario.poseAt(t);
    bot.root.updateMatrixWorld(true);
    if (i === 0) first = jointSnapshot();
    { const pv = J.pelvis.getWorldPosition(new THREE.Vector3()); if (prevPv) { const v = Math.hypot(pv.x - prevPv.x, pv.z - prevPv.z) * fps; if (v > res.pelvisSpeedMax) { res.pelvisSpeedMax = v; res.pelvisSpeedAt = t; } } prevPv = pv; }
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
      if (st.pitch > 0) res.heelUpMaxDeg = Math.max(res.heelUpMaxDeg, st.pitch * 180 / Math.PI);
      if (st.pitch < 0) res.heelStrikeMaxDeg = Math.max(res.heelStrikeMaxDeg, -st.pitch * 180 / Math.PI);
    }
    const k = [J.knee_L.rotation.x, J.knee_R.rotation.x];
    res.kneeRange = [Math.min(res.kneeRange[0], ...k), Math.max(res.kneeRange[1], ...k)];
    if (prevK) {
      const d = Math.max(Math.abs(k[0] - prevK[0]), Math.abs(k[1] - prevK[1]));
      if (d > res.kneeMaxDelta) { res.kneeMaxDelta = d; res.kneeMaxDeltaAt = t; }
    }
    prevK = k;
    if (inWalk(t)) {
      const up = V3(0, 1, 0).applyQuaternion(J.chest.getWorldQuaternion(new THREE.Quaternion()));
      const tilt = Math.acos(Math.min(1, up.y)) * 180 / Math.PI;
      if (tilt > res.torsoTiltMaxDeg) { res.torsoTiltMaxDeg = tilt; res.torsoTiltAt = t; }
      for (const S of ['L', 'R']) if (!F[S].contact && Math.abs(F[S].phase - 0.5) < 0.6 / (fps * 0.41)) res.stanceKneeMid.push(J[`knee_${S === 'L' ? 'R' : 'L'}`].rotation.x * 180 / Math.PI);
      const pv = J.pelvis.getWorldPosition(new THREE.Vector3());
      const pts = [];
      for (const S of ['L', 'R']) if (F[S].contact) for (const f of [FOOT.toe, FOOT.heel]) for (const s of [-1, 1]) pts.push(J[`ankle_${S}`].localToWorld(V3(s * 0.045, -FOOT.ankleY, f)));
      const out = outsideHull(pts.map((p) => [p.x, p.z]), [pv.x, pv.z]);
      res.supportFrames++;
      if (out > 0.005) res.supportOutside++;
      if (out > res.supportOutsideMax) { res.supportOutsideMax = out; res.supportOutsideAt = t; }
    }
  }
  // loop seam: largest joint difference between t = 0 and t = T_END
  const last = jointSnapshot();
  let seamRot = 0, seamPos = 0;
  first.forEach(([, q, p], i) => { seamRot = Math.max(seamRot, q.angleTo(last[i][1])); seamPos = Math.max(seamPos, p.distanceTo(last[i][2])); });
  res.seam = { maxJointRotDeg: +(seamRot * 180 / Math.PI).toFixed(3), maxJointPosMm: +(seamPos * 1000).toFixed(2) };
  const sk = res.stanceKneeMid;
  res.stanceKneeMidDeg = sk.length ? { min: +Math.min(...sk).toFixed(1), max: +Math.max(...sk).toFixed(1), mean: +(sk.reduce((a, b) => a + b, 0) / sk.length).toFixed(1), n: sk.length } : null;
  delete res.stanceKneeMid;
  res.stepLengths = plan.steps.map((s) => +s.len.toFixed(3));
  res.stepTimes = plan.steps.map((s) => `${s.side}@${s.t0.toFixed(2)}${s.first ? 'F' : ''}${s.last ? 'L' : ''}`).join(' ');
  res.drift = { toe_mm: +(res.drift.toe * 1000).toFixed(3), heel_mm: +(res.drift.heel * 1000).toFixed(3) };
  res.kneeRangeDeg = res.kneeRange.map((x) => +(x * 180 / Math.PI).toFixed(1));
  res.kneeMaxDeltaDegPerFrame = +(res.kneeMaxDelta * 180 / Math.PI).toFixed(2);
  res.torsoTiltMaxDeg = +res.torsoTiltMaxDeg.toFixed(2);
  res.heelUpMaxDeg = +res.heelUpMaxDeg.toFixed(1); res.heelStrikeMaxDeg = +res.heelStrikeMaxDeg.toFixed(1);
  res.supportOutsideMax = +(res.supportOutsideMax * 1000).toFixed(1) + ' mm';
  delete res.kneeRange; delete res.kneeMaxDelta;
  return res;
};
window.T_END = scenario.T_END;
window.scenario = scenario;
window.__ready = true;
