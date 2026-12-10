/**
 * High-wire tomato crop and glasshouse hardware. Origins at the floor, metres, +Y up.
 *
 *   crop:      tomatoPlantPlan (seeded plan of one stem), buildCropRow (instanced row from plans),
 *              trussParts / trussObject (one truss, for a truss that moves), leafObject (one leaf, for a leaf
 *              that moves), leafVariants, fruitGeometry, cropMaterials, RIPENESS
 *   hardware:  heatingPipeRail, hangingGutter, harvestCrate, crateGeometry, taperTube
 *
 * Everything is a pure function of its seed. Leaves are modelled compound leaves (rachis + curled, lobed
 * single-sheet leaflets), fruits are ribbed, slightly flattened spheres with a five-sepal calyx. Plants vary
 * in height, lean, leaf count and size, truss count, fruit count and ripeness.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../stage/rng.js';
import { wearMap } from './wear.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), D2R = Math.PI / 180;

// ---------------------------------------------------------------- geometry helpers
/** Merge geometries after normalising them (non-indexed, position/normal/uv only). */
export function mergeAll(geos) {
  const list = geos.filter(Boolean).map((g) => {
    let h = g.index ? g.toNonIndexed() : g;
    if (h === g) h = g.clone();
    for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k);
    if (!h.attributes.normal) h.computeVertexNormals();
    if (!h.attributes.uv) h.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
    return h;
  });
  return list.length ? mergeGeometries(list) : null;
}

/** Tube along a curve with radius r(u) (u 0..1 along it). Open ends unless caps. */
export function taperTube(curve, segs, rFn, radial = 6, { caps = false } = {}) {
  const fr = curve.computeFrenetFrames(segs, false), pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, P = curve.getPointAt(u), N = fr.normals[i], B = fr.binormals[i], r = typeof rFn === 'number' ? rFn : rFn(u);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, s = Math.sin(a), c = -Math.cos(a);
      const nx = c * N.x + s * B.x, ny = c * N.y + s * B.y, nz = c * N.z + s * B.z;
      nor.push(nx, ny, nz); pos.push(P.x + r * nx, P.y + r * ny, P.z + r * nz); uv.push(u, j / radial);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (caps) for (const [i, flip] of [[0, true], [segs, false]]) {
    const P = curve.getPointAt(i / segs), T = curve.getTangentAt(i / segs).multiplyScalar(flip ? -1 : 1), c0 = pos.length / 3;
    pos.push(P.x, P.y, P.z); nor.push(T.x, T.y, T.z); uv.push(0.5, 0.5);
    for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j; idx.push(...(flip ? [c0, a + 1, a] : [c0, a, a + 1])); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
const curveOf = (pts) => new THREE.CatmullRomCurve3(pts, false, 'centripetal');
/** Straight rod between two points. */
export function rod(a, b, r, radial = 6) {
  const A = new V3(...a), B = new V3(...b), g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), radial, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize())); g.translate(...A.add(B).multiplyScalar(0.5).toArray());
  return g;
}

// ---------------------------------------------------------------- materials
/** Fruit colours by ripeness class 0 (green) .. 6 (deep red). */
export const RIPENESS = [0x55712a, 0x86903a, 0xb7933c, 0xcc7136, 0xc0482a, 0xa82615, 0x8e1a10];
let MAT = null;
export function cropMaterials() {
  if (MAT) return MAT;
  const std = (name, color, o = {}) => new THREE.MeshStandardMaterial({ name, color, roughness: 0.6, ...o });
  const phys = (name, color, o = {}) => new THREE.MeshPhysicalMaterial({ name, color, ...o });
  MAT = {
    leaf: [std('leaf', 0x37602a, { roughness: 0.6 }), std('leafYoung', 0x4f7d30, { roughness: 0.55 }), std('leafOld', 0x6b7535, { roughness: 0.7 }), std('leafDark', 0x2d5326, { roughness: 0.62 })],
    leafDead: std('leafDead', 0x8c7d4c, { roughness: 0.85 }),
    leafWilt: std('leafWilt', 0x5f6a34, { roughness: 0.8 }),
    stem: std('stem', 0x56722f, { roughness: 0.62 }),
    stemOld: std('stemOld', 0x716c47, { roughness: 0.78 }),
    truss: std('trussStem', 0x5b7a31, { roughness: 0.6 }),
    calyx: std('calyx', 0x426626, { roughness: 0.62 }),
    fruit: RIPENESS.map((c, i) => phys('fruit' + i, c, { roughness: 0.3, clearcoat: 0.75, clearcoatRoughness: 0.16 })),
    string: std('string', 0xd6d2c2, { roughness: 0.88 }),
    clip: std('clip', 0xe7e6dc, { roughness: 0.38 }),
    hook: std('hook', 0x3a3d3f, { roughness: 0.5 }),
    rockwool: std('rockwool', 0x9e8f68, { roughness: 0.95 }),
    capillary: std('capillary', 0x1c1d1e, { roughness: 0.5 }),
  };
  // leaves (and sepals) are single sheets: same materials, seen from both sides
  const ds = (m) => { const c = m.clone(); c.side = THREE.DoubleSide; return c; };
  MAT.leafDS = MAT.leaf.map(ds); MAT.leafWiltDS = ds(MAT.leafWilt); MAT.leafDeadDS = ds(MAT.leafDead); MAT.calyxDS = ds(MAT.calyx);
  return MAT;
}

// ---------------------------------------------------------------- leaves
/**
 * One leaflet: ovate, lobed outline; cupped and drooping; two faces `thick` apart with a rim, or (single) one sheet
 * for a double-sided material.
 * Local frame: base at origin, axis +z, upper face +y.
 */
export function leafletGeometry(len, wid, { segU = 7, segV = 3, cup = 0.28, droop = 0.12, thick = 0.0005, lobes = 0.17, seed = 1, rim = true, twist = 0, single = false } = {}) {
  const r = rng(seed * 977 + 3), lf = 4 + Math.floor(r() * 4), ph = r() * 6, asym = r.range(-0.08, 0.08);
  const halfW = (u, v) => {
    const s = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u * 0.98 + 0.02), 0.72)), 0.85);
    const l = 1 + lobes * Math.sin(u * Math.PI * 2 * lf + ph + (v > 0 ? 0.9 : 0)) * Math.min(1, u * 2.2);
    return 0.5 * wid * s * l * (1 + asym * Math.sign(v));
  };
  const nv = 2 * segV + 1, pos = [], idx = [];
  const P = (u, v, side) => {
    const w = halfW(u, v), x = v * w;
    let y = -cup * v * v * w - droop * len * u * u;
    const tw = twist * u; // twist about the midrib
    const xr = x * Math.cos(tw) - y * Math.sin(tw), yr = x * Math.sin(tw) + y * Math.cos(tw);
    return [xr, yr + side * thick * 0.5 * (1 - u * 0.5), u * len];
  };
  for (const side of single ? [1] : [1, -1]) for (let i = 0; i <= segU; i++) for (let j = 0; j < nv; j++) pos.push(...P(i / segU, -1 + (2 * j) / (nv - 1), side));
  const off = (segU + 1) * nv, at = (i, j, s) => s * off + i * nv + j;
  for (let i = 0; i < segU; i++) for (let j = 0; j < nv - 1; j++) {
    idx.push(at(i, j, 0), at(i + 1, j, 0), at(i, j + 1, 0), at(i + 1, j, 0), at(i + 1, j + 1, 0), at(i, j + 1, 0));
    if (!single) idx.push(at(i, j, 1), at(i, j + 1, 1), at(i + 1, j, 1), at(i + 1, j, 1), at(i, j + 1, 1), at(i + 1, j + 1, 1));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (!rim || single) return g;
  const rp = [], ri = [];
  for (const j of [0, nv - 1]) for (let i = 0; i < segU; i++) {
    const a = P(i / segU, -1 + (2 * j) / (nv - 1), 1), b = P((i + 1) / segU, -1 + (2 * j) / (nv - 1), 1), c = P((i + 1) / segU, -1 + (2 * j) / (nv - 1), -1), d = P(i / segU, -1 + (2 * j) / (nv - 1), -1);
    const k = rp.length / 3; rp.push(...a, ...b, ...c, ...d);
    ri.push(...(j === 0 ? [k, k + 2, k + 1, k, k + 3, k + 2] : [k, k + 1, k + 2, k, k + 2, k + 3]));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri); rg.computeVertexNormals();
  return mergeAll([g, rg]);
}

/** Frame for a part pointing along dir with its "up" near world up. */
function frameAlong(dir, roll = 0) {
  const z = dir.clone().normalize(), x = new V3().crossVectors(UP, z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize();
  const y = new V3().crossVectors(z, x);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  return m;
}

/**
 * A compound tomato leaf: arched rachis with 3-4 pairs of leaflets, small interstitial leaflets (hi) and a
 * terminal leaflet. lod 0 detailed, 1 far. Local: base at origin, leaf along +z, up +y.
 * Returns { geo, samples (Vector3[] for clearance), len }.
 */
export function compoundLeaf(seed, lod = 0, { missing = 0 } = {}) {
  const r = rng(seed * 7919 + 11), hi = lod === 0, far = lod >= 2;
  const L = r.range(0.44, 0.6), arch = r.range(0.18, 0.42), droop = r.range(0.55, 0.95), bend = r.range(-0.1, 0.1);
  const P = (s) => new V3(L * bend * s * s, L * (arch * s - droop * s * s * 0.8), L * s * (1 - 0.12 * s * s));
  const curve = curveOf([0, 0.2, 0.4, 0.6, 0.8, 1].map(P));
  const parts = [taperTube(curve, hi ? 7 : far ? 3 : 4, (u) => 0.0034 - 0.0019 * u, hi ? 4 : 3)];
  const samples = [P(0.35), P(0.7), P(1)];
  const leaflet = (s, side, len, wid, ang, sd, small = false) => {
    const Pt = curve.getPointAt(s), t = curve.getTangentAt(s), lat = new V3().crossVectors(UP, t).normalize();
    const dir = t.clone().multiplyScalar(Math.cos(ang)).addScaledVector(lat, side * Math.sin(ang));
    dir.y -= r.range(0.15, 0.5); dir.normalize();
    const g = leafletGeometry(len, wid, hi ? { segU: small ? 2 : 4, segV: 1, seed: sd, cup: r.range(0.15, 0.4), droop: r.range(0.05, 0.25), twist: side * r.range(0, 0.35), rim: false, single: true } : { segU: far ? 2 : 3, segV: 1, seed: sd, cup: 0.25, droop: 0.12, rim: false, single: true });
    const m = frameAlong(dir, side * r.range(0.1, 0.45)).setPosition(Pt.clone().addScaledVector(dir, 0.006));
    g.applyMatrix4(m); parts.push(g);
    if (!small) { samples.push(new V3(0, 0, len).applyMatrix4(m), new V3(0, 0, len * 0.5).applyMatrix4(m)); }
  };
  const pairs = far ? 2 : 3 + (r() < 0.45 ? 1 : 0);
  let k = 0;
  for (let p = 0; p < pairs; p++) {
    const s = 0.2 + (0.66 * p) / pairs + r.range(-0.03, 0.03), f = 0.72 + (0.38 * p) / (pairs - 1);
    for (const side of [-1, 1]) {
      k++; if (missing && r() < missing) continue; // torn off or picked
      const len = L * (far ? 0.4 : 0.33) * f * r.range(0.85, 1.12);
      leaflet(s, side, len, len * r.range(0.55, 0.7), (52 - 14 * p / pairs + r.range(-10, 10)) * D2R, seed * 31 + k);
      if (hi && p < pairs - 1 && r() < 0.8) leaflet(s + 0.33 / pairs, side, L * 0.1, L * 0.06, 70 * D2R, seed * 37 + k, true);
    }
  }
  const tl = L * 0.36 * r.range(0.9, 1.1);
  { const Pt = curve.getPointAt(1), t = curve.getTangentAt(1); t.y -= 0.2; t.normalize();
    const g = leafletGeometry(tl, tl * 0.55, hi ? { segU: 4, segV: 1, seed: seed * 41, cup: 0.3, droop: 0.15, rim: false, single: true } : { segU: far ? 2 : 3, segV: 1, seed: seed * 41, rim: false, single: true });
    const m = frameAlong(t, r.range(-0.3, 0.3)).setPosition(Pt); g.applyMatrix4(m); parts.push(g); samples.push(new V3(0, 0, tl).applyMatrix4(m)); }
  const geo = mergeAll(parts); geo.computeBoundingSphere();
  return { geo, samples, len: L };
}
const leafCache = new Map();
/** Shared bank of leaf variants per level of detail: 0 near (8), 1 middle (6), 2 far (6, two leaflet pairs). */
export function leafVariants(lod = 0) {
  if (!leafCache.has(lod)) leafCache.set(lod, Array.from({ length: lod === 0 ? 8 : 6 }, (_, i) => compoundLeaf(100 + i * 13 + lod * 1000, lod, { missing: i % 4 === 3 ? 0.25 : 0 })));
  return leafCache.get(lod);
}

// ---------------------------------------------------------------- fruit
const fruitCache = new Map();
/** Unit tomato (radius 1): ribbed, flattened, shallow stem cavity, stem end up. Top at y ~ 0.76. */
export function fruitGeometry(lod = 0) {
  if (fruitCache.has(lod)) return fruitCache.get(lod);
  const g = new THREE.SphereGeometry(1, [9, 7, 5][lod] ?? 5, [6, 4, 3][lod] ?? 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rho = Math.hypot(x, z), phi = Math.atan2(z, x);
    const rib = 1 + 0.035 * Math.cos(5 * phi + 0.5 * y) * rho * (y > -0.2 ? 1 : 0.5);
    let yy = y * 0.84; if (y > 0.8) yy -= (y - 0.8) * 0.9; // stem cavity
    if (y < -0.9) yy += (-0.9 - y) * 0.4; // blossom end flatter
    p.setXYZ(i, x * rib, yy, z * rib);
  }
  g.computeVertexNormals(); fruitCache.set(lod, g); return g;
}
let calyxGeo = null;
/** Five sepals and a stalk stub on top of a unit fruit (same instance matrix as the fruit). */
export function calyxGeometry() {
  if (calyxGeo) return calyxGeo;
  const parts = [new THREE.CylinderGeometry(0.06, 0.08, 0.22, 5, 1, true).translate(0, 0.82, 0)];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3, dir = new V3(Math.cos(a), -0.42 + 0.2 * Math.sin(k * 2.1), Math.sin(a)).normalize();
    const g = leafletGeometry(0.62 + 0.12 * Math.sin(k * 1.7), 0.2, { segU: 2, segV: 1, cup: -0.2, droop: -0.35, rim: false, seed: k + 5, lobes: 0, single: true });
    g.applyMatrix4(frameAlong(dir).setPosition(new V3(0, 0.74, 0))); parts.push(g);
  }
  return (calyxGeo = mergeAll(parts));
}

// ---------------------------------------------------------------- truss
/**
 * Plan of one truss. Local frame: origin S where the peduncle leaves the main stem, +x outward (away from the
 * stem), +y up. The peduncle rises at `rise`, arches over (with a plastic support clip) and the rachis hangs
 * down and outward with fruits on alternate sides. Fruits nearest the stem are the ripest.
 *   G: grip point on the straight peduncle, C: cut point (nearer the stem), dir: unit vector S -> A.
 */
export function trussPlan(seed, { ripe = 5, n = 6, size = 1, young = false } = {}) {
  const r = rng(seed * 4099 + 17), rise = r.range(24, 36) * D2R, lp = 0.068 + r.range(-0.004, 0.006), R = r.range(0.026, 0.034);
  const dir = new V3(Math.cos(rise), Math.sin(rise), 0);
  const pts = [new V3()], step = 0.004; let p = new V3(), ang = rise;
  for (let s = step; s <= lp + 1e-9; s += step) { p = p.clone().addScaledVector(dir, step); pts.push(p); }
  const A = p.clone(), endAng = -r.range(65, 85) * D2R; let archTop = A.clone();
  while (ang > endAng) { ang -= step / R; p = p.clone().add(new V3(Math.cos(ang), Math.sin(ang), 0).multiplyScalar(step)); pts.push(p); if (Math.abs(ang) < step / R) archTop = p.clone(); }
  const rachStart = pts.length - 1, Lr = 0.03 + n * 0.034, zig = r.range(0.004, 0.01);
  for (let s = step; s <= Lr; s += step) { ang += (-(95 * D2R) - ang) * 0.015 + r.range(-0.01, 0.01); p = p.clone().add(new V3(Math.cos(ang), Math.sin(ang), 0).multiplyScalar(step)); p.z = zig * Math.sin(s * 60); pts.push(p); }
  const along = (s) => pts[Math.min(pts.length - 1, rachStart + Math.round(s / step))];
  const tangentAt = (s) => { const i = Math.min(pts.length - 2, rachStart + Math.round(s / step)); return pts[i + 1].clone().sub(pts[i]).normalize(); };
  const fruits = [], grad = r.range(0.3, 0.55);
  for (let i = 0; i < n; i++) {
    const s = 0.012 + i * 0.034, side = i % 2 ? 1 : -1, Rp = along(s), t = tangentAt(s);
    const rad = 0.029 * size * (1 - 0.012 * i) * r.range(0.93, 1.07) * (young ? r.range(0.45, 0.75) : 1);
    if (!young && i > 0 && i < n - 1 && r() < 0.06) { fruits.push({ Rp, side, rad, gone: true }); continue; } // picked or dropped
    const cls = Math.max(0, Math.min(6, Math.round(ripe - i * grad + r.range(-0.4, 0.4))));
    const off = new V3(0.006 - t.x * 0.004, -0.004, side * (0.006 + rad * 1.04));
    const top = Rp.clone().add(off), c = top.clone().add(new V3(0, -0.76 * rad, 0));
    fruits.push({ Rp, side, rad, cls, top, c, yaw: r.range(0, Math.PI * 2), tilt: r.range(-0.18, 0.18) });
  }
  const G = dir.clone().multiplyScalar(0.044), C = dir.clone().multiplyScalar(0.018);
  return { seed, pts, rachStart, A, archTop, R, rise, dir, G, C, fruits, young, n };
}

/** Geometry of a truss (local frame): { stem, stub, clip, fruits: [{m, cls}] }. stub = S..C, stem = C..end. */
export function trussParts(plan, lod = 0) {
  const hi = lod === 0, far = lod >= 2, radial = hi ? 4 : 3, { pts } = plan;
  const cutI = Math.round(0.018 / 0.004);
  const thin = (a) => pts.filter((_, i) => i === 0 || i === a.length - 1 || i % 3 === 0);
  const pedPts = thin(pts.slice(cutI));
  const total = pts.length - cutI;
  const stem = [taperTube(curveOf(pedPts), far ? 4 : Math.max(5, Math.round(pedPts.length * (hi ? 0.7 : 0.5))), (u) => 0.0034 - 0.0014 * Math.min(1, u * total / (total - (plan.rachStart - cutI) * 0.6)), radial, { caps: !far })];
  const stub = taperTube(curveOf([pts[0], pts[2], pts[cutI]]), 2, 0.0036, radial, { caps: true });
  const fruits = [];
  for (const f of plan.fruits) {
    const knuckle = f.Rp.clone().add(new V3(0.002, -0.003, f.side * (f.gone ? 0.008 : 0.012)));
    if (f.gone) { if (far) continue; stem.push(taperTube(curveOf([f.Rp, knuckle]), 1, 0.0016, 3, { caps: true })); continue; }
    if (!far) stem.push(taperTube(curveOf([f.Rp, knuckle, f.top.clone().add(new V3(0, 0.004, 0))]), hi ? 2 : 1, 0.0017, 3));
    const m = new THREE.Matrix4().compose(f.c, new THREE.Quaternion().setFromEuler(new THREE.Euler(f.tilt, f.yaw, f.tilt * 0.6, 'YXZ')), new V3(f.rad, f.rad, f.rad));
    fruits.push({ m, cls: f.cls });
  }
  let clip = null;
  if (!plan.young && !far) { // support clip hugging the outside of the arch, with a ring at each end
    const c0 = plan.A.clone().add(new V3(Math.sin(plan.rise), -Math.cos(plan.rise), 0).multiplyScalar(plan.R)), R2 = plan.R + 0.0045;
    const arc = new THREE.TorusGeometry(R2, 0.0021, 3, hi ? 8 : 5, 115 * D2R); arc.rotateZ(Math.PI / 2 - plan.rise - 10 * D2R - 115 * D2R + 0.35); arc.translate(c0.x, c0.y, 0);
    const parts = [arc];
    if (hi) for (const a of [Math.PI / 2 - plan.rise + 0.2, Math.PI / 2 - plan.rise - 115 * D2R + 0.45]) {
      const pp = c0.clone().add(new V3(Math.cos(a), Math.sin(a), 0).multiplyScalar(plan.R)), ring = new THREE.TorusGeometry(0.0062, 0.0014, 3, 6);
      ring.applyMatrix4(frameAlong(new V3(-Math.sin(a), Math.cos(a), 0)).setPosition(pp)); parts.push(ring);
    }
    clip = mergeAll(parts);
  }
  return { stem: mergeAll(stem), stub, clip, fruits };
}

/**
 * A truss as its own object (to be cut and carried). Returns { group, stub } where group's origin is the grip
 * point G (children offset by -G) and stub is the bit left on the plant. Place both with the truss matrix.
 */
export function trussObject(plan, lod = 0) {
  const M = cropMaterials(), parts = trussParts(plan, lod), group = new THREE.Group(), inner = new THREE.Group();
  inner.position.copy(plan.G).multiplyScalar(-1); group.add(inner);
  const add = (g, m) => { if (!g) return; const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; inner.add(o); return o; };
  add(parts.stem, M.truss); add(parts.clip, M.clip);
  const fg = fruitGeometry(lod), cg = calyxGeometry();
  for (const f of parts.fruits) {
    const o = new THREE.Mesh(fg, M.fruit[f.cls]); o.matrixAutoUpdate = false; o.matrix.copy(f.m); o.castShadow = o.receiveShadow = true; inner.add(o);
    const c = new THREE.Mesh(cg, M.calyxDS); c.matrixAutoUpdate = false; c.matrix.copy(f.m); c.castShadow = true; inner.add(c);
  }
  const stub = new THREE.Mesh(parts.stub, M.truss); stub.castShadow = true;
  // lowest point relative to G (for laying it down)
  let low = Infinity; for (const f of parts.fruits) low = Math.min(low, new V3().setFromMatrixPosition(f.m).y - f.m.elements[5]);
  group.userData = { plan, parts, low: low - plan.G.y };
  return { group, stub };
}

// ---------------------------------------------------------------- plant
/**
 * Seeded plan of one high-wire stem. Options: x, z (where the stem stands up), side (+1: the path is toward +x),
 * gutterX, gutterTop, wireX, wireY, lean (+1/-1: the lowered stem runs from z - lean*len to z), lod.
 * Returns { stem curve, low (lowered stem points), leaves[], trusses[], strings, ... } in world coordinates.
 */
export function tomatoPlantPlan(seed, o) {
  const { x, z, side = 1, gutterX = x - side * 0.25, gutterTop = 0.6, wireX = x, wireY = 4.15, lean = 1, lod = 0, lowTruss, firstRipe, maxLeaves = 99, leafScale = 1 } = o;
  const r = rng(seed * 104729 + 7), baseY = r.range(0.7, 0.8), H = r.range(3.25, 3.95);
  const topDx = r.range(-0.05, 0.05) + (wireX - x) * 0.8, topDz = r.range(-0.09, 0.09), wob = r.range(0.006, 0.016), ph = r() * 6;
  const sp = []; const N = 9;
  for (let i = 0; i <= N; i++) { const u = i / N, y = baseY + (H - baseY) * u; sp.push(new V3(x + topDx * u * u + wob * Math.sin(u * 13 + ph), y, z + topDz * u + wob * Math.cos(u * 11 + ph))); }
  const stem = curveOf(sp);
  const at = (y) => stem.getPointAt(Math.max(0, Math.min(1, (y - baseY) / (H - baseY))));
  // lowered, bare stem: from the cube on the slab along the gutter, then up into the vertical stem
  const Lh = r.range(0.9, 2.1), z0 = z - lean * Lh, sag = r.range(0.0, 0.05), gx = gutterX + r.range(-0.05, 0.05);
  const low = [new V3(gx, gutterTop + 0.07, z0), new V3(gx + r.range(-0.02, 0.02), gutterTop + 0.16, z0 + lean * 0.12)];
  for (let k = 1; k <= 4; k++) { const u = k / 5; low.push(new V3(gx + (x - gx) * u * u + r.range(-0.03, 0.03), gutterTop + 0.16 + (baseY - 0.14 - gutterTop - 0.16) * u - sag * Math.sin(u * Math.PI) + r.range(-0.015, 0.015), z0 + lean * (0.12 + (Lh - 0.3) * u))); }
  low.push(new V3(x, baseY - 0.1, z - lean * 0.08), sp[0]);
  // trusses
  const nT = 4 + Math.floor(r() * 3), y0 = lowTruss ?? r.range(0.9, 1.2), ripeOff = firstRipe ?? r.range(-1.6, 0.9), trusses = [];
  let y = y0;
  const outward = side > 0 ? 0 : Math.PI;
  for (let k = 0; k < nT; k++) {
    const ripe = 5.6 + ripeOff - k * r.range(1.1, 1.7), young = y > 2.2;
    const harvested = k === 0 && lowTruss == null && ripe > 5.2 && r() < 0.35;
    trusses.push({ y, yaw: outward + r.range(-0.75, 0.75) * (k === 0 ? 0.6 : 1), tilt: r.range(-0.12, 0.12), seed: seed * 17 + k, ripe, n: young ? 3 + Math.floor(r() * 4) : 4 + Math.floor(r() * 4), size: r.range(0.92, 1.08), young, harvested, plant: seed });
    y += r.range(0.2, 0.3); if (y > H - 0.35) break;
  }
  for (const t of trusses) t.p = at(t.y);
  // leaves (stripped below the lowest truss that still hangs)
  const firstHanging = trusses.find((t) => !t.harvested)?.y ?? y0, nL = Math.min(maxLeaves, 15 + Math.floor(r() * 6));
  const yL0 = firstHanging + r.range(0.14, 0.34), leaves = [], psi0 = r() * Math.PI * 2;
  for (let i = 0; i < nL; i++) {
    const u = i / (nL - 1), ly = yL0 + (H - 0.04 - yL0) * Math.pow(u, 0.85) + r.range(-0.03, 0.03);
    if (ly > H) break;
    const top = u > 0.8, old = i < 2 && r() < 0.5;
    leaves.push({ p: at(ly), y: ly, yaw: psi0 + i * 137.5 * D2R + r.range(-0.35, 0.35), tilt: (top ? r.range(40, 65) : r.range(10, 40)) * D2R, roll: r.range(-0.25, 0.25),
      scale: leafScale * (1.12 - 0.5 * Math.pow(u, 1.8)) * r.range(0.88, 1.1), variant: Math.floor(r() * 8), mat: old ? 2 : top ? 1 : r() < 0.3 ? 3 : 0, idx: i });
  }
  const hook = new V3(wireX, wireY, z + topDz * 0.6);
  return { seed, x, z, side, H, baseY, stem, at, low, trusses, leaves, hook, top: sp[N], lod, gutterX: gx, gutterTop, cube: low[0] };
}

/** Matrix of a leaf in a plan (world). */
export function leafMatrix(l, out = new THREE.Matrix4()) {
  return out.compose(l.p, new THREE.Quaternion().setFromEuler(new THREE.Euler(-l.tilt, l.yaw, l.roll, 'YXZ')), new V3(l.scale, l.scale, l.scale));
}
/** Matrix of a truss in a plan (world): local frame at S, +x outward. */
export function trussMatrix(t, out = new THREE.Matrix4()) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.yaw, t.tilt, 'YXZ'));
  // S sits on the stem surface on the outward side
  const off = new V3(0.007, 0, 0).applyQuaternion(q);
  return out.compose(t.p.clone().add(off), q, new V3(1, 1, 1));
}
/** World sample points of a leaf (for clearance checks). */
export function leafSamples(l, lod = 0) {
  const m = leafMatrix(l); return leafVariants(lod)[l.variant % leafVariants(lod).length].samples.map((s) => s.clone().applyMatrix4(m));
}
/** A single leaf as an object, pivoting at its base (for leaves that are moved aside). */
export function leafObject(l, lod = 0) {
  const M = cropMaterials(), v = leafVariants(lod)[l.variant % leafVariants(lod).length];
  const pivot = new THREE.Group(), o = new THREE.Mesh(v.geo, M.leafDS[l.mat]); o.castShadow = o.receiveShadow = true; pivot.add(o);
  leafMatrix(l).decompose(pivot.position, pivot.quaternion, pivot.scale);
  pivot.userData.rest = pivot.quaternion.clone(); return pivot;
}

/**
 * Build a crop row from plans. Items with `dynamic` or `removed` set are left out (the scene builds the
 * moving ones). Plans with lod 2 get a much lighter vine (two-pair leaves, no clips or string spiral). Pieces are
 * split into `chunk`-metre lengths of row so that the renderer can cull them. Returns { group, counts }.
 * Instanced: leaves, fruits, calyxes. Merged: stems, truss stems, strings, clips, hooks, cubes, drippers.
 */
export function buildCropRow(plans, { drip = true, chunk = 1.5, shadows = true } = {}) {
  const M = cropMaterials(), group = new THREE.Group(); group.name = 'cropRow';
  const geoBy = new Map(), leafM = new Map(), fruitM = new Map(), tm = new THREE.Matrix4();
  const push = (map, key, m) => { if (!map.has(key)) map.set(key, []); map.get(key).push(m.clone()); };
  for (const P of plans) {
    // pieces are grouped in `chunk`-metre lengths of row so that the parts out of view (or out of the shadow
    // frustum) are culled
    const ck = Math.floor(P.z / chunk);
    if (!geoBy.has(ck)) geoBy.set(ck, { stem: [], stemOld: [], truss: [], clip: [], string: [], hook: [], rockwool: [], capillary: [] });
    const geo = geoBy.get(ck), hi = P.lod === 0, far = P.lod >= 2, rr = rng(P.seed * 3 + 1);
    // vertical stem: bare and old below the leaves, green above
    const firstLeaf = P.leaves[0]?.y ?? P.baseY + 0.6, uSplit = (firstLeaf - 0.1 - P.baseY) / (P.H - P.baseY);
    const pts = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => P.stem.getPointAt(a + ((b - a) * i) / n));
    geo.stemOld.push(taperTube(curveOf(pts(0, uSplit, 4)), hi ? 8 : far ? 2 : 3, 0.0078, hi ? 6 : far ? 3 : 4));
    geo.stem.push(taperTube(curveOf(pts(uSplit, 1, 8)), hi ? 22 : far ? 4 : 7, (u) => 0.0074 - 0.0034 * u * u, hi ? 6 : far ? 3 : 4, { caps: !far }));
    geo.stemOld.push(taperTube(curveOf(P.low), hi ? 18 : far ? 4 : 6, (u) => 0.0082 + 0.0012 * Math.sin(u * 40), hi ? 6 : far ? 3 : 4));
    // leaf scars and old truss stubs on the bare stem
    if (hi) {
      const all = [...P.low.slice(1), ...pts(0, uSplit, 3)];
      for (let i = 1; i < all.length; i++) {
        const a = all[i - 1], b = all[i], d = b.clone().sub(a); const L = d.length(); d.normalize();
        for (let s = 0.04; s < L; s += rr.range(0.06, 0.11)) {
          const c = a.clone().addScaledVector(d, s), side = new V3().crossVectors(d, new V3(rr() - 0.5, rr() - 0.5, rr() - 0.5)).normalize();
          if (rr() < 0.3) geo.stemOld.push(taperTube(curveOf([c, c.clone().addScaledVector(side, 0.02).addScaledVector(d, 0.008)]), 1, 0.0026, 4, { caps: true }));
          else geo.stemOld.push(new THREE.SphereGeometry(0.0062, 4, 2).scale(1, 0.7, 1).applyMatrix4(frameAlong(side).setPosition(c.clone().addScaledVector(side, 0.005))));
        }
      }
    }
    // string from the roller hook down the stem, clips every ~0.3 m
    const top = P.top.clone().add(new V3(0.01, 0, 0.004));
    geo.string.push(rod(P.hook.toArray(), top.toArray(), 0.0011, 3));
    if (!far) geo.string.push(taperTube(curveOf(pts(0.05, 1, 6).map((p, i) => p.clone().add(new V3(0.0095 * Math.cos(i * 2.2), 0, 0.0095 * Math.sin(i * 2.2))))), hi ? 18 : 6, 0.0011, 3));
    if (!far) for (let y = firstLeaf - 0.3; y < P.H - 0.2; y += rr.range(0.25, 0.4)) {
      const c = P.at(y), ring = new THREE.TorusGeometry(0.014, 0.0022, 3, hi ? 8 : 6); ring.rotateX(Math.PI / 2); ring.rotateZ(rr.range(-0.2, 0.2)); ring.translate(c.x, c.y, c.z); geo.clip.push(ring);
    }
    { const h = P.hook; geo.hook.push(new THREE.CylinderGeometry(0.019, 0.019, 0.032, hi ? 12 : far ? 4 : 6).rotateZ(Math.PI / 2).translate(h.x, h.y - 0.035, h.z), rod([h.x, h.y - 0.02, h.z], [h.x, h.y + 0.008, h.z], 0.002, 4)); }
    // rockwool cube and dripper
    { const c = P.cube; geo.rockwool.push(new THREE.BoxGeometry(0.1, 0.065, 0.1).translate(P.gutterX, P.gutterTop + 0.0325 + 0.075, c.z));
      if (drip) { const d0 = new V3(P.gutterX + 0.11 * Math.sign(P.x - P.gutterX || 1), P.gutterTop + 0.09, c.z + 0.06), peg = new V3(P.gutterX + 0.03, P.gutterTop + 0.15, c.z + 0.02);
        geo.capillary.push(taperTube(curveOf([d0, d0.clone().add(new V3(0, 0.05, 0.02)), peg.clone().add(new V3(0.02, 0.04, 0)), peg]), hi ? 8 : 3, 0.0018, 3), rod([peg.x, peg.y - 0.045, peg.z], [peg.x, peg.y + 0.005, peg.z], 0.0035, 4)); } }
    // trusses
    for (const t of P.trusses) {
      if (t.removed || t.dynamic || (far && (t.young || t.y > P.trusses[0].y + (P.trussSpan ?? 0.75)))) continue; // far: the lower, ripening trusses only
      const plan = trussPlan(t.seed, { ripe: t.ripe, n: t.n, size: t.size, young: t.young }), tl = Math.max(P.lod, t.young ? 1 : 0), parts = trussParts(plan, tl), m = trussMatrix(t, tm); // young trusses: small, high up
      if (!far) geo.truss.push(parts.stub.applyMatrix4(m));
      if (t.harvested) continue;
      geo.truss.push(parts.stem.applyMatrix4(m)); if (parts.clip) geo.clip.push(parts.clip.applyMatrix4(m));
      for (const f of parts.fruits) push(fruitM, ck + ':' + tl + ':' + f.cls, new THREE.Matrix4().multiplyMatrices(m, f.m));
    }
    for (const l of P.leaves) { if (l.removed || l.dynamic) continue; push(leafM, ck + ':' + P.lod + ':' + (l.variant % (P.lod === 0 ? 8 : 6)) + ':' + l.mat, leafMatrix(l, tm)); }
  }
  for (const geo of geoBy.values()) for (const [k, list] of Object.entries(geo)) {
    if (!list.length) continue;
    const g = mergeAll(list); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M[k] || M.stem); m.castShadow = shadows && !['capillary', 'clip', 'hook'].includes(k); m.receiveShadow = true; m.name = 'crop:' + k; group.add(m);
  }
  const inst = (g, mat, mats, name) => { const im = new THREE.InstancedMesh(g, mat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = shadows; im.receiveShadow = true; im.name = name; im.computeBoundingSphere(); group.add(im); return im; };
  let nLeaves = 0, nFruit = 0;
  for (const [k, mats] of leafM) { const [, lod, v, mat] = k.split(':').map(Number); inst(leafVariants(lod)[v].geo, M.leafDS[mat], mats, 'leaves'); nLeaves += mats.length; }
  for (const [k, mats] of fruitM) { const [, lod, cls] = k.split(':').map(Number); inst(fruitGeometry(lod), M.fruit[cls], mats, 'fruit'); if (lod === 0) inst(calyxGeometry(), M.calyxDS, mats, 'calyx').castShadow = false; nFruit += mats.length; }
  return { group, counts: { leaves: nLeaves, fruit: nFruit } };
}

// ---------------------------------------------------------------- glasshouse hardware
const hwMat = {};
const once = (k, f) => (hwMat[k] ||= f());
export const pipePaint = () => once('pipe', () => new THREE.MeshPhysicalMaterial({ name: 'pipePaint', color: 0xb3b6b2, roughness: 1, roughnessMap: wearMap(61, 0.7, 0.42), metalness: 0.35, clearcoat: 0.2, clearcoatRoughness: 0.5 }));
export const galv = () => once('galv', () => new THREE.MeshStandardMaterial({ name: 'galvanised', color: 0xa9aeb0, roughness: 1, roughnessMap: wearMap(62, 0.6, 0.48), metalness: 0.75 }));
export const slabFilm = () => once('slab', () => new THREE.MeshStandardMaterial({ name: 'slabFilm', color: 0xe6e5dd, roughness: 1, roughnessMap: wearMap(63, 0.8, 0.6) }));
export const dripTube = () => once('drip', () => new THREE.MeshStandardMaterial({ name: 'dripTube', color: 0x19191a, roughness: 0.45 }));

/**
 * Twin heating pipes on low stands, used as a trolley rail. Runs along z from z0 (far, with a U-bend) to z1.
 * gauge: centre-to-centre; y: pipe centre height. Returns a Group.
 */
export function heatingPipeRail({ x = 0, z0 = -14, z1 = 6, gauge = 0.55, y = 0.115, r = 0.0255, every = 1.25, seed = 1 } = {}) {
  const parts = [], stands = [], rr = rng(seed);
  for (const s of [-1, 1]) parts.push(new THREE.CylinderGeometry(r, r, z1 - z0, 18, 1, true).rotateX(Math.PI / 2).translate(x + s * gauge / 2, y, (z0 + z1) / 2));
  const bend = new THREE.TorusGeometry(gauge / 2, r, 12, 18, Math.PI); bend.rotateX(Math.PI / 2); bend.rotateY(Math.PI); bend.translate(x, y, z0); parts.push(bend);
  for (let z = z0 + 0.5 + rr.range(0, 0.3); z < z1; z += every + rr.range(-0.08, 0.08)) for (const s of [-1, 1]) {
    const px = x + s * gauge / 2;
    stands.push(new THREE.BoxGeometry(0.1, 0.004, 0.06).translate(px, 0.002, z), new THREE.BoxGeometry(0.03, y - r - 0.006, 0.006).translate(px, (y - r) / 2, z));
    const saddle = new THREE.TorusGeometry(r + 0.004, 0.0035, 4, 10, Math.PI); saddle.rotateZ(Math.PI); saddle.translate(px, y, z); stands.push(saddle);
  }
  const g = new THREE.Group(); g.name = 'pipeRail';
  const pm = new THREE.Mesh(mergeAll(parts), pipePaint()); pm.castShadow = pm.receiveShadow = true; g.add(pm);
  const sm = new THREE.Mesh(mergeAll(stands), galv()); sm.castShadow = sm.receiveShadow = true; g.add(sm);
  return g;
}

/**
 * Hanging gutter with slabs and a drip line, hung on rods from the structure. Runs along z (z0..z1) at x,
 * top of the gutter at `top`. Slabs: 1.0 m x 0.15 x 0.075, white film. Returns a Group.
 */
export function hangingGutter({ x = 0, z0 = -14, z1 = 6, top = 0.6, hangTo = 5.5, seed = 1 } = {}) {
  const rr = rng(seed), W = 0.26, Dp = 0.07, t = 0.0012;
  const sh = new THREE.Shape(); // W-ish profile: flat bottom with a raised centre rib, side lips
  sh.moveTo(-W / 2 - 0.012, 0); sh.lineTo(-W / 2, 0); sh.lineTo(-W / 2, -Dp); sh.lineTo(-0.02, -Dp); sh.lineTo(-0.012, -Dp + 0.01); sh.lineTo(0.012, -Dp + 0.01); sh.lineTo(0.02, -Dp); sh.lineTo(W / 2, -Dp); sh.lineTo(W / 2, 0); sh.lineTo(W / 2 + 0.012, 0);
  sh.lineTo(W / 2 + 0.012, -t); sh.lineTo(W / 2 - t, -t); sh.lineTo(W / 2 - t, -Dp + t); sh.lineTo(0.02, -Dp + t); sh.lineTo(0.012, -Dp + 0.01 + t); sh.lineTo(-0.012, -Dp + 0.01 + t); sh.lineTo(-0.02, -Dp + t); sh.lineTo(-W / 2 + t, -Dp + t); sh.lineTo(-W / 2 + t, -t); sh.lineTo(-W / 2 - 0.012, -t);
  const gut = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 }); gut.translate(x, top, z0);
  const metal = [gut], slabs = [], drip = [];
  for (let z = z0 + 0.15; z < z1 - 0.5; z += 1.02 + rr.range(0, 0.02)) {
    slabs.push(new THREE.BoxGeometry(0.15, 0.075, 1.0, 1, 1, 1).translate(x + rr.range(-0.012, 0.012), top - Dp + 0.01 + 0.0375, z + 0.5));
  }
  for (let z = z0 + 1; z < z1; z += 2.5 + rr.range(-0.2, 0.2)) {
    metal.push(rod([x, top - Dp, z], [x, hangTo, z], 0.003, 4), new THREE.BoxGeometry(W + 0.03, 0.004, 0.03).translate(x, top - Dp - 0.003, z));
  }
  drip.push(new THREE.CylinderGeometry(0.008, 0.008, z1 - z0, 8, 1, true).rotateX(Math.PI / 2).translate(x - W / 2 + 0.03, top - Dp + 0.02, (z0 + z1) / 2));
  const g = new THREE.Group(); g.name = 'gutter';
  for (const [list, mat] of [[metal, galv()], [slabs, slabFilm()], [drip, dripTube()]]) { const m = new THREE.Mesh(mergeAll(list), mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

// ---------------------------------------------------------------- harvest crate
const crateCache = new Map();
/** Vented stacking crate 600 x 400 x 180 (outer), origin at the bottom centre, long side along z. */
export function crateGeometry({ w = 0.4, d = 0.6, h = 0.18, lod = 0 } = {}) {
  const key = [w, d, h, lod].join(':'); if (crateCache.has(key)) return crateCache.get(key);
  const t = 0.004, P = [], box = (sx, sy, sz, x, y, z) => P.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  // floor: bars both ways
  if (!lod) for (let i = 0; i <= 10; i++) box(0.012, 0.01, d - 0.01, -w / 2 + 0.01 + (i * (w - 0.02)) / 10, 0.009, 0);
  if (!lod) for (let i = 0; i <= 12; i++) box(w - 0.01, 0.008, 0.008, 0, 0.004, -d / 2 + 0.01 + (i * (d - 0.02)) / 12);
  // feet ring, bands, rim with an outward lip
  for (const [y, hh] of [[0.012, 0.024], [h * 0.52, 0.012], [h - 0.012, 0.024]]) {
    for (const s of [-1, 1]) { box(w, hh, t, 0, y, s * (d / 2 - t / 2)); box(t, hh, d - 2 * t, s * (w / 2 - t / 2), y, 0); }
  }
  for (const s of [-1, 1]) { box(w + 0.012, 0.004, 0.008, 0, h - 0.002, s * (d / 2 + 0.002)); box(0.008, 0.004, d + 0.012, s * (w / 2 + 0.002), h - 0.002, 0); }
  // ribs between the bands (the slots between them are the vents)
  for (const s of [-1, 1]) {
    const nw = lod ? 5 : 14, nd = lod ? 7 : 20;
    for (let i = 0; i <= nw; i++) box(0.009, h - 0.03, t * 1.5, -w / 2 + 0.012 + (i * (w - 0.024)) / nw, h / 2, s * (d / 2 - t * 0.75));
    for (let i = 0; i <= nd; i++) { const zz = -d / 2 + 0.012 + (i * (d - 0.024)) / nd; box(t * 1.5, h - 0.03, 0.009, s * (w / 2 - t * 0.75), h / 2, zz); }
    for (const sx of [-1, 1]) box(0.03, h, 0.03, sx * (w / 2 - 0.015), h / 2, s * (d / 2 - 0.015)); // corner posts
    box(t * 2, 0.03, 0.12, s * (w / 2 - t), h - 0.04, 0); // handle grip block on the short side
  }
  const g = mergeAll(P); crateCache.set(key, g); return g;
}
const crateMats = new Map();
export function crateMaterial(color = 0x2d4a35, seed = 1, wear = 0.5) {
  const k = color + ':' + seed; if (!crateMats.has(k)) crateMats.set(k, new THREE.MeshPhysicalMaterial({ name: 'crate', color, roughness: 1, roughnessMap: wearMap(seed + 70, wear, 0.5), clearcoat: 0.05 }));
  return crateMats.get(k);
}
/** A harvest crate mesh. */
export function harvestCrate({ color = 0x2d4a35, seed = 1, wear = 0.5, lod = 0 } = {}) {
  const m = new THREE.Mesh(crateGeometry({ lod }), crateMaterial(color, seed % 4, wear)); m.castShadow = m.receiveShadow = true; m.name = 'crate'; return m;
}

/**
 * Lying pose of a truss in a crate: hanging truss turned by yaw, then tipped toward +z by `tip`.
 * Returns the rotation (Quaternion) to apply to a truss whose plant frame had rotation qPlant.
 */
export function layRotation(yaw, tip = 85 * D2R) {
  return new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -tip).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
}
