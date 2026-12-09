/**
 * Stage core: renderer, environment switching (place / studio / photo), shadows, post-processing,
 * camera rig, timeline hooks and quality. Places live in src/environments, props in src/props,
 * robots in src/rigs; a scene (src/scenes) puts them together.
 *
 * World frame: metres, +Y up, +X right, +Z toward the default camera. Floor at y = env.floorY (0).
 */
import * as THREE from 'three';
import { createPost } from './post.js';
import { wrap } from './timeline.js';
import { createEnvironment } from '../environments/index.js';

const LOOK = { toneMapping: 'neutral', exposure: 0.9 };
const TONE = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping };

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {'site'|'studio'|'photo'} [o.backdrop]  which environment to show
 * @param {string} [o.place]      environment used for 'site' (e.g. 'warehouse')
 * @param {string} [o.photo]      environment used for 'photo' (e.g. 'photo-warehouse')
 * @param {'panel'|'high'} [o.quality]
 * @param {string} [o.assets]     base URL of dist/assets/
 * @param {object} [o.camera]     { pos:[x,y,z], target:[x,y,z], fov, focus:[x,y,z], drift }
 * @param {object} [o.shadow]     { centre:[x,y,z], size } area the key light's shadow covers
 * @param {number} [o.loop]       loop length in seconds (camera drift is periodic with it)
 */
export async function createStage(o) {
  const { canvas, quality = 'panel', assets = './assets/', place = 'warehouse', photo = 'photo-warehouse' } = o;
  const hi = quality === 'high';
  const look = { ...LOOK, ...(o.look || {}), ...(globalThis.__LOOK || {}) };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = TONE[look.toneMapping]; renderer.toneMappingExposure = look.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const cam = o.camera || {};
  const camera = new THREE.PerspectiveCamera(cam.fov || 27, 16 / 10, 0.05, 80);
  const content = new THREE.Group(); content.name = 'content'; scene.add(content);   // scene props
  const robotRoot = new THREE.Group(); robotRoot.name = 'robotRoot'; scene.add(robotRoot);
  const post = createPost(renderer, scene, camera, { quality });

  // ---- environments (created lazily, cached)
  const ctx = { renderer, assets, quality, cache: new Map() };
  const names = { site: place, studio: 'studio', photo };
  const envs = new Map();
  let env = null, current = null;
  const shadowCfg = { centre: new THREE.Vector3(...(o.shadow?.centre || [0, 0.8, -0.2])), size: o.shadow?.size || 3.2 };
  async function getEnv(kind) {
    const name = names[kind] || kind;
    if (!envs.has(name)) envs.set(name, await createEnvironment(name, ctx));
    return envs.get(name);
  }
  function applyEnv(e) {
    if (env) { scene.remove(env.group); for (const l of env.lights) { scene.remove(l); if (l.target) scene.remove(l.target); } }
    env = e;
    scene.add(e.group);
    for (const l of e.lights) {
      scene.add(l); if (l.target) scene.add(l.target);
      if (l.userData.key) { // the one shadow-casting key light
        l.castShadow = true; const s = shadowCfg.size;
        l.shadow.mapSize.set(hi ? 4096 : 2048, hi ? 4096 : 2048);
        Object.assign(l.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: 30 });
        l.shadow.camera.updateProjectionMatrix();
        l.shadow.radius = l.userData.shadowRadius ?? 3; l.shadow.blurSamples = 12; l.shadow.bias = -0.0002; l.shadow.normalBias = 0.012;
        l.target.position.copy(shadowCfg.centre);
        l.position.copy(shadowCfg.centre).add(l.userData.dir.clone().multiplyScalar(8));
      }
    }
    scene.environment = e.envMap; scene.environmentIntensity = e.envIntensity ?? 0.8;
    scene.environmentRotation.set(0, e.envRotation || 0, 0);
    scene.background = e.background ?? null;
    scene.backgroundIntensity = e.backgroundIntensity ?? 1;
    renderer.toneMappingExposure = look.exposure * (e.exposure ?? 1);
  }
  async function setBackdrop(kind) { current = kind; applyEnv(await getEnv(kind)); }
  await setBackdrop(o.backdrop || 'site');

  // ---- camera rig: base pose + periodic drift + user orbit
  const rig = {
    pos: new THREE.Vector3(...(cam.pos || [0.8, 2.6, 2.3])), target: new THREE.Vector3(...(cam.target || [0, 1, -0.3])),
    focusPoint: new THREE.Vector3(...(cam.focus || [0, 1, 0.2])), yaw: 0, pitch: 0, loop: o.loop || 11, drift: cam.drift ?? 1,
  };
  const tmp = new THREE.Vector3(), sph = new THREE.Spherical();
  function placeCamera(t) {
    const w = (2 * Math.PI * t) / rig.loop;
    tmp.copy(rig.pos).sub(rig.target); sph.setFromVector3(tmp);
    sph.theta += rig.yaw + rig.drift * 0.035 * Math.sin(w);
    sph.phi = THREE.MathUtils.clamp(sph.phi - rig.pitch + rig.drift * 0.012 * Math.sin(2 * w + 0.6), 0.35, 1.5);
    sph.radius *= 1 + rig.drift * 0.012 * Math.cos(w);
    camera.position.setFromSpherical(sph).add(rig.target);
    camera.lookAt(tmp.copy(rig.target).add(new THREE.Vector3(0.015 * Math.sin(w) * rig.drift, 0, 0)));
    post.setFocus(camera.position.distanceTo(rig.focusPoint));
  }

  const updaters = [];
  let time = 0;
  const stage = {
    THREE, scene, camera, renderer, post, content, robotRoot, rig,
    get backdrop() { return current; },
    get env() { return env; },
    /** Layout of the place shown for 'site' (where things can go). */
    get layout() { return envs.get(names.site)?.layout; },
    onTime(f) { updaters.push(f); },
    setBackdrop,
    setLoop(L) { rig.loop = L; },
    setTime(t) { time = t; for (const f of updaters) f(t); env?.update?.(t); placeCamera(t); post.setSeed(Math.floor(wrap(t, rig.loop) * 30)); },
    setOrbit(yaw, pitch) { rig.yaw = yaw; rig.pitch = pitch; placeCamera(time); },
    setSize(w, h, dpr = 1) {
      renderer.setPixelRatio(Math.min(2, dpr)); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix(); post.setSize(w, h);
    },
    /** Preload the other backdrops so switching does not stall. */
    async preload() { for (const k of ['site', 'studio', 'photo']) await getEnv(k); },
    async compile() { await renderer.compileAsync(scene, camera); },
    render() { post.render(); },
  };
  // site layout is always available (scenes place their props from it)
  await getEnv('site');
  return stage;
}
