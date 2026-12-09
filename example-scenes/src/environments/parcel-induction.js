// Place: the induction area of a parcel sorter in a large distribution centre. Concrete floor with
// worn tape, steel columns painted yellow at the base, wire racks of blue totes and pallet racking
// behind, a second induction line further along, high-bay lights. Everything here is static.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { palletRack, closedCarton, tote, PLASTIC, palletLoad, pallet, wireShelf, flatPack, colorMaterial } from '../props/index.js';
import { concreteFloor, tapeLine, tapeMaterial, keyLight, envFromHDR } from './common.js';

function column(g, x, z) {
  const steel = colorMaterial(0x8a949b, { roughness: 0.55, metalness: 0.2, wear: 0.3, seed: 2 });
  const yellow = colorMaterial(0xd4a72c, { roughness: 0.5, wear: 0.7, seed: Math.round(x * 10 + z) & 7 });
  // wide-flange column: two flanges and a web
  g.add(place(mesh(rbox(0.3, 9, 0.02, 0.004, 1), steel), x, 4.5, z - 0.14));
  g.add(place(mesh(rbox(0.3, 9, 0.02, 0.004, 1), steel), x, 4.5, z + 0.14));
  g.add(place(mesh(rbox(0.014, 9, 0.28, 0.003, 1), steel), x, 4.5, z));
  // painted yellow up to 1.8 m, plus a round guard post
  g.add(place(mesh(rbox(0.304, 1.8, 0.024, 0.004, 1), yellow), x, 0.9, z - 0.14));
  g.add(place(mesh(rbox(0.304, 1.8, 0.024, 0.004, 1), yellow), x, 0.9, z + 0.14));
  g.add(place(mesh(rbox(0.018, 1.8, 0.28, 0.003, 1), yellow), x, 0.9, z));
  g.add(place(mesh(rbox(0.42, 0.012, 0.42, 0.003, 1), steel), x, 0.006, z));
  const guard = colorMaterial(0xd8ad2a, { roughness: 0.45, wear: 0.8, seed: 5 });
  g.add(place(mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.1, 20), guard), x + 0.3, 0.55, z + 0.3));
  g.add(place(mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.12, 20), colorMaterial(0x1d1e20, { roughness: 0.6 })), x + 0.3, 0.75, z + 0.3));
}

/** Wire rack with blue totes (the pick-face stock beside a sorter). */
function toteRack(g, x, z, yaw, seed) {
  const r = rng(seed), sh = wireShelf({ w: 1.52, d: 0.61, h: 2.13, levels: [0.15, 0.6, 1.05, 1.5, 1.95], finish: 'chrome' });
  place(sh.group, x, 0, z, 0, yaw, 0); g.add(sh.group);
  sh.levels.forEach((ly, li) => {
    let tx = -0.66;
    while (tx < 0.5) {
      if (r() < 0.12) { tx += 0.42; continue; }
      const t = tote({ size: '600x400-low', color: r() < 0.85 ? PLASTIC.blue : PLASTIC.grey, low: true, seed: li });
      place(t, tx + 0.2, ly + 0.004, r.range(-0.03, 0.03), 0, Math.PI / 2 + r.range(-0.03, 0.03), 0); t.scale.set(1, li === 4 ? 0.9 : 1, 1); sh.group.add(t);
      if (r() < 0.6) { // contents peeking over the rim
        const c = mesh(rbox(0.34, 0.05, 0.5, 0.01), colorMaterial(r.pick([0xd8d4cb, 0x8a8f94, 0xbf9e72, 0xe2e2dc]), { roughness: 0.7 }));
        place(c, tx + 0.2, ly + 0.09, r.range(-0.03, 0.03), r.range(-0.05, 0.05), r.range(-0.1, 0.1), 0); sh.group.add(c);
      }
      tx += 0.43;
    }
  });
}

export async function create(ctx, o = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(o.seed ?? 19);
  g.add(await concreteFloor(ctx, { size: 44 }));
  const yellow = tapeMaterial([214, 176, 52]), white = tapeMaterial([222, 222, 214]);
  // station box and walkway edges
  for (const [a, b, c, d] of [[-1.6, -1.0, 1.4, -1.0], [-1.6, 1.25, -0.2, 1.25], [1.4, -1.0, 1.4, -0.2]]) g.add(tapeLine(yellow, a, b, c, d, 0.075));
  g.add(tapeLine(white, -9, 2.4, 9, 2.4, 0.1)); g.add(tapeLine(white, -9, -2.2, 9, -2.2, 0.1));
  for (let i = 0; i < 9; i++) g.add(tapeLine(yellow, -1.55 + i * 0.12, -0.98, -1.4 + i * 0.12, -0.85, 0.04)); // hatch at the reject corner
  // building grid: columns at 7.3 m spacing
  for (const [x, z] of [[-2.35, -1.45], [4.95, -1.45], [-2.35, 5.9], [-9.65, -1.45], [12.25, -1.45]]) column(g, x, z);
  // wire racks of blue totes behind the station
  toteRack(g, -1.1, -2.65, 0, 3); toteRack(g, 0.55, -2.65, 0, 4); toteRack(g, 2.2, -2.65, 0, 5);
  toteRack(g, -4.0, -0.6, Math.PI / 2, 6); toteRack(g, -4.0, 1.0, Math.PI / 2, 7);
  // pallet racking further back with mixed stock
  for (let b = 0; b < 6; b++) {
    const bw = 2.7, x = -7.5 + b * bw, rack = palletRack({ bays: 1, bayW: bw, depth: 1.0, levels: [0.15, 1.55, 2.95, 4.35], H: 5.6 });
    place(rack.group, x, 0, -4.6); g.add(rack.group);
    const rr = rng(40 + b);
    for (const lv of rack.bays) {
      let px = lv.x0 + x + 0.1;
      while (px < lv.x1 + x - 0.5) {
        if (lv.y < 0.5 && rr() < 0.5) { const p = palletLoad({ cols: 2, rows: 2, layers: 1 + Math.floor(rr() * 3), box: [0.55, rr.range(0.3, 0.42), 0.45], seed: 70 + b * 7 + Math.floor(px * 3), wrap: rr() < 0.5 }); place(p, px + 0.6, lv.y - 0.075, -4.6 - 0.5, 0, Math.PI / 2, 0); p.scale.set(1, 1, 0.85); g.add(p); px += 1.25; continue; }
        const w = rr.range(0.3, 0.6), h = rr.range(0.2, 0.5), stack = h < 0.35 && rr() < 0.5 ? 2 : 1;
        for (let s = 0; s < stack; s++) { const c = closedCarton({ w, h, d: rr.range(0.35, 0.8), taped: true, tone: Math.floor(rr() * 4), seed: Math.floor(rr() * 99) }); place(c, px + w / 2, lv.y + s * h, -4.6 - 0.45, 0, rr.range(-0.05, 0.05), 0); g.add(c); }
        px += w + rr.range(0.03, 0.2);
      }
    }
  }
  // a neighbouring induction line in the distance (belt and a parked empty station), and pallets
  g.add(place(mesh(rbox(8, 0.14, 0.6, 0.004, 1), colorMaterial(0x6f777d, { roughness: 0.55, metalness: 0.25 })), 4.5, 0.74, 4.6));
  g.add(place(mesh(rbox(8, 0.01, 0.56, 0.003, 1), colorMaterial(0x262728, { roughness: 0.8 })), 4.5, 0.815, 4.6));
  for (let x = 1.0; x < 8.5; x += 1.5) for (const s of [-1, 1]) g.add(place(mesh(rbox(0.05, 0.68, 0.05, 0.004, 1), colorMaterial(0x6f777d, { roughness: 0.55 })), x, 0.34, 4.6 + s * 0.27));
  const p1 = pallet({ seed: 9 }); place(p1, 3.6, 0, -1.7, 0, 0.06, 0); g.add(p1);
  const p2 = pallet({ seed: 10 }); place(p2, 3.62, 0.144, -1.72, 0, 0.11, 0); g.add(p2);
  const fp = flatPack({ w: 0.9, d: 0.7, count: 14, seed: 12 }); place(fp, 3.6, 0.288, -1.72, 0, 0.1, 0); g.add(fp);
  for (let s = 0; s < 4; s++) { const t = tote({ size: '600x400', color: s === 2 ? PLASTIC.grey : PLASTIC.blue, low: true }); place(t, -3.0, s * 0.19, 1.9, 0, 0.3 + s * 0.02, 0); g.add(t); }

  // walls, ceiling with high-bay lights and a cable tray
  const back = mesh(new THREE.PlaneGeometry(40, 11), m.wall, { cast: false }); place(back, 0, 5.5, -11); g.add(back);
  m.wall.map.repeat.set(40 / 4, 11 / 4);
  for (const [x, ry] of [[-14, Math.PI / 2], [16, -Math.PI / 2]]) g.add(place(mesh(new THREE.PlaneGeometry(30, 11), m.wall, { cast: false }), x, 5.5, 0, 0, ry, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(40, 11), m.wall, { cast: false }), 0, 5.5, 12, 0, Math.PI, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 0.9 }), { cast: false }), 0, 10.5, 0, Math.PI / 2, 0, 0));
  for (let ix = -3; ix <= 3; ix++) for (let iz = -2; iz <= 2; iz++) {
    const lx = ix * 3.65 + 0.4, lz = iz * 3.6 - 0.8;
    g.add(place(mesh(rbox(0.6, 0.06, 0.3, 0.01), m.blackPlastic, { cast: false }), lx, 8.0, lz));
    g.add(place(mesh(new THREE.PlaneGeometry(0.56, 0.26), m.lamp, { cast: false }), lx, 7.968, lz, Math.PI / 2, 0, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 2.5, 6), m.steelPaint, { cast: false }), lx, 9.25, lz));
  }
  g.add(place(mesh(rbox(30, 0.06, 0.4, 0.005, 1), colorMaterial(0xa0a6aa, { roughness: 0.4, metalness: 0.7 }), { cast: false }), 0, 6.2, -1.3));
  // a sprinkler main
  g.add(place(mesh(new THREE.CylinderGeometry(0.06, 0.06, 30, 12).rotateZ(Math.PI / 2), colorMaterial(0xa83a2c, { roughness: 0.5 }), { cast: false }), 0, 8.6, 0.6));
  void r;
  bakeStatic(g);

  const key = keyLight(0xfff4e6, 2.6, [-1.6, 6.5, 2.8]);
  const fill = new THREE.HemisphereLight(0xdfe6ee, 0x6b665e, 0.3);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'empty_warehouse_01_1k.hdr'), envIntensity: 0.8, envRotation: 1.9,
    background: new THREE.Color(0x8d9094), backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { cell: { x: [-1.6, 1.4], z: [-1.0, 1.25] } },
  };
}
