// Place: a food-assembly room in a prepared-meals plant. White insulated wall panels on a concrete curb,
// insulated ceiling with sealed LED fittings and a unit cooler, a sealed grey floor with a trench drain and
// water marks; along the walls a hand-wash sink, a hose reel, speed racks of sheet pans, cases on a dunnage
// rack, a pedal bin, a gown on a hook, glove boxes, a squeegee and a clipboard. The line itself (belt,
// stations, pans) belongs to the scene. Light: Poly Haven "Hospital Room" (CC0) plus one soft key.
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { closedCarton, colorMaterial, wearMap } from '../props/index.js';
import {
  stainless, speedRack, handSink, hoseReel, squeegee, clipboard, gownOnHook, gloveBoxes, pedalBin, dunnageRack, trenchDrain, puddle, hotelPan, panLid,
} from '../props/food-plant.js';
import { concreteFloor, keyLight, envFromHDR } from './common.js';

/** Room extent and fixed features, in metres (scene x along the line, -z toward the back wall). */
export const ROOM = { x: [-5.6, 3.6], z: [-1.8, 3.2], h: 3.4, drainZ: -1.02, drainW: 0.16 };

function floorPiece(mat, x0, x1, z0, z1) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 40 + 0.5, -p.getZ(i) / 40 + 0.5);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}

/** A wall of insulated panels from a to b (on the floor plan), facing `normal` side, with a 4 mm joint. */
function panelWall(g, mats, { from, to, h, curb = 0.15 }) {
  const [x0, z0] = from, [x1, z1] = to, len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), n = Math.ceil(len / 1.15), pw = len / n;
  const wall = new THREE.Group(); wall.position.set(x0, 0, z0); wall.rotation.y = yaw; g.add(wall);
  for (let i = 0; i < n; i++) {
    wall.add(place(mesh(rbox(pw - 0.004, h - curb, 0.08, 0.003, 1), mats.panel, { cast: false }), (i + 0.5) * pw, curb + (h - curb) / 2, -0.04));
    wall.add(place(mesh(new THREE.BoxGeometry(0.01, h - curb, 0.01), mats.joint, { cast: false }), i * pw, curb + (h - curb) / 2, -0.004));
  }
  wall.add(place(mesh(rbox(len, curb, 0.12, 0.02, 2), mats.curb), len / 2, curb / 2, -0.02)); // coved concrete curb
  return wall;
}

export async function create(ctx, o = {}) {
  const g = new THREE.Group(), R = ROOM, [X0, X1] = R.x, [Z0, Z1] = R.z;
  const mats = {
    panel: new THREE.MeshPhysicalMaterial({ name: 'wallPanel', color: 0xf0f1ef, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    joint: colorMaterial(0xb9bcbc, { roughness: 0.7 }),
    curb: new THREE.MeshPhysicalMaterial({ name: 'curb', color: 0xa9adae, roughness: 1, roughnessMap: wearMap(61, 0.8, 0.5), clearcoat: 0.2 }),
    ceiling: colorMaterial(0xe9eae8, { roughness: 0.6 }),
  };
  // sealed grey floor in two pieces either side of the trench drain
  const base = await concreteFloor(ctx, { size: 40, tint: 0xb9bcbd });
  const floorMat = base.material.clone(); floorMat.clearcoat = 0.55; floorMat.clearcoatRoughness = 0.22;
  const dz0 = R.drainZ - R.drainW / 2, dz1 = R.drainZ + R.drainW / 2;
  g.add(floorPiece(floorMat, X0, X1, Z0, dz0), floorPiece(floorMat, X0, X1, dz1, Z1));
  const drain = trenchDrain({ x0: X0 + 0.15, x1: X1 - 0.15, w: R.drainW }); drain.position.z = R.drainZ; g.add(drain);

  // walls: back (z = Z0), left (x = X0), right (x = X1), front (z = Z1, behind the camera)
  panelWall(g, mats, { from: [X0, Z0], to: [X1, Z0], h: R.h });
  panelWall(g, mats, { from: [X0, Z1], to: [X0, Z0], h: R.h });
  panelWall(g, mats, { from: [X1, Z0], to: [X1, Z1], h: R.h });
  panelWall(g, mats, { from: [X1, Z1], to: [X0, Z1], h: R.h });
  // ceiling panels with joints
  for (let x = X0; x < X1 - 0.01; x += 1.15) g.add(place(mesh(rbox(1.146, 0.08, Z1 - Z0, 0.003, 1), mats.ceiling, { cast: false }), x + 0.575, R.h + 0.04, (Z0 + Z1) / 2));
  // sealed linear LED fittings (real emissive meshes)
  const housing = colorMaterial(0xf2f2f0, { roughness: 0.45 });
  const diffuser = new THREE.MeshStandardMaterial({ name: 'ledDiffuser', color: 0xffffff, emissive: 0xf4f7ff, emissiveIntensity: 7, roughness: 0.6 });
  for (const lx of [-4.2, -2.4, -0.6, 1.2, 3.0]) for (const lz of [-0.9, 0.6, 2.1]) {
    const f = new THREE.Group(); f.position.set(lx, R.h - 0.075, lz); f.userData.fixture = true;
    f.add(mesh(rbox(1.27, 0.07, 0.11, 0.02), housing, { cast: false }));
    const d = mesh(rbox(1.2, 0.012, 0.08, 0.005), diffuser, { cast: false }); d.position.y = -0.036; d.userData.fixture = true; f.add(d);
    for (const s of [-1, 1]) f.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8), stainless('brushed'), { cast: false }), s * 0.5, 0.055, 0));
    g.add(f);
  }
  // unit cooler on the ceiling over the back of the room, fans facing the line
  const cooler = new THREE.Group(); place(cooler, -3.4, R.h - 0.3, -1.2); g.add(cooler);
  cooler.add(mesh(rbox(1.6, 0.44, 0.62, 0.01), colorMaterial(0xe4e5e2, { roughness: 0.45, wear: 0.3, seed: 3 })));
  for (const fx of [-0.45, 0.0, 0.45]) {
    cooler.add(place(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 32), colorMaterial(0x2a2c2e, { roughness: 0.6 })), fx, 0, 0.31, Math.PI / 2, 0, 0));
    for (let k = 1; k <= 3; k++) cooler.add(place(mesh(new THREE.TorusGeometry(0.055 * k, 0.003, 6, 32), stainless('brushed')), fx, 0, 0.325));
  }
  cooler.add(place(mesh(rbox(1.58, 0.06, 0.6, 0.01), stainless('dull')), 0, -0.25, 0)); // drip tray
  cooler.add(place(mesh(new THREE.CylinderGeometry(0.016, 0.016, 2.6, 10), colorMaterial(0xdedfdc, { roughness: 0.5 })), 0.7, -1.5, -0.25)); // condensate line down the wall

  // back wall, left to right: door, sink with glove boxes and gown, cases on dunnage, speed racks, hose reel, clipboard
  const backZ = Z0;
  const door = new THREE.Group(); place(door, -4.6, 0, backZ + 0.005); g.add(door);
  door.add(place(mesh(rbox(1.1, 2.15, 0.05, 0.01), stainless('dull')), 0, 1.075, 0.03));
  door.add(place(mesh(rbox(0.3, 0.4, 0.01, 0.004), new THREE.MeshPhysicalMaterial({ color: 0x223038, roughness: 0.05, metalness: 0.2 })), 0, 1.5, 0.057));
  door.add(place(mesh(rbox(0.25, 0.1, 0.006, 0.003), stainless('satin')), 0.35, 1.05, 0.058));
  door.add(place(mesh(rbox(1.1, 0.3, 0.006, 0.003), stainless('satin')), 0, 0.15, 0.058)); // kick plate
  const sink = handSink(); place(sink, -3.55, 0, backZ); g.add(sink);
  const gloves = gloveBoxes(); place(gloves, -2.85, 1.15, backZ); g.add(gloves);
  const gown = gownOnHook({ seed: 2 }); place(gown, -2.45, 1.85, backZ); g.add(gown);
  const gown2 = gownOnHook({ seed: 5, color: 0x8db9de }); place(gown2, -2.28, 1.86, backZ); g.add(gown2);
  const bin = pedalBin(); place(bin, -3.05, 0, backZ + 0.3, 0, 0.3, 0); g.add(bin);
  const dun = dunnageRack({ w: 1.2, d: 0.6 }); place(dun, -1.55, 0, backZ + 0.38); g.add(dun);
  const cases = [[0.44, 0.33, 0.28], [0.44, 0.33, 0.28], [0.5, 0.36, 0.24], [0.4, 0.3, 0.3]];
  cases.forEach(([w, d, h], i) => { const c = closedCarton({ w, d, h, taped: true, tone: i % 3, wear: 0.3, seed: 20 + i }); place(c, -1.85 + (i % 2) * 0.55, 0.3 + Math.floor(i / 2) * 0.28, backZ + 0.38 + (i % 2) * 0.02, 0, (i - 1.5) * 0.03, 0); g.add(c); });
  const open = closedCarton({ w: 0.5, d: 0.36, h: 0.24, taped: false, tone: 1, seed: 31 }); place(open, -1.2, 0.3, backZ + 0.4, 0, 0.05, 0); g.add(open);
  const racks = [
    { x: -0.55, c: ['hotel', null, 'hotel', 'lid', null, 'sheetTrays', 'sheetTrays', null, 'sheet', 'sheetTrays', 'sheet', null, 'sheetTrays', 'sheet', 'sheet', null, 'sheet', 'sheet', null, 'sheet'], ry: 0.04 },
    { x: 0.15, c: [null, 'hotel', 'hotel', null, 'lid', 'lid', 'sheet', null, 'sheet', 'sheet', 'sheetTrays', null, null, 'sheet', 'sheetTrays', 'sheet', null, null, 'sheet', null], ry: -0.06 },
    { x: 1.4, c: ['sheet', 'sheet', null, 'sheetTrays', 'sheetTrays', 'sheetTrays', null, 'sheet', null, 'sheet', 'sheet', null, 'sheet', 'sheetTrays', null, 'sheet', 'sheet', 'sheet', null, 'sheet'], ry: 0.1 },
  ];
  racks.forEach((rk, i) => { const s = speedRack({ contents: rk.c, seed: 7 + i }); place(s, rk.x, 0, backZ + 0.42, 0, Math.PI / 2 + rk.ry, 0); g.add(s); });
  const reel = hoseReel(); place(reel, 2.3, 1.45, backZ); g.add(reel);
  const cb = clipboard(); place(cb, 0.78, 1.55, backZ); g.add(cb);
  const sq = squeegee({ lean: 0.2 }); place(sq, 2.85, 0, backZ + 0.32, 0, 0.12, 0); g.add(sq);
  // stacked spare pans and lids on the floor-level dunnage near the racks
  const dun2 = dunnageRack({ w: 0.9, d: 0.6, h: 0.3 }); place(dun2, 2.25, 0, backZ + 0.45); g.add(dun2);
  for (let i = 0; i < 4; i++) { const p = hotelPan({ kind: 'dull' }); place(p, 2.25 + (i % 2) * 0.004, 0.3 + i * 0.028, backZ + 0.45, 0, (i % 2) * 0.03, 0); g.add(p); }
  const lid = panLid(); place(lid, 2.27, 0.3 + 4 * 0.028 + 0.075, backZ + 0.46, 0, 0.08, 0); g.add(lid);
  // conduit along the back wall to the line's drop
  g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, X1 - X0 - 0.3, 12), stainless('brushed')), 0, 2.75, backZ + 0.05, 0, 0, Math.PI / 2));
  // left wall: a stainless corner guard and a second gown hook
  g.add(place(mesh(rbox(0.06, 1.5, 0.06, 0.004), stainless('brushed')), X0 + 0.03, 0.9, Z0 + 0.03));
  // water: under the sink, by the hose reel, along the drain, under the line
  for (const [x, z, s, st, sd] of [[-3.5, Z0 + 0.6, 0.28, 1.5, 3], [2.0, Z0 + 0.7, 0.35, 1.9, 4], [-0.9, R.drainZ + 0.28, 0.22, 2.4, 5], [0.9, -0.62, 0.18, 1.7, 6], [-2.2, 0.55, 0.15, 1.4, 7], [1.2, 0.7, 0.26, 1.2, 8]]) {
    const p = puddle({ seed: sd, size: s, stretch: st }); p.position.set(x, 0, z); p.rotation.y = sd * 0.7; g.add(p);
  }
  bakeStatic(g);
  g.traverse((m) => { if (m.isMesh && (m.material === diffuser || m.material === housing)) m.userData.fixture = true; });

  const key = keyLight(0xfbfbf8, 1.7, [0.35, 1, 0.45], { shadowRadius: 8 });
  const fill = new THREE.HemisphereLight(0xffffff, 0x9a9c9c, 0.55);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'hospital_room_1k.hdr'), envIntensity: 1.0, envRotation: 0.6, hdri: 'hospital_room_1k.hdr',
    background: new THREE.Color(0xe8e9e7), backgroundIntensity: 1, exposure: 1.0, floorY: 0,
    layout: { cell: { x: [-2.4, 1.6], z: [-0.8, 0.4] }, room: ROOM },
  };
}
