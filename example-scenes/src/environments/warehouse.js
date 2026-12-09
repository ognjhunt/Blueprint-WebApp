// Place: a working warehouse aisle. Pallet racking behind the cell with mixed, part-picked stock,
// a pallet of cartons and a wire cart in the aisle, empty totes stacked by a column, high-bay lights.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { palletRack, closedCarton, tote, PLASTIC, palletLoad, pallet, wireCart, flatPack, colorMaterial } from '../props/index.js';
import { concreteFloor, tapeLine, tapeMaterial, keyLight, envFromHDR } from './common.js';

/** Fill one rack level (x0..x1 at height y, depth from z1 back to z0) with a seeded mix of stock. */
function stockLevel(g, lv, r, { floorLevel = false }) {
  let x = lv.x0 + r.range(0.02, 0.15);
  const depth = lv.z1 - lv.z0;
  while (x < lv.x1 - 0.35) {
    const k = r();
    if (floorLevel && k < 0.35 && lv.x1 - x > 1.25) { // a pallet load at floor level
      const p = palletLoad({ cols: 2, rows: 2, layers: 1 + Math.floor(r() * 3), box: [0.55, r.range(0.3, 0.42), 0.42], seed: Math.floor(r() * 1e4), wrap: r() < 0.4 });
      place(p, x + 0.6, lv.y - 0.075, lv.z1 - depth / 2, 0, Math.PI / 2 + r.range(-0.03, 0.03), 0); p.scale.set(1, 1, 0.82); g.add(p);
      x += 1.25 + r.range(0.03, 0.12);
    } else if (k < 0.62) { // cartons, sometimes stacked, mixed sizes and shades
      const w = r.range(0.28, 0.6), h = r.range(0.18, 0.45), d = r.range(0.32, Math.min(0.75, depth - 0.1));
      const stack = h < 0.36 && r() < 0.55 ? 2 : 1, tone = Math.floor(r() * 4);
      for (let s = 0; s < stack; s++) {
        const c = closedCarton({ w, h, d, taped: r() < 0.85, label: r() < 0.3, tone: r() < 0.7 ? tone : Math.floor(r() * 4), wear: r() < 0.5 ? 0.4 : 0, seed: Math.floor(r() * 100) });
        place(c, x + w / 2 + r.range(-0.02, 0.02), lv.y + s * h, lv.z1 - 0.06 - d / 2 + r.range(-0.05, 0.03), 0, r.range(-0.06, 0.06), 0); g.add(c);
      }
      x += w + r.range(0.02, 0.14);
    } else if (k < 0.8) { // a stack of totes, one colour
      const col = r.pick([PLASTIC.slate, PLASTIC.grey, PLASTIC.blue, PLASTIC.grey, PLASTIC.red]), n = 1 + Math.floor(r() * 3);
      for (let s = 0; s < n; s++) { const t = tote({ size: '600x400-low', color: col, low: true }); place(t, x + 0.31, lv.y + s * 0.115, lv.z1 - 0.25, 0, r.range(-0.03, 0.03), 0); g.add(t); }
      x += 0.66;
    } else if (k < 0.86 && !floorLevel) { // flat-packed cartons lying on the deck
      const f = flatPack({ w: 0.7, d: Math.min(0.55, depth - 0.1), count: 6 + Math.floor(r() * 20), seed: Math.floor(r() * 100) });
      place(f, x + 0.36, lv.y, lv.z1 - 0.35); g.add(f); x += 0.78;
    } else x += r.range(0.3, 0.9); // gap: a picked-out slot
  }
}

export async function create(ctx, o = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(o.seed ?? 7);
  g.add(await concreteFloor(ctx, { size: 40 }));
  const yellow = tapeMaterial([214, 176, 52]), white = tapeMaterial([222, 222, 214]);
  // robot cell outline (yellow) and walkway edges (white)
  const cell = { x: [-1.55, 1.55], z: [-1.55, 0.75] };
  const [cx0, cx1] = cell.x, [cz0, cz1] = cell.z;
  for (const [a, b, c, d] of [[cx0, cz0, cx1, cz0], [cx1, cz0, cx1, cz1], [cx1, cz1, cx0, cz1], [cx0, cz1, cx0, cz0]]) g.add(tapeLine(yellow, a, b, c, d));
  g.add(tapeLine(white, -8, 1.6, 8, 1.6, 0.08)); g.add(tapeLine(white, -8, -2.25, -2.2, -2.25, 0.08)); g.add(tapeLine(white, 2.6, -2.25, 8, -2.25, 0.08));

  // racking rows; the near row has varied bay widths so the rhythm is less regular
  const rows = [{ z: -3.0, bays: [2.7, 2.7, 1.9, 2.7, 2.7, 2.3], seed: 11 }, { z: -6.4, bays: [2.7, 2.7, 2.7, 2.7, 2.7, 2.7], seed: 23 }];
  for (const row of rows) {
    let x = -row.bays.reduce((a, b) => a + b, 0) / 2 + r.range(-0.4, 0.4);
    const rr = rng(row.seed);
    for (const bw of row.bays) {
      const rack = palletRack({ bays: 1, bayW: bw, depth: 0.9, levels: [0.15, 1.45, 2.75, 4.05], H: 5.2 });
      place(rack.group, x + bw / 2, 0, row.z); g.add(rack.group);
      for (const lv of rack.bays) stockLevel(g, { ...lv, x0: lv.x0 + x + bw / 2, x1: lv.x1 + x + bw / 2, z0: lv.z0 + row.z, z1: lv.z1 + row.z }, rr, { floorLevel: lv.y < 0.5 });
      x += bw;
    }
  }
  // building column with a yellow guard at its foot
  for (const cx of [-4.6, 4.9]) {
    g.add(place(mesh(rbox(0.3, 8.5, 0.3, 0.01, 1), colorMaterial(0x7f8a91, { roughness: 0.6, metalness: 0.2 })), cx, 4.25, -2.0));
    g.add(place(mesh(rbox(0.38, 1.0, 0.38, 0.01, 1), colorMaterial(0xd4a72c, { roughness: 0.5, wear: 0.6, seed: 3 })), cx, 0.5, -2.0));
  }
  // aisle clutter: a pallet of cartons, an empty pallet, a wire cart, stacked empty totes
  const p1 = palletLoad({ cols: 2, rows: 2, layers: 3, box: [0.56, 0.36, 0.38], seed: 5, wrap: true }); place(p1, 3.35, 0, -1.1, 0, 0.08, 0); g.add(p1);
  const p2 = pallet({ seed: 9 }); place(p2, -3.4, 0, -1.0, 0, -0.05, 0); g.add(p2);
  const p3 = pallet({ seed: 10 }); place(p3, -3.42, 0.144, -1.02, 0, -0.09, 0); g.add(p3);
  const cart = wireCart({ seed: 2 }); place(cart, -2.6, 0, 1.25, 0, 0.35, 0); g.add(cart);
  for (let i = 0; i < 2; i++) { const c = closedCarton({ w: 0.4, d: 0.3, h: 0.25, label: i === 0, seed: 40 + i }); place(c, -2.6 + Math.cos(0.35) * (i * 0.42 - 0.2), cart.userData.shelves[1] + 0.008, 1.25 - Math.sin(0.35) * (i * 0.42 - 0.2), 0, 0.35 + i * 0.1, 0); g.add(c); }
  for (let s = 0; s < 5; s++) { const t = tote({ size: '600x400', color: s === 3 ? PLASTIC.blue : PLASTIC.grey, low: true }); place(t, 4.35, s * 0.19, -1.6, 0, 0.12 + s * 0.015, 0); g.add(t); }

  // walls, windows, ceiling, high-bay lights
  const back = mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }); place(back, 0, 4.5, -9.5); g.add(back);
  m.wall.map.repeat.set(30 / 4, 9 / 4);
  g.add(place(mesh(rbox(30, 1.2, 0.2, 0.02), m.wallLow), 0, 0.6, -9.4));
  for (const [x, ry] of [[-9, Math.PI / 2], [9, -Math.PI / 2]]) g.add(place(mesh(new THREE.PlaneGeometry(26, 9), m.wall, { cast: false }), x, 4.5, -2, 0, ry, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }), 0, 4.5, 8, 0, Math.PI, 0));
  for (let i = 0; i < 5; i++) g.add(place(mesh(new THREE.PlaneGeometry(3.2, 1.1), m.window, { cast: false }), -8.98, 6.3, -7 + i * 3.6, 0, Math.PI / 2, 0));
  for (let i = 0; i < 6; i++) g.add(place(mesh(new THREE.PlaneGeometry(3.0, 1.0), m.window, { cast: false }), -12 + i * 4.8, 6.6, -9.48));
  // a dock door (closed roller shutter) in the back wall
  g.add(place(mesh(rbox(3.2, 3.6, 0.08, 0.01, 1), colorMaterial(0x9ba3a8, { roughness: 0.55, metalness: 0.4, wear: 0.4, seed: 5 })), 5.5, 1.8, -9.42));
  g.add(place(mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 0.9 }), { cast: false }), 0, 8.5, -2, Math.PI / 2, 0, 0));
  for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 1; iz++) {
    const lx = ix * 3.6, lz = iz * 3.4 - 1.5;
    g.add(place(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.12, 24), m.blackPlastic, { cast: false }), lx, 7.2, lz));
    g.add(place(mesh(new THREE.CircleGeometry(0.22, 24), m.lamp, { cast: false }), lx, 7.139, lz, Math.PI / 2, 0, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 6), m.steelPaint, { cast: false }), lx, 7.9, lz));
  }
  bakeStatic(g);

  const key = keyLight(0xfff4e6, 3.0, [-2.6, 6.5, 2.4]);
  const fill = new THREE.HemisphereLight(0xdfe6ee, 0x6b665e, 0.25);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'empty_warehouse_01_1k.hdr'), envIntensity: 0.75, envRotation: 1.9,
    background: new THREE.Color(0x8d9094), backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { cell, aisleZ: 1.6, rackFrontZ: -3.0 },
  };
}
