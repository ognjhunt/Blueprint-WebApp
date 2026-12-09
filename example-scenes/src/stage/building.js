// Backdrops: 'site' (small warehouse packing lane) and 'studio' (paper-coloured sweep).
import * as THREE from 'three';
import { materials } from './materials.js';
import { rbox, mesh, place, carton } from './geometry.js';
import { makeTote, fillTote, itemInstances } from './props.js';
import * as T from './textures.js';
import { rng } from './rng.js';

export function floor(textures, { size = 40 } = {}) {
  let [diff, nor, rough] = textures;
  { // desaturate and cool the warm source photo toward a sealed grey concrete
    const img = diff.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); const d = ctx.getImageData(0, 0, c.width, c.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) { const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; a[i] = l * 0.97 + a[i] * 0.08 - 6; a[i + 1] = l * 0.98 + a[i + 1] * 0.08 - 5; a[i + 2] = l * 1.0 + a[i + 2] * 0.08 - 3; }
    ctx.putImageData(d, 0, 0); diff = new THREE.CanvasTexture(c);
  }
  for (const t of [diff, nor, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(size / 2.5, size / 2.5); t.anisotropy = 8; }
  diff.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xc4c6c6, map: diff, normalMap: nor, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: rough, roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.32 });
  const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'floor';
  return m;
}

function tapeLine(mat, x0, z0, x1, z1, w = 0.05) {
  const len = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(w, len); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, 0.0012, (z0 + z1) / 2); m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
  m.receiveShadow = true; return m;
}

/** Pallet-rack bay rows with cartons and totes, high-bay lights, walls. */
export function site() {
  const m = materials(), g = new THREE.Group(), r = rng(7);
  const ft = T.floorTape(), tapeMat = new THREE.MeshStandardMaterial({ map: ft.map, alphaMap: ft.alphaMap, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  const ftW = T.floorTape([222, 222, 214]), tapeW = new THREE.MeshStandardMaterial({ map: ftW.map, alphaMap: ftW.alphaMap, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  // cell outline (yellow) and walkway (white)
  const cx0 = -1.55, cx1 = 1.55, cz0 = -1.55, cz1 = 0.75;
  for (const [a, b, c, d] of [[cx0, cz0, cx1, cz0], [cx1, cz0, cx1, cz1], [cx1, cz1, cx0, cz1], [cx0, cz1, cx0, cz0]]) g.add(tapeLine(tapeMat, a, b, c, d));
  g.add(tapeLine(tapeW, -8, 1.6, 8, 1.6, 0.08)); g.add(tapeLine(tapeW, -8, -2.25, 8, -2.25, 0.08));

  // racking rows behind the station (z = -3.0 and -6.2), facing +z
  const cartonMats = { board: m.board, boardInside: m.boardInside, tape: m.tape, label: m.label };
  const closedBox = (w, h, d) => { const b = new THREE.Group(); b.add(place(mesh(rbox(w, h, d, 0.004, 1), m.board), 0, h / 2, 0)); const t = mesh(new THREE.BoxGeometry(0.05, 0.0008, d + 0.002), m.tape, { cast: false }); place(t, 0, h + 0.0004, 0); b.add(t); return b; };
  const rows = [{ z: -3.0, depth: 0.9 }, { z: -6.4, depth: 0.9 }];
  const stockItems = [];
  for (const row of rows) {
    const bays = 6, bayW = 2.7, x0 = -bays * bayW / 2, levels = [0.15, 1.45, 2.75, 4.05], H = 5.2;
    for (let b = 0; b <= bays; b++) for (const dz of [0, -row.depth]) {
      const u = mesh(rbox(0.08, H, 0.06, 0.006, 1), m.rackUpright); place(u, x0 + b * bayW, H / 2, row.z + dz); g.add(u);
      const bp = mesh(rbox(0.15, 0.01, 0.15, 0.003), m.rackUpright); place(bp, x0 + b * bayW, 0.005, row.z + dz); g.add(bp);
    }
    for (let b = 0; b < bays; b++) for (const ly of levels) {
      for (const dz of [0, -row.depth]) { const bm = mesh(rbox(bayW - 0.08, 0.11, 0.05, 0.006, 1), m.rackBeam); place(bm, x0 + (b + 0.5) * bayW, ly, row.z + dz); g.add(bm); }
      const deck = mesh(rbox(bayW - 0.1, 0.02, row.depth, 0.004, 1), m.wireDeck); place(deck, x0 + (b + 0.5) * bayW, ly + 0.065, row.z - row.depth / 2); g.add(deck);
      // stock on the level
      let x = x0 + b * bayW + 0.08;
      while (x < x0 + (b + 1) * bayW - 0.5) {
        const kind = r();
        if (kind < 0.62) {
          const w = r.range(0.3, 0.55), h = r.range(0.2, 0.45), d = r.range(0.35, 0.7);
          const stack = h < 0.4 && r() < 0.6 ? 2 : 1;
          for (let s = 0; s < stack; s++) { const c = closedBox(w, h, d); place(c, x + w / 2, ly + 0.075 + s * h, row.z - 0.08 - d / 2 + r.range(-0.03, 0.03), 0, r.range(-0.04, 0.04), 0); g.add(c); }
          x += w + r.range(0.03, 0.12);
        } else if (kind < 0.85) {
          for (let s = 0; s < 2; s++) { const t = makeTote(r() < 0.5 ? m.tote : m.toteGrey, { low: true }); place(t, x + 0.21, ly + 0.075 + s * 0.155, row.z - 0.25, 0, 0, 0); g.add(t); }
          x += 0.46;
        } else x += r.range(0.3, 0.7);
      }
    }
  }
  // walls
  const back = mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }); place(back, 0, 4.5, -9.5); g.add(back);
  m.wall.map.repeat.set(30 / 4, 9 / 4);
  const low = mesh(rbox(30, 1.2, 0.2, 0.02), m.wallLow); place(low, 0, 0.6, -9.4); g.add(low);
  const side = mesh(new THREE.PlaneGeometry(26, 9), m.wall, { cast: false }); place(side, -9, 4.5, -2, 0, Math.PI / 2, 0); g.add(side);
  const side2 = side.clone(); place(side2, 9, 4.5, -2, 0, -Math.PI / 2, 0); g.add(side2);
  const frontWall = mesh(new THREE.PlaneGeometry(30, 9), m.wall, { cast: false }); place(frontWall, 0, 4.5, 8, 0, Math.PI, 0); g.add(frontWall);
  for (let i = 0; i < 5; i++) { const w = mesh(new THREE.PlaneGeometry(3.2, 1.1), m.window, { cast: false }); place(w, -8.98, 6.3, -7 + i * 3.6, 0, Math.PI / 2, 0); g.add(w); }
  for (let i = 0; i < 6; i++) { const w = mesh(new THREE.PlaneGeometry(3.0, 1.0), m.window, { cast: false }); place(w, -12 + i * 4.8, 6.6, -9.48); g.add(w); }
  // ceiling, high-bay lights
  const ceil = mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 0.9 }), { cast: false }); place(ceil, 0, 8.5, -2, Math.PI / 2, 0, 0); g.add(ceil);
  for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 1; iz++) {
    const lx = ix * 3.6, lz = iz * 3.4 - 1.5;
    const body = mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.12, 24), m.blackPlastic, { cast: false }); place(body, lx, 7.2, lz); g.add(body);
    const lens = mesh(new THREE.CircleGeometry(0.22, 24), m.lamp, { cast: false }); place(lens, lx, 7.139, lz, Math.PI / 2, 0, 0); g.add(lens);
    const rod = mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 6), m.steelPaint, { cast: false }); place(rod, lx, 7.9, lz); g.add(rod);
  }
  // a pallet with wrapped cartons in the aisle to the right, and a pallet jack-free empty pallet on the left
  const pallet = (x, z, ry) => {
    const p = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x9c7e58, roughness: 0.85 });
    for (let i = -2; i <= 2; i++) p.add(place(mesh(rbox(1.2, 0.022, 0.1, 0.003), wood), 0, 0.133, i * 0.22));
    for (const s of [-1, 0, 1]) p.add(place(mesh(rbox(1.2, 0.1, 0.1, 0.004), wood), 0, 0.072, s * 0.45));
    for (let i = -2; i <= 2; i++) p.add(place(mesh(rbox(1.2, 0.022, 0.1, 0.003), wood), 0, 0.011, i * 0.22));
    place(p, x, 0, z, 0, ry, 0); g.add(p); return p;
  };
  const p1 = pallet(3.4, -1.2, 0.08);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) { const c = closedBox(0.56, 0.36, 0.38); place(c, -0.29 + i * 0.58, 0.144 + k * 0.36, -0.2 + j * 0.4); p1.add(c); }
  pallet(-3.5, -1.0, -0.05);
  return g;
}

export function studio() {
  const m = materials(), g = new THREE.Group();
  // cyclorama sweep: floor + quarter-cylinder cove + back wall
  const R = 2.5, depth = -3.2;
  const fl = mesh(new THREE.PlaneGeometry(30, 12), m.studio, { cast: false }); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.001, depth + 6); g.add(fl);
  const cove = mesh(new THREE.CylinderGeometry(R, R, 30, 48, 1, true, Math.PI, Math.PI / 2), m.studio, { cast: false });
  cove.rotation.z = Math.PI / 2; cove.position.set(0, R, depth); cove.material.side = THREE.DoubleSide; g.add(cove);
  const wall = mesh(new THREE.PlaneGeometry(30, 12), m.studio, { cast: false }); wall.position.set(0, R + 6, depth - R); g.add(wall);
  return g;
}
