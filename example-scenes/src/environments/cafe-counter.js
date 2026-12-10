// Place: the working side of a small café / tea counter. A worn wood front counter with a fluted customer
// face, a back counter along a tiled wall (espresso machine, grinder, bar sink), floating shelves of jars,
// tins and syrups, a menu board of colour blocks and lines, a countertop pastry case and three pendant lamps.
// The work area in the middle of the front counter is left free for the scene (tap tower, cups, lids).
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from '../props/index.js';
import {
  cafeMaterials, espressoMachine, grinder, milkPitcher, storeJar, tin, syrupBottle, mug, pottedPlant, tipJar,
  napkinDispenser, posTablet, pastryCase, pendantLamp, menuBoard, barSink, paperCup, ringStain, spill, barStool, cafeWindow, framedPrint,
} from '../props/cafe.js';
import { keyLight, envFromHDR, loadTexture, cached } from './common.js';

/** Where things are (world, metres). */
export const CAFE = {
  top: 0.92,                                  // worktop height, front and back counters
  front: { x: [-1.5, 1.35], z: [-0.32, 0.3] }, // front counter top (staff side at -z)
  back: { x: [-2.0, 2.0], z: [-2.02, -1.42] },  // back counter top (aisle 1.1 m wide behind the front counter)
  wallZ: -2.03, ceiling: 3.0,
  robot: { x: -0.02, z: -0.76 },               // free floor between the counters for a wheeled base
  pastry: { x: -1.02, z: 0.07 },
};

async function woodMaterial(ctx, name, repeat, o = {}) {
  const [d, n, r] = await Promise.all(['diff', 'nor_gl', 'rough'].map((k) => loadTexture(ctx, `${name}_${k}_1k.jpg`)));
  return cached(ctx, 'mat:' + name + repeat.join(','), () => {
    const maps = [d, n, r].map((t) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(...repeat); c.anisotropy = 8; c.needsUpdate = true; return c; });
    maps[0].colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshPhysicalMaterial({ map: maps[0], normalMap: maps[1], normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: maps[2], roughness: 1, ...o });
  });
}

/** Subway tiles with grout gaps, each tile a bevelled box (real relief), merged later by bakeStatic. */
function tileWall(g, { x0, x1, y0, y1, z, tw = 0.15, th = 0.075, gap = 0.003, seed = 5 }) {
  const r = rng(seed), tiles = [colorMaterial(0xe9e4d8, { roughness: 0.18, clearcoat: 0.6 }), colorMaterial(0xe2dccd, { roughness: 0.2, clearcoat: 0.6 }), colorMaterial(0xece8df, { roughness: 0.16, clearcoat: 0.6 })];
  const grout = colorMaterial(0xb9b2a4, { roughness: 0.95, wear: 0.5, seed: 8 });
  g.add(place(mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), grout, { cast: false }), (x0 + x1) / 2, (y0 + y1) / 2, z));
  const geo = rbox(tw - gap, th - gap, 0.008, 0.002, 1);
  const rows = Math.floor((y1 - y0) / th);
  for (let j = 0; j < rows; j++) {
    const off = j % 2 ? tw / 2 : 0;
    for (let x = x0 - off; x < x1; x += tw) {
      const a = Math.max(x, x0), b = Math.min(x + tw, x1); if (b - a < 0.02) continue;
      const t = mesh(b - a < tw - 0.001 ? rbox(b - a - gap, th - gap, 0.008, 0.002, 1) : geo, tiles[Math.floor(r() * 3)], { cast: false });
      t.position.set((a + b) / 2, y0 + th * (j + 0.5), z + 0.004 + r.range(-0.0005, 0.0005)); g.add(t);
    }
  }
}

/** Base cabinet run with doors, handles and a toe kick. Front faces +z. */
function cabinets(g, { x0, x1, z0, z1, top, doors = 4, color = 0x40524a }) {
  const body = colorMaterial(color, { roughness: 0.55, wear: 0.5, seed: 12 }), kick = colorMaterial(0x1d1d1d, { roughness: 0.8 });
  const w = x1 - x0, d = z1 - z0;
  g.add(place(mesh(rbox(w, top - 0.1, d - 0.05, 0.004, 1), body), (x0 + x1) / 2, 0.1 + (top - 0.1) / 2 - 0.02, (z0 + z1) / 2 - 0.025));
  g.add(place(mesh(rbox(w, 0.1, d - 0.1, 0.002, 1), kick), (x0 + x1) / 2, 0.05, (z0 + z1) / 2 - 0.05));
  const dw = w / doors, m = cafeMaterials();
  for (let i = 0; i < doors; i++) {
    const cx = x0 + dw * (i + 0.5);
    g.add(place(mesh(rbox(dw - 0.006, top - 0.15, 0.018, 0.003, 2), body), cx, 0.1 + (top - 0.15) / 2, z1 - 0.034));
    g.add(place(mesh(rbox(0.012, 0.12, 0.012, 0.004), m.steel), cx + (i % 2 ? -1 : 1) * (dw / 2 - 0.04), top - 0.16, z1 - 0.012));
  }
}

export async function create(ctx, o = {}) {
  const m = cafeMaterials(), g = new THREE.Group(), r = rng(o.seed ?? 21), C = CAFE;
  // ---- room shell
  const floorMat = await woodMaterial(ctx, 'wood_floor_worn', [3, 3], { clearcoat: 0.15, clearcoatRoughness: 0.5 });
  const floor = mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), floorMat, { cast: false }); floor.position.set(0, 0, 0.9); floor.name = 'floor'; g.add(floor);
  const plaster = colorMaterial(0xd9cdb8, { roughness: 0.92, wear: 0.3, seed: 14 }), plasterSide = colorMaterial(0x6f7d70, { roughness: 0.9, wear: 0.3, seed: 15 });
  g.add(place(mesh(new THREE.PlaneGeometry(4.8, C.ceiling), plaster, { cast: false }), 0, C.ceiling / 2, C.wallZ));
  // left wall in pieces around a window opening (z 0.25..1.75, y 0.95..2.4)
  for (const [z0, z1, y0, y1] of [[-2.1, 0.25, 0, C.ceiling], [1.75, 3.9, 0, C.ceiling], [0.25, 1.75, 0, 0.95], [0.25, 1.75, 2.4, C.ceiling]]) {
    g.add(place(mesh(new THREE.PlaneGeometry(z1 - z0, y1 - y0), plasterSide, { cast: false }), -2.4, (y0 + y1) / 2, (z0 + z1) / 2, 0, Math.PI / 2, 0));
  }
  for (const [z, w] of [[0.25, 0.12], [1.75, 0.12]]) g.add(place(mesh(new THREE.BoxGeometry(0.12, 1.45, 0.01), plasterSide), -2.46, 1.675, z));
  g.add(place(mesh(new THREE.PlaneGeometry(6, C.ceiling), plaster, { cast: false }), 2.4, C.ceiling / 2, 0.9, 0, -Math.PI / 2, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(4.8, C.ceiling), plaster, { cast: false }), 0, C.ceiling / 2, 3.9, 0, Math.PI, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(4.8, 6), colorMaterial(0x2a2a28, { roughness: 0.9 }), { cast: false }), 0, C.ceiling, 0.9, Math.PI / 2, 0, 0));
  for (const [x, ry] of [[-2.39, Math.PI / 2], [2.39, -Math.PI / 2]]) g.add(place(mesh(rbox(6, 0.1, 0.015, 0.003), colorMaterial(0x3a3026, { roughness: 0.6 })), x, 0.05, 0.9, 0, ry, 0));
  tileWall(g, { x0: -2.4, x1: 2.4, y0: C.top + 0.03, y1: 1.65, z: C.wallZ });
  // exposed conduit and a ceiling track along the back wall
  g.add(place(mesh(new THREE.CylinderGeometry(0.011, 0.011, 4.8, 10), m.steelDull), 0, 2.75, C.wallZ + 0.03, 0, 0, Math.PI / 2));

  // ---- back counter: cabinets, worktop, espresso machine, grinder, sink
  const topMat = await woodMaterial(ctx, 'wood_table_worn', [2.2, 0.6], { clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const B = C.back;
  cabinets(g, { x0: B.x[0], x1: B.x[1], z0: B.z[0], z1: B.z[1], top: C.top - 0.04, doors: 8, color: 0x3c4d45 });
  g.add(place(mesh(rbox(B.x[1] - B.x[0], 0.04, B.z[1] - B.z[0] + 0.02, 0.004, 2), topMat), (B.x[0] + B.x[1]) / 2, C.top - 0.02, (B.z[0] + B.z[1]) / 2 + 0.01));
  const bz = (B.z[0] + B.z[1]) / 2;
  const esp = espressoMachine({ seed: 3 }); place(esp, -0.85, C.top, bz + 0.02); g.add(esp);
  const gr = grinder(); place(gr, -0.25, C.top, bz, 0, -0.08, 0); g.add(gr);
  const knock = new THREE.Group(); knock.add(place(mesh(rbox(0.14, 0.12, 0.14, 0.012, 3), m.black), 0, 0.06, 0)); knock.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 12), m.rubber), 0, 0.11, 0, 0, 0, Math.PI / 2)); place(knock, -0.02, C.top, bz + 0.1); g.add(knock);
  for (const [x, z] of [[-1.35, bz + 0.12], [-1.42, bz - 0.05]]) { const p = milkPitcher(); place(p, x, C.top, z, 0, r() * 3, 0); g.add(p); }
  const sink = barSink(); place(sink, 0.75, C.top, bz + 0.03); g.add(sink);
  // drying mat with upturned mugs and glasses near the sink
  g.add(place(mesh(rbox(0.42, 0.006, 0.3, 0.003), colorMaterial(0x2c2c2a, { roughness: 0.9 })), 1.35, C.top + 0.003, bz));
  for (let i = 0; i < 5; i++) { const mg = mug({ mat: i % 2 ? 'ceramic' : 'ceramicSage' }); mg.rotation.set(Math.PI, r() * 6, 0); mg.position.set(1.2 + (i % 3) * 0.12, C.top + 0.006 + 0.092, bz - 0.07 + Math.floor(i / 3) * 0.13); g.add(mg); }
  for (let i = 0; i < 3; i++) { const j = storeJar({ r: 0.06, h: 0.2, fill: 0.55 - i * 0.12, content: ['beans', 'tea', 'sugar'][i], lid: i === 1 ? 'steel' : 'wood' }); place(j, 1.75 - i * 0.14, C.top, bz - 0.15); g.add(j); }
  // a few takeaway cups waiting upside down on the back counter, and a crumpled cloth
  for (let i = 0; i < 4; i++) { const c = paperCup({ wrap: i % 2 ? 'kraft' : 'white', seed: i }); c.rotation.x = Math.PI; c.position.set(-1.75 + i * 0.006, C.top + 0.112 + i * 0.028, bz + 0.15); g.add(c); }

  // ---- shelves on the back wall
  const shelfMat = colorMaterial(0x7a5636, { roughness: 0.55, wear: 0.4, seed: 18 });
  const shelves = [{ y: 1.42, x: [-0.15, 1.75] }, { y: 1.78, x: [-0.15, 1.75] }, { y: 1.42, x: [-1.95, -1.25] }];
  for (const s of shelves) {
    g.add(place(mesh(rbox(s.x[1] - s.x[0], 0.035, 0.24, 0.004, 2), shelfMat), (s.x[0] + s.x[1]) / 2, s.y - 0.0175, C.wallZ + 0.12));
    for (const bx of [s.x[0] + 0.15, s.x[1] - 0.15]) g.add(place(mesh(rbox(0.02, 0.12, 0.18, 0.003), m.black), bx, s.y - 0.095, C.wallZ + 0.1));
  }
  const sz = C.wallZ + 0.12;
  let x = shelves[0].x[0] + 0.06;
  const goods = [
    () => storeJar({ r: 0.05, h: 0.17, fill: 0.75, content: 'beans' }), () => storeJar({ r: 0.05, h: 0.17, fill: 0.4, content: 'tea' }),
    () => tin({ mat: 'tinGreen' }), () => tin({ mat: 'tinRed', h: 0.11 }), () => tin({ mat: 'tinCream', r: 0.04 }), () => tin({ mat: 'tinBlack', h: 0.15, r: 0.05 }),
    () => storeJar({ r: 0.045, h: 0.14, fill: 0.6, content: 'leaves', lid: 'steel' }), () => tin({ mat: 'tinGreen', r: 0.05, h: 0.1 }),
  ];
  for (let i = 0; x < shelves[0].x[1] - 0.08; i++) { // lower long shelf: jars and tins, a gap now and then
    if (r() < 0.12) { x += 0.08; continue; }
    const it = goods[Math.floor(r() * goods.length)](); place(it, x + 0.05, shelves[0].y, sz + r.range(-0.04, 0.03), 0, r() * 6, 0); g.add(it); x += 0.11 + r() * 0.02;
  }
  x = shelves[1].x[0] + 0.05;
  const syr = ['syrupA', 'syrupB', 'syrupC', 'syrupA', 'syrupB'];
  for (let i = 0; i < 7; i++) { const b = syrupBottle({ syrup: syr[i % 5], pump: i < 5, h: 0.3 - (i % 2) * 0.02 }); place(b, x + 0.04, shelves[1].y, sz + r.range(-0.03, 0.03), 0, r() * 6, 0); g.add(b); x += 0.085; }
  x += 0.05;
  for (let i = 0; i < 6; i++) { const mg = mug({ mat: i % 3 === 1 ? 'ceramicSage' : 'ceramic' }); place(mg, x + 0.05 + (i % 3) * 0.1, shelves[1].y + Math.floor(i / 3) * 0.093, sz + (i % 2) * 0.01, 0, r() * 6, 0); g.add(mg); }
  x += 0.35;
  const pl = pottedPlant({ seed: 4, trail: 0.35 }); place(pl, x + 0.07, shelves[1].y, sz); g.add(pl);
  for (let i = 0; i < 3; i++) { const t = tin({ mat: ['tinCream', 'tinBlack', 'tinRed'][i], h: 0.1, r: 0.04 }); place(t, x + 0.25 + i * 0.1, shelves[1].y, sz); g.add(t); }
  for (let i = 0; i < 4; i++) { const j = storeJar({ r: 0.05, h: 0.16, fill: 0.5 + 0.1 * i, content: i % 2 ? 'tea' : 'beans' }); place(j, -1.88 + i * 0.16, shelves[2].y, sz); g.add(j); }

  // ---- menu board above the left shelves
  const mb = menuBoard({ w: 1.15, h: 0.62 }); place(mb, -0.95, 2.15, C.wallZ); g.add(mb);

  // ---- front counter: fluted customer face, worn wood top
  const F = C.front, fx = (F.x[0] + F.x[1]) / 2, fw = F.x[1] - F.x[0];
  const flute = colorMaterial(0x31443c, { roughness: 0.5, wear: 0.6, seed: 22 });
  g.add(place(mesh(rbox(fw - 0.04, C.top - 0.14, F.z[1] - F.z[0] - 0.06, 0.004, 1), colorMaterial(0x2b2b29, { roughness: 0.8 })), fx, 0.1 + (C.top - 0.14) / 2, (F.z[0] + F.z[1]) / 2));
  const fl = rbox(0.034, C.top - 0.16, 0.022, 0.011, 3);
  for (let xx = F.x[0] + 0.04; xx < F.x[1] - 0.03; xx += 0.036) g.add(place(mesh(fl, flute), xx, 0.1 + (C.top - 0.16) / 2 + 0.01, F.z[1] - 0.025));
  g.add(place(mesh(rbox(fw, 0.1, 0.02, 0.003), colorMaterial(0x1d1d1d, { roughness: 0.6, wear: 0.7, seed: 24 })), fx, 0.05, F.z[1] - 0.08));
  // brass foot rail on the customer side
  g.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.019, fw - 0.2, 20), m.brass), fx, 0.2, F.z[1] + 0.13, 0, 0, Math.PI / 2));
  for (const xx of [F.x[0] + 0.25, fx, F.x[1] - 0.25]) g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 10), m.brass), xx, 0.2, F.z[1] + 0.05, Math.PI / 2, 0, 0));
  const ftop = await woodMaterial(ctx, 'wood_table_worn', [2.6, 0.55], { clearcoat: 0.3, clearcoatRoughness: 0.4 });
  g.add(place(mesh(rbox(fw, 0.04, F.z[1] - F.z[0], 0.005, 2), ftop), fx, C.top - 0.02, (F.z[0] + F.z[1]) / 2));
  // end of counter, customer side: pastry case; far end: till, napkins, tip jar
  const pc = pastryCase({ seed: 6 }); place(pc, C.pastry.x, C.top, C.pastry.z); g.add(pc);
  const pos = posTablet(); place(pos, -1.38, C.top, 0.12, 0, 0.5, 0); g.add(pos);
  const nap = napkinDispenser(); place(nap, -1.42, C.top, -0.12, 0, 0.6, 0); g.add(nap);
  const tj = tipJar(); place(tj, 0.62, C.top, 0.21); g.add(tj);
  for (const [xx, zz, rr] of [[-1.05, 0.05, 0.031], [0.55, 0.16, 0.034], [-0.7, 0.22, 0.03]]) { const s = ringStain({ r: rr, broken: 0.55 + r() * 0.4 }); s.position.x = xx; s.position.z = zz; s.position.y += C.top; g.add(s); }

  // ---- customer side: stools at the counter, a window and a print on the side wall
  for (const [xx, zz, sd] of [[-0.75, 0.66, 1], [0.05, 0.7, 2], [0.85, 0.64, 3]]) { const st = barStool({ seed: sd }); st.position.set(xx, 0, zz); g.add(st); }
  const win = cafeWindow({ w: 1.5, h: 1.45 }); place(win, -2.4, 0.95, 1.0, 0, Math.PI / 2, 0); g.add(win);
  const pr = pottedPlant({ seed: 7, trail: 0.2 }); place(pr, -2.3, 0.95, 0.55); g.add(pr);
  const fp = framedPrint({ seed: 5 }); place(fp, -2.4, 1.65, -0.75, 0, Math.PI / 2, 0); g.add(fp);
  const fp2 = framedPrint({ w: 0.35, h: 0.45, seed: 8 }); place(fp2, -2.4, 1.55, -0.2, 0, Math.PI / 2, 0); g.add(fp2);

  // ---- pendant lamps over the front counter (emissive fixtures)
  for (const xx of [-0.85, 0.05, 0.95]) { const p = pendantLamp({ drop: C.ceiling - 2.0 - 0.12, r: 0.15 }); p.position.set(xx, 2.0, 0.0); g.add(p); }
  // two pendants over the back counter
  for (const xx of [-0.85, 0.9]) { const p = pendantLamp({ drop: C.ceiling - 2.25 - 0.12, r: 0.12 }); p.position.set(xx, 2.25, bz); g.add(p); }

  bakeStatic(g);
  const key = keyLight(0xffe2bc, 1.6, [0.5, 1.6, 0.9], { shadowRadius: 5 });
  const fill = new THREE.HemisphereLight(0xffe9cc, 0x4a3a2c, 0.35);
  const pend = [-0.85, 0.05, 0.95].map((xx) => { const l = new THREE.PointLight(0xffcf96, 1.3, 3.5, 2); l.position.set(xx, 1.96, 0); return l; });
  return {
    group: g, lights: [key, fill, ...pend],
    envMap: await envFromHDR(ctx, 'comfy_cafe_1k.hdr'), envIntensity: 0.55, envRotation: 0.6,
    background: new THREE.Color(0x2a2622), backgroundIntensity: 1, exposure: 1.0, floorY: 0,
    layout: { cell: { x: [-1.4, 1.3], z: [-1.1, 0.3] }, cafe: C },
  };
}
