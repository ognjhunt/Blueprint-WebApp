/**
 * Data-hall props: 19-inch racks and what goes in them, LC uniboot fibre plugs, dressed patch cords,
 * link lights, floor tiles, cable trays, a step stool and a crash cart. Metres, +Y up, rack front toward +z.
 *
 *   DC, uY(u)                         rack constants; uY(u) = height of the bottom of rack unit u (1-based)
 *   dcMaterials()                     shared materials (cached)
 *   rackFrame({ door, seed })         a 600 x 2000 x 1070 rack frame, origin at the floor under the front centre
 *   networkRack({ spec, seed, detail, plugs, leds, matrix })
 *                                     equipment + dressed cords for one rack; spec = [{ u, kind, ... }] (see fillSpec)
 *   PlugSet, plugParts(detail)        LC uniboot duplex plugs (instanced); plug origin at the seat plane, +z out of the port
 *   LedBank                           link/activity lights: instanced emissive meshes shown and hidden on seeded patterns
 *   tileTextures(), fibreRunner, wireTray, stepStool, crashCart, ceilingLight
 *
 * No text, names or logos anywhere: port labels are bars and dots.
 */
import * as THREE from 'three';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';
import { tubeGeometry, resample, hookLoopTie, mergeAll } from './cords.js';

export const DC = {
  U: 0.04445, U0: 0.07, RAIL_Z: -0.05, W: 0.6, H: 2.0, D: 1.07,
  railX: 0.2325, earX: 0.2413, faceX: 0.2245, chanX: 0.262,
  CORD_R: 0.0015, CORD_START: 0.062, PLUG_GRIP: new THREE.Vector3(0, 0.0008, 0.032),
};
export const uY = (u) => DC.U0 + (u - 1) * DC.U;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { srgb = true, rep = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return t;
}
let TEX = null;
/** Raised-floor tiles (one tile per texture repeat): perforated (25 % open) and solid high-pressure laminate. */
export function tileTextures() {
  if (TEX) return TEX;
  const r = rng(77), S = 512;
  const perf = (rough) => {
    const [c, g] = canvas(S, S);
    g.fillStyle = rough ? '#8a8a8a' : '#b4b7b6'; g.fillRect(0, 0, S, S);
    if (!rough) for (let i = 0; i < 2500; i++) { const v = 160 + r() * 40; g.fillStyle = `rgba(${v},${v},${v - 4},0.25)`; g.fillRect(r() * S, r() * S, 2, 2); }
    const n = 22, m = 36, p = (S - 2 * m) / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = rough ? '#ffffff' : '#141617'; g.beginPath(); g.arc(m + (i + 0.5) * p, m + (j + 0.5) * p, p * 0.29, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = rough ? '#5a5a5a' : '#3a3c3d'; g.lineWidth = 5; g.strokeRect(0, 0, S, S);
    if (!rough) { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.strokeRect(6, 6, S - 12, S - 12); }
    // scuffs from carts and shoes
    for (let i = 0; i < 30; i++) { g.strokeStyle = rough ? 'rgba(40,40,40,0.4)' : 'rgba(70,70,70,0.12)'; g.lineWidth = 1 + r() * 3; const x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r.range(-60, 60), y + r.range(-10, 10)); g.stroke(); }
    return c;
  };
  const solid = (rough) => {
    const [c, g] = canvas(S, S);
    g.fillStyle = rough ? '#9a9a9a' : '#c3c5c2'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { const v = rough ? 120 + r() * 60 : 150 + r() * 70; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 25; i++) { g.strokeStyle = rough ? 'rgba(60,60,60,0.5)' : 'rgba(80,80,80,0.1)'; g.lineWidth = 1 + r() * 4; const x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r.range(-90, 90), y + r.range(-14, 14)); g.stroke(); }
    g.strokeStyle = rough ? '#555' : '#3c3e3f'; g.lineWidth = 5; g.strokeRect(0, 0, S, S);
    return c;
  };
  const [rc, rg] = canvas(64, 1024); // rail: 3 square holes per U, 42U
  rg.fillStyle = '#7d8286'; rg.fillRect(0, 0, 64, 1024);
  const pu = 1024 / 42;
  for (let u = 0; u < 42; u++) for (let k = 0; k < 3; k++) {
    const y = 1024 - (u * pu + (k === 0 ? 0.14 : k === 1 ? 0.5 : 0.86) * pu);
    rg.fillStyle = '#060606'; rg.fillRect(22, y - 4.5, 20, 9);
    if ((u + k) % 6 === 0) { rg.fillStyle = '#cfd2d4'; rg.fillRect(8, y - 0.8, 3, 1.6); } // tick marks between units
  }
  const [dc, dg] = canvas(256, 512); // perforated door: hex holes
  dg.fillStyle = '#a9adb0'; dg.fillRect(0, 0, 256, 512);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 33; i++) { dg.fillStyle = '#16181a'; dg.beginPath(); dg.arc(i * 8 + (j % 2) * 4, j * 8, 2.9, 0, Math.PI * 2); dg.fill(); }
  TEX = {
    perf: tex(perf(false)), perfRough: tex(perf(true), { srgb: false }),
    solid: tex(solid(false)), solidRough: tex(solid(true), { srgb: false }),
    rail: tex(rc, { rep: [1, 1] }), door: tex(dc),
  };
  return TEX;
}

// ------------------------------------------------------------------ materials
let MAT = null;
export function dcMaterials() {
  if (MAT) return MAT;
  const std = (o, name) => { const m = new THREE.MeshStandardMaterial(o); m.name = name; return m; };
  const phys = (o, name) => { const m = new THREE.MeshPhysicalMaterial(o); m.name = name; return m; };
  const T = tileTextures();
  MAT = {
    rack: std({ color: 0x3d4145, roughness: 1, metalness: 0.15, roughnessMap: wearMap(31, 0.45, 0.62) }, 'dc-rack-paint'),
    rackInside: std({ color: 0x0c0d0e, roughness: 0.75 }, 'dc-rack-inside'),
    rail: std({ color: 0xffffff, map: T.rail, metalness: 0.75, roughness: 0.4 }, 'dc-rail'),
    railBody: std({ color: 0x7d8286, metalness: 0.75, roughness: 0.42 }, 'dc-rail-body'),
    door: std({ color: 0xffffff, map: T.door, roughness: 0.6, metalness: 0.2 }, 'dc-door'),
    face: std({ color: 0x2a2d30, roughness: 1, metalness: 0.25, roughnessMap: wearMap(32, 0.3, 0.5) }, 'dc-switch-face'),
    faceDark: std({ color: 0x1b1d1f, roughness: 0.55, metalness: 0.2 }, 'dc-face-dark'),
    serverFace: std({ color: 0x202224, roughness: 0.5, metalness: 0.35 }, 'dc-server-face'),
    caddy: std({ color: 0x34383b, roughness: 0.45, metalness: 0.3 }, 'dc-caddy'),
    cage: std({ color: 0xaeb3b6, roughness: 0.32, metalness: 1 }, 'dc-cage'),
    module: std({ color: 0xc7cacc, roughness: 0.28, metalness: 1 }, 'dc-module'),
    hole: std({ color: 0x040405, roughness: 0.85 }, 'dc-hole'),
    bailBlue: std({ color: 0x1f4fa8, roughness: 0.4, metalness: 0.2 }, 'dc-bail-blue'),
    bailBlack: std({ color: 0x1a1a1b, roughness: 0.45 }, 'dc-bail-black'),
    dustCap: std({ color: 0x0b0b0c, roughness: 0.7 }, 'dc-dust-cap'),
    lcBody: phys({ color: 0x2552b0, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.5 }, 'dc-lc-body'),
    lcBodyAqua: phys({ color: 0x4fe0e6, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.5 }, 'dc-lc-body-aqua'),
    lcBoot: std({ color: 0xe6e4dc, roughness: 0.6 }, 'dc-lc-boot'),
    ferrule: std({ color: 0xf2efe6, roughness: 0.25 }, 'dc-ferrule'),
    adapter: std({ color: 0x2c64c4, roughness: 0.45 }, 'dc-adapter'),
    fibre: phys({ color: 0xe9bd17, roughness: 0.48, clearcoat: 0.15, clearcoatRoughness: 0.6 }, 'dc-fibre-yellow'),
    fibreAqua: phys({ color: 0x22dde6, roughness: 0.48, clearcoat: 0.15, clearcoatRoughness: 0.6 }, 'dc-fibre-aqua'),
    velcro: std({ color: 0x151516, roughness: 0.95 }, 'dc-velcro-black'),
    velcroBlue: std({ color: 0x1d3a8a, roughness: 0.95 }, 'dc-velcro-blue'),
    velcroRed: std({ color: 0x8a1f1f, roughness: 0.95 }, 'dc-velcro-red'),
    blank: std({ color: 0x101112, roughness: 1, roughnessMap: wearMap(33, 0.4, 0.7) }, 'dc-blank'),
    label: std({ color: 0xebeae4, roughness: 0.75 }, 'dc-label'),
    print: std({ color: 0xd9dbd8, roughness: 0.6 }, 'dc-silkscreen'),
    ink: std({ color: 0x1c1c1c, roughness: 0.7 }, 'dc-label-ink'),
    lens: phys({ color: 0x0b1410, roughness: 0.15, clearcoat: 1 }, 'dc-led-lens'),
    ledGreen: std({ color: 0x103018, emissive: 0x38ff6a, emissiveIntensity: 5, roughness: 0.3 }, 'dc-led-green'),
    ledAmber: std({ color: 0x302008, emissive: 0xffa21f, emissiveIntensity: 5, roughness: 0.3 }, 'dc-led-amber'),
    ledBlue: std({ color: 0x0a1430, emissive: 0x3d7dff, emissiveIntensity: 4, roughness: 0.3 }, 'dc-led-blue'),
    tilePerf: std({ color: 0xffffff, map: T.perf, roughnessMap: T.perfRough, roughness: 1, metalness: 0.1, bumpMap: T.perfRough, bumpScale: 1.2 }, 'dc-tile-perf'),
    tileSolid: std({ color: 0xffffff, map: T.solid, roughnessMap: T.solidRough, roughness: 1 }, 'dc-tile-solid'),
    galv: std({ color: 0xa9adaf, roughness: 0.45, metalness: 0.9 }, 'dc-galv'),
    trayYellow: phys({ color: 0xd8b21c, roughness: 0.4, clearcoat: 0.2 }, 'dc-runner-yellow'),
    paintGrey: std({ color: 0x8e9396, roughness: 0.55, metalness: 0.3 }, 'dc-paint-grey'),
    rubber: std({ color: 0x1c1d1e, roughness: 0.9 }, 'dc-rubber'),
    tread: std({ color: 0x2a2b2c, roughness: 0.85 }, 'dc-tread'),
    fixture: std({ color: 0xe8e8e6, roughness: 0.5, metalness: 0.2 }, 'dc-fixture-housing'),
    diffuser: std({ color: 0xffffff, emissive: 0xf2f6ff, emissiveIntensity: 7, roughness: 0.6 }, 'dc-fixture-diffuser'),
    screen: phys({ color: 0x050607, roughness: 0.08, clearcoat: 1 }, 'dc-screen'),
    keyboard: std({ color: 0x232425, roughness: 0.6 }, 'dc-keyboard'),
    keycap: std({ color: 0x3a3b3d, roughness: 0.55 }, 'dc-keycap'),
    ceiling: std({ color: 0x6d7174, roughness: 0.85 }, 'dc-ceiling'),
    wall: std({ color: 0xb9bcbc, roughness: 0.85 }, 'dc-wall'),
    crah: std({ color: 0xcfd1cf, roughness: 0.5, metalness: 0.2 }, 'dc-crah'),
    grille: std({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.4 }, 'dc-grille'),
  };
  return MAT;
}

// ------------------------------------------------------------------ rack frame
/** Rack frame, origin at the floor under the middle of the front edge, front toward +z. door: 'none'|'mesh'. */
export function rackFrame({ door = 'none', seed = 1, sides = true } = {}) {
  const m = dcMaterials(), g = new THREE.Group(), { W, H, D, RAIL_Z, railX } = DC, r = rng(seed);
  const post = (x, z) => g.add(place(mesh(rbox(0.032, H - 0.1, 0.032, 0.003, 1), m.rack), x, 0.05 + (H - 0.1) / 2, z));
  for (const sx of [-1, 1]) { post(sx * (W / 2 - 0.016), -0.016); post(sx * (W / 2 - 0.016), -D + 0.016); }
  for (const y of [0.05, H - 0.03]) for (const z of [-0.02, -D + 0.02]) g.add(place(mesh(rbox(W, 0.04, 0.04, 0.003, 1), m.rack), 0, y, z));
  for (const y of [0.05, H - 0.03]) for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.04, 0.04, D - 0.04, 0.003, 1), m.rack), sx * (W / 2 - 0.02), y, -D / 2));
  g.add(place(mesh(rbox(W, 0.012, D, 0.003, 1), m.rack), 0, H - 0.006, -D / 2)); // roof
  g.add(place(mesh(rbox(0.2, 0.004, 0.12, 0.002, 1), m.rubber), -0.1, H + 0.001, -0.18)); // brush entry
  g.add(place(mesh(rbox(W - 0.01, 0.05, 0.03, 0.004, 1), m.rack), 0, 0.025, -0.02)); // plinth
  if (sides) for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.0015, H - 0.08, D - 0.06, 0.0007, 1), m.rackInside), sx * (W / 2 - 0.0035), H / 2, -D / 2));
  g.add(place(mesh(new THREE.PlaneGeometry(W - 0.02, H - 0.1), m.rackInside), 0, H / 2, -D + 0.03)); // rear (closed door seen from inside)
  // 19-inch rails, front and rear; hole pattern as a map on a face 0.6 mm proud
  for (const z of [RAIL_Z, RAIL_Z - 0.74]) for (const sx of [-1, 1]) {
    const len = 42 * DC.U, y0 = DC.U0 + len / 2;
    g.add(place(mesh(rbox(0.018, len + 0.02, 0.002, 0.0006, 1), m.railBody), sx * railX, y0, z - 0.001));
    g.add(place(mesh(rbox(0.002, len + 0.02, 0.03, 0.0006, 1), m.railBody), sx * (railX + 0.009), y0, z - 0.016));
    const face = mesh(new THREE.PlaneGeometry(0.018, len), m.rail, { cast: false }); place(face, sx * railX, y0, z + 0.0006); g.add(face);
  }
  if (door === 'mesh') {
    const d = new THREE.Group(); d.position.set(0, 0, 0.012);
    d.add(place(mesh(rbox(W - 0.01, H - 0.11, 0.004, 0.002, 1), m.door), 0, 0.055 + (H - 0.11) / 2, 0));
    for (const sx of [-1, 1]) d.add(place(mesh(rbox(0.035, H - 0.11, 0.02, 0.004, 1), m.rack), sx * (W / 2 - 0.0225), 0.055 + (H - 0.11) / 2, 0.004));
    for (const y of [0.075, H - 0.075]) d.add(place(mesh(rbox(W - 0.01, 0.04, 0.02, 0.004, 1), m.rack), 0, y, 0.004));
    d.add(place(mesh(rbox(0.022, 0.16, 0.025, 0.006, 1), m.faceDark), W / 2 - 0.06, 1.05, 0.02)); // handle
    d.add(place(mesh(rbox(0.012, 0.012, 0.004, 0.002, 1), m.module), W / 2 - 0.06, 1.15, 0.03)); // lock
    if (r() < 0.3) d.rotation.y = r.range(0.01, 0.03); // not quite shut
    g.add(d);
  }
  return g;
}

// ------------------------------------------------------------------ plugs
const PLUG_CACHE = {};
/** Parts of an LC uniboot duplex plug. detail: 'high' (close-up) or 'low'. Origin at seat plane, +z out of the port. */
export function plugParts(detail = 'high') {
  if (PLUG_CACHE[detail]) return PLUG_CACHE[detail];
  const hi = detail === 'high', md = detail === 'mid', seg = hi ? 2 : 1, B = (w, h, d, x, y, z, rx = 0) => { const gg = hi || (md && Math.min(w, h) > 0.004) ? rbox(w, h, d, Math.min(w, h) * 0.18, seg) : new THREE.BoxGeometry(w, h, d); if (rx) gg.rotateX(rx); gg.translate(x, y, z); return gg; };
  const body = [], clip = [], ferrule = [];
  for (const sx of [-1, 1]) {
    body.push(B(0.0045, 0.0045, 0.0235, sx * 0.003125, 0, -0.00175));
    body.push(B(0.0026, 0.0007, 0.010, sx * 0.003125, 0.0029, -0.0045, -0.16)); // LC latch arm
    if (hi) { const f = new THREE.CylinderGeometry(0.00125, 0.00125, 0.0018, 12); f.rotateX(Math.PI / 2); f.translate(sx * 0.003125, 0, -0.0141); ferrule.push(f); }
  }
  clip.push(B(0.0128, 0.0072, 0.026, 0, -0.0003, 0.021));
  if (hi) for (const sx of [-1, 1]) clip.push(B(0.0006, 0.004, 0.012, sx * 0.0066, -0.0003, 0.026)); // side grip ribs
  const paddle = []; // push latch: front rests on the LC latch tails, rear rises over the clip
  paddle.push(B(0.0088, 0.0011, 0.037, 0, 0, 0)); // push tab, centred then shifted so the pivot is at its front
  if (hi) for (let i = 0; i < 5; i++) paddle.push(B(0.0078, 0.0006, 0.0008, 0, 0.0008, 0.006 + i * 0.0022)); // thumb ribs near the rear
  paddle.push(B(0.0092, 0.0024, 0.003, 0, -0.0008, 0.017)); // rear pad
  const pg = mergeAll(paddle); pg.translate(0, 0.0004, 0.0185); // pivot at z=0 of the paddle frame; tab runs 0..0.037
  const paddleFrame = new THREE.Matrix4().compose(V(0, 0.0042, -0.0055), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.035), V(1, 1, 1));
  // boot: lathe along z, oval at the clip, round at the cord, ribbed rear half
  const boot = bootGeometry(detail);
  const res = { body: mergeAll(body), clip: mergeAll(clip), paddle: pg, paddleFrame, boot, ferrule: ferrule.length ? mergeAll(ferrule) : null };
  res.clipAll = mergeAll([res.clip, pg.clone().applyMatrix4(paddleFrame)]);
  PLUG_CACHE[detail] = res; return res;
}
/** Boot of an LC uniboot plug: lathe along z, oval at the clip, round at the cord (radius cordR), ribbed rear half. */
export function bootGeometry(detail = 'high', cordR = DC.CORD_R) {
  const hi = detail === 'high', md = detail === 'mid';
  const pts = [], z0 = 0.034, z1 = DC.CORD_START, n = hi ? 18 : md ? 8 : 3;
  for (let i = 0; i <= n; i++) {
    const k = i / n, z = z0 + (z1 - z0) * k, base = 0.0036 + (cordR + 0.0003 - 0.0036) * Math.pow(k, 0.8);
    const rib = hi && k > 0.35 ? 1 + 0.07 * Math.max(0, Math.sin(k * 60)) : 1;
    pts.push(new THREE.Vector2(base * rib, z));
  }
  const boot = new THREE.LatheGeometry(pts, hi ? 18 : md ? 10 : 5); boot.rotateX(Math.PI / 2);
  { const p = boot.attributes.position; for (let i = 0; i < p.count; i++) { const k = (p.getZ(i) - z0) / (z1 - z0); p.setX(i, p.getX(i) * (1 + 0.6 * Math.pow(1 - k, 2))); } boot.computeVertexNormals(); }
  return boot;
}
/** One movable plug (high detail) with a separate push-latch paddle (setPress 0..1). */
export function makePlug({ body = null, cordR = DC.CORD_R } = {}) {
  const m = dcMaterials(), P = plugParts('high'), g = new THREE.Group(), bm = body || m.lcBody; g.name = 'moved-plug';
  g.add(mesh(P.body, bm), mesh(P.clip, bm), mesh(cordR === DC.CORD_R ? P.boot : bootGeometry('high', cordR), m.lcBoot), mesh(P.ferrule, m.ferrule));
  const pv = new THREE.Group(); pv.matrixAutoUpdate = false; pv.matrix.copy(P.paddleFrame); pv.add(mesh(P.paddle, bm)); g.add(pv);
  g.userData.setPress = (k) => { pv.matrix.compose(V(0, 0.0042, -0.0055), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.035 + 0.05 * k), V(1, 1, 1)); };
  return g;
}
/** Collects plug transforms and builds instanced meshes (one per part). */
export class PlugSet {
  constructor(detail = 'low') { this.detail = detail; this.list = []; }
  add(matrix) { this.list.push(matrix.clone()); }
  build() {
    const m = dcMaterials(), P = plugParts(this.detail), g = new THREE.Group(); g.name = 'plugs-' + this.detail;
    if (!this.list.length) return g;
    for (const [geo, mat] of [[P.body, m.lcBody], [P.clipAll, m.lcBody], [P.boot, m.lcBoot]]) {
      const im = new THREE.InstancedMesh(geo, mat, this.list.length); im.castShadow = true; im.receiveShadow = true;
      this.list.forEach((mx, i) => im.setMatrixAt(i, mx)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); g.add(im);
    }
    return g;
  }
}

// ------------------------------------------------------------------ link lights
/**
 * Link and activity lights. add(position, colour, pattern) where pattern is 'on', 'off' or a group number
 * 0..7 (activity blinking). Every pattern repeats within `period` seconds. update(t) shows/hides the lit meshes.
 * Lit meshes are emissive and carry userData.fixture = true; each light also has a dark lens that stays put.
 */
export class LedBank {
  constructor({ period = 11, seed = 5, size = [0.0017, 0.0011] } = {}) { this.period = period; this.seed = seed; this.size = size; this.items = []; this.groups = []; }
  add(pos, colour = 'green', pattern = 'on', quat = null) { this.items.push({ pos: pos.clone(), colour, pattern, quat }); }
  pattern(p, t) {
    if (p === 'on') return true; if (p === 'off') return false;
    const rates = [7, 9, 5, 11, 3, 6, 13, 4], rate = rates[p % 8], P = this.period;
    const tt = ((t % P) + P) % P, k = Math.floor(tt * rate) % Math.round(P * rate);
    let h = (k * 2654435761 + (p + 1) * 40503 + this.seed * 97) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
    return (h % 1000) / 1000 > (p % 3 === 0 ? 0.25 : 0.45);
  }
  build() {
    const m = dcMaterials(), g = new THREE.Group(); g.name = 'leds';
    const [w, h] = this.size, lit = new THREE.BoxGeometry(w, h, 0.0005), lens = new THREE.BoxGeometry(w * 1.15, h * 1.2, 0.0004);
    const byKey = new Map();
    for (const it of this.items) { const k = it.colour + ':' + it.pattern; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(it); }
    const mx = new THREE.Matrix4(), one = V(1, 1, 1), q0 = new THREE.Quaternion();
    const lensIm = new THREE.InstancedMesh(lens, m.lens, this.items.length); lensIm.receiveShadow = true;
    this.items.forEach((it, i) => lensIm.setMatrixAt(i, mx.compose(it.pos.clone().add(V(0, 0, -0.0001).applyQuaternion(it.quat || q0)), it.quat || q0, one)));
    g.add(lensIm);
    for (const [k, list] of byKey) {
      const [colour, pat] = k.split(':'), mat = colour === 'amber' ? m.ledAmber : colour === 'blue' ? m.ledBlue : m.ledGreen;
      const im = new THREE.InstancedMesh(lit, mat, list.length); im.castShadow = false; im.userData.fixture = true; im.name = 'led-' + k;
      list.forEach((it, i) => im.setMatrixAt(i, mx.compose(it.pos.clone().add(V(0, 0, 0.0003).applyQuaternion(it.quat || q0)), it.quat || q0, one)));
      im.computeBoundingSphere(); g.add(im);
      this.groups.push({ mesh: im, pattern: pat === 'on' || pat === 'off' ? pat : Number(pat) });
    }
    return g;
  }
  update(t) { for (const gr of this.groups) gr.mesh.visible = this.pattern(gr.pattern, t); }
}

// ------------------------------------------------------------------ equipment (local: x across, y up from unit bottom, z out of the rail plane)
const H1 = DC.U - 0.0008;
let DETAIL = 'low';
/** Box for equipment parts: bevelled only when it is large enough to show it and detail is high. */
/** Front-facing quad (+z normal) for holes and print on a face: 2 triangles instead of a 12-triangle box. */
function quad(w, h) { return new THREE.PlaneGeometry(w, h); }
function ebox(w, h, d, r = 0.001) { return DETAIL === 'high' && Math.min(w, h) > 0.012 ? rbox(w, h, d, r, 1) : new THREE.BoxGeometry(w, h, d); }
/** Blanking panel, n units. */
function blanking(parts, m, n, r) {
  const h = n * DC.U - 0.0008, g = [], off = r() < 0.15 ? r.range(0.001, 0.003) : 0;
  parts.push([ebox(DC.earX * 2, h, 0.0025, 0.0008, 1).translate(0, h / 2, 0.00125 + off), m.blank]);
  for (let i = 0; i < n * 2; i++) parts.push([ebox(DC.faceX * 1.9, 0.0025, 0.0015, 0.0006, 1).translate(0, (i + 0.5) * (h / (n * 2)), 0.003 + off), m.blank]);
  return g;
}
/** Server chassis face, n units: drive caddies with small lights, handles. */
function serverFace(parts, m, n, r, ledAt) {
  const h = n * DC.U - 0.0008;
  parts.push([ebox(DC.earX * 2, h, 0.004, 0.001, 1).translate(0, h / 2, 0.002), m.serverFace]);
  for (const sx of [-1, 1]) parts.push([ebox(0.012, h * 0.7, 0.02, 0.003, 1).translate(sx * 0.228, h / 2, 0.012), m.faceDark]);
  const cols = 4, rows = n >= 2 ? 3 : 1, cw = 0.1, ch = (h - 0.006) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = -0.16 + i * (cw + 0.006) + cw / 2 - 0.02, y = 0.003 + (j + 0.5) * ch;
    if (r() < 0.12) { parts.push([ebox(cw - 0.004, ch - 0.003, 0.002, 0.0008, 1).translate(x, y, 0.004), m.blank]); continue; }
    parts.push([ebox(cw - 0.003, ch - 0.0025, 0.006, 0.0012, 1).translate(x, y, 0.006), m.caddy]);
    parts.push([ebox(cw * 0.55, ch * 0.32, 0.003, 0.001, 1).translate(x - cw * 0.12, y, 0.0105), m.faceDark]);
    ledAt(V(x + cw * 0.38, y + ch * 0.2, 0.0094), 'green', 'on'); ledAt(V(x + cw * 0.38, y - ch * 0.15, 0.0094), r() < 0.5 ? 'green' : 'blue', Math.floor(r() * 8));
  }
  ledAt(V(0.205, h - 0.008, 0.0045), 'blue', 'on');
}

/**
 * SFP switch, 1U: 2 rows x 24 SFP cages in two blocks of 12, four QSFP uplinks, management ports, status lights,
 * silkscreen bars above/below each port. occ(row, col) -> 'cord'|'module'|'empty'|'cover'. Returns port list.
 */
function sfpSwitch(parts, m, r, occ, ledAt, uplinks = true) {
  const ports = [], h = H1;
  parts.push([ebox(DC.earX * 2, h, 0.003, 0.0008, 1).translate(0, h / 2, 0.0015), m.face]);
  for (const sx of [-1, 1]) for (const yy of [0.011, 0.033]) parts.push([new THREE.CylinderGeometry(0.0028, 0.0028, 0.0018, 12).rotateX(Math.PI / 2).translate(sx * DC.railX, yy, 0.0035), m.module]);
  const yc = h / 2, rowsY = [yc - 0.0063, yc + 0.0063];
  for (const blk of [0, 1]) { // cage block frame
    const x0 = colX(blk * 12) - 0.0072 - 0.0016, x1 = colX(blk * 12 + 11) + 0.0072 + 0.0016;
    parts.push([ebox(x1 - x0, 0.0272, 0.0022, 0.0006, 1).translate((x0 + x1) / 2, yc, 0.0031), m.cage]);
  }
  for (let row = 0; row < 2; row++) for (let c = 0; c < 24; c++) {
    const x = colX(c), y = rowsY[row], st = occ(row, c);
    parts.push([quad(0.0128, 0.0094).translate(x, y, 0.0046), m.hole]);
    let face = 0.0043;
    if (st === 'cord' || st === 'module') {
      parts.push([ebox(0.0124, 0.0086, 0.004, 0.0006, 1).translate(x, y, 0.0045), m.module]);
      for (const sx of [-1, 1]) parts.push([quad(0.0047, 0.0047).translate(x + sx * 0.003125, y, 0.0071), m.hole]);
      const bail = r() < 0.75 ? m.bailBlue : m.bailBlack, by = row === 1 ? 1 : -1;
      parts.push([new THREE.BoxGeometry(0.0118, 0.0009, 0.0009).translate(x, y + by * 0.0047, 0.0071), bail]);
      for (const sx of [-1, 1]) parts.push([new THREE.BoxGeometry(0.0009, 0.0042, 0.0009).translate(x + sx * 0.0059, y + by * 0.0026, 0.0071), bail]);
      face = 0.0065;
      if (st === 'module') for (const sx of [-1, 1]) parts.push([ebox(0.0044, 0.0044, 0.006, 0.0008, 1).translate(x + sx * 0.003125, y, 0.0085), m.dustCap]);
    } else if (st === 'cover') parts.push([ebox(0.0134, 0.0098, 0.003, 0.001, 1).translate(x, y, 0.0055), m.dustCap]);
    // silkscreen: a bar for every port, a dot for every fourth (no digits)
    const ly = row === 1 ? y + 0.0069 : y - 0.0069;
    parts.push([quad(0.0034, 0.0006).translate(x - 0.0042, ly, 0.0036), m.print]);
    if (c % 4 === 0) parts.push([quad(0.0008, 0.0008).translate(x + 0.0005, ly, 0.0036), m.print]);
    const ledPos = V(x + 0.0045, ly, 0.0033);
    ports.push({ row, col: c, x, y, face, state: st, led: ledPos });
    if (st === 'cord') ledAt(ledPos, r() < 0.12 ? 'amber' : 'green', r() < 0.3 ? 'on' : Math.floor(r() * 8), { row, col: c });
    else if (st === 'module' && r() < 0.3) ledAt(ledPos, 'amber', 'on', { row, col: c });
  }
  if (uplinks) for (let i = 0; i < 4; i++) { // QSFP uplinks with pull tabs
    const x = 0.192 + (i % 2) * 0.0205, y = i < 2 ? yc + 0.0062 : yc - 0.0062;
    parts.push([quad(0.0188, 0.0094).translate(x, y, 0.0046), m.hole]);
    if (i !== 3) { parts.push([ebox(0.0182, 0.0088, 0.006, 0.0008, 1).translate(x, y, 0.0055), m.module]); parts.push([new THREE.BoxGeometry(0.004, 0.0008, 0.03).rotateX(0.9).translate(x, y - 0.012, 0.018), m.bailBlue]); }
  }
  // management end: an RJ45, a console port, status lights with dot marks
  parts.push([new THREE.BoxGeometry(0.0118, 0.0105, 0.0006).translate(-0.207, yc + 0.002, 0.0033), m.hole]);
  parts.push([new THREE.BoxGeometry(0.008, 0.006, 0.0006).translate(-0.207, yc - 0.011, 0.0033), m.hole]);
  for (let i = 0; i < 4; i++) { ledAt(V(-0.2165, yc + 0.012 - i * 0.0045, 0.0033), i === 2 ? 'amber' : 'green', i === 1 ? Math.floor(r() * 8) : 'on'); parts.push([new THREE.BoxGeometry(0.0009, 0.0009, 0.0006).translate(-0.2135, yc + 0.012 - i * 0.0045, 0.0033), m.print]); }
  return ports;
}
export const colX = (c) => -0.172 + c * 0.0144 + (c >= 12 ? 0.010 : 0);
export const SWITCH_ROW_Y = [H1 / 2 - 0.0063, H1 / 2 + 0.0063]; // row 0 bottom, row 1 top (local, from unit bottom)

/** 1U fibre patch panel: 24 LC duplex adapters in four cassettes. */
function patchPanel(parts, m, r, occ) {
  const ports = [], h = H1;
  parts.push([ebox(DC.earX * 2, h, 0.0025, 0.0008, 1).translate(0, h / 2, 0.00125), m.faceDark]);
  for (let k = 0; k < 4; k++) parts.push([ebox(0.104, h - 0.006, 0.003, 0.001, 1).translate(-0.165 + k * 0.11, h / 2, 0.003), m.face]);
  for (let c = 0; c < 24; c++) {
    const x = -0.165 + Math.floor(c / 6) * 0.11 + (c % 6 - 2.5) * 0.0165, y = h / 2 - 0.002, st = occ(0, c);
    parts.push([ebox(0.0128, 0.0094, 0.004, 0.0008, 1).translate(x, y, 0.0055), m.adapter]);
    for (const sx of [-1, 1]) parts.push([quad(0.0047, 0.0047).translate(x + sx * 0.003125, y, 0.0081), m.hole]);
    if (st !== 'cord') for (const sx of [-1, 1]) parts.push([ebox(0.0044, 0.0044, 0.005, 0.0008, 1).translate(x + sx * 0.003125, y, 0.009), m.dustCap]);
    parts.push([quad(0.0035, 0.0006).translate(x, y + 0.0075, 0.005), m.print]);
    ports.push({ row: 0, col: c, x, y, face: 0.0075, state: st });
  }
  return ports;
}
/** Lacing bar bracket (1U): two side brackets and a 9.5 mm round bar 75 mm out. Returns bar (local y, z). */
function lacingBar(parts, m) {
  const y = DC.U / 2, z = 0.075;
  for (const sx of [-1, 1]) { parts.push([ebox(0.016, 0.03, 0.003, 0.001, 1).translate(sx * DC.railX, y, 0.0015), m.galv]); parts.push([ebox(0.003, 0.02, z + 0.005, 0.001, 1).translate(sx * (DC.railX - 0.006), y, z / 2), m.galv]); }
  parts.push([new THREE.CylinderGeometry(0.0048, 0.0048, DC.railX * 2 - 0.006, 16).rotateZ(Math.PI / 2).translate(0, y, z), m.galv]);
  return { y, z: z, r: 0.0048 };
}
/** Horizontal finger manager (n units): back plate and plastic fingers 70 mm deep; cords lie in the channel. */
function fingerManager(parts, m, n) {
  const h = n * DC.U - 0.0008;
  parts.push([ebox(DC.earX * 2, h, 0.003, 0.001, 1).translate(0, h / 2, 0.0015), m.blank]);
  for (let i = 0; i < 12; i++) { const x = -0.209 + i * 0.038; parts.push([ebox(0.006, h - 0.004, 0.07, 0.002, 1).translate(x, h / 2, 0.035), m.blank]); parts.push([ebox(0.014, h - 0.004, 0.004, 0.0015, 1).translate(x, h / 2, 0.069), m.blank]); }
  return { y: h / 2, z: 0.038, r: 0 };
}

// ------------------------------------------------------------------ cord dressing
/** Bundle of n cords resting on a bar (or in a manager channel): radius and centre (rack local). */
export function bundleOn(bar, n) {
  const Rb = Math.max(0.004, 0.0019 * Math.sqrt(n) * 1.25);
  return { Rb, yb: bar.y + bar.r + Rb + 0.0005, zb: bar.z + (bar.r ? 0 : 0.004) };
}
/**
 * Route patch cords from ports to a bar/manager bundle, along it to the nearer side channel, then up the channel.
 * ports: [{x, y, face, sideHint?}] local to the rack. bar: {y, z, r}. Returns {cords: [points[]], ties: [geometry]}.
 * opts: { seed, step, loops (fraction with a service loop), noLoop: [x0, x1], exclude(port) }
 */
export function dressCords(ports, bar, { extra = null, seed = 1, step = 0.012, loops = 0.12, noLoop = null, top = DC.H + 0.02, splitX = 0, tieEvery = 0.11 } = {}) {
  const r = rng(seed), cords = [], ties = [];
  const bySide = { '-1': [], 1: [] };
  for (const p of ports) bySide[(p.side ?? (p.x < splitX ? -1 : 1))].push(p);
  for (const side of [-1, 1]) {
    const list = bySide[side]; if (!list.length) continue;
    const { Rb, yb, zb } = bundleOn(bar, list.length + (extra?.[side] || 0));
    const xEnd = side * 0.218, xs = side * DC.chanX;
    // ties along the bundle (from the outermost port to the channel), and up the channel
    const xIn = side < 0 ? Math.min(...list.map((p) => p.x)) : Math.max(...list.map((p) => p.x));
    const tiesX = []; for (let x = xEnd - side * 0.012; side < 0 ? x < xIn - 0.02 : x > xIn + 0.02; x -= side * (tieEvery + r.range(-0.02, 0.03))) tiesX.push(x);
    for (const tx of tiesX) ties.push({ g: hookLoopTie(V(tx, yb, zb), V(1, 0, 0), Rb + 0.0008, { seed: Math.floor(r() * 1e4), squash: 1.05 }), colour: r() < 0.75 ? 0 : r() < 0.5 ? 1 : 2 });
    list.sort((a, b) => side * (b.x - a.x)); // outermost first joins near the channel
    list.forEach((p, i) => {
      const ang = r() * Math.PI * 2, rad = Rb * Math.sqrt(r()) * 0.82, tw = r.range(-12, 12);
      const off = (x) => { const a = ang + tw * x; let k = 1; for (const tx of tiesX) k = Math.min(k, 0.7 + 0.3 * Math.min(1, Math.abs(x - tx) / 0.03)); return V(0, Math.sin(a) * rad * k, Math.cos(a) * rad * k); };
      const sag = (x) => { let s = 0; for (let j = 0; j + 1 < tiesX.length; j++) { const a = tiesX[j], b = tiesX[j + 1]; if ((x - a) * (x - b) < 0) s = -0.003 * Math.sin(Math.PI * (x - a) / (b - a)); } return s; };
      const down = p.y > yb ? 1 : -1, F = p.face, E = V(p.x, p.y, F + DC.CORD_START), j = r.range(-0.002, 0.002);
      const pts = [E, V(p.x, p.y, F + DC.CORD_START + 0.01)];
      const xj = p.x + side * r.range(0.014, 0.03), o = off(xj), drop = Math.abs(p.y - yb), zc = Math.max(zb, F + DC.CORD_START + 0.02);
      // one smooth bend from the boot down (or up) to the bundle, a little slack that differs cord to cord
      pts.push(V(p.x + j, p.y - down * Math.min(0.012, drop * 0.3), zc + 0.008 + r.range(0, 0.008)));
      if (drop > 0.06) pts.push(V(p.x + j * 2 + side * 0.004, (p.y + yb) / 2, zc + r.range(0.002, 0.012)));
      pts.push(V((p.x + xj) / 2, yb + o.y + down * (Rb + 0.004), zb + o.z * 0.8 + 0.004));
      pts.push(V(xj, yb + o.y + sag(xj), zb + o.z));
      const loop = loops && r() < loops && !(noLoop && p.x > noLoop[0] && p.x < noLoop[1]);
      const xl = loop ? xj + side * r.range(0.04, 0.1) : null;
      for (let x = xj + side * 0.035; side < 0 ? x > xEnd : x < xEnd; x += side * 0.035) {
        if (loop && Math.abs(x - xl) < 0.02) { const d = r.range(0.04, 0.11); pts.push(V(x - side * 0.01, yb - d * 0.6, zb + 0.012), V(x + side * 0.012, yb - d, zb + 0.016), V(x + side * 0.03, yb - d * 0.5, zb + 0.01)); continue; }
        const oo = off(x); pts.push(V(x, yb + oo.y + sag(x), zb + oo.z));
      }
      // into the side channel and up
      const va = r() * Math.PI * 2, vr = 0.014 * Math.sqrt(r()), vo = V(Math.cos(va) * vr, 0, Math.sin(va) * vr);
      pts.push(V(side * 0.24, yb + 0.004, zb * 0.55 + vo.z * 0.5), V(xs + vo.x, yb + 0.045, 0.004 + vo.z));
      for (let y = yb + 0.1; y < top; y += 0.06) { // cinched at the straps (every ~0.25 m), bulging between
        const k = 0.45 + 0.75 * Math.abs(Math.sin(Math.PI * (y - 0.012) / 0.25)), w = 0.004 * Math.sin(y * 5 + ang * 3);
        pts.push(V(xs + vo.x * k + w, y, 0.004 + vo.z * k + 0.003 * Math.cos(y * 4 + ang)));
      }
      pts.push(V(xs + vo.x * 0.6, top, -0.05 + vo.z));
      cords.push(resample(pts, step));
    });
  }
  return { cords, ties };
}

/**
 * Equipment and dressed cords for one rack. spec: [{u, kind:'switch'|'patch'|'lacing'|'manager'|'server'|'blank'|'gap', n?, occ?, route?}]
 * kinds with ports route cords to the 'lacing' or 'manager' unit named by route (a unit number).
 * plugs (PlugSet) and leds (LedBank) receive world-space items through `matrix` (the rack's world matrix).
 * Returns { group (static, rack local), ports: {u: [...]}, bars: {u: {y,z,r}} }.
 */
export function networkRack({ spec, seed = 1, detail = 'low', plugs, leds, matrix = new THREE.Matrix4(), excludeCord = () => false, extraCords = [], cordOpts = {} }) {
  const m = dcMaterials(), r = rng(seed), parts = [], group = new THREE.Group(); group.name = 'rack-fill'; DETAIL = detail;
  const ports = {}, bars = {}, routed = {};
  const qWorld = new THREE.Quaternion().setFromRotationMatrix(matrix);
  for (const it of spec) {
    const y0 = uY(it.u), local = [];
    const ledAt = (p, c, pat, key) => { if (it.leds?.skip?.(key)) return; leds?.add(p.clone().add(V(0, y0, DC.RAIL_Z)).applyMatrix4(matrix), c, pat, qWorld); };
    const occ = it.occ || ((row, c) => { const k = r(); return k < (it.fill ?? 0.7) ? 'cord' : k < 0.85 ? 'module' : k < 0.93 ? 'empty' : 'cover'; });
    let pl = null;
    if (it.kind === 'switch') pl = sfpSwitch(local, m, r, occ, ledAt, it.uplinks !== false);
    else if (it.kind === 'patch') pl = patchPanel(local, m, r, occ);
    else if (it.kind === 'lacing') bars[it.u] = lacingBar(local, m);
    else if (it.kind === 'manager') bars[it.u] = fingerManager(local, m, it.n || 1);
    else if (it.kind === 'server') serverFace(local, m, it.n || 2, r, ledAt);
    else if (it.kind === 'blank') blanking(local, m, it.n || 1, r);
    for (const [g, mat] of local) parts.push([g.translate(0, y0, DC.RAIL_Z), mat]);
    if (bars[it.u]) { bars[it.u].y += y0; bars[it.u].z += DC.RAIL_Z; }
    if (pl) { for (const p of pl) { p.y += y0; p.face += DC.RAIL_Z; if (p.led) p.led.add(V(0, y0, DC.RAIL_Z)); } ports[it.u] = pl; routed[it.u] = it.route; }
  }
  // plugs and cords
  const cordGeos = [], tieGeos = [[], [], []];
  const byBar = {};
  for (const [u, pl] of Object.entries(ports)) for (const p of pl) {
    if (p.state !== 'cord') continue;
    const mx = new THREE.Matrix4().makeTranslation(p.x, p.y, p.face);
    if (!excludeCord(Number(u), p)) plugs?.add(new THREE.Matrix4().multiplyMatrices(matrix, mx));
    if (excludeCord(Number(u), p) === 'all') continue;
    const b = routed[u]; if (!b || !bars[b]) continue;
    (byBar[b] ||= []).push({ ...p, u: Number(u) });
  }
  for (const [b, list] of Object.entries(byBar)) {
    const res = dressCords(list.concat(extraCords.filter((e) => e.bar === Number(b))), bars[b], { seed: seed * 31 + Number(b), step: detail === 'high' ? 0.018 : 0.05, ...cordOpts, ...(cordOpts[b] || {}) });
    res.cords.forEach((pts) => cordGeos.push(tubeGeometry(pts, DC.CORD_R, detail === 'high' ? 5 : 3, { up: V(0, 1, 0) })));
    for (const t of res.ties) tieGeos[t.colour].push(t.g);
  }
  // vertical channel ties, from the lowest bar up
  const lowBar = Math.min(...Object.keys(byBar).map((b) => bars[b].y));
  if (isFinite(lowBar)) for (const side of [-1, 1]) for (let y = lowBar + 0.25 - ((lowBar + 0.25) % 0.25) + 0.012; y < DC.H - 0.05; y += 0.25) tieGeos[r() < 0.8 ? 0 : 1].push(hookLoopTie(V(side * DC.chanX, y, 0.004), V(0, 1, 0), 0.0095, { seed: Math.floor(r() * 1e4) }));
  const add = (geos, mat, cast = true) => { const g = mergeAll(geos); if (g) { const me = mesh(g, mat, { cast }); group.add(me); } };
  const byMat = new Map(); for (const [g, mat] of parts) { if (!byMat.has(mat)) byMat.set(mat, []); byMat.get(mat).push(g); }
  for (const [mat, geos] of byMat) add(geos, mat);
  add(cordGeos, m.fibre);
  add(tieGeos[0], m.velcro); add(tieGeos[1], m.velcroBlue); add(tieGeos[2], m.velcroRed);
  return { group, ports, bars, cordGeos };
}

/** A random but plausible network-rack spec (top to bottom), used for neighbouring racks. */
export function randomSpec(seed, { density = 0.7 } = {}) {
  const r = rng(seed), spec = [];
  let u = 41;
  spec.push({ u: 41, kind: 'blank', n: 2 });
  u = 40;
  while (u > 4) {
    const k = r();
    if (k < 0.45 && u > 6) { // switch + lacing bar below, sometimes a second switch above using the same bar
      spec.push({ u, kind: 'switch', route: u - 1, fill: density * r.range(0.6, 1.1) }); spec.push({ u: u - 1, kind: 'lacing' });
      if (r() < 0.4) { spec.push({ u: u - 2, kind: 'switch', route: u - 1, fill: density * r.range(0.4, 0.9) }); u -= 3; } else u -= 2;
    } else if (k < 0.65 && u > 5) { spec.push({ u, kind: 'patch', route: u - 1, fill: density * r.range(0.4, 1) }); spec.push({ u: u - 1, kind: 'manager' }); u -= 2; }
    else if (k < 0.8 && u > 6) { spec.push({ u: u - 1, kind: 'server', n: 2 }); u -= 2; }
    else if (k < 0.97) { const n = r() < 0.5 ? 1 : 2; spec.push({ u: u - n + 1, kind: 'blank', n }); u -= n; }
    else u -= 1; // a missing blank
  }
  for (let i = 1; i <= u; i++) spec.push({ u: i, kind: 'blank', n: 1 });
  return spec;
}

// ------------------------------------------------------------------ building and loose kit
/** Yellow fibre raceway (U channel 300 x 100 mm) along x from x0 to x1 at height y (bottom), centred at z. */
export function fibreRunner(x0, x1, y, z, { w = 0.3, h = 0.1 } = {}) {
  const m = dcMaterials(), g = new THREE.Group(), L = x1 - x0, cx = (x0 + x1) / 2;
  g.add(place(mesh(rbox(L, 0.004, w, 0.0015, 1), m.trayYellow), cx, y + 0.002, z));
  for (const s of [-1, 1]) { g.add(place(mesh(rbox(L, h, 0.004, 0.0015, 1), m.trayYellow), cx, y + h / 2, z + s * w / 2)); g.add(place(mesh(rbox(L, 0.006, 0.02, 0.002, 1), m.trayYellow), cx, y + h, z + s * (w / 2 - 0.008))); }
  for (let x = x0 + 0.6; x < x1; x += 1.2) { g.add(place(mesh(rbox(0.012, 0.006, w + 0.04, 0.002, 1), m.galv), x, y - 0.006, z)); for (const s of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.005, 0.005, 3.9 - y, 8), m.galv), x, y + (3.9 - y) / 2, z + s * (w / 2 + 0.015))); }
  return g;
}
/** Wire basket cable tray (galvanised), width w, along x at height y. */
export function wireTray(x0, x1, y, z, { w = 0.4, h = 0.06 } = {}) {
  const m = dcMaterials(), geos = [], L = x1 - x0, cx = (x0 + x1) / 2;
  const rod = (len, r) => new THREE.CylinderGeometry(r, r, len, 5);
  for (const zz of [-w / 2, -w / 4, 0, w / 4, w / 2]) geos.push(rod(L, 0.0022).rotateZ(Math.PI / 2).translate(cx, y, z + zz));
  for (const s of [-1, 1]) for (const yy of [h * 0.5, h]) geos.push(rod(L, 0.0022).rotateZ(Math.PI / 2).translate(cx, y + yy, z + s * w / 2));
  for (let x = x0; x < x1; x += 0.1) { geos.push(rod(w, 0.002).rotateX(Math.PI / 2).translate(x, y, z)); for (const s of [-1, 1]) geos.push(rod(h, 0.002).translate(x, y + h / 2, z + s * w / 2)); }
  const g = new THREE.Group(); g.add(mesh(mergeAll(geos), m.galv));
  for (let x = x0 + 0.5; x < x1; x += 1.5) { g.add(place(mesh(rbox(0.04, 0.02, w + 0.08, 0.003, 1), m.galv), x, y - 0.012, z)); for (const s of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.005, 0.005, 3.9 - y, 8), m.galv), x, y + (3.9 - y) / 2, z + s * (w / 2 + 0.03))); }
  return g;
}
/** Linear LED ceiling fixture, 1.2 m, diffuser is an emissive mesh flagged as a fixture. */
export function ceilingLight() {
  const m = dcMaterials(), g = new THREE.Group();
  g.add(place(mesh(rbox(1.2, 0.05, 0.09, 0.006, 1), m.fixture), 0, 0.025, 0));
  const d = mesh(rbox(1.17, 0.008, 0.07, 0.003, 1), m.diffuser, { cast: false }); d.position.y = -0.002; d.userData.fixture = true; d.name = 'fixture-diffuser'; g.add(d);
  for (const sx of [-0.45, 0.45]) g.add(place(mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.6, 5), m.galv), sx, 0.33, 0));
  return g;
}
/** Two-step folding steel stool with rubber treads, origin on the floor. */
export function stepStool({ seed = 1 } = {}) {
  const m = dcMaterials(), g = new THREE.Group(), paint = colorMaterial(0x7f8a90, { roughness: 0.5, metalness: 0.4, wear: 0.6, seed });
  for (const sx of [-1, 1]) {
    g.add(place(mesh(rbox(0.022, 0.52, 0.012, 0.004, 1), paint), sx * 0.2, 0.25, 0.14, -0.28, 0, 0));
    g.add(place(mesh(rbox(0.022, 0.52, 0.012, 0.004, 1), paint), sx * 0.2, 0.25, -0.12, 0.2, 0, 0));
  }
  for (const [y, z, d] of [[0.25, 0.07, 0.17], [0.49, -0.01, 0.2]]) { g.add(place(mesh(rbox(0.42, 0.02, d, 0.004, 1), paint), 0, y, z)); g.add(place(mesh(rbox(0.38, 0.006, d - 0.03, 0.003, 1), m.tread), 0, y + 0.012, z)); }
  for (const sx of [-1, 1]) for (const z of [0.2, -0.17]) g.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.02, 10), m.rubber), sx * 0.2, 0.01, z));
  return g;
}
/** Crash cart: two-shelf trolley with a folded monitor, a keyboard and a coiled cable. */
export function crashCart({ seed = 2 } = {}) {
  const m = dcMaterials(), g = new THREE.Group(), paint = colorMaterial(0x3b3f43, { roughness: 0.5, metalness: 0.4, wear: 0.5, seed });
  const w = 0.6, d = 0.45;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.86, 10), paint), sx * (w / 2 - 0.02), 0.5, sz * (d / 2 - 0.02)));
    g.add(place(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 14).rotateZ(Math.PI / 2), m.rubber), sx * (w / 2 - 0.02), 0.04, sz * (d / 2 - 0.02)));
  }
  for (const y of [0.25, 0.92]) g.add(place(mesh(rbox(w, 0.025, d, 0.006, 1), paint), 0, y, 0));
  g.add(place(mesh(rbox(0.44, 0.018, 0.15, 0.004, 1), m.keyboard), -0.02, 0.942, 0.11, 0, 0.04, 0));
  const keys = []; for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) keys.push(rbox(0.024, 0.006, 0.024, 0.002, 1).translate(-0.2 + i * 0.028, 0.954, 0.06 + j * 0.03));
  const kk = mesh(mergeAll(keys), m.keycap); kk.rotation.y = 0.04; g.add(kk);
  g.add(place(mesh(rbox(0.42, 0.02, 0.28, 0.006, 1), m.keyboard), 0.0, 0.944, -0.1));
  g.add(place(mesh(rbox(0.39, 0.003, 0.25, 0.002, 1), m.screen), 0.0, 0.955, -0.1));
  g.add(place(mesh(rbox(0.18, 0.06, 0.12, 0.01, 1), m.keyboard), 0.15, 0.295, -0.08)); // power brick
  return g;
}
