// Place: a high-wire tomato glasshouse (Venlo type). Twin heating-pipe rails in each path, white ground sheet
// with dirt and fallen leaves, hanging gutters with slabs and drip lines, crop wires at 4.15 m, a glass roof on
// white trellis girders with folded screen bundles and lamp fittings, stacked harvest crates on the concrete
// main path at the row end. The two crop rows either side of the path at x = 0 are left to the scene
// (layout.nearRows); the rows behind them are built here. Light: overcast sky (Poly Haven, CC0).
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial } from '../props/wear.js';
import {
  heatingPipeRail, hangingGutter, tomatoPlantPlan, buildCropRow, harvestCrate, cropMaterials, leafVariants, fruitGeometry, mergeAll, rod, galv,
} from '../props/greenhouse.js';
import { concreteFloor, keyLight, envFromHDR, loadHDR } from './common.js';

export const HDRI = 'kloofendal_overcast_puresky_1k.hdr';
export const LAYOUT = {
  paths: [-1.6, 0, 1.6], gauge: 0.55, railY: 0.115, railR: 0.0255,
  gutters: [-2.4, -0.8, 0.8, 2.4], gutterTop: 0.6, wireY: 4.15,
  nearRows: [{ x: -0.55, gutterX: -0.8, side: 1 }, { x: 0.55, gutterX: 0.8, side: -1 }],
  backRows: [{ x: -1.05, gutterX: -0.8, side: -1 }, { x: 1.05, gutterX: 0.8, side: 1 }, { x: -2.15, gutterX: -2.4, side: 1 }, { x: 2.15, gutterX: 2.4, side: -1 }],
  rowZ: [-14, 5], trussY: 5.4, mainPathZ: -14.6, gableZ: -18.5,
};

/** Off-white woven ground sheet with dirt, water marks and a worn band along the path (4 x 4 m tile). */
function sheetTexture(seed = 3) {
  const W = 1024, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = '#dedcd3'; g.fillRect(0, 0, W, W);
  g.globalAlpha = 0.05; g.strokeStyle = '#8f8b80'; g.lineWidth = 1;
  for (let i = 0; i < W; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, W); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke(); }
  const blob = (x, y, rad, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  for (let i = 0; i < 260; i++) blob(r() * W, r() * W, 6 + r() * 70, 'rgba(110,96,72,A)', 0.05 + 0.12 * r());
  for (let i = 0; i < 90; i++) blob(r() * W, r() * W, 20 + r() * 90, 'rgba(150,150,140,A)', 0.06 + 0.08 * r()); // dried water marks
  for (let i = 0; i < 900; i++) { g.globalAlpha = 0.15 + 0.4 * r(); g.fillStyle = r() < 0.6 ? '#6d5d44' : '#4a4a3e'; g.fillRect(r() * W, r() * W, 1 + r() * 3, 1 + r() * 3); } // grit
  g.globalAlpha = 0.07; g.fillStyle = '#5c5040'; // worn bands where people and trolleys go (along v)
  for (const u of [0.5]) for (let y = 0; y < W; y += 2) g.fillRect(u * W - 40 + 12 * Math.sin(y * 0.02) + r() * 4, y, 80, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function groundSheet({ x0, x1, z0, z1 }) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.PlaneGeometry(w, d, Math.round(w * 10), Math.round(d * 10)); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // folds and creases, a few mm
    const x = p.getX(i), z = p.getZ(i);
    const y = 0.004 + 0.0025 * Math.sin(x * 7.1 + Math.sin(z * 0.9) * 2) * Math.sin(z * 2.3 + x) + 0.0015 * Math.sin(z * 13 + x * 3) + 0.003 * Math.max(0, Math.sin(x * 2.2 - z * 0.4)) ** 6;
    p.setY(i, y);
  }
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - x0) / 4, (p.getZ(i) - z0) / 4);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ name: 'groundSheet', map: sheetTexture(), roughness: 0.62, sheen: 0.2, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff) }));
  m.receiveShadow = true; m.name = 'groundSheet'; return m;
}

/** Venlo roof, trellis girders, columns, screens, lamps, crop wires, gable. */
function structure(L) {
  const white = colorMaterial(0xe6e7e3, { roughness: 0.45, metalness: 0.2, wear: 0.3, seed: 21 }), alu = colorMaterial(0xbfc4c6, { roughness: 0.35, metalness: 0.8 });
  const g = new THREE.Group(), W = [], A = [], S = [], Lm = [], Lr = [], Wire = [];
  const xs = [-8, 8], zs = [L.gableZ, 9];
  for (let z = -18; z <= 9; z += 4.5) {
    // lattice trellis girder along x: chords and diagonals (square tubes)
    for (const y of [L.trussY, L.trussY + 0.5]) W.push(new THREE.BoxGeometry(xs[1] - xs[0], 0.05, 0.05).translate(0, y, z));
    for (let x = xs[0]; x < xs[1]; x += 0.5) W.push(rod([x, L.trussY, z], [x + 0.5, L.trussY + 0.5, z], 0.012, 4), rod([x + 0.5, L.trussY + 0.5, z], [x + 0.5, L.trussY, z], 0.01, 4));
    for (const x of [-4, 4]) W.push(new THREE.BoxGeometry(0.09, L.trussY + 0.55, 0.09).translate(x, (L.trussY + 0.55) / 2, z), new THREE.BoxGeometry(0.2, 0.01, 0.2).translate(x, 0.005, z));
    // folded energy screen bundle under the girder
    S.push(rbox(xs[1] - xs[0], 0.11, 0.09, 0.03, 1).translate(0, L.trussY - 0.08, z + 0.06));
  }
  // roof: gutters along z at x = +-2, +-6, ridges at 0, +-4, +-8; glass and glazing bars
  const gutY = L.trussY + 0.56, ridgeY = gutY + 0.85, glass = [];
  for (const x of [-6, -2, 2, 6]) W.push(new THREE.BoxGeometry(0.22, 0.12, zs[1] - zs[0]).translate(x, gutY, (zs[0] + zs[1]) / 2));
  for (let xr = -8; xr <= 8; xr += 4) {
    A.push(new THREE.BoxGeometry(0.06, 0.06, zs[1] - zs[0]).translate(xr, ridgeY, (zs[0] + zs[1]) / 2));
    for (const s of [-1, 1]) {
      const xg = xr + s * 2; if (Math.abs(xg) > 8.01) continue;
      const len = Math.hypot(2, ridgeY - gutY), ang = Math.atan2(ridgeY - gutY, 2) * -s;
      const pane = new THREE.PlaneGeometry(len, zs[1] - zs[0]); pane.rotateX(-Math.PI / 2); pane.rotateZ(ang); pane.translate((xr + xg) / 2, (ridgeY + gutY) / 2 + 0.02, (zs[0] + zs[1]) / 2); glass.push(pane);
      for (let z = zs[0]; z <= zs[1]; z += 1.125) { const b = new THREE.BoxGeometry(len, 0.045, 0.03); b.rotateZ(ang); b.translate((xr + xg) / 2, (ridgeY + gutY) / 2, z); A.push(b); }
    }
  }
  // gable wall at the far end: posts, rails, glass
  for (let x = -8; x <= 8; x += 1.0) A.push(new THREE.BoxGeometry(0.05, gutY, 0.06).translate(x, gutY / 2, L.gableZ));
  for (const y of [0.4, 2.2, 4.0]) A.push(new THREE.BoxGeometry(16, 0.05, 0.06).translate(0, y, L.gableZ));
  const gp = new THREE.PlaneGeometry(16, gutY); gp.translate(0, gutY / 2, L.gableZ - 0.02); glass.push(gp);
  W.push(new THREE.BoxGeometry(16, 0.4, 0.15).translate(0, 0.2, L.gableZ - 0.05)); // low plinth
  // crop wires (2.5 mm) along every row line, held up by hangers from the girders
  const wireXs = [-2.65, -2.15, -1.05, -0.55, 0.55, 1.05, 2.15, 2.65];
  for (const x of wireXs) {
    Wire.push(new THREE.CylinderGeometry(0.00125, 0.00125, L.rowZ[1] - L.rowZ[0] + 1.2, 4, 1, true).rotateX(Math.PI / 2).translate(x, L.wireY, (L.rowZ[0] + L.rowZ[1]) / 2));
    for (let z = -13.5; z <= 4.5; z += 4.5) Wire.push(rod([x, L.wireY, z], [x, L.trussY, z], 0.0015, 3));
  }
  // lamp fittings above the gutter lines (not lit: daylight)
  for (const x of [-2.4, -0.8, 0.8, 2.4]) for (let z = -13; z <= 6; z += 2.25) {
    const y = L.trussY - 0.45;
    Lm.push(rbox(0.3, 0.1, 0.13, 0.01, 1).translate(x, y + 0.06, z), rod([x - 0.12, y + 0.1, z], [x - 0.12, L.trussY, z], 0.002, 3), rod([x + 0.12, y + 0.1, z], [x + 0.12, L.trussY, z], 0.002, 3));
    const refl = new THREE.CylinderGeometry(0.2, 0.26, 0.09, 8, 1, true); refl.scale(1.1, 1, 0.7); refl.translate(x, y - 0.03, z); Lr.push(refl);
    Lm.push(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8).rotateZ(Math.PI / 2).translate(x, y - 0.04, z));
  }
  const add = (list, mat, cast = true) => { const m = new THREE.Mesh(mergeAll(list), mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  add(W, white); add(A, alu); add(S, colorMaterial(0xdedcd2, { roughness: 0.9 })); add(Lm, colorMaterial(0x8c9194, { roughness: 0.5, metalness: 0.3 }));
  add(Lr, new THREE.MeshStandardMaterial({ name: 'reflector', color: 0xd8dadb, roughness: 0.25, metalness: 1, side: THREE.DoubleSide })); add(Wire, galv());
  // glass: thin, slightly misted by condensation
  const gm = new THREE.MeshPhysicalMaterial({ name: 'glass', color: 0xffffff, roughness: 0.12, transmission: 1, thickness: 0.004, ior: 1.5, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const gl = new THREE.Mesh(mergeAll(glass), gm); gl.castShadow = false; gl.receiveShadow = false; gl.name = 'glass'; gl.userData.dynamic = true; g.add(gl);
  return g;
}

/** Stacks of harvest crates on the main path at the row end, a few with trusses on top. */
function crateStacks(L) {
  const g = new THREE.Group(), r = rng(44), colors = [0x2d4a35, 0x2d4a35, 0x24272a, 0x2d4a35];
  const stacks = [[-0.45, -15.15, 6, 0.04], [0.15, -15.25, 7, -0.03], [-0.45, -15.82, 5, 0.06], [0.2, -15.9, 4, 0.0], [0.85, -15.3, 3, 0.12], [-1.3, -15.6, 6, -0.05]];
  stacks.forEach(([x, z, n, yaw], k) => {
    for (let i = 0; i < n; i++) { const c = harvestCrate({ color: colors[(k + i) % 4], seed: k * 7 + i, wear: 0.4 + 0.3 * r() }); place(c, x + r.range(-0.012, 0.012), i * 0.175, z + r.range(-0.012, 0.012), 0, yaw + r.range(-0.03, 0.03), 0); g.add(c); }
  });
  return g;
}

export async function create(ctx, o = {}) {
  const L = { ...LAYOUT, ...o.layout }, g = new THREE.Group();
  const floor = await concreteFloor(ctx, { size: 60, tint: 0xb9b8b2 }); g.add(floor);
  g.add(groundSheet({ x0: -4.4, x1: 4.4, z0: L.rowZ[0] - 0.45, z1: 9 }));
  for (const x of L.paths) g.add(heatingPipeRail({ x, z0: L.rowZ[0] - 0.2, z1: 9, gauge: L.gauge, y: L.railY, r: L.railR, seed: 5 + x }));
  // header pipe across the row ends
  const hp = mesh(new THREE.CylinderGeometry(0.045, 0.045, 8.8, 16).rotateZ(Math.PI / 2), colorMaterial(0xcfd0ca, { roughness: 0.45, wear: 0.6, seed: 5 })); place(hp, 0, 0.12, L.rowZ[0] - 0.52); g.add(hp);
  for (const x of L.gutters) g.add(hangingGutter({ x, z0: L.rowZ[0] - 0.3, z1: 9, top: L.gutterTop, hangTo: L.trussY, seed: 9 + x }));
  g.add(structure(L));
  g.add(crateStacks(L));
  // rows behind the two near rows: far detail, plants every ~0.42 m
  const plans = [];
  L.backRows.forEach((row, ri) => {
    const r = rng(300 + ri);
    for (let z = L.rowZ[1]; z > L.rowZ[0] + 0.3; z -= r.range(0.36, 0.5)) plans.push(tomatoPlantPlan(5000 + ri * 1000 + Math.round(z * 10), { x: row.x + r.range(-0.03, 0.03), z, side: row.side, gutterX: row.gutterX, gutterTop: L.gutterTop, wireY: L.wireY, lean: 1, lod: 1, maxLeaves: 14 }));
  });
  const back = buildCropRow(plans, { drip: false }); back.group.name = 'backRows'; g.add(back.group);
  // fallen, wilting leaves and the odd dropped fruit on the sheet
  const M = cropMaterials(), lv = leafVariants(1), r = rng(77), leafM = new Map(), fallen = [];
  for (let i = 0; i < 140; i++) {
    const path = r.pick(L.paths), x = path + r.range(-0.75, 0.75), z = r.range(L.rowZ[0], 7);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0.012, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-0.08, 0.08), r() * Math.PI * 2, r.range(-0.08, 0.08), 'YXZ')), new THREE.Vector3(1, 0.28, 1).multiplyScalar(r.range(0.7, 1.05)));
    const k = Math.floor(r() * lv.length) + ':' + (r() < 0.55 ? 'leafWilt' : 'leafDead'); if (!leafM.has(k)) leafM.set(k, []); leafM.get(k).push(m);
  }
  for (const [k, list] of leafM) { const [v, mat] = k.split(':'); const im = new THREE.InstancedMesh(lv[Number(v)].geo, M[mat], list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = im.castShadow = true; g.add(im); }
  for (let i = 0; i < 14; i++) { const x = r.pick(L.paths) + r.range(-0.6, 0.6), z = r.range(L.rowZ[0], 6), rad = r.range(0.026, 0.031); const f = mesh(fruitGeometry(0), M.fruit[r() < 0.7 ? 6 : 2]); place(f, x, rad * 0.8 + 0.004, z, r.range(0, 3), r.range(0, 6), 1.4); f.scale.set(rad, rad * 0.92, rad); g.add(f); fallen.push(f); }
  bakeStatic(g);
  const key = keyLight(0xf4f2ec, 1.5, [0.35, 1.0, 0.2], { shadowRadius: 9 });
  const fill = new THREE.HemisphereLight(0xe9eef2, 0x9a9688, 0.25);
  const bg = await loadHDR(ctx, HDRI);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, HDRI), envIntensity: 1.0, envRotation: 0.6,
    background: bg, backgroundIntensity: 1.0, exposure: 1.0, floorY: 0,
    layout: { cell: { x: [-0.8, 0.8], z: [-1.5, 1.5] }, ...L },
  };
}
