/**
 * Scene "pack-orders": a two-arm packing station. Two UR5e arms with 2F-85 grippers pick a bottle and a
 * jar from 600 x 400 totes either side and place them in an open carton on a roller conveyor; the filled
 * carton indexes out while an empty one arrives. Around it: wire shelving with flat-packed cartons and
 * stack bins, a thermal label printer, tape, offcuts. Everything is a pure function of t (loop LOOP s).
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rbox, mesh, place, beam, bakeStatic } from '../stage/geometry.js';
import { materials } from '../stage/materials.js';
import { wrap, clamp, minJerk } from '../stage/timeline.js';
import { rng } from '../stage/rng.js';
import { createArm, downPose, solvePoses, sequence, gripSchedule, attach, carried, settle } from '../rigs/index.js';
import {
  ITEM, makeItem, itemInstances, fillTote, tote, TOTE_SIZES, PLASTIC, stackBin, binContents, openCarton, flatPack, cardboardScrap,
  wireShelf, rollerConveyor, labelPrinter, tapeRoll, tapeGun, productBox, closedCarton, scatter, colorMaterial,
} from '../props/index.js';

export const LOOP = 11;
const H = Math.PI / 2;
export const HARDWARE = 'Real hardware shown: two Universal Robots UR5e arms with Robotiq 2F-85 grippers. Arm and gripper meshes come from the makers’ public ROS 2 description repositories (BSD-3-Clause), simplified and with the makers’ marks removed; environment light, photo backdrop and floor texture from Poly Haven (CC0). The station, cameras, totes, bins, shelving, cartons, conveyor, products and building are modelled in code. Full list: LICENSES.md.';

// ---------------------------------------------------------------- layout (world, metres)
const L = {
  station: { x: [-0.62, 0.62], z: [-0.64, -0.06], top: 0.9 },
  mounts: { x: 0.29, z: -0.36 },
  conveyor: { x0: -2.1, x1: 2.3, z: 0.24, width: 0.46, top: 0.865 },
  carton: { w: 0.36, d: 0.28, h: 0.2, spacing: 1.05 },
  // pick totes (600 x 400), centre of the tote floor; yaw about Y
  pick: { left: { x: -0.98, z: -0.3, y: 0.74, yaw: 0, kind: 'bottle' }, right: { x: 1.02, z: -0.2, y: 0.74, yaw: -0.25, kind: 'jar' } },
};

// ---------------------------------------------------------------- station hardware (modelled)
function buildStation(m) {
  const g = new THREE.Group(), S = L.station;
  const [x0, x1] = S.x, [z0, z1] = S.z, top = S.top, legIn = 0.02;
  const lx = [x0 + legIn, x1 - legIn], lz = [z0 + legIn, z1 - legIn], castH = 0.125;
  for (const x of lx) for (const z of lz) {
    g.add(beam(m.alu, [x, castH + 0.01, z], [x, top - 0.025, z]));
    const c = new THREE.Group(); place(c, x, 0, z, 0, (x * 7 + z * 3) % 1, 0); // locking caster
    c.add(place(mesh(rbox(0.08, 0.008, 0.08, 0.002), m.steelPaint), 0, castH + 0.004, 0));
    c.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.018, 20), m.steelPaint), 0, castH - 0.01, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.006, 0.075, 0.04, 0.002), m.steelPaint), s * 0.024, castH - 0.055, -0.012));
    const wheel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.032, 28), m.rubber); wheel.rotation.z = H; wheel.position.set(0, 0.05, -0.02); c.add(wheel);
    const hub = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.036, 20), m.toteGrey); hub.rotation.z = H; hub.position.set(0, 0.05, -0.02); c.add(hub);
    c.add(place(mesh(rbox(0.03, 0.01, 0.045, 0.003), m.lidGreen), 0, 0.095, 0.035, -0.3, 0, 0));
    g.add(c);
  }
  for (const y of [0.24, top - 0.045]) {
    for (const z of lz) g.add(beam(m.alu, [x0 + legIn + 0.02, y, z], [x1 - legIn - 0.02, y, z]));
    for (const x of lx) g.add(beam(m.alu, [x, y, z0 + legIn + 0.02], [x, y, z1 - legIn - 0.02]));
  }
  g.add(place(mesh(rbox(x1 - x0 + 0.02, 0.02, z1 - z0 + 0.02, 0.004), m.worktop), (x0 + x1) / 2, top - 0.01, (z0 + z1) / 2));
  g.add(place(mesh(rbox(x1 - x0 - 0.06, 0.012, z1 - z0 - 0.06, 0.003), m.worktop), (x0 + x1) / 2, 0.266, (z0 + z1) / 2));
  for (const s of [-1, 1]) { // controller cabinets on the lower shelf
    const cab = new THREE.Group(); place(cab, s * 0.27, 0.272, (z0 + z1) / 2);
    cab.add(place(mesh(rbox(0.46, 0.34, 0.44, 0.012), m.toteGrey), 0, 0.17, 0));
    cab.add(place(mesh(rbox(0.36, 0.2, 0.004, 0.002), m.steelPaint), 0, 0.2, 0.222));
    cab.add(place(mesh(rbox(0.04, 0.012, 0.012, 0.004), m.blackPlastic), 0.13, 0.2, 0.226));
    g.add(cab);
  }
  // overhead camera gantry
  const gy = 1.98, bz = z0 + legIn;
  for (const x of lx) g.add(beam(m.alu, [x, top, bz], [x, gy, bz]));
  g.add(beam(m.alu, [lx[0] - 0.02, gy + 0.04, bz], [lx[1] + 0.02, gy + 0.04, bz]));
  g.add(beam(m.alu, [0, gy + 0.04, bz + 0.02], [0, gy + 0.04, L.conveyor.z + 0.05]));
  for (const x of lx) g.add(beam(m.alu, [x, gy - 0.3, bz], [x + (x < 0 ? 0.3 : -0.3), gy + 0.02, bz], 0.03));
  const cam = new THREE.Group(); place(cam, 0, gy - 0.02, L.conveyor.z);
  cam.add(mesh(rbox(0.12, 0.032, 0.03, 0.008), m.camBody));
  for (const x of [-0.035, 0.035]) cam.add(place(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 16), m.camGlass), x, -0.017, 0));
  cam.add(place(mesh(rbox(0.04, 0.03, 0.04, 0.004), m.aluDark), 0, 0.03, 0));
  g.add(cam);
  const es = new THREE.Group(); place(es, x1 - 0.07, top, z1 - 0.06); // e-stop box
  es.add(place(mesh(rbox(0.07, 0.06, 0.07, 0.008), colorMaterial(0xd9b21f, { roughness: 0.5 })), 0, 0.03, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.018, 24), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 })), 0, 0.07, 0));
  g.add(es);
  const tw = new THREE.Group(); place(tw, lx[0] + 0.03, gy + 0.06, bz); // tower light, green lit
  tw.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 10), m.alu), 0, 0.03, 0));
  [[0x3f7a52, 0.4], [0xc9a43a, 0.0], [0x9c9c98, 0]].forEach(([c, e], i) => tw.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: e })), 0, 0.08 + i * 0.041, 0)));
  g.add(tw);
  // cable duct from the controllers up the back leg to the arm bases
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.05, top - 0.3, 0.03, 0.004), m.blackPlastic), s * 0.42, 0.29 + (top - 0.3) / 2, z0 + 0.005));
  return g;
}

/** Side table holding a pick tote (extrusion frame, phenolic top). */
function sideTable(m, x, z, yaw, top) {
  const g = new THREE.Group(), w = 0.66, d = 0.46;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(beam(m.alu, [sx * (w / 2 - 0.02), 0.03, sz * (d / 2 - 0.02)], [sx * (w / 2 - 0.02), top - 0.02, sz * (d / 2 - 0.02)]));
  for (const y of [0.12, top - 0.04]) { for (const sz of [-1, 1]) g.add(beam(m.alu, [-w / 2 + 0.04, y, sz * (d / 2 - 0.02)], [w / 2 - 0.04, y, sz * (d / 2 - 0.02)])); }
  g.add(place(mesh(rbox(w, 0.018, d, 0.003), m.worktop), 0, top - 0.009, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.03, 16), m.blackPlastic), sx * (w / 2 - 0.02), 0.015, sz * (d / 2 - 0.02)));
  place(g, x, 0, z, 0, yaw, 0); return g;
}

/** Gravity flow rack behind the left pick table: three tilted tiers of stock totes. */
function flowRack(m, { x, z, seed }) {
  const g = new THREE.Group(), r = rng(seed), W = 0.7, D = 0.9, tiers = [0.55, 1.0, 1.45], top = 1.75;
  for (const px of [-W / 2, W / 2]) for (const pz of [-D / 2, D / 2]) g.add(beam(m.alu, [px, 0.05, pz], [px, top, pz]));
  for (const y of [0.1, top - 0.02]) for (const px of [-W / 2, W / 2]) g.add(beam(m.alu, [px, y, -D / 2], [px, y, D / 2]));
  const stock = [];
  for (const ty of tiers) {
    const tier = new THREE.Group(); tier.position.set(0, ty, 0); tier.rotation.x = 0.12; g.add(tier); // tilted toward +z
    for (const sx of [-1, 1]) tier.add(place(mesh(rbox(0.03, 0.018, D, 0.003), m.aluDark), sx * 0.2, 0, 0));
    for (const tz of [0.1]) {
      const t = tote({ size: '600x400', color: r() < 0.7 ? PLASTIC.slate : PLASTIC.grey, seed: Math.floor(r() * 9) }); t.rotation.y = H; t.position.set(0, 0.012, tz); tier.add(t);
      tier.updateMatrix(); t.updateMatrix();
      const kind = r() < 0.5 ? 'bottle' : 'jar', f = fillTote(kind, Math.floor(r() * 1000), { w: 0.6, d: 0.4, nx: 5, nz: 4, variant: -1, skip: r() < 0.5 ? [[0, 0], [1, 0], [0, 1]] : [] });
      for (const it of f.list) stock.push({ ...it, matrix: new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeTranslation(x, 0, z).multiply(tier.matrix).multiply(t.matrix), it.matrix) });
    }
  }
  place(g, x, 0, z); return { group: g, stock };
}

// ---------------------------------------------------------------- scene
export async function createPackOrders({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'warehouse', loop: LOOP,
    camera: { pos: [0.8, 3.6, 2.55], target: [0.02, 0.9, -0.45], fov: 31, focus: [0, 0.95, -0.1] },
    shadow: { centre: [0.1, 0.8, -0.4], size: 3.4 },
  });
  const m = materials(), S = L.station, top = S.top;
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // station + arms
  statics.add(buildStation(m));
  const arms = {};
  for (const [name, s] of [['left', -1], ['right', 1]]) {
    statics.add(place(mesh(rbox(0.2, 0.015, 0.2, 0.003), m.aluDark), s * L.mounts.x, top + 0.0075, L.mounts.z));
    const arm = await createArm({ model: 'ur5e', tool: '2f85', assets });
    const holder = new THREE.Group(); holder.position.set(s * L.mounts.x, top + 0.015, L.mounts.z); holder.rotation.set(-H, 0, 0); // Z-up -> Y-up
    holder.add(arm.root); arm.root.rotation.z = s < 0 ? -H : H; // cable exit toward the back
    stage.robotRoot.add(holder);
    arms[name] = arm;
  }
  stage.robotRoot.updateMatrixWorld(true);

  // conveyor and cartons
  const C = L.conveyor, B = L.carton;
  const conv = rollerConveyor({ x0: C.x0, x1: C.x1, z: C.z, width: C.width, top: C.top });
  stage.content.add(conv.group);
  const cartons = [];
  for (let k = -3; k <= 2; k++) { const c = new THREE.Group(); c.add(openCarton({ w: B.w, d: B.d, h: B.h, seed: k })); c.userData.dynamic = true; stage.content.add(c); cartons.push({ k, group: c }); }

  // pick totes on side tables (600 x 400, 5 x 4 items); the slot the arm takes is a separate object
  const picks = {};
  for (const name of ['left', 'right']) {
    const P = L.pick[name], s = name === 'left' ? -1 : 1;
    statics.add(sideTable(m, P.x, P.z, P.yaw, P.y));
    const frame = new THREE.Group(); place(frame, P.x, P.y, P.z, 0, P.yaw, 0); stage.content.add(frame); // tote long side along the table
    frame.add(tote({ size: '600x400', color: PLASTIC.slate, seed: name === 'left' ? 2 : 5 }));
    frame.updateMatrixWorld(true);
    const variant = P.kind === 'bottle' ? 0 : 1;
    const f = fillTote(P.kind, name === 'left' ? 31 : 47, { w: 0.6, d: 0.4, nx: 5, nz: 4, variant });
    // the item taken: the column nearest the station (local -x or +x after the yaw), second row
    const toStation = new THREE.Vector3(-s, 0, 0).applyQuaternion(frame.quaternion.clone().invert());
    const pi = toStation.x > 0 ? f.nx - 1 : 0, pj = toStation.z > 0 ? 2 : 1;
    const it = f.list.find((e) => e.i === pi && e.j === pj), sl = f.slots.find((e) => e.i === pi && e.j === pj);
    it.matrix.compose(new THREE.Vector3(sl.x, 0.008, sl.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4), new THREE.Vector3(1, 1, 1));
    const pickMatrix = new THREE.Matrix4().multiplyMatrices(frame.matrixWorld, it.matrix);
    frame.add(itemInstances(f.list.filter((e) => e !== it)));
    const slot = makeItem(P.kind, variant); slot.matrixAutoUpdate = false; slot.matrix.copy(pickMatrix); stage.content.add(slot);
    picks[name] = { kind: P.kind, variant, matrix: pickMatrix, position: new THREE.Vector3().setFromMatrixPosition(pickMatrix), slot };
  }

  // surroundings: flow rack (left back), wire shelving with flat-packs and stack bins (right back), printer, tape, offcuts
  const fr = flowRack(m, { x: -1.15, z: -1.25, seed: 4 }); statics.add(fr.group); stage.content.add(itemInstances(fr.stock));
  const shelf = wireShelf({ w: 1.22, d: 0.46, h: 1.83, levels: [0.15, 0.62, 1.1, 1.55] }); place(shelf.group, 1.38, 0, -1.15, 0, -0.18, 0); statics.add(shelf.group);
  const onShelf = (obj, level, x, z, ry = 0) => { const p = new THREE.Vector3(x, shelf.levels[level] + 0.004, z); obj.position.copy(p); obj.rotation.y = ry; shelf.group.add(obj); };
  onShelf(flatPack({ w: 0.62, d: 0.42, count: 16, seed: 3 }), 0, -0.25, 0.0, 0.04);   // flat-packed cartons, lower decks
  onShelf(flatPack({ w: 0.5, d: 0.4, count: 22, seed: 4 }), 0, 0.32, 0.01, -0.03);
  onShelf(flatPack({ w: 0.44, d: 0.36, count: 9, seed: 5 }), 1, 0.37, 0.02, 0.03);
  onShelf(closedCarton({ w: 0.4, d: 0.3, h: 0.25, taped: true, tone: 2, seed: 8 }), 1, -0.3, 0.02, 0.06);
  const binColours = [PLASTIC.red, PLASTIC.blue, PLASTIC.yellow, PLASTIC.blue, PLASTIC.green, PLASTIC.red, PLASTIC.yellow, PLASTIC.blue, PLASTIC.green, PLASTIC.yellow];
  binColours.forEach((c, i) => { // two rows of stack bins, mixed colours (bags, labels, tape, filler)
    const row = i < 5 ? 2 : 3, k = i % 5, b = stackBin({ w: 0.15, d: 0.3, h: 0.14, color: c, seed: i });
    b.add(binContents({ w: 0.15, d: 0.3, h: 0.14, color: [0xd8d4c8, 0x9aa0a4, 0xb99f78, 0xe6e3da][i % 4], fill: 0.4 + 0.1 * (i % 3) }));
    onShelf(b, row, -0.48 + k * 0.24 + (i % 2) * 0.004, 0.06, (i % 3 - 1) * 0.02);
  });
  const printer = labelPrinter(); place(printer, -0.47, top, -0.52, 0, 0.35, 0); statics.add(printer);
  const roll = tapeRoll({ standing: true }); place(roll, -0.36, top, -0.16); statics.add(roll);
  const gun = tapeGun(); place(gun, 0.47, top, -0.15, 0, 1.2, 0); statics.add(gun);
  const r = rng(91);
  for (const p of scatter(17, 6, { x: [-1.4, 1.6], z: [-0.95, 0.85], minDist: 0.35 })) { // offcuts on the floor
    if (Math.abs(p.x) < 0.7 && p.z > -0.7 && p.z < 0) continue;
    const sc = cardboardScrap({ seed: p.i + 3, size: r.range(0.09, 0.18) }); place(sc, p.x, 0, p.z, 0, p.ry, 0); statics.add(sc);
  }
  for (const [x, z, ry, sd] of [[0.42, -0.2, 0.7, 41], [-0.12, -0.58, -0.3, 42]]) { const sc = cardboardScrap({ seed: sd, size: 0.1 }); place(sc, x, top, z, 0, ry, 0); statics.add(sc); }
  for (let i = 0; i < 3; i++) onShelf(productBox({ w: 0.065, h: 0.12, d: 0.045, seed: i + 1 }), 1, -0.07 + i * 0.07, -0.05 + (i % 2) * 0.03, 0.08 * i); // loose product on the shelf
  bakeStatic(statics);

  // ---- motion
  const G = { open: arms.left.gripFor(0.072) };
  const floorY = C.top + 0.0045, drop = 0.008, boxCentre = new THREE.Vector3(0, floorY, C.z);
  const plan = {
    left: { place: new THREE.Vector3(-0.08, 0, -0.035), side: -1, start: 8.6 },
    right: { place: new THREE.Vector3(0.085, 0, 0.03), side: 1, start: 10.8 },
  };
  const T = { aboveBin: 1.5, hover: 0.18, grasp: 0.5, close: 0.3, settleLift: 0.06, lift: 0.42, transfer: 1.95, hover2: 0.14, descend: 0.5, open: 0.29, retreat: 0.42, home: 1.75 };
  const tracks = {}, events = {}, carry = {};
  for (const name of ['left', 'right']) {
    const P = plan[name], pk = picks[name], arm = arms[name], s = P.side, it = ITEM[pk.kind];
    const yawPick = 0, yawPlace = 0;
    const graspP = pk.position.clone().add(new THREE.Vector3(0, it.grip, 0));
    const placeP = boxCentre.clone().add(P.place).add(new THREE.Vector3(0, drop + it.grip, 0));
    const poses = {
      home: downPose(new THREE.Vector3(s * 0.32, 1.30, -0.12), 0),
      aboveBin: downPose(graspP.clone().add(new THREE.Vector3(0, 0.14, 0)), yawPick),
      grasp: downPose(graspP, yawPick),
      lifted: downPose(graspP.clone().add(new THREE.Vector3(0, 0.13, 0)), yawPick),
      aboveBox: { ...downPose(placeP.clone().add(new THREE.Vector3(0, 0.15, 0)), yawPlace), seedFrom: 'lifted' },
      place: downPose(placeP, yawPlace),
      retreat: downPose(placeP.clone().add(new THREE.Vector3(0, 0.17, 0)), yawPlace),
    };
    const rest = [s < 0 ? 0.6 : -0.6, -1.9, 1.9, -1.6, -1.57, 0];
    const Q = solvePoses(arm, poses, ['home', 'aboveBin', 'grasp', 'lifted', 'aboveBox', 'place', 'retreat'], { rest });
    Q.home = Q.home.map((v, j) => v + Math.round((Q.retreat[j] - v) / (2 * Math.PI)) * 2 * Math.PI); // retreat -> home short way
    const seq = sequence(Q, P.start, [
      { dt: T.aboveBin, key: 'aboveBin', mark: 'hover', markBefore: 'leave' },
      { dt: T.hover, key: 'aboveBin' },
      { dt: T.grasp, key: 'grasp', mark: 'graspAt' },
      { dt: T.close + T.settleLift, key: 'grasp', markBefore: 'closeStart' },
      { dt: T.lift, key: 'lifted', stop: false },
      { dt: T.transfer, key: 'aboveBox' },
      { dt: T.hover2, key: 'aboveBox' },
      { dt: T.descend, key: 'place', mark: 'release' },
      { dt: T.open + 0.04, key: 'place' },
      { dt: T.retreat, key: 'retreat', stop: false },
      { dt: T.home, key: 'home', mark: 'home' },
    ], LOOP);
    const ev = seq.events; ev.closeEnd = ev.closeStart + T.close; ev.openEnd = ev.release + T.open;
    tracks[name] = seq.track; events[name] = ev;
    const pre = arm.gripFor(it.pre), close = arm.gripFor(it.width);
    arm.gripTrack = gripSchedule([
      { t0: ev.leave + 0.3, t1: ev.leave + 1.0, to: pre },
      { t0: ev.closeStart, t1: ev.closeEnd, to: close },
      { t0: ev.release + 0.02, t1: ev.openEnd, to: pre },
      { t0: ev.home - 0.8, t1: ev.home - 0.1, to: G.open * 0.6 + pre * 0.4 },
    ], LOOP);
    // carried item: rigid offset from the tool point at the grasp
    arm.setJoints(Q.grasp); const offset = attach(arm, pk.matrix);
    arm.setJoints(Q.place); stage.robotRoot.updateMatrixWorld(true);
    const rel = carried(arm, offset), pos = new THREE.Vector3(), quat = new THREE.Quaternion(); rel.decompose(pos, quat, new THREE.Vector3());
    const yaw = new THREE.Euler().setFromQuaternion(quat, 'YXZ').y;
    const releaseLocal = { pos: pos.clone().sub(new THREE.Vector3(0, C.top, C.z)), yaw };
    carry[name] = { offset, releaseLocal, restLocal: { pos: new THREE.Vector3(releaseLocal.pos.x, floorY - C.top, releaseLocal.pos.z), yaw } };
    arm.Q = Q; arm.poses = poses;
  }

  // conveyor index: the filled carton leaves, the next empty one arrives
  const idx = { t0: 7.35, t1: 9.55 };
  const travel = (t) => { t = wrap(t, LOOP); return t < idx.t0 ? 0 : t > idx.t1 ? B.spacing : B.spacing * minJerk((t - idx.t0) / (idx.t1 - idx.t0)); };

  // items: one carried per arm, one per carton per arm
  const carriedItem = {}, inCarton = {};
  for (const name of ['left', 'right']) {
    const pk = picks[name];
    carriedItem[name] = makeItem(pk.kind, pk.variant); carriedItem[name].matrixAutoUpdate = false; stage.content.add(carriedItem[name]);
    inCarton[name] = cartons.filter((c) => c.k >= 0).map((c) => { const item = makeItem(pk.kind, pk.variant); c.group.add(item); return { k: c.k, item }; });
  }
  const up = new THREE.Vector3(0, 1, 0);
  function updateItems(t) {
    for (const name of ['left', 'right']) {
      const arm = arms[name], ev = events[name], cy = carry[name];
      const sinceGrasp = wrap(t - ev.closeEnd, LOOP), carryLen = wrap(ev.release - ev.closeEnd, LOOP);
      const carrying = sinceGrasp < carryLen + 0.02;
      carriedItem[name].visible = carrying;
      if (carrying) carried(arm, cy.offset, carriedItem[name].matrix);
      // the slot the arm took is refilled while the gripper is directly over it (on arrival above the tote)
      picks[name].slot.visible = wrap(t - ev.closeEnd, LOOP) >= wrap(ev.hover - ev.closeEnd, LOOP);
      const sinceRel = wrap(t - ev.release - 0.02, LOOP);
      for (const { k, item } of inCarton[name]) {
        if (k === 0) {
          const placed = !carrying && (wrap(t, LOOP) >= wrap(ev.release + 0.02, LOOP) || wrap(ev.release + 0.02, LOOP) > LOOP - 0.01);
          item.visible = placed;
          if (placed) { const st = settle(cy.releaseLocal, cy.restLocal, sinceRel); item.position.copy(st.pos); item.quaternion.setFromEuler(new THREE.Euler(st.tilt, st.yaw, st.tilt * 0.6, 'YXZ')); }
        } else { item.visible = true; item.position.copy(cy.restLocal.pos); item.quaternion.setFromAxisAngle(up, cy.restLocal.yaw); }
      }
    }
  }

  const qtmp = [0, 0, 0, 0, 0, 0];
  stage.onTime((t) => {
    for (const name of ['left', 'right']) { const a = arms[name]; a.setJoints(tracks[name](t, qtmp)); a.setGrip(a.gripTrack(t)); }
    stage.robotRoot.updateMatrixWorld(true);
    const d = travel(t); conv.setTravel(d);
    for (const c of cartons) { const x = c.k * B.spacing + d; c.group.position.set(x, C.top, C.z); c.group.visible = x > C.x0 + 0.2 && x < C.x1 - 0.2; }
    updateItems(t);
  });
  stage.setTime(0);

  const debug = {
    events, idx,
    tcpAt(name, t) { stage.setTime(t); return new THREE.Vector3().setFromMatrixPosition(arms[name].tcp.matrixWorld).toArray(); },
    jointPoints(name) { const a = arms[name]; return [...a.joints, a.tcp].map((j) => new THREE.Vector3().setFromMatrixPosition(j.matrixWorld).toArray()); },
  };
  return Object.assign(stage, { LOOP, arms, debug, hardware: HARDWARE });
}
