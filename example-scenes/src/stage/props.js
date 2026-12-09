// Shared props: products, totes on flow racks, roller conveyor, cartons.
import * as THREE from 'three';
import { materials } from './materials.js';
import { rbox, mesh, place, beam, toteGeometry, bottleGeometry, capGeometry, jarGeometry, carton } from './geometry.js';
import { rng } from './rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- products ----------
export const ITEM = {
  bottle: { r: 0.035, h: 0.19, grip: 0.197 }, // grip = height of the finger pads above the base
  jar: { r: 0.037, h: 0.108, grip: 0.112 },
};
const geoCache = {};
function itemParts(kind, variant = 0) {
  const m = materials();
  const key = kind + variant;
  if (geoCache[key]) return geoCache[key];
  let parts;
  if (kind === 'bottle') {
    const { r, h } = ITEM.bottle;
    const body = bottleGeometry(r, h);
    const cap = capGeometry(0.0165, 0.024); cap.translate(0, h + 0.008, 0);
    const lab = new THREE.CylinderGeometry(r + 0.0007, r + 0.0007, h * 0.42, 28, 1, true); lab.translate(0, h * 0.36, 0);
    const bodyMat = [m.hdpeWhite, m.hdpeSage, m.petAmber][variant % 3];
    parts = [[body, bodyMat], [cap, variant % 3 === 2 ? m.capDark : m.capWhite], [lab, [m.labelA, m.labelB, m.labelC][variant % 3]]];
  } else {
    const { r, h } = ITEM.jar;
    const shell = jarGeometry(r, h);
    const fill = new THREE.CylinderGeometry(r - 0.004, r - 0.004, h * 0.72, 32); fill.translate(0, 0.006 + h * 0.36, 0);
    const lid = new THREE.CylinderGeometry(r - 0.003, r - 0.003, 0.016, 28); lid.translate(0, h + 0.004, 0);
    const lab = new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, h * 0.4, 28, 1, true); lab.translate(0, h * 0.4, 0);
    parts = [[fill, variant % 2 ? m.jarFill2 : m.jarFill], [shell, m.glass], [lid, variant % 2 ? m.lidMetal : m.lidGreen], [lab, variant % 2 ? m.labelC : m.labelB]];
  }
  return (geoCache[key] = parts);
}
/** One product as a Group (origin at the base centre). */
export function makeItem(kind, variant = 0) {
  const g = new THREE.Group();
  for (const [geo, mat] of itemParts(kind, variant)) g.add(mesh(geo, mat));
  g.userData.kind = kind; return g;
}
/** Many products as InstancedMeshes: list of {kind, variant, matrix}. */
export function itemInstances(list) {
  const g = new THREE.Group(), groups = {};
  for (const it of list) (groups[it.kind + ':' + it.variant] ||= []).push(it);
  for (const [k, arr] of Object.entries(groups)) {
    const [kind, variant] = k.split(':');
    for (const [geo, mat] of itemParts(kind, Number(variant))) {
      const im = new THREE.InstancedMesh(geo, mat, arr.length); im.castShadow = true; im.receiveShadow = true;
      arr.forEach((it, i) => im.setMatrixAt(i, it.matrix)); g.add(im);
    }
  }
  return g;
}

// ---------- tote ----------
export const TOTE = { w: 0.42, d: 0.30, h: 0.15 };
let toteGeo = null, toteLow = null;
export function makeTote(mat, { low = false } = {}) {
  if (low) { // background: five plain walls
    if (!toteLow) {
      const { w, d, h } = TOTE, t = 0.006, parts = [new THREE.BoxGeometry(w, t, d).translate(0, t / 2, 0),
        new THREE.BoxGeometry(w, h, t).translate(0, h / 2, d / 2 - t / 2), new THREE.BoxGeometry(w, h, t).translate(0, h / 2, -d / 2 + t / 2),
        new THREE.BoxGeometry(t, h, d).translate(w / 2 - t / 2, h / 2, 0), new THREE.BoxGeometry(t, h, d).translate(-w / 2 + t / 2, h / 2, 0),
        new THREE.BoxGeometry(w + 0.014, 0.01, d + 0.014).translate(0, h - 0.005, 0)];
      toteLow = mergeGeometries(parts.map((g) => g.toNonIndexed()));
    }
    return mesh(toteLow, mat || materials().tote);
  }
  toteGeo ||= toteGeometry(TOTE.w, TOTE.d, TOTE.h);
  return mesh(toteGeo, mat || materials().tote);
}
/** Fill a tote with a loose grid of upright items. Returns {list, slots} in tote-local space. */
export function fillTote(kind, seed, { variant = 0, skip = [], tilt = 0.06 } = {}) {
  const r = rng(seed), it = ITEM[kind], list = [], slots = [];
  const nx = 4, nz = 3;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = (i - (nx - 1) / 2) * (TOTE.w - 0.03 - it.r * 2) / Math.max(1, nx - 1) + r.range(-0.006, 0.006);
    const z = (j - (nz - 1) / 2) * (TOTE.d - 0.03 - it.r * 2) / Math.max(1, nz - 1) + r.range(-0.006, 0.006);
    const tilted = r() < 0.5;
    slots.push({ i, j, x, z });
    if (skip.some(([a, b]) => a === i && b === j)) { r(); r(); r(); continue; }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilted ? r.range(-tilt, tilt) : 0, r() * Math.PI * 2, tilted ? r.range(-tilt, tilt) : 0));
    const mtx = new THREE.Matrix4().compose(new THREE.Vector3(x, 0.008, z), q, new THREE.Vector3(1, 1, 1));
    list.push({ kind, variant: variant >= 0 ? variant : Math.floor(r() * 3), matrix: mtx, i, j });
  }
  return { list, slots, nx, nz };
}

// ---------- flow rack (side rack, faces the station) ----------
/**
 * side = -1 (left of the station) or +1 (right). Faces +x for the left rack, -x for the right.
 * Returns { group, pickTote: Object3D (tote frame), pickKind }.
 */
export function flowRack(side, { pickKind, seed = 1, x = 1.0, z0 = -0.78, z1 = -0.02, pickInset = 0.08 }) {
  const m = materials(), g = new THREE.Group(), r = rng(seed);
  const W = 0.50, xin = side * (x - W / 2), xout = side * (x + W / 2);
  const tiers = [0.78, 1.32, 1.62], top = 1.86;
  for (const [px, pz] of [[xin, z0], [xin, z1], [xout, z0], [xout, z1]]) {
    g.add(beam(m.alu, [px, 0.07, pz], [px, top, pz]));
    const foot = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.012, 20), m.blackPlastic); place(foot, px, 0.006, pz); g.add(foot);
    const stem = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 10), m.alu); place(stem, px, 0.04, pz); g.add(stem);
  }
  for (const y of [0.1, ...tiers, top - 0.02]) for (const pz of [z0, z1]) g.add(beam(m.alu, [xin, y, pz], [xout, y, pz]));
  for (const y of [0.1, top - 0.02]) for (const px of [xin, xout]) g.add(beam(m.alu, [px, y, z0], [px, y, z1]));
  const lanes = [z0 + (z1 - z0) * 0.27, z0 + (z1 - z0) * 0.73];
  let pickTote = null, pick = null;
  const stock = [];
  tiers.forEach((ty, ti) => {
    const tiltA = ti === 0 ? 0 : 0.14; // upper tiers are gravity-flow, tilted toward the station
    // roller tracks
    for (const lz of lanes) for (const dz of [-0.11, 0.11]) {
      const tr = mesh(rbox(W - 0.02, 0.018, 0.03, 0.003), m.aluDark); tr.position.set(side * x, ty + 0.03, lz + dz);
      tr.rotation.z = side * tiltA; g.add(tr);
    }
    lanes.forEach((lz, li) => {
      const isPick0 = ti === 0 && li === 1;
      const frame = new THREE.Group(); frame.position.set(isPick0 ? side * (x - W / 2 - pickInset) : side * x, ty + 0.042, lz);
      frame.rotation.z = side * tiltA; frame.rotation.y = 0; g.add(frame);
      const isPick = ti === 0 && li === 1;
      const t = makeTote(isPick || r() < 0.6 ? m.tote : m.toteGrey); frame.add(t);
      const kind = isPick ? pickKind : (r() < 0.5 ? 'bottle' : 'jar');
      frame.updateMatrix();
      const f = fillTote(kind, seed * 100 + ti * 10 + li, { variant: isPick ? (pickKind === 'bottle' ? 0 : 1) : Math.floor(r() * 3), skip: isPick ? [] : (r() < 0.5 ? [[0, 0], [1, 0]] : []) });
      if (isPick) {
        // the item the robot takes: innermost column (toward the station), middle row, upright
        const pi = side < 0 ? f.nx - 1 : 0, pj = Math.floor(f.nz / 2);
        const it = f.list.find((e) => e.i === pi && e.j === pj), sl = f.slots.find((e) => e.i === pi && e.j === pj);
        it.matrix.compose(new THREE.Vector3(sl.x, 0.008, sl.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4), new THREE.Vector3(1, 1, 1));
        pick = { kind, variant: it.variant, matrix: new THREE.Matrix4().multiplyMatrices(frame.matrix, it.matrix) };
        // short shelf under the protruding pick tote
        const sh = mesh(rbox(TOTE.w + 0.04, 0.012, TOTE.d + 0.04, 0.003), m.aluDark); sh.position.set(frame.position.x, ty + 0.034, lz); g.add(sh);
      }
      for (const it of f.list) if (!(isPick && pick && it.i === (side < 0 ? f.nx - 1 : 0) && it.j === Math.floor(f.nz / 2))) stock.push({ ...it, matrix: new THREE.Matrix4().multiplyMatrices(frame.matrix, it.matrix) });
      if (isPick) { pickTote = frame; pickTote.userData.fill = f; }
      // tote front label holder
      const lab = mesh(new THREE.PlaneGeometry(0.06, 0.03), m.label, { cast: false }); place(lab, -side * (TOTE.w / 2 + 0.0055), 0.1, 0, 0, -side * Math.PI / 2, 0); frame.add(lab);
    });
  });
  g.updateMatrixWorld(true);
  return { group: g, pickTote, stock, pick };
}

// ---------- roller conveyor along x ----------
export function conveyor({ x0 = -2.6, x1 = 2.8, z = 0.22, width = 0.46, top = 0.865, pitch = 0.075 }) {
  const m = materials(), g = new THREE.Group(), rr = 0.024;
  const len = x1 - x0, n = Math.floor(len / pitch);
  const rollerGeo = new THREE.CylinderGeometry(rr, rr, width - 0.03, 24, 1); rollerGeo.rotateX(Math.PI / 2);
  const rollers = new THREE.InstancedMesh(rollerGeo, m.roller, n); rollers.castShadow = rollers.receiveShadow = true;
  const axleY = top - rr, xs = [];
  for (let i = 0; i < n; i++) xs.push(x0 + (i + 0.5) * pitch);
  g.add(rollers);
  // side rails (C-channel look: outer face + lip)
  for (const s of [-1, 1]) {
    const rail = mesh(rbox(len, 0.11, 0.012, 0.003), m.steelPaint); place(rail, (x0 + x1) / 2, axleY - 0.02, z + s * width / 2); g.add(rail);
    const lip = mesh(rbox(len, 0.012, 0.04, 0.003), m.steelPaint); place(lip, (x0 + x1) / 2, axleY - 0.075, z + s * (width / 2 - 0.014)); g.add(lip);
    const guard = mesh(rbox(len, 0.025, 0.014, 0.004), m.steelPaint); place(guard, (x0 + x1) / 2, top + 0.03, z + s * (width / 2 + 0.001)); g.add(guard);
  }
  // legs every 1.2 m
  for (let lx = x0 + 0.3; lx < x1; lx += 1.25) for (const s of [-1, 1]) {
    g.add(beam(m.steelPaint, [lx, 0.02, z + s * (width / 2 - 0.02)], [lx, axleY - 0.08, z + s * (width / 2 - 0.02)], 0.045));
    const foot = mesh(rbox(0.08, 0.012, 0.08, 0.003), m.steelPaint); place(foot, lx, 0.006, z + s * (width / 2 - 0.02)); g.add(foot);
  }
  for (let lx = x0 + 0.3; lx < x1; lx += 1.25) g.add(beam(m.steelPaint, [lx, 0.25, z - width / 2 + 0.02], [lx, 0.25, z + width / 2 - 0.02], 0.035));
  // drive motor box (plain)
  const motor = mesh(rbox(0.16, 0.12, 0.14, 0.01), m.blackPlastic); place(motor, x1 - 0.5, axleY - 0.15, z + width / 2 + 0.05); g.add(motor);
  const q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1);
  function setTravel(d) { // rollers turn with the travel distance (pure function of d)
    q.setFromAxisAngle(axis, -d / rr);
    for (let i = 0; i < n; i++) rollers.setMatrixAt(i, M4.compose(new THREE.Vector3(xs[i], axleY, z), q, one));
    rollers.instanceMatrix.needsUpdate = true;
  }
  setTravel(0);
  return { group: g, setTravel, top, z, width };
}

export { carton };
