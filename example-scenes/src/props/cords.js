/**
 * Cords and straps as real tubes: a parallel-transport sweep of a 2D profile along a polyline.
 *
 *   tubeGeometry(points, r, radial)       static tube (BufferGeometry), open ends
 *   sweepGeometry(points, profile)        any closed profile (roundProfile, rectProfile)
 *   DeformingTube                         one mesh whose vertices are rewritten from a new polyline each frame
 *                                         (userData.deforms = true; the only kind of vertex edit the exporter expects)
 *   resample(ctrl, step)                  centripetal Catmull-Rom through control points, resampled every `step` m
 *   hookLoopTie(centre, dir, r, opts)     a hook-and-loop strap wrapped round a bundle (geometry)
 *   cordCoil({ r, turns, seed })          a coiled spare cord with two ties (geometry, origin at its centre)
 *
 * All pure; no randomness except through a seeded rng.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../stage/rng.js';

const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _pt = new THREE.Vector3();

/** Closed round profile: [[px, py, nx, ny], ...]. */
export function roundProfile(r, n = 8) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); out.push([r * c, r * s, c, s]); }
  return out;
}
/** Flat strap profile (w along the normal axis, h along the binormal), with rounded corners. */
export function rectProfile(w, h, n = 3) {
  const out = [], rr = Math.min(w, h) * 0.45, hw = w / 2 - rr, hh = h / 2 - rr;
  const corners = [[hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI], [hw, -hh, Math.PI * 1.5]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    out.push([cx + rr * c, cy + rr * s, c, s]);
  }
  return out;
}

/**
 * Write a sweep of `profile` along `pts` into pos/nor (Float32Array, pts.length * profile.length * 3).
 * Frames by parallel transport from `up0` at the first point (projected), so a cord keeps its twist smooth.
 * scale(i) optionally scales the profile at point i.
 */
export function sweepInto(pts, profile, pos, nor, up0, scale) {
  const N = pts.length, M = profile.length;
  const T = new THREE.Vector3(), Tprev = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
    T.subVectors(b, a); if (T.lengthSq() < 1e-14) T.copy(Tprev.lengthSq() ? Tprev : _t.set(0, 0, 1)); T.normalize();
    if (i === 0) {
      Nn.copy(up0 || _n.set(0, 1, 0)); Nn.addScaledVector(T, -Nn.dot(T));
      if (Nn.lengthSq() < 1e-8) { Nn.set(1, 0, 0).addScaledVector(T, -T.x); if (Nn.lengthSq() < 1e-8) Nn.set(0, 0, 1).addScaledVector(T, -T.z); }
      Nn.normalize();
    } else {
      _q.setFromUnitVectors(Tprev, T); Nn.applyQuaternion(_q); Nn.addScaledVector(T, -Nn.dot(T)).normalize();
    }
    B.crossVectors(T, Nn);
    const s = scale ? scale(i) : 1, p = pts[i];
    for (let j = 0; j < M; j++) {
      const [px, py, nx, ny] = profile[j], k = (i * M + j) * 3;
      pos[k] = p.x + (Nn.x * px + B.x * py) * s; pos[k + 1] = p.y + (Nn.y * px + B.y * py) * s; pos[k + 2] = p.z + (Nn.z * px + B.z * py) * s;
      nor[k] = Nn.x * nx + B.x * ny; nor[k + 1] = Nn.y * nx + B.y * ny; nor[k + 2] = Nn.z * nx + B.z * ny;
    }
    Tprev.copy(T);
  }
}
function sweepIndex(N, M) {
  const idx = new (N * M > 65000 ? Uint32Array : Uint16Array)((N - 1) * M * 6);
  let k = 0;
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + ((j + 1) % M), c = a + M, d = b + M;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return idx;
}
function sweepUV(N, M, pts) {
  const uv = new Float32Array(N * M * 2); let len = 0;
  for (let i = 0; i < N; i++) {
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    for (let j = 0; j < M; j++) { uv[(i * M + j) * 2] = len * 20; uv[(i * M + j) * 2 + 1] = j / M; }
  }
  return uv;
}

/** Static sweep geometry (open ends). */
export function sweepGeometry(pts, profile, { up, scale } = {}) {
  const N = pts.length, M = profile.length, pos = new Float32Array(N * M * 3), nor = new Float32Array(N * M * 3);
  sweepInto(pts, profile, pos, nor, up, scale);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(sweepUV(N, M, pts), 2));
  g.setIndex(new THREE.BufferAttribute(sweepIndex(N, M), 1));
  return g;
}
export const tubeGeometry = (pts, r = 0.0015, radial = 8, opts) => sweepGeometry(pts, roundProfile(r, radial), opts);

/** Centripetal Catmull-Rom through ctrl (Vector3[]), resampled about every `step` metres (at least `min` points). */
export function resample(ctrl, step = 0.01, min = 8) {
  const c = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const n = Math.max(min, Math.ceil(c.getLength() / step) + 1);
  return c.getSpacedPoints(n - 1);
}

/** A tube whose vertices are rebuilt from a polyline of fixed length n every frame. */
export class DeformingTube {
  constructor(n, r, radial, material) {
    this.n = n; this.profile = roundProfile(r, radial);
    const M = radial, g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * M * 3); this.nor = new Float32Array(n * M * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(n * M * 2); for (let i = 0; i < n; i++) for (let j = 0; j < M; j++) { uv[(i * M + j) * 2] = i / (n - 1); uv[(i * M + j) * 2 + 1] = j / M; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(sweepIndex(n, M), 1));
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; this.mesh.userData.deforms = true; this.mesh.userData.dynamic = true; this.mesh.name = 'moved-cord';
  }
  update(pts, up) {
    sweepInto(pts, this.profile, this.pos, this.nor, up);
    this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}

/**
 * Hook-and-loop strap round a bundle: centre, bundle direction `dir`, bundle radius r. The strap is 12 mm wide,
 * about 1.6 mm thick, wraps slightly more than once and ends in a short loose tail. Returns geometry.
 */
export function hookLoopTie(centre, dir, r, { width = 0.012, thick = 0.0016, seed = 1, squash = 1 } = {}) {
  const R = rng(seed), d = dir.clone().normalize();
  const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const e1 = u.clone().addScaledVector(d, -u.dot(d)).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
  const a0 = R() * Math.PI * 2, turns = 1.12, n = 26, pts = [];
  const rr = r + thick * 0.6;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * turns * Math.PI * 2, k = i / n, lift = k > 0.88 ? (k - 0.88) * 0.06 : 0; // overlap rides on top
    const rad = rr + (k > 0.9 ? thick : 0) + lift;
    pts.push(centre.clone().addScaledVector(e1, Math.cos(a) * rad * squash).addScaledVector(e2, Math.sin(a) * rad).addScaledVector(d, (k - 0.5) * 0.0016));
  }
  // the strap's flat side faces the bundle: profile width along the bundle direction
  const g = sweepGeometry(pts, rectProfile(thick, width, 1), { up: e1.clone().multiplyScalar(-1) });
  // straps are wide along d: the sweep's binormal is along the circle normal (d) when the normal points inward
  return g;
}

/** Coiled spare cord: `turns` loops of radius r stacked a little, with two short ties. Origin at the coil centre. */
export function cordCoil({ r = 0.09, turns = 7, cord = 0.0015, seed = 3 } = {}) {
  const R = rng(seed), pts = [], n = Math.round(turns * 36);
  for (let i = 0; i <= n; i++) {
    const a = (i / 36) * Math.PI * 2, k = i / n;
    const rad = r * (1 + 0.06 * Math.sin(a * 0.5 + R() * 0.02) + 0.04 * Math.sin(k * 23.0));
    pts.push(new THREE.Vector3(Math.cos(a) * rad, cord + (k * turns * 0.0024) + 0.002 * Math.sin(a * 2.3), Math.sin(a) * rad * 0.92));
  }
  // loose ends trailing off the coil
  const end = pts[pts.length - 1].clone();
  pts.push(end.clone().add(new THREE.Vector3(0.03, -0.002, 0.04)), end.clone().add(new THREE.Vector3(0.05, -0.004, 0.11)));
  const coil = tubeGeometry(resample(pts, 0.006), cord, 6);
  return { coil, ties: [0.3, 3.4].map((a, i) => hookLoopTie(new THREE.Vector3(Math.cos(a) * r, cord + 0.008, Math.sin(a) * r * 0.92), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), 0.009, { seed: seed + i, squash: 0.7 })) };
}

export function mergeAll(geos) {
  const list = geos.filter(Boolean).map((g) => (g.index ? g : g)).map((g) => { const c = g.clone(); for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); return c.index ? c.toNonIndexed() : c; });
  return list.length ? mergeGeometries(list) : null;
}
