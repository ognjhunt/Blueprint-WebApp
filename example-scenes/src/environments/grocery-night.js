// Place: a grocery aisle after closing. An open-front dairy multideck along one side (light grey, white price
// strips, a few yellow offer tags, shelf-edge light strips: most on, one dead, one dim; the far module's night blind pulled down),
// an island chest freezer with sliding glass lids down the aisle, a roll cage of crates, a gondola of dry
// goods across the aisle, polished concrete, the ceiling run over this aisle on and the far ones off, a green exit sign at the aisle end.
// The two working blocks (module 3, levels 1 and 3) are stocked here with their gaps (WORK_BLOCKS in grocery-night-layout.js).
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import {
  multideckCase, stockShelf, railTags, dairyInstances, groceryMaterials, chestFreezer, exitSign, linearPendant,
  rollCage, stockCrate, crateCups, CRATE, DAIRY, cardboardTray,
} from '../props/grocery.js';
import { colorMaterial } from '../props/wear.js';
import { concreteFloor, keyLight, envFromHDR } from './common.js';
import { CASE, WORK, WORK_BLOCKS, FREEZER } from './grocery-night-layout.js';

const PI = Math.PI;

/** The two working blocks of berry cups (see WORK_BLOCKS), each with its gaps. */
export function workShelfStock() {
  const list = [], r = rng(77);
  for (const W of WORK_BLOCKS) for (let i = 0; i < W.cols; i++) for (let k = W.firstFilled[i]; k < W.depth; k++) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(W.colX(i) + r.range(-0.002, 0.002), W.deckY, W.slotZ(k) + r.range(-0.002, 0.002)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.range(-0.05, 0.05), 0)), new THREE.Vector3(1, 1, 1));
    list.push({ kind: 'cup', variant: W.variant, matrix: m });
  }
  return list;
}

export async function create(ctx, o = {}) {
  const M = groceryMaterials(), g = new THREE.Group(), stock = [];
  const floor = await concreteFloor(ctx, { size: 30, tint: 0xb4b2ac }); g.add(floor);

  // ---- dairy case
  const cs = multideckCase({ modules: CASE.modules, width: CASE.width, depth: CASE.depth, decks: CASE.decks, blinds: CASE.blinds, dead: CASE.dead, dim: CASE.dim });
  const caseX = CASE.x0 + cs.length / 2; place(cs.group, caseX, 0, 0); g.add(cs.group);
  const plans = [ // per level: product kinds and stacking
    { kinds: ['jug', 'jug', 'carton'], stack: 1, fill: [0.4, 0.9] },
    { kinds: ['cup', 'cup', 'tub'], stack: 1, fill: [0.5, 1] },
    { kinds: ['tub', 'cup'], stack: 2, fill: [0.45, 1] },
    { kinds: ['carton', 'cup'], stack: 1, fill: [0.4, 0.95] },
    { kinds: ['bottle'], stack: 1, fill: [0.35, 0.9] },
  ];
  const tagsGroup = new THREE.Group();
  for (const sh of cs.shelves) {
    if (CASE.blinds.includes(sh.module)) continue;
    const work = WORK_BLOCKS.find((W) => sh.module === W.module && sh.level === W.level);
    const workX0 = work && work.colX(0) - caseX - 0.045, workX1 = work && work.colX(work.cols - 1) - caseX + 0.045;
    const P = plans[sh.level], s = stockShelf(sh, { seed: 100 + sh.module * 10 + sh.level, ...P, gapRate: sh.module === 2 ? 0.25 : 0.1, skip: work ? (cx) => cx > workX0 - 0.03 && cx < workX1 + 0.03 : null });
    stock.push(...s.list.map((it) => ({ ...it, matrix: new THREE.Matrix4().makeTranslation(caseX, 0, 0).multiply(it.matrix) })));
    if (sh.railZ) {
      const tags = s.tags;
      if (work) tags.push({ x: work.colX(0) - caseX + 0.02, variant: work.variant, kind: 'price' }, { x: work.colX(work.level === 1 ? 3 : 5) - caseX, variant: 0, kind: 'empty' });
      tagsGroup.add(railTags(sh, tags));
    }
  }
  place(tagsGroup, caseX, 0, 0); g.add(tagsGroup);
  stock.push(...workShelfStock());
  // small mess: a cup lying on its side at a shelf front, a tub pushed askew
  stock.push({ kind: 'cup', variant: 7, matrix: new THREE.Matrix4().compose(new THREE.Vector3(-1.62, 0.98 + 0.037, -0.17), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, PI / 2, 'YXZ')), new THREE.Vector3(1, 1, 1)) });
  stock.push({ kind: 'tub', variant: 3, matrix: new THREE.Matrix4().compose(new THREE.Vector3(1.06, 1.3, -0.24), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.0, 0.5, 0.06)), new THREE.Vector3(1, 1, 1)) });

  // ---- island chest freezer down the aisle, one lid slid open
  const fz = chestFreezer({ open: 0.45, seed: 4 }); place(fz.group, FREEZER.x, 0, FREEZER.z, 0, FREEZER.yaw, 0); g.add(fz.group);
  // a second freezer island further down
  const fz2 = chestFreezer({ open: 0, seed: 8 }); place(fz2.group, FREEZER.x - 2.1, 0, FREEZER.z, 0, 0, 0); g.add(fz2.group);

  // ---- roll cage with crates, parked against the case down the aisle
  const cage = rollCage({ seed: 3 }); place(cage, -3.45, 0, 0.62, 0, PI / 2 + 0.06, 0); g.add(cage);
  for (let s = 0; s < 3; s++) { const c = stockCrate({ worn: s === 1 }); place(c, -3.45 + (s - 1) * 0.004, cage.userData.shelves[0] + s * CRATE.stackPitch, 0.62 + (s % 2) * 0.01, 0, PI / 2 + 0.06 + s * 0.02, 0); g.add(c); }
  for (let s = 0; s < 2; s++) { const c = stockCrate({ worn: s === 0 }); place(c, -3.45, cage.userData.shelves[1] + s * CRATE.stackPitch, 0.64, 0, PI / 2 + 0.03, 0); g.add(c); }
  { const f = crateCups(12, { variant: 2 }); const crate = new THREE.Group(); place(crate, -3.45, cage.userData.shelves[1] + CRATE.stackPitch, 0.64, 0, PI / 2 + 0.03, 0); crate.updateMatrix();
    for (const it of f.list) stock.push({ ...it, matrix: crate.matrix.clone().multiply(it.matrix) }); }

  // ---- a gondola of dry goods across the aisle (backs onto the far wall), facing -z
  const gond = new THREE.Group(), gm = colorMaterial(0xc9cccd, { roughness: 0.5, metalness: 0.15 });
  const GX = [-7.5, 4.5], GZ = 3.05, GH = 1.85;
  gond.add(place(mesh(rbox(GX[1] - GX[0], GH, 0.03, 0.004), gm), (GX[0] + GX[1]) / 2, GH / 2, GZ + 0.4));
  gond.add(place(mesh(rbox(GX[1] - GX[0], 0.12, 0.42, 0.004), gm), (GX[0] + GX[1]) / 2, 0.06, GZ + 0.2));
  const boxMats = [0xb8452e, 0xd8c8a0, 0x2f5f8a, 0xe2b03a, 0x4a7a3a, 0xeae6dc, 0x6a3a5a].map((c, i) => colorMaterial(c, { roughness: 0.6, seed: i }));
  const boxGeo = rbox(1, 1, 1, 0.01, 1), byMat = boxMats.map(() => []), rb = rng(55);
  for (const y of [0.12, 0.52, 0.92, 1.32]) {
    gond.add(place(mesh(rbox(GX[1] - GX[0], 0.02, 0.4, 0.003), gm), (GX[0] + GX[1]) / 2, y - 0.01, GZ + 0.2));
    gond.add(place(mesh(rbox(GX[1] - GX[0], 0.035, 0.012, 0.003), M.rail), (GX[0] + GX[1]) / 2, y - 0.012, GZ - 0.006));
    let x = GX[0] + 0.02;
    while (x < GX[1] - 0.3) {
      const w = rb.range(0.06, 0.2), h = rb.range(0.12, 0.3), d = rb.range(0.06, 0.2), n = 2 + Math.floor(rb() * 5), mi = Math.floor(rb() * boxMats.length);
      for (let i = 0; i < n; i++) for (let k = 0; k < Math.floor(0.36 / d); k++) if (rb() > 0.08) byMat[mi].push(new THREE.Matrix4().compose(new THREE.Vector3(x + w * (i + 0.5), y + h / 2, GZ + 0.02 + d * (k + 0.5)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rb.range(-0.04, 0.04), 0)), new THREE.Vector3(w - 0.003, h, d - 0.003)));
      x += n * w + 0.01;
    }
  }
  byMat.forEach((arr, i) => { const im = new THREE.InstancedMesh(boxGeo, boxMats[i], arr.length); arr.forEach((m4, k) => im.setMatrixAt(k, m4)); im.castShadow = im.receiveShadow = true; im.name = 'dry_goods_' + i; gond.add(im); });
  g.add(gond);

  // ---- building: walls, ceiling, pendants (most off), exit sign at the aisle end
  const wallM = colorMaterial(0x4a4c4f, { roughness: 0.85 }), ceilM = colorMaterial(0x1c1d1f, { roughness: 0.9 });
  g.add(place(mesh(new THREE.PlaneGeometry(16, 4.6), wallM, { cast: false }), -1.5, 2.3, -0.75));           // wall behind the case
  g.add(place(mesh(new THREE.PlaneGeometry(6, 4.6), wallM, { cast: false }), -8.2, 2.3, 1.6, 0, PI / 2, 0)); // aisle end wall
  g.add(place(mesh(new THREE.PlaneGeometry(6, 4.6), wallM, { cast: false }), 6.5, 2.3, 1.6, 0, -PI / 2, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(16, 4.6), wallM, { cast: false }), -1.5, 2.3, 4.2, 0, PI, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(16, 6), ceilM, { cast: false }), -1.5, 4.4, 1.6, PI / 2, 0, 0));
  // a door at the aisle end, the exit sign above it
  g.add(place(mesh(rbox(0.06, 2.1, 1.0, 0.01), colorMaterial(0x6a6e72, { roughness: 0.5, metalness: 0.4, wear: 0.5, seed: 4 })), -8.17, 1.05, 1.5));
  const ex = exitSign(); place(ex, -8.15, 2.45, 1.5, 0, PI / 2, 0); g.add(ex);
  // ceiling pendants: the run over the work aisle is on, one further down at night level, the far ones off
  const fixtures = [...cs.fixtures, ex.userData.face];
  for (const [x, on, dim] of [[-6.2, false, false], [-3.6, false, true], [-1.0, true, false], [1.6, true, false], [4.2, false, false]]) {
    const p = linearPendant({ on, dim, len: 1.5, drop: 1.0 }); place(p, x, 3.3, 1.5); g.add(p); if (on || dim) fixtures.push(p.userData.diffuser);
  }

  // ---- floor clutter: a torn shrink tray, a plastic band
  const tray = cardboardTray(); place(tray, -1.2, 0, 0.95, 0, 0.5, 0); g.add(tray);
  g.add(place(mesh(rbox(0.6, 0.0012, 0.012, 0.0005), colorMaterial(0xd8d2c0, { roughness: 0.4 }), { cast: false }), -0.95, 0.0008, 1.25, 0, 0.9, 0));

  g.add(dairyInstances(stock, { name: 'case_stock' }));
  bakeStatic(g);
  // baking merges meshes per material, so mark the merged glowing meshes as fixtures by material
  const glowing = new Set(fixtures.map((f) => f.material));
  const fixtureMeshes = [];
  g.traverse((o) => { if (o.isMesh && glowing.has(o.material)) { o.userData.fixture = true; fixtureMeshes.push(o); } });

  // lights for the live view (the path tracer lights the place from the fixtures and the HDRI)
  const key = keyLight(0xaebbd6, 0.55, [-0.6, 1.0, 0.9], { shadowRadius: 5 });
  const fill = new THREE.HemisphereLight(0x7d8fb4, 0x2a2826, 0.16);
  const shelfGlow = new THREE.PointLight(0xe6eeff, 1.1, 2.6, 1.6); shelfGlow.position.set(0.45, 0.93, 0.02);
  const shelfGlow2 = new THREE.PointLight(0xe6eeff, 1.0, 3.0, 1.6); shelfGlow2.position.set(-1.6, 1.35, 0.4);
  const exitGlow = new THREE.PointLight(0x3fd27a, 0.5, 2.5, 2); exitGlow.position.set(-7.8, 2.45, 1.5);
  // live stand-ins for the lit pendants over the work aisle and the dim one further down
  const runA = new THREE.PointLight(0xeef2fa, 5.0, 6.5, 1.4); runA.position.set(-1.0, 2.2, 1.1);
  const runB = new THREE.PointLight(0xeef2fa, 5.0, 6.5, 1.4); runB.position.set(1.6, 2.2, 1.1);
  const runC = new THREE.PointLight(0xc8d4ea, 1.6, 4.5, 1.6); runC.position.set(-3.6, 2.2, 1.2);
  return {
    group: g, lights: [key, fill, shelfGlow, shelfGlow2, exitGlow, runA, runB, runC],
    envMap: await envFromHDR(ctx, 'unfinished_office_night_1k.hdr'), envIntensity: 0.32, envRotation: 0.6,
    background: new THREE.Color(0x0b0c0e), backgroundIntensity: 1, exposure: 1.0, floorY: 0,
    layout: { cell: { x: [-0.65, 1.05], z: [0.05, 1.0] }, work: WORK, case: CASE, fixtures: fixtureMeshes },
  };
}
