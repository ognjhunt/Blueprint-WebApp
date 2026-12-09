// Place: a tote transfer point in a working distribution hall. Open floor in front, a conveyor aisle
// running back between two rows of pallet racking, a second conveyor line along the right, columns with
// yellow guards, taped walkways and zones, high-bay lights. The station itself (lane cart, belt, robot)
// is added by the scene; layout says where it goes.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { palletRack, closedCarton, palletLoad, pallet, colorMaterial, flatPack } from '../props/index.js';
import { dividedTote, toteStack, TOTE_PLASTIC, guardRail, beltLine, fiducialTag } from '../props/transfer.js';
import { concreteFloor, tapeLine, tapeMaterial, keyLight, envFromHDR } from './common.js';

/** Fill one rack level with a seeded mix: cartons, tote stacks (light blue / grey), pallet loads, gaps. */
function stockLevel(g, lv, r, { floorLevel = false }) {
  let x = lv.x0 + r.range(0.02, 0.15);
  const depth = lv.z1 - lv.z0;
  while (x < lv.x1 - 0.35) {
    const k = r();
    if (floorLevel && k < 0.35 && lv.x1 - x > 1.25) {
      const p = palletLoad({ cols: 2, rows: 2, layers: 1 + Math.floor(r() * 3), box: [0.55, r.range(0.3, 0.42), 0.42], seed: Math.floor(r() * 1e4), wrap: r() < 0.4 });
      place(p, x + 0.6, lv.y - 0.075, lv.z1 - depth / 2, 0, Math.PI / 2 + r.range(-0.03, 0.03), 0); p.scale.set(1, 1, 0.82); g.add(p);
      x += 1.25 + r.range(0.03, 0.12);
    } else if (k < 0.55) {
      const w = r.range(0.28, 0.6), h = r.range(0.18, 0.45), d = r.range(0.32, Math.min(0.75, depth - 0.1));
      const stack = h < 0.36 && r() < 0.55 ? 2 : 1, tone = Math.floor(r() * 4);
      for (let s = 0; s < stack; s++) {
        const c = closedCarton({ w, h, d, taped: r() < 0.85, label: r() < 0.3, tone: r() < 0.7 ? tone : Math.floor(r() * 4), wear: r() < 0.5 ? 0.4 : 0, seed: Math.floor(r() * 100) });
        place(c, x + w / 2 + r.range(-0.02, 0.02), lv.y + s * h, lv.z1 - 0.06 - d / 2 + r.range(-0.05, 0.03), 0, r.range(-0.06, 0.06), 0); g.add(c);
      }
      x += w + r.range(0.02, 0.14);
    } else if (k < 0.72) { // a stack of divided totes, lying long side along the beam
      const n = 1 + Math.floor(r() * (floorLevel ? 4 : 3));
      const st = toteStack({ n, color: r() < 0.45 ? TOTE_PLASTIC.lightBlue : r() < 0.6 ? TOTE_PLASTIC.grey : TOTE_PLASTIC.darkGrey, seed: Math.floor(r() * 1e4), topGoods: r() < 0.6 ? 0.6 : 0, mixed: r() < 0.3, low: true });
      place(st, x + 0.32, lv.y, lv.z1 - 0.25, 0, r.range(-0.04, 0.04), 0); g.add(st);
      x += 0.66;
    } else if (k < 0.88 && !floorLevel) {
      const f = flatPack({ w: 0.7, d: Math.min(0.55, depth - 0.1), count: 6 + Math.floor(r() * 20), seed: Math.floor(r() * 100) });
      place(f, x + 0.36, lv.y, lv.z1 - 0.35); g.add(f); x += 0.78;
    } else x += r.range(0.3, 0.9);
  }
}

function rackRow(g, { x0, x1, z, seed, levels = [0.15, 1.45, 2.75, 4.05], ry = 0 }) {
  const rr = rng(seed), row = new THREE.Group(); place(row, 0, 0, 0, 0, ry, 0); g.add(row);
  let x = x0;
  while (x < x1 - 1.0) {
    const bw = Math.min(x1 - x, rr() < 0.25 ? 1.9 : 2.7);
    const rack = palletRack({ bays: 1, bayW: bw, depth: 0.9, levels, H: 5.2 });
    place(rack.group, x + bw / 2, 0, z); row.add(rack.group);
    for (const lv of rack.bays) stockLevel(row, { ...lv, x0: lv.x0 + x + bw / 2, x1: lv.x1 + x + bw / 2, z0: lv.z0 + z, z1: lv.z1 + z }, rr, { floorLevel: lv.y < 0.5 });
    // rack end protector (yellow) on the aisle-side uprights
    x += bw;
  }
  return row;
}

export async function create(ctx, o = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(o.seed ?? 17);
  g.add(await concreteFloor(ctx, { size: 40, tint: 0xbcbebe }));
  const yellow = tapeMaterial([214, 176, 52]), white = tapeMaterial([222, 222, 214]), green = tapeMaterial([70, 140, 92]);
  // walkway (white, double line) across the front, and along the left
  g.add(tapeLine(white, -9, 2.0, 9, 2.0, 0.08)); g.add(tapeLine(white, -9, 2.9, 9, 2.9, 0.08));
  g.add(tapeLine(white, -2.6, 1.96, -2.6, -2.9, 0.08));
  // conveyor aisle edges (yellow) running back from the station
  g.add(tapeLine(yellow, 0.42, -0.9, 0.42, -3.3, 0.05)); g.add(tapeLine(yellow, 1.62, -0.6, 1.62, -3.3, 0.05));
  // parking spot for an autonomous cart (yellow corner marks), and two green tote drop squares
  const corners = (mat, x, z, w, d, l = 0.25) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = x + sx * w / 2, cz = z + sz * d / 2;
      g.add(tapeLine(mat, cx, cz, cx - sx * l, cz, 0.05)); g.add(tapeLine(mat, cx, cz, cx, cz - sz * l, 0.05));
    }
  };
  corners(yellow, -1.35, -1.35, 1.25, 0.9);
  corners(yellow, -1.35, -2.45, 1.25, 0.9);
  for (const [x, z] of [[-2.05, 0.85], [2.35, 1.25]]) { const s = 0.72, h = s / 2; for (const [a, b, c, d] of [[-h, -h, h, -h], [h, -h, h, h], [h, h, -h, h], [-h, h, -h, -h]]) g.add(tapeLine(green, x + a, z + b, x + c, z + d, 0.05)); }
  // hatched keep-clear patch at the conveyor's drive end of the right line
  for (let i = 0; i < 6; i++) g.add(tapeLine(yellow, 2.05 + i * 0.16, -0.4, 2.05 + i * 0.16 + 0.3, -0.1, 0.05));
  // scuffed tyre marks: thin dark strips with low opacity are decals; use a few long faint ones
  const scuffM = new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.9, transparent: true, opacity: 0.18, polygonOffset: true, polygonOffsetFactor: -1 });
  for (let i = 0; i < 7; i++) { const s = mesh(new THREE.PlaneGeometry(0.06, r.range(1.5, 4)).rotateX(-Math.PI / 2), scuffM, { cast: false }); place(s, r.range(-3, 3), 0.0008, r.range(1.2, 3.4), 0, r.range(1.3, 1.8), 0); g.add(s); }

  // racking: left row behind the station, right row; the conveyor aisle runs between them
  rackRow(g, { x0: -8.6, x1: 0.25, z: -3.6, seed: 11 });
  rackRow(g, { x0: 1.85, x1: 8.6, z: -3.6, seed: 13 });
  rackRow(g, { x0: -8.6, x1: 8.6, z: -7.2, seed: 23 });
  // rack-end guards at the aisle
  for (const x of [0.2, 1.9]) g.add(place(mesh(rbox(0.12, 0.4, 1.0, 0.01, 1), colorMaterial(0xd6a925, { roughness: 0.5, wear: 0.7, seed: 8 })), x, 0.2, -4.05));

  // second conveyor line along the right, running back, carrying totes (static)
  const line2 = beltLine({ x: 2.55, z0: 0.9, z1: -3.2, width: 0.5, top: 0.8, seed: 9 });
  g.add(line2.group);
  const rl = guardRail({ x0: -3.2, x1: 0.9, posts: 1.37, seed: 4 }); place(rl, 3.05, 0, 0, 0, -Math.PI / 2, 0); g.add(rl);
  for (const [z, s] of [[0.25, 3], [-1.15, 5], [-2.4, 7]]) {
    const t = dividedTote({ seed: s, goods: { seed: 100 + s, fill: 0.75 }, low: s > 3 }); place(t, 2.55 + (s % 3 - 1) * 0.01, 0.8, z, 0, Math.PI / 2 + (s - 5) * 0.01, 0); g.add(t);
  }
  const tg = fiducialTag({ size: 0.12, seed: 77 }); place(tg, 2.55 - 0.258, 0.69, -0.6, 0, -Math.PI / 2, 0); g.add(tg);

  // building columns with yellow guards
  for (const [cx, cz] of [[-3.6, -2.1], [4.2, -2.1], [-3.6, 4.6]]) {
    g.add(place(mesh(rbox(0.3, 8.5, 0.3, 0.01, 1), colorMaterial(0x7f8a91, { roughness: 0.6, metalness: 0.2 })), cx, 4.25, cz));
    g.add(place(mesh(rbox(0.4, 1.0, 0.4, 0.012, 1), colorMaterial(0xd4a72c, { roughness: 0.5, wear: 0.7, seed: 3 })), cx, 0.5, cz));
  }
  // aisle clutter: an empty pallet stack, a wrapped pallet, stacks of light-blue totes, an empty tote upside down
  const p1 = palletLoad({ cols: 2, rows: 2, layers: 3, box: [0.56, 0.36, 0.38], seed: 5, wrap: true }); place(p1, 4.9, 0, -0.8, 0, 0.08, 0); g.add(p1);
  for (let i = 0; i < 4; i++) { const p = pallet({ seed: 9 + i }); place(p, -4.6 + r.range(-0.03, 0.03), i * 0.144, -0.9 + r.range(-0.03, 0.03), 0, -0.05 + r.range(-0.05, 0.05), 0); g.add(p); }
  const stacks = [[-2.25, -0.35, 5, 0.6], [-2.25 + 0.02, 0.1, 4, 0], [-2.9, -0.15, 6, 0], [3.7, 1.2, 3, 0.8], [3.75, 0.7, 5, 0], [-0.55, -2.55, 4, 0.5]];
  stacks.forEach(([x, z, n, goods], i) => { const s = toteStack({ n, seed: 50 + i, topGoods: goods, mixed: i % 2 === 1, low: i !== 1 && i !== 3 }); place(s, x, 0, z, 0, r.range(-0.08, 0.08) + (i === 2 ? Math.PI / 2 : 0), 0); g.add(s); });
  const flip = dividedTote({ seed: 3, goods: false, dividers: false }); place(flip, -1.95, 0.25, 0.85, Math.PI, 0.3, 0); g.add(flip);

  // walls, windows, ceiling, dock doors, high-bay lights
  const back = mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }); place(back, 0, 4.5, -9.5); g.add(back);
  m.wall.map.repeat.set(30 / 4, 9 / 4);
  g.add(place(mesh(rbox(30, 1.2, 0.2, 0.02), m.wallLow), 0, 0.6, -9.4));
  for (const [x, ry] of [[-9, Math.PI / 2], [9, -Math.PI / 2]]) g.add(place(mesh(new THREE.PlaneGeometry(26, 9), m.wall, { cast: false }), x, 4.5, -2, 0, ry, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }), 0, 4.5, 8, 0, Math.PI, 0));
  for (let i = 0; i < 5; i++) g.add(place(mesh(new THREE.PlaneGeometry(3.2, 1.1), m.window, { cast: false }), -8.98, 6.3, -7 + i * 3.6, 0, Math.PI / 2, 0));
  for (const x of [-5.5, 5.5]) g.add(place(mesh(rbox(3.2, 3.6, 0.08, 0.01, 1), colorMaterial(0x9ba3a8, { roughness: 0.55, metalness: 0.4, wear: 0.4, seed: 5 })), x, 1.8, -9.42));
  g.add(place(mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 0.9 }), { cast: false }), 0, 8.5, -2, Math.PI / 2, 0, 0));
  for (let ix = -2; ix <= 2; ix++) for (let iz = -3; iz <= 1; iz++) {
    const lx = ix * 3.6 + 0.4, lz = iz * 3.4 + 0.5;
    g.add(place(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.12, 24), m.blackPlastic, { cast: false }), lx, 7.2, lz));
    g.add(place(mesh(new THREE.CircleGeometry(0.22, 24), m.lamp, { cast: false }), lx, 7.139, lz, Math.PI / 2, 0, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 6), m.steelPaint, { cast: false }), lx, 7.9, lz));
  }
  bakeStatic(g);

  const key = keyLight(0xfff4e6, 3.0, [-2.2, 6.5, 2.8]);
  const fill = new THREE.HemisphereLight(0xdfe6ee, 0x6b665e, 0.25);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'empty_warehouse_01_1k.hdr'), envIntensity: 0.75, envRotation: 1.9,
    background: new THREE.Color(0x8d9094), backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { cell: { x: [-1.2, 1.6], z: [-1.0, 1.2] }, conveyorAisle: { x: [0.42, 1.62], z: [-3.3, -0.6] }, cartSpot: { x: -1.35, z: -1.35 } },
  };
}
