// Studio preview for the generic humanoid. URL params: shot=<name>, w, h.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createHumanoid } from '../src/humanoid/index.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const qs = new URLSearchParams(location.search);
const W = +(qs.get('w') ?? 730), H = +(qs.get('h') ?? 450);
const shot = qs.get('shot') ?? 'front';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(+(qs.get('dpr') ?? 2));
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

// product-photo rig: large soft key upper front left, weak fill, cool rim from behind, mid-grey sweep
RectAreaLightUniformsLib.init();
const scene = new THREE.Scene();
const BG = '#8f8d89';
scene.background = new THREE.Color(BG);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.26;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: '#a3a19c', roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
scene.fog = new THREE.Fog(BG, 5, 12);

const KEY = new THREE.Vector3(-2.3, 3.3, 2.9);
const softbox = new THREE.RectAreaLight('#fff6ec', 2.6, 1.6, 1.6);
softbox.position.copy(KEY); softbox.lookAt(0, 0.9, 0); scene.add(softbox);
const key = new THREE.DirectionalLight('#fff4e8', 1.25);
key.position.copy(KEY); key.castShadow = true;
key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 5; key.shadow.bias = -0.0003; key.shadow.normalBias = 0.01;
Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -0.6, near: 0.5, far: 12 });
scene.add(key);
const fill = new THREE.DirectionalLight('#f0f3ff', 0.45); fill.position.set(3, 1.2, 2.2); scene.add(fill);
const rim = new THREE.DirectionalLight('#e6eeff', 2.2); rim.position.set(1.8, 2.8, -3.2); scene.add(rim);
const rim2 = new THREE.DirectionalLight('#e6eeff', 1.0); rim2.position.set(-2.4, 2.2, -2.8); scene.add(rim2);

const wheeled = qs.get('base') === 'wheels';
const bot = createHumanoid({ base: wheeled ? 'wheels' : 'legs' });
if (wheeled) { bot.setLift(+(qs.get('lift') ?? 1)); bot.setLiftForward(+(qs.get('fwd') ?? 0)); }
scene.add(bot.root);
if (qs.get('nn')) bot.root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { if (qs.get('nn') === '1') m.normalMap = null; else m.roughnessMap = null; m.needsUpdate = true; } });
if (qs.get('noshadow')) key.castShadow = false;
window.bot = bot;

const cam = new THREE.PerspectiveCamera(30, W / H, 0.02, 50);
const J = bot.joints;
const wp = (o) => o.getWorldPosition(new THREE.Vector3());

// props
const propMat = new THREE.MeshPhysicalMaterial({ color: '#3f5d78', roughness: 0.6 });
const binMat = new THREE.MeshStandardMaterial({ color: '#6d7378', roughness: 0.7 });
const tableMat = new THREE.MeshStandardMaterial({ color: '#b9b4ab', roughness: 0.6 });
function bottle() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry([
    [0, 0], [0.022, 0], [0.024, 0.004], [0.024, 0.085], [0.02, 0.1], [0.011, 0.112], [0.011, 0.125], [0, 0.125],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 32), new THREE.MeshPhysicalMaterial({ color: '#e8e4da', roughness: 0.35 }));
  body.castShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.018, 24), new THREE.MeshStandardMaterial({ color: '#4a6a8a', roughness: 0.5 }));
  cap.position.y = 0.13; cap.castShadow = true;
  g.add(body, cap);
  return g;
}
function addBin(x, z, top) {
  const g = new THREE.Group();
  const w = 0.42, d = 0.32, h = 0.2, t = 0.008;
  const parts = [[w, t, d, 0, -h / 2, 0], [t, h, d, -w / 2, 0, 0], [t, h, d, w / 2, 0, 0], [w, h, t, 0, 0, -d / 2], [w, h, t, 0, 0, d / 2]];
  for (const [a, b, c, x2, y2, z2] of parts) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(a, b, c, 2, 0.003), binMat); m.position.set(x2, y2, z2); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  g.position.set(x, top - h / 2, z);
  const stand = new THREE.Mesh(new RoundedBoxGeometry(0.46, top - h, 0.36, 2, 0.01), tableMat);
  stand.position.set(x, (top - h) / 2, z); stand.castShadow = stand.receiveShadow = true;
  scene.add(g, stand);
}
function addTote(x, z) {
  const g = new THREE.Group();
  const w = 0.6, d = 0.4, h = 0.22, t = 0.01;
  const mat = new THREE.MeshStandardMaterial({ color: '#4d6a86', roughness: 0.65 });
  for (const [a, b, c, x2, y2, z2] of [[w, t, d, 0, t / 2, 0], [t, h, d, -w / 2, h / 2, 0], [t, h, d, w / 2, h / 2, 0], [w, h, t, 0, h / 2, -d / 2], [w, h, t, 0, h / 2, d / 2]]) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(a, b, c, 2, 0.004), mat); m.position.set(x2, y2, z2); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  g.position.set(x, 0, z); scene.add(g);
}
function addTable(x, z, top) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(0.6, top, 0.5, 2, 0.01), tableMat);
  m.position.set(x, top / 2, z); m.castShadow = m.receiveShadow = true; scene.add(m);
}

function frame(target, dir, dist, fov = 30) {
  cam.fov = fov; cam.updateProjectionMatrix();
  cam.position.copy(target).addScaledVector(dir.clone().normalize(), dist);
  cam.lookAt(target);
}

const center = new THREE.Vector3(0, 0.88, 0);
function pinchPoint(S) {
  bot.root.updateMatrixWorld(true);
  const tip = (n, l) => J[n].localToWorld(new THREE.Vector3(0, -l, 0));
  return tip(`index_${S}_3`, 0.016).add(tip(`thumb_${S}_3`, 0.018)).multiplyScalar(0.5);
}
// solve IK so the pinch point (not the grip point) lands on P
function pinchAt(S, P, q) {
  let T = P.clone(), r;
  for (let i = 0; i < 3; i++) {
    r = bot.reachTo(S, T, q);
    const err = P.clone().sub(pinchPoint(S));
    T.add(err);
  }
  r.error = pinchPoint(S).distanceTo(P);
  r.reached = r.error < 0.015;
  return r;
}
switch (shot) {
  case 'front': frame(center, new THREE.Vector3(0, 0.05, 1), 3.5); break;
  case 'threequarter': frame(center, new THREE.Vector3(0.75, 0.12, 1), 3.5); break;
  case 'side': frame(center, new THREE.Vector3(1, 0.05, 0), 3.5); break;
  case 'back': frame(center, new THREE.Vector3(-0.3, 0.1, -1), 3.5); break;
  case 'head': {
    bot.lookAt(new THREE.Vector3(0.6, 1.5, 2));
    bot.root.updateMatrixWorld(true);
    frame(wp(J.head).add(new THREE.Vector3(0, 0.06, 0)), new THREE.Vector3(0.55, 0.12, 1), 0.75, 30); break;
  }
  case 'hand': {
    bot.setJoint('shoulder_L', -0.5, 0, 0.15); bot.setJoint('elbow_L', -1.2); bot.setJoint('forearm_L', 0, -0.6, 0);
    bot.setGrip('L', 0.35, 'wrap');
    bot.root.updateMatrixWorld(true);
    frame(wp(J.hand_L).add(new THREE.Vector3(0, -0.05, 0)), new THREE.Vector3(0.9, 0.35, 0.8), 0.55, 30); break;
  }
  case 'shoulder': {
    bot.root.updateMatrixWorld(true);
    frame(wp(J.shoulder_L).add(new THREE.Vector3(0, -0.08, 0)), new THREE.Vector3(1, 0.25, 0.7), 0.85, 30); break;
  }
  case 'reach': {
    addBin(0, 0.47, 0.9 - 0.12);
    const T = new THREE.Vector3(0.0, 0.8, 0.42);
    window.__stance = bot.setStance(0.38);
    bot.setTorso(0, 0.3);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0.3, 0, 'YXZ'));
    const r = bot.reachTo('R', T, q);
    bot.setJoint('shoulder_L', -0.35, 0.1, 0.18); bot.setJoint('elbow_L', -0.5);
    bot.setGrip('R', 0.25, 'wrap');
    bot.lookAt(T);
    window.__ik = r;
    frame(new THREE.Vector3(0, 0.85, 0.2), new THREE.Vector3(0.85, 0.25, 0.75), 3.6); break;
  }
  case 'hold': {
    // top-down pinch on the bottle neck, at chest height
    const P0 = new THREE.Vector3(-0.1, 1.3, 0.36);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -0.5, 0.1, 'YXZ'));
    bot.setGrip('R', 1, 'pinch');
    const r = pinchAt('R', P0, q);
    bot.lookAt(P0.clone().add(new THREE.Vector3(0, 0.0, 0)));
    window.__ik = r;
    const b = bottle(); scene.add(b);
    b.position.copy(pinchPoint('R')).add(new THREE.Vector3(0, -0.108, 0));
    if (qs.get('close')) frame(pinchPoint('R'), new THREE.Vector3(-0.5, 0.12, 1), 0.45);
    else frame(new THREE.Vector3(-0.06, 1.3, 0.12), new THREE.Vector3(-0.5, 0.1, 1), 1.9);
    break;
  }
  case 'place': {
    addTable(-0.12, 0.62, 0.9);
    const P0 = new THREE.Vector3(-0.12, 0.9 + 0.108, 0.47);
    window.__stance = bot.setStance(0.3);
    bot.setTorso(0.08, 0.18);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, -0.4, 0.1, 'YXZ'));
    bot.setGrip('R', 1, 'pinch');
    const r = pinchAt('R', P0, q);
    bot.lookAt(P0.clone().add(new THREE.Vector3(0, -0.05, 0)));
    bot.setJoint('shoulder_L', -0.15, 0.1, 0.12); bot.setJoint('elbow_L', -0.6);
    window.__ik = r;
    const b = bottle(); scene.add(b);
    const pp = pinchPoint('R'); b.position.set(pp.x, 0.9, pp.z);
    frame(new THREE.Vector3(0, 0.95, 0.3), new THREE.Vector3(0.95, 0.35, 0.75), 2.5); break;
  }
  case 'wfront': frame(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0, 0.05, 1), 3.6); break;
  case 'wthreequarter': frame(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0.75, 0.15, 1), 3.6); break;
  case 'wside': frame(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(1, 0.05, 0), 3.6); break;
  case 'wback': frame(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(-0.35, 0.15, -1), 3.6); break;
  case 'wbase': {
    // drive a short arc so the wheels show steer and spin
    bot.drive(1.2, (t) => ({ x: 0.0 + 0.05 * t, z: 0.12 * t, yaw: 0.25 * t }));
    bot.root.updateMatrixWorld(true);
    frame(bot.joints.base.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.22, 0)), new THREE.Vector3(1, 0.28, 0.55), 1.7); break;
  }
  case 'wlink': {
    bot.setLift(0.45);
    bot.root.updateMatrixWorld(true);
    frame(wp(bot.joints.liftKnee).add(new THREE.Vector3(0, 0.0, 0)), new THREE.Vector3(1, 0.25, 0.35), 1.2); break;
  }
  case 'wreach': {
    bot.setLift(1);
    addTable(0, 0.66, 0.9 - 0.2);
    addBin(0, 0.62, 0.9);
    // bin sits on the worktop; top at 0.9
    const T = new THREE.Vector3(0.0, 0.84, 0.52);
    bot.setTorso(0, 0.62);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0.3, 0, 'YXZ'));
    window.__ik = bot.reachTo('R', T, q);
    bot.setGrip('R', 0.25, 'wrap');
    bot.setJoint('shoulder_L', -0.35, 0.1, 0.18); bot.setJoint('elbow_L', -0.5);
    bot.lookAt(T);
    frame(new THREE.Vector3(0, 0.85, 0.25), new THREE.Vector3(0.9, 0.3, 0.75), 3.5); break;
  }
  case 'wtote': {
    bot.setLift(0);
    addTote(0.0, 0.57);
    const T = new THREE.Vector3(-0.05, 0.27, 0.5);
    bot.setTorso(0, 0.92);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.25, 0, 'YXZ'));
    window.__ik = bot.reachTo('R', T, q);
    window.__ik2 = bot.reachTo('L', new THREE.Vector3(0.12, 0.3, 0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, -0.25, 0, 'YXZ')));
    bot.setGrip('R', 0.3, 'wrap'); bot.setGrip('L', 0.3, 'wrap');
    bot.lookAt(T);
    frame(new THREE.Vector3(0, 0.5, 0.3), new THREE.Vector3(0.9, 0.35, 0.8), 2.9); break;
  }
  case 'whold': {
    bot.setLift(0.8);
    bot.root.updateMatrixWorld(true);
    const c = wp(bot.joints.chest);
    const P0 = c.clone().add(new THREE.Vector3(-0.1, 0.08, 0.36));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -0.5, 0.1, 'YXZ'));
    bot.setGrip('R', 1, 'pinch');
    window.__ik = pinchAt('R', P0, q);
    bot.lookAt(P0);
    const b = bottle(); scene.add(b);
    b.position.copy(pinchPoint('R')).add(new THREE.Vector3(0, -0.108, 0));
    frame(P0.clone().add(new THREE.Vector3(0.02, -0.12, -0.25)), new THREE.Vector3(-0.5, 0.15, 1), 2.3); break;
  }
}
bot.idle(+(qs.get('t') ?? 0));
if (qs.get('ao') === '0') renderer.render(scene, cam);
else {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, W, H);
  ao.updateGtaoMaterial({ radius: 0.12, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 16 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  composer.render();
}
requestAnimationFrame(() => { window.__ready = true; });
{
  const br = {};
  bot.root.traverse((o) => { if (o.isMesh) { const k = o.parent?.parent?.name || o.parent?.name || '?'; br[k] = (br[k] || 0) + o.geometry.index.count / 3; } });
  window.__tris = br;
}
