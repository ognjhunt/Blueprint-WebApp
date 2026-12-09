// Tote carry demo for the generic humanoid: pick from a cart, turn, walk ~2 m, set down on a
// conveyor, release, turn back. window.renderAt(t) draws one frame; window.measure() checks feet/knees.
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
const W = 730, H = 450;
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

// props
const steel = new THREE.MeshStandardMaterial({ color: '#6d7176', roughness: 0.45, metalness: 0.6 });
const deck = new THREE.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.7 });
const belt = new THREE.MeshStandardMaterial({ color: '#232427', roughness: 0.85 });
const box = (w, h, d, m, x, y, z, r = 0.006) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
// cart: top at 0.75, in front of the start pose
const CART_TOP = 0.75, CART_Z = 0.58;
box(0.5, 0.025, 0.72, deck, 0, CART_TOP - 0.0125, CART_Z);
for (const [x, z] of [[-0.22, CART_Z - 0.33], [0.22, CART_Z - 0.33], [-0.22, CART_Z + 0.33], [0.22, CART_Z + 0.33]]) box(0.025, CART_TOP - 0.1, 0.025, steel, x, (CART_TOP - 0.1) / 2 + 0.1, z, 0.004);
box(0.5, 0.02, 0.72, deck, 0, 0.13, CART_Z);
for (const [x, z] of [[-0.2, CART_Z - 0.3], [0.2, CART_Z - 0.3], [-0.2, CART_Z + 0.3], [0.2, CART_Z + 0.3]]) {
  const wv = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 24), belt); wv.rotation.z = Math.PI / 2; wv.position.set(x, 0.05, z); wv.castShadow = true; scene.add(wv);
}
// conveyor: top at 0.8, belt running along z, in front of the end pose (x = 2, facing +x)
const CONV_TOP = 0.8, CONV_X = 2.62;
box(0.62, 0.04, 3.2, belt, CONV_X, CONV_TOP - 0.02, 0, 0.01);
box(0.04, 0.1, 3.2, steel, CONV_X - 0.33, CONV_TOP - 0.03, 0, 0.004);
box(0.04, 0.1, 3.2, steel, CONV_X + 0.33, CONV_TOP - 0.03, 0, 0.004);
for (const z of [-1.4, 0, 1.4]) for (const dx of [-0.3, 0.3]) box(0.04, CONV_TOP - 0.06, 0.04, steel, CONV_X + dx, (CONV_TOP - 0.06) / 2, z, 0.004);

// tote 0.4 (across) x 0.25 x 0.6 (long)
const SIZE = { x: 0.4, y: 0.25, z: 0.6 };
const tote = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: '#3f6a8f', roughness: 0.6 });
  const t = 0.012;
  for (const [a, b, c, x, y, z] of [[SIZE.x, t, SIZE.z, 0, -SIZE.y / 2 + t / 2, 0], [t, SIZE.y, SIZE.z, -SIZE.x / 2 + t / 2, 0, 0], [t, SIZE.y, SIZE.z, SIZE.x / 2 - t / 2, 0, 0],
    [SIZE.x, SIZE.y, t, 0, 0, -SIZE.z / 2 + t / 2], [SIZE.x, SIZE.y, t, 0, 0, SIZE.z / 2 - t / 2]]) {
    const o = new THREE.Mesh(new RoundedBoxGeometry(a, b, c, 2, 0.004), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; tote.add(o);
  }
  // a few parcels inside
  const pm = new THREE.MeshStandardMaterial({ color: '#b89a6e', roughness: 0.8 });
  for (const [x, z, w, d, h] of [[-0.08, -0.12, 0.16, 0.2, 0.12], [0.09, 0.1, 0.15, 0.22, 0.1], [-0.07, 0.15, 0.14, 0.16, 0.08]]) {
    const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.006), pm); o.position.set(x, -SIZE.y / 2 + 0.012 + h / 2, z); o.castShadow = true; tote.add(o);
  }
}
scene.add(tote);

const bot = createHumanoid();
scene.add(bot.root);
window.bot = bot;
const J = bot.joints;

// ---- timeline
const YAW_C = Math.PI / 2;
const path = [
  { t: 0, x: 0, z: 0, yaw: 0 },
  { t: 4.0, x: 0, z: 0, yaw: 0 },
  { t: 6.4, x: 0, z: 0, yaw: YAW_C },
  { t: 10.6, x: 2.0, z: 0, yaw: YAW_C },
  { t: 15.2, x: 2.0, z: 0, yaw: YAW_C },
  { t: 18.6, x: 2.0, z: 0, yaw: YAW_C + Math.PI - 0.02 },
];
const T_END = 21;
const GAIT = { stepTime: 0.72 };
const cartPos = new THREE.Vector3(0, CART_TOP + SIZE.y / 2, 0.47);
const convPos = new THREE.Vector3(2.45, CONV_TOP + SIZE.y / 2 + 0.002, 0);
const convQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), YAW_C);
const ph = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const sm = (x) => x * x * (3 - 2 * x);
const ARM = ['shoulder', 'elbow', 'forearm', 'wrist'];
const grabArms = () => { const o = {}; for (const S of ['L', 'R']) for (const n of ARM) o[`${n}_${S}`] = J[`${n}_${S}`].quaternion.clone(); return o; };

function poseAt(t) {
  const walkArgs = { t, path, options: GAIT };
  let boxPose;
  const bend = bot.bendFor(CART_TOP);
  const bend2 = bot.bendFor(CONV_TOP);
  if (t < 2.1) {
    // bend toward the tote, hands open then close on its long sides
    const e = sm(ph(t, 0.4, 1.6));
    bot.walk(t, path, { ...GAIT, crouch: bend.crouch * e, lean: bend.lean * e, arms: false });
    const relaxed = (() => { bot.relaxArms(0); return grabArms(); })();
    const open = 1 - sm(ph(t, 1.6, 2.1));
    boxPose = bot.carry(cartPos, SIZE, { open, quaternion: new THREE.Quaternion() });
    // blend arms from relaxed to the reach while bending
    const reach = grabArms(), k = sm(ph(t, 0.2, 1.4));
    for (const n in reach) J[n].quaternion.copy(relaxed[n]).slerp(reach[n], k);
    boxPose = { position: cartPos, quaternion: new THREE.Quaternion() };
  } else if (t < 3.3) {
    boxPose = bot.pickUpFrom(CART_TOP, 1 - sm(ph(t, 2.1, 3.3)), SIZE, { walk: walkArgs, boxPosition: cartPos, quaternion: new THREE.Quaternion() });
  } else if (t < 11.4) {
    bot.walk(t, path, { ...GAIT, arms: false });
    boxPose = bot.carry(null, SIZE);
  } else if (t < 12.6) {
    boxPose = bot.setDownAt(CONV_TOP, sm(ph(t, 11.4, 12.6)), SIZE, { walk: walkArgs, boxPosition: convPos, quaternion: convQ });
  } else {
    // release: open the hands, straighten up, then let the arms hang
    const rise = sm(ph(t, 13.0, 14.0));
    bot.walk(t, path, { ...GAIT, crouch: bend2.crouch * (1 - rise), lean: bend2.lean * (1 - rise), arms: false });
    bot.carry(convPos, SIZE, { open: sm(ph(t, 12.6, 13.0)), quaternion: convQ });
    const held = grabArms();
    bot.relaxArms(0);
    const k = sm(ph(t, 13.2, 14.4));
    const relax = grabArms();
    for (const n in held) J[n].quaternion.copy(held[n]).slerp(relax[n], k);
    if (k >= 1) bot.walk(t, path, { ...GAIT });
    boxPose = { position: convPos, quaternion: convQ };
  }
  tote.position.copy(boxPose.position);
  tote.quaternion.copy(boxPose.quaternion);
  bot.lookAt(t < 3.3 ? cartPos : t > 10.6 && t < 13.2 ? convPos : (() => {
    bot.root.updateMatrixWorld(true);
    const p = J.pelvis.getWorldPosition(new THREE.Vector3());
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(J.pelvis.getWorldQuaternion(new THREE.Quaternion())); f.y = 0; f.normalize();
    return p.add(f.multiplyScalar(2)).setY(0.9);
  })());
  bot.idle(t);
  bot.root.updateMatrixWorld(true);
}

// camera: three-quarter, following gently
const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 60);
function camAt(t) {
  bot.root.updateMatrixWorld(true);
  const p = J.pelvis.getWorldPosition(new THREE.Vector3());
  const c = new THREE.Vector3(Math.min(Math.max(p.x, 0.3), 1.7), 0.85, 0.2);
  cam.position.copy(c).add(new THREE.Vector3(1.4, 1.0, 3.6));
  cam.lookAt(c);
}

let composer = null;
if (qs.get('ao') !== '0') {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, W, H);
  ao.updateGtaoMaterial({ radius: 0.12, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
  ao.blendIntensity = 0.85;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
}
window.renderAt = (t) => {
  poseAt(t); camAt(t);
  if (composer) composer.render(); else renderer.render(scene, cam);
  return true;
};

// measurement: planted-foot drift (world) and frame-to-frame knee change
window.measure = (fps = 60) => {
  const plan = bot.planSteps(path, GAIT);
  const res = { steps: plan.steps.length, drift: { L: 0, R: 0 }, kneeMaxDelta: 0, kneeMaxDeltaAt: 0, kneeRange: [9, -9], stepLengths: [] };
  const anchor = { L: null, R: null };
  let prevK = null;
  for (let i = 0; i <= T_END * fps; i++) {
    const t = i / fps;
    poseAt(t);
    const F = bot.walk ? null : null;
    void F;
    for (const S of ['L', 'R']) {
      const foot = J[`ankle_${S}`].getWorldPosition(new THREE.Vector3());
      const st = plan.steps.find((k) => k.side === S && t >= k.t0 && t < k.t1);
      if (st) anchor[S] = null;
      else if (!anchor[S]) anchor[S] = foot.clone();
      else res.drift[S] = Math.max(res.drift[S], foot.distanceTo(anchor[S]));
    }
    const k = [J.knee_L.rotation.x, J.knee_R.rotation.x];
    res.kneeRange = [Math.min(res.kneeRange[0], ...k), Math.max(res.kneeRange[1], ...k)];
    if (prevK) {
      const d = Math.max(Math.abs(k[0] - prevK[0]), Math.abs(k[1] - prevK[1]));
      if (d > res.kneeMaxDelta) { res.kneeMaxDelta = d; res.kneeMaxDeltaAt = t; }
    }
    prevK = k;
  }
  for (const s of plan.steps) res.stepLengths.push(+Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z).toFixed(3));
  res.walkSpeed = +(2.0 / (10.6 - 6.4)).toFixed(3);
  res.stepTimes = plan.steps.map((s) => `${s.side}@${s.t0.toFixed(2)}`).join(' ');
  return res;
};
window.T_END = T_END;
window.__ready = true;
