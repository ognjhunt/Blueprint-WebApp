// Place: a hospital service corridor (back of house). Sheet vinyl floor with heat-welded seams and a
// coved skirting, painted walls with vinyl bumper rails and stainless corner guards, swing doors with
// kick plates and narrow vision panels, a lay-in ceiling grid with LED panels (real emissive meshes,
// userData.fixture), a supply room with wire shelving through its doorway, a short side passage,
// marked cart bays, a sanitiser dispenser, a pin board, a folded wet-floor sign, a linen hamper and a
// second parked cart. Scuffs at cart height and caster marks on the floor are decals 0.6 mm off.
//
// Corridor: x in [-1.2, 1.2] (wall faces), floor y = 0, ceiling 2.7, runs from z = 4.6 to z = -12.
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wireShelf, stackBin, closedCarton, PLASTIC } from '../props/index.js';
import {
  hospitalMaterials, supplyCart, bumperRail, handSanitiser, pinBoard, wetFloorSignFolded, linenHamper,
  fireExtinguisher, swingDoor, supplyBox, sterilePack,
} from '../props/hospital.js';
import { keyLight, envFromHDR } from './common.js';

export const CORRIDOR = {
  halfW: 1.2, ceil: 2.7, zNear: 4.6, zFar: -12, wallT: 0.14,
  side: { z0: -2.3, z1: -1.0, xEnd: -5.0 },            // side passage off the left wall
  supply: { z0: -4.7, z1: -3.5, room: { x: [-4.4, -1.34], z: [-7.3, -2.6] } }, // supply room doorway (left wall)
  bayQ: { x: -0.8, z: -0.39, w: 0.8, d: 1.42 },        // marked cart bay (left, near)
  stageP: { x: -0.8, z: -2.89, w: 0.8, d: 1.42 },      // staging spot outside the supply room (2.5 m behind the bay)
  bayFar: { x: 0.79, z: -8.25, w: 0.8, d: 1.42 },      // bay with the second parked cart (right, far)
};

// ------------------------------------------------------------------ procedural textures (seeded canvas)
function canvasTex(w, h, draw, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; return t;
}
/** Sheet vinyl: warm light grey with fine chips (tile repeats every 1 m). */
function vinylMaps(seed = 3) {
  const r = rng(seed);
  const map = canvasTex(512, 512, (g, W) => {
    g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 9000; i++) {
      const x = r() * W, y = r() * W, s = 0.6 + r() * 2.2, k = r();
      g.fillStyle = k < 0.35 ? `rgba(150,146,138,${0.5 + r() * 0.4})` : k < 0.6 ? `rgba(228,225,216,${0.5 + r() * 0.4})` : k < 0.75 ? `rgba(120,128,134,${0.4 + r() * 0.4})` : k < 0.85 ? `rgba(176,160,132,${0.4})` : `rgba(196,190,178,0.6)`;
      g.fillRect(x, y, s, s * (0.5 + r()));
    }
    for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * W, rad = 20 + r() * 80, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${r() < 0.5 ? '120,116,108' : '235,232,224'},0.06)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
  });
  const rough = canvasTex(512, 512, (g, W) => {
    g.fillStyle = 'rgb(105,105,105)'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * W, a = r() * Math.PI, l = 8 + r() * 60; g.strokeStyle = `rgba(${r() < 0.6 ? '170,170,170' : '60,60,60'},${0.2 + r() * 0.3})`; g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  }, { srgb: false });
  return { map, rough };
}
/** Painted wall: faint roller mottling. */
function paintMap(seed = 5) {
  const r = rng(seed);
  return canvasTex(256, 256, (g, W) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 300; i++) { const x = r() * W, y = r() * W, rad = 6 + r() * 30, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${r() < 0.5 ? '200,198,192' : '255,255,255'},0.12)`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
  });
}
/** Mineral-fibre ceiling tile: off-white with fissures. */
function tileMap(seed = 8) {
  const r = rng(seed);
  return canvasTex(128, 128, (g, W) => {
    g.fillStyle = '#ecebe6'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 500; i++) { const x = r() * W, y = r() * W, l = 1 + r() * 5, a = r() * Math.PI; g.strokeStyle = `rgba(150,148,140,${0.25 + r() * 0.35})`; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
}
/** Alpha scuff texture: rubber marks and dirt, dark on transparent. kind 'wall' | 'floor'. */
function scuffTex(seed, w, h, kind) {
  const r = rng(seed);
  return canvasTex(w, h, (g, W, Hh) => {
    g.clearRect(0, 0, W, Hh); g.lineCap = 'round';
    const n = kind === 'floor' ? 70 : 45;
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * Hh, l = (kind === 'floor' ? 8 : 10) + r() * (kind === 'floor' ? 70 : 90), a = kind === 'wall' ? r.range(-0.25, 0.25) : r() * Math.PI;
      g.strokeStyle = `rgba(${r() < 0.7 ? '30,30,32' : '90,84,74'},${0.18 + r() * 0.45})`; g.lineWidth = 0.6 + r() * (kind === 'floor' ? 3 : 2.2);
      g.beginPath(); g.moveTo(x, y); const cx = x + Math.cos(a) * l * 0.5 + r.range(-6, 6), cy = y + Math.sin(a) * l * 0.5 + r.range(-6, 6); g.quadraticCurveTo(cx, cy, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    for (let i = 0; i < (kind === 'floor' ? 14 : 10); i++) { const x = r() * W, y = r() * Hh, rad = 10 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(70,64,56,0.16)'); gr.addColorStop(1, 'rgba(70,64,56,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  }, { repeat: [1, 1] });
}
/** Floor grime for the whole corridor: two worn traffic lanes, caster tracks, black marks, darker edges. */
function floorGrime(seed, lenZ, widthX) {
  const r = rng(seed), W = 256, Hh = Math.round(256 * lenZ / widthX);
  return canvasTex(W, Hh, (g) => {
    g.clearRect(0, 0, W, Hh); const px = W / widthX;
    // darker band along both edges (dirt the mop misses)
    for (const e of [0, W]) { const gr = g.createLinearGradient(e, 0, e === 0 ? 18 : W - 18, 0); gr.addColorStop(0, 'rgba(92,84,70,0.32)'); gr.addColorStop(1, 'rgba(92,84,70,0)'); g.fillStyle = gr; g.fillRect(e === 0 ? 0 : W - 18, 0, 18, Hh); }
    // caster tracks: faint long parallel lines in two lanes
    for (const lane of [0.75, 1.65]) for (let k = 0; k < 6; k++) {
      const x0 = (lane + r.range(-0.3, 0.3)) * px; g.strokeStyle = `rgba(40,38,36,${0.05 + r() * 0.06})`; g.lineWidth = 1 + r() * 1.5;
      g.beginPath(); g.moveTo(x0, 0); for (let y = 0; y < Hh; y += 40) g.lineTo(x0 + Math.sin(y * 0.01 + k) * 3 + r.range(-1, 1), y); g.stroke();
    }
    g.lineCap = 'round';
    for (let i = 0; i < 220; i++) { // black rubber marks (turning casters, heels): short streaks and small hooks
      const x = r() * W, y = r() * Hh, l = 2 + r() * 9, a = r() * Math.PI * 2;
      g.strokeStyle = `rgba(25,25,27,${0.12 + r() * 0.3})`; g.lineWidth = 0.5 + r() * 1.4;
      g.beginPath(); if (r() < 0.5) g.arc(x, y, l, a, a + r.range(0.2, 0.7)); else { g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l * 1.5, y + Math.sin(a) * l * 1.5); } g.stroke();
    }
    for (let i = 0; i < 30; i++) { const x = r() * W, y = r() * Hh, rad = 8 + r() * 30, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(120,108,88,0.12)'); gr.addColorStop(1, 'rgba(120,108,88,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  });
}

// ------------------------------------------------------------------ builders
const decalMat = (map, opacity = 1) => new THREE.MeshStandardMaterial({ map, transparent: true, opacity, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

/** Coved vinyl skirting with an aluminium cap: profile extruded along local x (length len), wall at z = 0, room +z. */
function coveSkirting(len, mat, capMat) {
  const g = new THREE.Group(), R = 0.025, Hc = 0.1, t = 0.003;
  const sh = new THREE.Shape(); // (z, y) profile
  sh.moveTo(0, 0); sh.lineTo(R + 0.002, 0); sh.quadraticCurveTo(t, 0.0, t, R + 0.002); sh.lineTo(t, Hc); sh.lineTo(0, Hc); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 6 });
  geo.rotateY(-H); geo.translate(len / 2, 0.0004, 0); // profile outward to +z, length along x
  g.add(mesh(geo, mat, { cast: false }));
  const cap = mesh(new THREE.BoxGeometry(len, 0.006, 0.0055), capMat, { cast: false }); cap.position.set(0, Hc + 0.002, 0.0025); g.add(cap);
  return g;
}
const H = Math.PI / 2;

export async function create(ctx, o = {}) {
  const C = CORRIDOR, hm = hospitalMaterials(), g = new THREE.Group(), fixtures = new THREE.Group(); fixtures.name = 'fixtures';
  const r = rng(o.seed ?? 17);
  const { map: vmap, rough: vrough } = vinylMaps(3);
  vmap.repeat.set(1, 1); vrough.repeat.set(1, 1);
  const vinyl = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: vmap, roughnessMap: vrough, roughness: 1, clearcoat: 0.25, clearcoatRoughness: 0.35, name: 'sheetVinyl' });
  const paint = new THREE.MeshStandardMaterial({ color: 0xdcd8ce, map: paintMap(5), roughness: 0.82, name: 'wallPaint' });
  const paintSide = new THREE.MeshStandardMaterial({ color: 0xd2d6d2, map: paintMap(6), roughness: 0.84, name: 'wallPaintSide' });
  const capMat = hm.frameAlu;
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tileMap(8), roughness: 0.95, name: 'ceilingTile' });
  const gridMat = colorMaterial(0xf0efea, { roughness: 0.5, metalness: 0.1 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, emissive: 0xfff8ee, emissiveIntensity: 3.2, roughness: 0.6, name: 'ledPanel' });
  const W = C.halfW, T = C.wallT, L = C.zNear - C.zFar, zc = (C.zNear + C.zFar) / 2;

  // ---- floors (UVs in metres so the 1 m vinyl tile repeats)
  const floorPlane = (x0, x1, z0, z1, mat = vinyl) => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0); geo.rotateX(-H);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) + x0, uv.getY(i) * (z1 - z0) + z0);
    const m = mesh(geo, mat, { cast: false }); m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); m.name = 'floor'; return m;
  };
  g.add(floorPlane(-W, W, C.zFar, C.zNear));
  g.add(floorPlane(C.side.xEnd, -W, C.side.z0, C.side.z1));
  g.add(floorPlane(C.supply.room.x[0], -W, C.supply.room.z[0], C.supply.room.z[1]));
  // heat-welded seams (sheet widths 2 m): one along the corridor, short ones across at the doorways
  const weld = colorMaterial(0xb9b3a6, { roughness: 0.5 });
  g.add(place(mesh(new THREE.BoxGeometry(0.004, 0.0005, L), weld, { cast: false }), 0.8, 0.0006, zc));
  g.add(place(mesh(new THREE.BoxGeometry(0.004, 0.0005, C.supply.z1 - C.supply.z0), weld, { cast: false }), -W - 0.07, 0.0006, (C.supply.z0 + C.supply.z1) / 2));
  g.add(place(mesh(new THREE.BoxGeometry(0.004, 0.0005, C.side.z1 - C.side.z0), weld, { cast: false }), -W - 0.07, 0.0006, (C.side.z0 + C.side.z1) / 2));
  // grime decal over the corridor floor
  const grime = mesh(new THREE.PlaneGeometry(2 * W, L).rotateX(-H), decalMat(floorGrime(29, L, 2 * W), 1), { cast: false });
  grime.position.set(0, 0.0007, zc); grime.name = 'floorGrime'; g.add(grime);

  // ---- walls: boxes outward of the faces; openings leave gaps with headers above 2.15
  const wallBox = (x0, x1, z0, z1, y0 = 0, y1 = C.ceil + 0.05, mat = paint) => { const m = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(m); return m; };
  const leftOpen = [[C.side.z0, C.side.z1], [C.supply.z0, C.supply.z1], [-9.55, -8.6]]; // side passage, supply room, far door
  const rightOpen = [[0.94, 1.86], [-4.95, -4.03], [-10.06, -9.14]];            // three doors on the right
  const runs = (opens) => { const s = [...opens].sort((a, b) => b[1] - a[1]); const out = []; let z = C.zNear; for (const [a, b] of s) { out.push([b, z]); z = a; } out.push([C.zFar, z]); return out; };
  const segL = runs(leftOpen), segR = runs(rightOpen);
  for (const [z0, z1] of segL) wallBox(-W - T, -W, z0, z1);
  for (const [z0, z1] of segR) wallBox(W, W + T, z0, z1);
  for (const [z0, z1] of leftOpen) wallBox(-W - T, -W, z0, z1, 2.15, C.ceil + 0.05);
  for (const [z0, z1] of rightOpen) wallBox(W, W + T, z0, z1, 2.15, C.ceil + 0.05);
  wallBox(-W - T, W + T, C.zFar - T, C.zFar); wallBox(-W - T, W + T, C.zNear, C.zNear + T);
  // skirting and bumper rails along each wall run
  const along = (len, zMid, side, obj, y = 0) => { obj.rotation.y = side < 0 ? H : -H; obj.position.set(side * W, y, zMid); g.add(obj); };
  const railCol = 0xb5ab98;
  for (const [segs, side] of [[segL, -1], [segR, 1]]) for (const [z0, z1] of segs) {
    const len = z1 - z0; if (len < 0.1) continue;
    along(len, (z0 + z1) / 2, side, coveSkirting(len, vinyl, capMat));
    if (len > 0.35) along(len, (z0 + z1) / 2, side, bumperRail({ len: len - 0.06, color: railCol, seed: 1 + (Math.round(-z0 * 10) % 3) }), 0.86);
  }
  { const sk = coveSkirting(2 * W, vinyl, capMat); sk.position.set(0, 0, C.zFar); g.add(sk); const sk2 = coveSkirting(2 * W, vinyl, capMat); sk2.rotation.y = Math.PI; sk2.position.set(0, 0, C.zNear); g.add(sk2); }
  // wall scuffs at cart height (decals 0.6 mm off the face)
  const scuffMats = [0, 1, 2, 3].map((i) => decalMat(scuffTex(61 + i, 512, 96, 'wall')));
  const wallScuff = (side, z, y, w, h, seed) => { const m = mesh(new THREE.PlaneGeometry(w, h), scuffMats[seed % 4], { cast: false }); m.rotation.y = side < 0 ? H : -H; m.position.set(side * (W - 0.0006), y, z); g.add(m); };
  for (const [segs, side] of [[segL, -1], [segR, 1]]) for (const [z0, z1] of segs) {
    for (let z = z0 + 0.3; z < z1 - 0.3; z += r.range(0.9, 1.8)) { wallScuff(side, z, r.range(0.22, 0.4), r.range(0.5, 1.1), 0.22, Math.floor(r() * 1e4)); if (r() < 0.6) wallScuff(side, z + 0.3, r.range(1.0, 1.1), r.range(0.4, 0.8), 0.12, Math.floor(r() * 1e4)); }
  }
  // scuffs on the far end wall and on the bumper rail faces are part of the rail wear map

  // corner guards at the side passage's two outside corners and the supply doorway jambs
  const guard = (x, z, dirX, dirZ) => { // legs along +dirX (on the passage wall) and +dirZ (on the corridor wall)
    const leg = 0.05, t = 0.0016, h = 1.22, grp = new THREE.Group();
    grp.add(place(mesh(new THREE.BoxGeometry(t, h, leg), hm.stainless), 0, h / 2, dirZ * leg / 2));
    grp.add(place(mesh(new THREE.BoxGeometry(leg, h, t), hm.stainless), dirX * leg / 2, h / 2, 0));
    grp.position.set(x + 0.0009, 0.1, z); g.add(grp);
  };
  guard(-W, C.side.z1, -1, 1); guard(-W, C.side.z0, -1, -1);
  guard(-W, C.supply.z1, -1, 1); guard(-W, C.supply.z0, -1, -1);

  // ---- side passage off the left wall
  const S = C.side;
  wallBox(S.xEnd, -W - T, S.z1, S.z1 + T, 0, C.ceil + 0.05, paintSide);
  wallBox(S.xEnd, -W - T, S.z0 - T, S.z0, 0, C.ceil + 0.05, paintSide);
  wallBox(S.xEnd - T, S.xEnd, S.z0 - T, S.z1 + T, 0, C.ceil + 0.05, paintSide);
  { const c = mesh(new THREE.PlaneGeometry(-W - S.xEnd, S.z1 - S.z0).rotateX(H), tileMat, { cast: false }); c.position.set((S.xEnd - W) / 2, C.ceil, (S.z0 + S.z1) / 2); g.add(c); }
  for (const z of [S.z0, S.z1]) { const sk = coveSkirting(-(S.xEnd + W), vinyl, capMat); sk.position.set((S.xEnd - W) / 2, 0, z); if (z === S.z1) sk.rotation.y = Math.PI; g.add(sk); }
  const sideRail = bumperRail({ len: 2.6, color: railCol, seed: 2 }); sideRail.position.set(-W - 1.6, 0.86, S.z1); sideRail.rotation.y = Math.PI; g.add(sideRail);
  const sideRail2 = bumperRail({ len: 0.9, color: railCol, seed: 3 }); sideRail2.position.set(-W - 0.62, 0.86, S.z0); g.add(sideRail2);
  { const d = swingDoor({ w: 0.9, open: 0, hinge: 1, seed: 31, wallT: T }); d.position.set(-2.05, 0, S.z0 + 0.035); g.add(d); }
  { const pb = pinBoard({ w: 0.6, h: 0.45, seed: 12 }); pb.position.set(-4.1, 1.5, S.z0); g.add(pb); }
  for (const [x, y, w, h, i] of [[-1.9, 0.3, 0.9, 0.22, 1], [-3.6, 0.32, 0.8, 0.22, 2], [-4.3, 1.02, 0.6, 0.12, 3]]) { const m = mesh(new THREE.PlaneGeometry(w, h), scuffMats[i], { cast: false }); m.position.set(x, y, S.z0 + 0.0006); g.add(m); }
  { const led = mesh(new THREE.BoxGeometry(0.58, 0.012, 0.58), ledMat, { cast: false }); led.position.set(-3.2, C.ceil - 0.007, (S.z0 + S.z1) / 2); led.userData.fixture = true; led.name = 'fixture:side'; fixtures.add(led); }
  // a parked equipment trolley silhouette deep in the passage: a closed carton on a low dolly
  { const dolly = new THREE.Group(); dolly.add(place(mesh(rbox(0.6, 0.03, 0.42, 0.005, 1), colorMaterial(0x4a5054, { roughness: 0.6 })), 0, 0.09, 0)); const cc = closedCarton({ w: 0.56, d: 0.4, h: 0.38, taped: true, tone: 1, seed: 12 }); cc.position.y = 0.105; dolly.add(cc); dolly.position.set(-4.4, 0, S.z0 + 0.35); g.add(dolly); }

  // ---- supply room through the left doorway
  const R = C.supply.room;
  wallBox(R.x[0] - T, -W - T, R.z[1], R.z[1] + T, 0, C.ceil + 0.05, paintSide);
  wallBox(R.x[0] - T, -W - T, R.z[0] - T, R.z[0], 0, C.ceil + 0.05, paintSide);
  wallBox(R.x[0] - T, R.x[0], R.z[0], R.z[1], 0, C.ceil + 0.05, paintSide);
  { const c = mesh(new THREE.PlaneGeometry(R.x[1] - R.x[0] + T, R.z[1] - R.z[0]).rotateX(H), tileMat, { cast: false }); c.position.set((R.x[0] + R.x[1] + T) / 2, C.ceil, (R.z[0] + R.z[1]) / 2); g.add(c); }
  for (const [x, z] of [[-2.2, -5.4], [-3.4, -4.0]]) { const led = mesh(new THREE.BoxGeometry(0.58, 0.012, 0.58), ledMat, { cast: false }); led.position.set(x, C.ceil - 0.007, z); led.userData.fixture = true; led.name = 'fixture:supply'; fixtures.add(led); }
  // wire shelving along the far wall and the back wall, stocked with bins and boxes
  const stock = (shelf, seed) => {
    const sr = rng(seed);
    shelf.levels.forEach((y, li) => {
      if (li === 0) { for (let i = 0; i < 2; i++) { const cc = closedCarton({ w: 0.42, d: 0.36, h: 0.3, taped: true, label: sr() < 0.5, tone: Math.floor(sr() * 3), seed: Math.floor(sr() * 99) }); cc.position.set(-shelf.w / 2 + 0.25 + i * 0.5, y + 0.004, 0.02); cc.rotation.y = sr.range(-0.05, 0.05); shelf.group.add(cc); } return; }
      let x = -shelf.w / 2 + 0.02;
      while (x < shelf.w / 2 - 0.12) {
        if (sr() < 0.55) { const bw = sr.pick([0.105, 0.15, 0.15]), b = stackBin({ w: bw, d: 0.3, h: bw > 0.11 ? 0.14 : 0.11, color: sr.pick([PLASTIC.blue, PLASTIC.blue, PLASTIC.white, 0x2f6f8f, PLASTIC.green]), seed: Math.floor(sr() * 50) }); b.position.set(x + bw / 2, y + 0.004, 0.06); shelf.group.add(b); x += bw + 0.006; }
        else if (sr() < 0.6) { const bw = sr.range(0.2, 0.26), b = supplyBox({ w: bw, h: sr.range(0.07, 0.1), d: 0.13, seed: Math.floor(sr() * 999) }); b.position.set(x + bw / 2, y + 0.004, 0.08); shelf.group.add(b); x += bw + 0.01; }
        else { const p = sterilePack({ w: 0.2, d: 0.3, seed: Math.floor(sr() * 999) }); p.position.set(x + 0.11, y + 0.004, 0.03); shelf.group.add(p); x += 0.24; }
      }
    });
  };
  for (const [x, z, ry, seed] of [[-1.95, R.z[0] + 0.25, 0, 51], [-3.2, R.z[0] + 0.25, 0, 52], [R.x[0] + 0.25, -5.4, H, 53], [R.x[0] + 0.25, -4.15, H, 54]]) {
    const sh = wireShelf({ w: 1.22, d: 0.46, h: 1.88, levels: [0.15, 0.55, 0.95, 1.35, 1.75], finish: 'chrome' }); place(sh.group, x, 0, z, 0, ry, 0); stock(sh, seed); g.add(sh.group);
  }
  // door leaf held open into the room (hinged at the near jamb)
  { const d = swingDoor({ w: C.supply.z1 - C.supply.z0 - 0.1, open: H * 0.98, hinge: -1, seed: 3, wallT: T }); d.rotation.y = H; d.position.set(-W - T / 2 + 0.06, 0, (C.supply.z0 + C.supply.z1) / 2); g.add(d); }

  // ---- doors on the right wall and the far door on the left; double doors at the far end
  for (const [z0, z1] of rightOpen) { const d = swingDoor({ w: z1 - z0 - 0.1, open: 0, hinge: 1, seed: Math.round(-z0 * 7), wallT: T }); d.rotation.y = -H; d.position.set(W + T / 2 - 0.06, 0, (z0 + z1) / 2); g.add(d); }
  { const d = swingDoor({ w: 0.85, open: 0, hinge: -1, seed: 77, wallT: T }); d.rotation.y = H; d.position.set(-W - T / 2 + 0.06, 0, (leftOpen[2][0] + leftOpen[2][1]) / 2); g.add(d); }
  for (const s of [-1, 1]) { const d = swingDoor({ w: 0.78, open: 0, hinge: s, seed: 90 + s, wallT: T, plate: false }); d.position.set(s * 0.43, 0, C.zFar + 0.035); g.add(d); }
  wallBox(-0.06, 0.06, C.zFar, C.zFar + 0.02, 0, 2.15); // mullion

  // ---- ceiling: lay-in grid 600 x 600, tiles, LED panels (600 x 1200 every 2.4 m)
  const ledZ = [];
  for (let z = 3.0; z > C.zFar + 0.5; z -= 2.4) ledZ.push(z);
  const tileGeo = new THREE.BoxGeometry(0.594, 0.016, 0.594);
  for (let ix = 0; ix < 4; ix++) for (let z = C.zNear - 0.3; z > C.zFar; z -= 0.6) {
    const x = -W + 0.3 + ix * 0.6;
    if ((ix === 1 || ix === 2) && ledZ.some((lz) => Math.abs(lz - z) < 0.31)) continue;
    const t = mesh(tileGeo, tileMat, { cast: false }); t.position.set(x, C.ceil + 0.008, z); g.add(t);
  }
  for (let ix = 0; ix <= 4; ix++) g.add(place(mesh(new THREE.BoxGeometry(0.024, 0.032, L), gridMat, { cast: false }), -W + ix * 0.6, C.ceil - 0.002, zc));
  for (let z = C.zNear; z > C.zFar; z -= 0.6) g.add(place(mesh(new THREE.BoxGeometry(2 * W, 0.032, 0.024), gridMat, { cast: false }), 0, C.ceil - 0.002, z));
  for (const lz of ledZ) {
    const frame = mesh(rbox(1.2, 0.03, 0.6, 0.004, 1), colorMaterial(0xf2f2ee, { roughness: 0.4 }), { cast: false }); frame.position.set(0, C.ceil + 0.01, lz); g.add(frame);
    const led = mesh(new THREE.BoxGeometry(1.16, 0.008, 0.56), ledMat, { cast: false }); led.position.set(0, C.ceil - 0.009, lz); led.userData.fixture = true; led.name = 'fixture:corridor'; fixtures.add(led);
  }
  // ceiling details: smoke detectors, sprinkler heads, a supply diffuser
  for (let z = 1.8; z > C.zFar + 1; z -= 3.6) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.035, 20), hm.whitePlastic, { cast: false }), 0.6, C.ceil - 0.017, z - 1.2));
    g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.025, 0.03, 10), hm.stainless, { cast: false }), -0.6, C.ceil - 0.015, z));
    g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 14), hm.stainless, { cast: false }), -0.6, C.ceil - 0.03, z));
  }
  { const df = mesh(rbox(0.58, 0.02, 0.58, 0.004, 1), colorMaterial(0xe7e6e1, { roughness: 0.45 }), { cast: false }); df.position.set(0.9, C.ceil - 0.004, -4.2); g.add(df); for (let i = 1; i < 4; i++) g.add(place(mesh(new THREE.BoxGeometry(0.58 - i * 0.12, 0.004, 0.58 - i * 0.12), gridMat, { cast: false }), 0.9, C.ceil - 0.016 - i * 0.004, -4.2)); }
  // wall/ceiling angle trim
  for (const s of [-1, 1]) g.add(place(mesh(new THREE.BoxGeometry(0.02, 0.02, L), gridMat, { cast: false }), s * (W - 0.01), C.ceil - 0.01, zc));

  // ---- floor markings (tape, 0.6 mm thick, 0.5 mm off the floor)
  const tape = (hex, wear = 0.5) => colorMaterial(hex, { roughness: 0.45, wear, seed: 13 });
  const yellow = tape(0xd9b02c), white = tape(0xe4e2da, 0.6);
  const bayOutline = (b, mat, tw = 0.05) => {
    for (const s of [-1, 1]) {
      g.add(place(mesh(new THREE.BoxGeometry(tw, 0.0006, b.d), mat, { cast: false }), b.x + s * (b.w / 2 - tw / 2), 0.0008, b.z));
      g.add(place(mesh(new THREE.BoxGeometry(b.w, 0.0006, tw), mat, { cast: false }), b.x, 0.0008, b.z + s * (b.d / 2 - tw / 2)));
    }
  };
  bayOutline(C.bayQ, yellow); bayOutline(C.bayFar, yellow);
  // staging spot: corner marks only, white
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = C.stageP, cx = b.x + sx * (b.w / 2 - 0.025), cz = b.z + sz * (b.d / 2 - 0.025);
    g.add(place(mesh(new THREE.BoxGeometry(0.05, 0.0006, 0.2), white, { cast: false }), cx, 0.0008, cz - sz * 0.075));
    g.add(place(mesh(new THREE.BoxGeometry(0.2, 0.0006, 0.05), white, { cast: false }), cx - sx * 0.075, 0.0008, cz));
  }
  // hatched keep-clear strip in front of the side passage? no: a plain yellow edge line across the mouth
  g.add(place(mesh(new THREE.BoxGeometry(0.05, 0.0006, C.side.z1 - C.side.z0 - 0.1), yellow, { cast: false }), -W - 0.02, 0.0008, (C.side.z0 + C.side.z1) / 2));

  // ---- wall-mounted items and loose things
  const onRight = (obj, z, y) => { obj.rotation.y = -H; obj.position.set(W, y, z); g.add(obj); };
  const onLeft = (obj, z, y) => { obj.rotation.y = H; obj.position.set(-W, y, z); g.add(obj); };
  onRight(pinBoard({ w: 0.9, h: 0.6, seed: 4 }), 0.25, 1.48);
  onRight(handSanitiser(), -5.75, 1.28);
  onRight(fireExtinguisher(), -5.2, 1.0);
  onLeft(handSanitiser(), -7.6, 1.28);
  // glove-box holder on the near left wall: stainless rack, three boxes, slots facing out
  const gloveRack = (seed) => {
    const gr = new THREE.Group();
    gr.add(place(mesh(rbox(0.44, 0.27, 0.006, 0.002, 1), hm.stainless), 0, 0, 0.003));
    gr.add(place(mesh(rbox(0.44, 0.012, 0.09, 0.002, 1), hm.stainless), 0, -0.135, 0.045));
    for (let i = 0; i < 3; i++) { const b = supplyBox({ w: 0.125, h: 0.075, d: 0.235, seed: seed + i, white: true }); b.rotation.x = H; b.position.set(-0.14 + i * 0.14, 0.117, 0.006); gr.add(b); }
    gr.add(place(mesh(new THREE.BoxGeometry(0.42, 0.012, 0.004), hm.stainless), 0, -0.02, 0.083));
    return gr;
  };
  onLeft(gloveRack(40), 1.3, 1.35);
  onRight(gloveRack(50), -6.9, 1.35);
  // switch plates beside doors, low data outlets
  const plate = (w, h) => mesh(rbox(w, h, 0.01, 0.002, 1), hm.whitePlastic);
  for (const z of [0.75, -3.86, -10.25]) onRight(place(plate(0.086, 0.086), 0, 0, 0.005), z, 1.15);
  for (const z of [2.2, -5.0, -10.8]) onLeft(place(plate(0.086, 0.086), 0, 0, 0.005), z, 0.3);
  for (const z of [-0.2, -7.2]) onRight(place(plate(0.086, 0.086), 0, 0, 0.005), z, 0.3);
  // wall clock (tick marks only) high on the near left wall
  { const ck = new THREE.Group(); ck.add(place(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 40), hm.whitePlastic), 0, 0, 0.02, H, 0, 0)); ck.add(place(mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 40), hm.black), 0, 0, 0.03)); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, tk = mesh(new THREE.BoxGeometry(0.008, 0.025, 0.002), hm.black, { cast: false }); tk.position.set(Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.0412); tk.rotation.z = -a; ck.add(tk); } const h1 = mesh(new THREE.BoxGeometry(0.008, 0.07, 0.002), hm.black, { cast: false }); h1.position.set(0.02, 0.025, 0.043); h1.rotation.z = -0.8; ck.add(h1); const h2 = mesh(new THREE.BoxGeometry(0.006, 0.1, 0.002), hm.black, { cast: false }); h2.position.set(-0.04, -0.02, 0.044); h2.rotation.z = 2.2; ck.add(h2); onLeft(ck, 0.1, 2.25); }
  onLeft(pinBoard({ w: 0.6, h: 0.45, seed: 9 }), -6.6, 1.5);
  { const s = wetFloorSignFolded(); s.rotation.set(-0.16, -H, 0, 'YXZ'); s.position.set(W - 0.13, 0, -5.62); g.add(s); }
  { const h = linenHamper({ seed: 3, fill: 0.7 }); h.position.set(0.86, 0, -6.4); h.rotation.y = 0.3; g.add(h); }
  // second cart parked in the far bay, lighter load, casters at rest angles
  { const c2 = supplyCart({ seed: 7, load: 'half' }); c2.setCasters([0.3, -0.5, 2.6, 0.1], 0.7); place(c2.group, C.bayFar.x, 0, C.bayFar.z, 0, Math.PI + 0.02, 0); g.add(c2.group); }
  // a small step stool against the right wall near the far door, and a waste bin with a pedal
  { const bin = new THREE.Group(); const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.15, 0), new THREE.Vector2(0.155, 0.02), new THREE.Vector2(0.165, 0.56), new THREE.Vector2(0.17, 0.6), new THREE.Vector2(0, 0.6)]; bin.add(mesh(new THREE.LatheGeometry(pts, 32), colorMaterial(0xa7aba8, { roughness: 0.35, metalness: 0.7, wear: 0.4, seed: 6 }))); bin.add(place(mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.02, 32), colorMaterial(0xe2e2dc, { roughness: 0.4 })), 0, 0.61, 0)); bin.add(place(mesh(rbox(0.12, 0.015, 0.06, 0.005, 1), hm.black), 0, 0.02, 0.17)); bin.position.set(-W + 0.22, 0, -8.0); g.add(bin); }
  // exit-route pictogram box over the far doors: plain green-white block (no text)
  { const sg = new THREE.Group(); sg.add(mesh(rbox(0.36, 0.16, 0.05, 0.006, 1), hm.whitePlastic)); const p = mesh(new THREE.BoxGeometry(0.3, 0.1, 0.0006), new THREE.MeshStandardMaterial({ color: 0x1f8a4c, emissive: 0x1f8a4c, emissiveIntensity: 0.6, roughness: 0.5 }), { cast: false }); p.position.z = 0.0256; sg.add(p); sg.position.set(0, 2.33, C.zFar + 0.03); g.add(sg); }

  bakeStatic(g);
  g.add(fixtures);

  const key = keyLight(0xfff4e6, 0.9, [0.05, 1.0, 0.18], { shadowRadius: 7 });
  const fill = new THREE.HemisphereLight(0xf6f1e6, 0x8a8170, 0.75);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'hospital_room_2_1k.hdr'), envIntensity: 0.45, envRotation: 0,
    background: new THREE.Color(0xcfccc4), backgroundIntensity: 1, exposure: 0.9, floorY: 0,
    layout: { cell: { x: [-1.2, 1.2], z: [-4.6, 0.6] }, corridor: C, fixtures },
  };
}
