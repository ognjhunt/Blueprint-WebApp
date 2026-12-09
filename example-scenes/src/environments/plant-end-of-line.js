// Place: the end of a packaging line in a mid-size plant or third-party warehouse. Sealed concrete with
// yellow tape (pallet spot, walkway), a block-and-panel wall behind, a steel column with a guard and an
// extinguisher, finished stretch-wrapped pallets waiting for pick-up, a stack of empty pallets, a parked
// hand pallet jack and a little mess. No ceiling: light comes from the HDRI (an indoor workshop with
// high-bay lamps) plus one soft overhead key.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, cardboardScrap, pallet4840, wrappedLoad, handPalletJack, flatPack, tapeRoll, gaylordBin } from '../props/index.js';
import { concreteFloor, tapeLine, tapeMaterial, keyLight, envFromHDR } from './common.js';

export const HDRI = 'industrial_workshop_foundry_1k.hdr';
const H = Math.PI / 2;

function blockWallTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'), r = rng(77);
  g.fillStyle = '#a4a6a4'; g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) { // 400 x 200 blocks, painted
    const x = col * 128 + (row % 2) * 64, y = row * 64, v = 160 + Math.floor(r() * 14);
    g.fillStyle = `rgb(${v},${v + 2},${v})`; g.fillRect(x + 2, y + 2, 124, 60);
  }
  g.globalAlpha = 0.08; for (let i = 0; i < 300; i++) { g.fillStyle = r() < 0.5 ? '#000' : '#fff'; g.fillRect(r() * 512, r() * 512, 2, 2); }
  g.globalAlpha = 0.12; g.fillStyle = '#3a3630'; g.fillRect(0, 470, 512, 42); // scuff band at the foot
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function tireMarks(seed) { // rubber marks from pallet jacks and a forklift, and a few dark stains
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256); g.lineCap = 'round';
  for (let i = 0; i < 7; i++) { // long arcs (the alpha), pairs of wheel tracks
    const y = r.range(40, 216), bend = r.range(-80, 80), off = r.range(14, 22);
    for (const o of [0, off]) { g.strokeStyle = `rgba(255,255,255,${r.range(0.12, 0.3)})`; g.lineWidth = r.range(3, 7); g.beginPath(); g.moveTo(r.range(-20, 80), y + o); g.quadraticCurveTo(256, y + o + bend, r.range(430, 540), y + o + r.range(-30, 30)); g.stroke(); }
  }
  for (let i = 0; i < 6; i++) { const x = r() * 512, y = r() * 256, rad = r.range(10, 34), gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${r.range(0.15, 0.3)})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
/** Roller shutter dock door with guides, a hood, a dock bumper pair and two yellow bollards. Origin at the floor, wall face at z = 0. */
function dockDoor(w = 3.0, h = 3.4) {
  const g = new THREE.Group(), steel = colorMaterial(0x9aa2a8, { roughness: 0.45, metalness: 0.5, wear: 0.5, seed: 12 }), dark = colorMaterial(0x3a3d40, { roughness: 0.6 });
  const n = Math.round(h / 0.1);
  for (let i = 0; i < n; i++) g.add(place(mesh(rbox(w, 0.096, 0.03, 0.012, 2), steel), 0, 0.05 + i * 0.1, 0.03));
  g.add(place(mesh(rbox(w + 0.04, 0.05, 0.06, 0.01), dark), 0, 0.025, 0.04));
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.12, h + 0.15, 0.1, 0.006), steel), s * (w / 2 + 0.06), (h + 0.15) / 2, 0.05));
  g.add(place(mesh(rbox(w + 0.4, 0.55, 0.5, 0.01), steel), 0, h + 0.4, 0.2));
  for (const s of [-1, 1]) { // bollards
    const b = new THREE.Group(); place(b, s * (w / 2 + 0.35), 0, 0.45); g.add(b);
    b.add(place(mesh(new THREE.CylinderGeometry(0.084, 0.084, 1.1, 28), colorMaterial(0xd4a52a, { roughness: 0.45, wear: 0.9, seed: 20 + s })), 0, 0.55, 0));
    b.add(place(mesh(new THREE.SphereGeometry(0.084, 24, 10, 0, Math.PI * 2, 0, H), colorMaterial(0xd4a52a, { roughness: 0.45 })), 0, 1.1, 0));
    for (const y of [0.75, 0.9]) b.add(place(mesh(new THREE.CylinderGeometry(0.0855, 0.0855, 0.06, 28), colorMaterial(0x1d1d1d, { roughness: 0.6 })), 0, y, 0));
  }
  return g;
}
function signTexture() { // extinguisher location sign: red field, white pictogram (no text)
  const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = '#b3261e'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#f4f1ea';
  g.fillRect(52, 40, 26, 80); g.beginPath(); g.arc(65, 40, 13, Math.PI, 0); g.fill(); g.fillRect(58, 18, 14, 12); g.fillRect(72, 20, 22, 6); g.fillRect(36, 48, 16, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Steel H column (flanges + web) with a yellow guard at its foot, an extinguisher and its sign. Origin at the floor centre. */
function column(m, { h = 8, seed = 1 } = {}) {
  const g = new THREE.Group(), paint = colorMaterial(0x8a9297, { roughness: 0.55, metalness: 0.2, wear: 0.3, seed });
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.3, h, 0.018, 0.003, 1), paint), 0, h / 2, s * 0.141));
  g.add(place(mesh(rbox(0.012, h, 0.27, 0.002, 1), paint), 0, h / 2, 0));
  g.add(place(mesh(rbox(0.42, 0.025, 0.42, 0.004), paint), 0, 0.0125, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6), colorMaterial(0x5a5e62, { metalness: 0.8, roughness: 0.4 })), sx * 0.17, 0.045, sz * 0.17));
  const guard = colorMaterial(0xd2a62a, { roughness: 0.5, wear: 0.9, seed: seed + 4 });
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.5, 1.0, 0.012, 0.004, 1), guard), 0, 0.52, s * 0.25));
  g.add(place(mesh(rbox(0.012, 1.0, 0.5, 0.004, 1), guard), 0.25, 0.52, 0));
  for (const y of [0.32, 0.72]) g.add(place(mesh(new THREE.BoxGeometry(0.0006, 0.1, 0.5), colorMaterial(0x1d1d1d, { roughness: 0.6 }), { cast: false }), 0.2568, y, 0)); // black hazard bands
  const ext = new THREE.Group(); place(ext, 0.17, 0.95, 0.0); g.add(ext); // extinguisher on the web side facing +x
  ext.add(place(mesh(rbox(0.008, 0.1, 0.06, 0.002), colorMaterial(0x30333a)), -0.01, 0.42, 0));
  ext.add(place(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 28), new THREE.MeshPhysicalMaterial({ color: 0xa82a20, roughness: 0.35, clearcoat: 0.5 })), 0.075, 0.25, 0));
  ext.add(place(mesh(new THREE.SphereGeometry(0.075, 24, 12, 0, Math.PI * 2, 0, H), new THREE.MeshPhysicalMaterial({ color: 0xa82a20, roughness: 0.35, clearcoat: 0.5 })), 0.075, 0.5, 0));
  ext.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 12), colorMaterial(0x2a2b2c)), 0.075, 0.59, 0));
  ext.add(place(mesh(rbox(0.1, 0.012, 0.025, 0.004), colorMaterial(0x2a2b2c)), 0.1, 0.62, 0));
  const hose = new THREE.CatmullRomCurve3([[0.09, 0.6, 0.02], [0.17, 0.55, 0.04], [0.16, 0.3, 0.05], [0.13, 0.22, 0.06]].map((p) => new THREE.Vector3(...p)));
  ext.add(mesh(new THREE.TubeGeometry(hose, 16, 0.008, 8), colorMaterial(0x1b1b1b)));
  g.add(place(mesh(new THREE.BoxGeometry(0.0015, 0.2, 0.16), new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.5 }), { cast: false }), 0.009, 1.95, 0, 0, 0, 0));
  return g;
}

export async function create(ctx, o = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(o.seed ?? 11);
  g.add(await concreteFloor(ctx, { size: 40, tint: 0xbdbfbe }));
  const yellow = tapeMaterial([214, 176, 52]), white = tapeMaterial([222, 222, 214]);
  // pallet spot: corner marks around the dolly position, walkway edge in front, line along the conveyor
  const ps = { x: [0.38, 1.76], z: [-0.6, 0.8] }, k = 0.3;
  for (const [x, sx] of [[ps.x[0], 1], [ps.x[1], -1]]) for (const [z, sz] of [[ps.z[0], 1], [ps.z[1], -1]]) {
    g.add(tapeLine(yellow, x, z, x + sx * k, z, 0.05)); g.add(tapeLine(yellow, x, z, x, z + sz * k, 0.05));
  }
  g.add(tapeLine(yellow, -7, 1.75, 7, 1.75, 0.075)); g.add(tapeLine(yellow, -7, 2.95, 7, 2.95, 0.075)); // walkway
  g.add(tapeLine(yellow, -7, -1.25, 0.75, -1.25, 0.05)); // behind the line
  g.add(tapeLine(white, 0.6, -1.9, 4.6, -1.9, 0.05)); g.add(tapeLine(white, 0.6, -1.9, 0.6, -3.3, 0.05)); // staging lane for finished pallets
  // back wall: painted block to 1.4 m, insulated panels above; left wall the same
  const blocks = blockWallTexture(); blocks.repeat.set(16 / 1.6, 1.4 / 1.6);
  const blockMat = new THREE.MeshStandardMaterial({ map: blocks, roughness: 0.85 }); blockMat.name = 'blockWall';
  const panel = m.wall; panel.map.repeat.set(16 / 4, 6 / 4);
  g.add(place(mesh(new THREE.BoxGeometry(16, 1.4, 0.2), blockMat), -1, 0.7, -3.5));
  g.add(place(mesh(new THREE.BoxGeometry(16, 6, 0.08), panel, { cast: false }), -1, 4.4, -3.56));
  const blocks2 = blockWallTexture(); blocks2.repeat.set(10 / 1.6, 1.4 / 1.6);
  g.add(place(mesh(new THREE.BoxGeometry(0.2, 1.4, 10), new THREE.MeshStandardMaterial({ map: blocks2, roughness: 0.85 })), -7.0, 0.7, 1.4));
  g.add(place(mesh(new THREE.BoxGeometry(0.08, 6, 10), panel, { cast: false }), -7.06, 4.4, 1.4));
  g.add(place(mesh(rbox(16, 0.15, 0.06, 0.01), colorMaterial(0xd2a62a, { roughness: 0.5, wear: 0.8, seed: 9 })), -1, 0.075, -3.37)); // kerb rail
  // an electrical panel and conduit on the wall
  g.add(place(mesh(rbox(0.6, 0.8, 0.22, 0.01), colorMaterial(0x9ea4a8, { roughness: 0.5, wear: 0.4, seed: 3 })), -3.2, 1.9, -3.29));
  for (const x of [-3.35, -3.05]) g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.2, 10), colorMaterial(0x8a8f93, { metalness: 0.7, roughness: 0.4 })), x, 3.9, -3.36));
  // dock door behind the staging lane, rubber marks on the floor, a scrap bin
  const dock = dockDoor(); place(dock, 2.45, 0, -3.4); g.add(dock);
  const marks = new THREE.MeshStandardMaterial({ color: 0x1a1918, roughness: 0.75, alphaMap: tireMarks(5), transparent: true, depthWrite: false }); marks.name = 'floorMarks';
  for (const [x, z, ry, sx, sz] of [[0.4, 1.7, 0.1, 7, 2.2], [2.6, -1.4, -0.2, 4.5, 1.6], [-2.2, -1.9, 0.3, 4, 1.4]]) g.add(place(mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-H), marks, { cast: false }), x, 0.0015, z, 0, ry, 0));
  const bin = gaylordBin({ seed: 3 }); place(bin, -2.7, 0, 0.1, 0, 0.12, 0); g.add(bin);
  // column with guard, extinguisher and sign
  const col = column(m, { seed: 5 }); place(col, -1.8, 0, -2.55); g.add(col);
  // finished pallets waiting in the staging lane (stretch-wrapped), and one being built by hand earlier
  const loads = [[1.25, -2.6, 0.03, 5, 21], [2.6, -2.62, -0.02, 5, 22], [3.95, -2.55, 0.05, 4, 23]];
  for (const [x, z, ry, layers, seed] of loads) { const l = wrappedLoad({ seed, layers, cols: 3, rows: 3 }); place(l, x, 0, z, 0, H + ry, 0); g.add(l); }
  // stack of empty pallets against the wall, slightly out of line
  for (let i = 0; i < 7; i++) { const p = pallet4840({ seed: 40 + i }); place(p, -0.35 + r.range(-0.02, 0.02), i * 0.127, -2.75 + r.range(-0.02, 0.02), 0, r.range(-0.03, 0.03), 0); g.add(p); }
  // flat-packed cases on an empty pallet by the column
  const fp = pallet4840({ seed: 60 }); place(fp, -3.2, 0, -2.6, 0, 0.04, 0); g.add(fp);
  const blanks = flatPack({ w: 0.8, d: 0.6, count: 40, seed: 7 }); place(blanks, -3.2, 0.127, -2.6, 0, 0.06, 0); g.add(blanks);
  const blanks2 = flatPack({ w: 0.8, d: 0.6, count: 22, seed: 8 }); place(blanks2, -3.22, 0.127 + 40 * 0.009, -2.58, 0, -0.03, 0); g.add(blanks2);
  // hand pallet jack, parked by the staging lane
  const jack = handPalletJack({ seed: 3 }); place(jack, 2.95, 0, -1.25, 0, 2.7, 0); g.add(jack);
  // mess: offcuts, a dropped tape roll, a film roll on the floor
  for (const [x, z, s, ry] of [[2.1, -1.5, 31, 0.4], [-0.9, -1.45, 32, 2.0], [3.3, 0.9, 33, 1.0], [-1.6, 0.4, 34, 2.6], [0.2, 1.15, 35, 0.2]]) {
    const sc = cardboardScrap({ seed: s, size: 0.12 }); place(sc, x, 0, z, 0, ry, 0); g.add(sc);
  }
  const tr = tapeRoll({ standing: false }); place(tr, -1.25, 0, -1.5, 0, 0.7, 0); g.add(tr);
  const film = new THREE.Group(); place(film, 4.6, 0.06, -1.95, 0, 0.3, H); g.add(film); // a stretch-film roll lying down
  film.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 28), new THREE.MeshPhysicalMaterial({ color: 0xdfe6e8, roughness: 0.25, transmission: 0.5, thickness: 0.05, ior: 1.49 })));
  film.add(mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.52, 20), colorMaterial(0xb39a74, { roughness: 0.85 })));
  bakeStatic(g);

  const key = keyLight(0xfff2e2, 2.2, [-0.35, 1.0, 0.45], { shadowRadius: 6 });
  const fill = new THREE.HemisphereLight(0xdfe4ea, 0x6e6a63, 0.2);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, HDRI), envIntensity: 0.9, envRotation: 0.6,
    background: new THREE.Color(0x8b8e90), backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { cell: { x: [-0.6, 1.8], z: [-1.2, 0.9] }, palletSpot: ps, wallZ: -3.4 },
  };
}
