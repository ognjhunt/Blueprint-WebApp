// Geometry builders: bevelled boxes, aluminium extrusion, totes, cartons, bottles, jars.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const rbox = (w, h, d, r = 0.004, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
}
export function place(obj, x, y, z, rx = 0, ry = 0, rz = 0) { obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); return obj; }

function roundedRectShape(w, h, r, shape = new THREE.Shape()) {
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y); shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y); return shape;
}
function roundedRectPath(w, h, r) { return roundedRectShape(w, h, r, new THREE.Path()); }

// 40x40 slotted profile cross-section (T-slot openings 8 mm, simplified as notches)
const profileCache = new Map();
function profileShape(s) {
  const h = s / 2, o = 0.004, dpt = 0.0045, c = 0.0015, sh = new THREE.Shape();
  // go around with a notch in the middle of each side
  const pts = [];
  const side = (ax, ay, bx, by, nx, ny) => { // from a to b, outward normal n
    const mx = (ax + bx) / 2, my = (ay + by) / 2, tx = (bx - ax) / (2 * h), ty = (by - ay) / (2 * h);
    pts.push([ax + tx * c, ay + ty * c], [mx - tx * o, my - ty * o], [mx - tx * o - nx * dpt, my - ty * o - ny * dpt],
      [mx + tx * o - nx * dpt, my + ty * o - ny * dpt], [mx + tx * o, my + ty * o], [bx - tx * c, by - ty * c]);
  };
  side(-h, -h, h, -h, 0, -1); side(h, -h, h, h, 1, 0); side(h, h, -h, h, 0, 1); side(-h, h, -h, -h, -1, 0);
  sh.moveTo(...pts[0]); for (const p of pts.slice(1)) sh.lineTo(...p); sh.closePath();
  sh.holes.push(new THREE.Path().absarc(0, 0, 0.0035, 0, Math.PI * 2, true));
  return sh;
}
/** Aluminium extrusion of length len along +Y, centred, with end bevel. */
export function extrusion(len, s = 0.04) {
  const key = len.toFixed(4) + ':' + s;
  if (profileCache.has(key)) return profileCache.get(key);
  const g = new THREE.ExtrudeGeometry(profileShape(s), { depth: len - 0.002, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0008, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -(len - 0.002) / 2); g.rotateX(-Math.PI / 2);
  profileCache.set(key, g); return g;
}
/** Extrusion between two points (any axis). */
export function beam(mat, a, b, s = 0.04) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const m = mesh(extrusion(len, s), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}

/** Plastic tote, open top, wall t, outer w (x) d (z) h (y); origin at bottom centre. */
export function toteGeometry(w, d, h, t = 0.004) {
  const r = 0.02;
  const outer = roundedRectShape(w, d, r); outer.holes.push(roundedRectPath(w - 2 * t, d - 2 * t, r - t));
  const walls = new THREE.ExtrudeGeometry(outer, { depth: h - 0.012, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 5 });
  walls.rotateX(-Math.PI / 2); walls.translate(0, 0.006, 0);
  const rimS = roundedRectShape(w + 0.014, d + 0.014, r + 0.007); rimS.holes.push(roundedRectPath(w - 2 * t, d - 2 * t, r - t));
  const rim = new THREE.ExtrudeGeometry(rimS, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 5 });
  rim.rotateX(-Math.PI / 2); rim.translate(0, h - 0.011, 0);
  const floor = rbox(w - 0.006, 0.006, d - 0.006, 0.003); floor.translate(0, 0.004, 0);
  const parts = [walls, rim, floor];
  // vertical ribs on the long walls, horizontal band under the rim
  for (const sz of [-1, 1]) for (let i = -3; i <= 3; i++) { const g = rbox(0.008, h - 0.03, 0.006, 0.002); g.translate(i * w / 8, (h - 0.03) / 2 + 0.006, sz * (d / 2 + 0.002)); parts.push(g); }
  for (const sx of [-1, 1]) for (let i = -2; i <= 2; i++) { const g = rbox(0.006, h - 0.03, 0.008, 0.002); g.translate(sx * (w / 2 + 0.002), (h - 0.03) / 2 + 0.006, i * d / 6); parts.push(g); }
  // handle cut-outs on the short sides (dark recess)
  const nonIdx = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  return mergeGeometries(nonIdx);
}

/** Bottle profile (HDPE/PET). Origin at base centre. */
export function bottleGeometry(r = 0.035, h = 0.19) {
  const pts = [], neckR = 0.014, shoulder = h * 0.68, neckY = h * 0.86;
  pts.push(new THREE.Vector2(0, 0));
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - 0.006 + Math.sin(a) * 0.006, 0.006 - Math.cos(a) * 0.006)); }
  pts.push(new THREE.Vector2(r, shoulder));
  for (let i = 1; i <= 10; i++) { const s = i / 10, e = s * s * (3 - 2 * s); pts.push(new THREE.Vector2(r + (neckR - r) * e, shoulder + (neckY - shoulder) * s)); }
  pts.push(new THREE.Vector2(neckR, h - 0.004), new THREE.Vector2(neckR + 0.002, h - 0.003), new THREE.Vector2(neckR + 0.002, h), new THREE.Vector2(0, h));
  return new THREE.LatheGeometry(pts, 28);
}
export function capGeometry(r = 0.0165, h = 0.022) {
  const g = new THREE.CylinderGeometry(r, r, h, 28, 1); // ridged cap: perturb radius
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.025 * Math.max(0, Math.cos(a * 18)); if (Math.hypot(x, z) > r * 0.9) { p.setX(i, x * k); p.setZ(i, z * k); } }
  g.computeVertexNormals(); const top = rbox(r * 1.9, 0.002, r * 1.9, 0.0009); return g;
}
/** Glass jar shell (open lathe, thick wall), origin at base. */
export function jarGeometry(r = 0.037, h = 0.105) {
  const pts = [], neckR = r - 0.006;
  pts.push(new THREE.Vector2(0, 0.004));
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - 0.008 + Math.sin(a) * 0.008, 0.008 - Math.cos(a) * 0.008)); }
  pts.push(new THREE.Vector2(r, h * 0.78));
  for (let i = 1; i <= 6; i++) { const s = i / 6; pts.push(new THREE.Vector2(r + (neckR - r) * Math.sin(s * Math.PI / 2), h * 0.78 + h * 0.12 * s)); }
  pts.push(new THREE.Vector2(neckR, h - 0.002), new THREE.Vector2(neckR - 0.003, h), new THREE.Vector2(neckR - 0.003, h * 0.8), new THREE.Vector2(0, 0.008));
  return new THREE.LatheGeometry(pts, 28);
}

/** Corrugated carton, open, with four flaps folded outward. Origin at bottom centre. */
export function carton(mats, w = 0.36, d = 0.28, h = 0.2, { flapAngle = 2.05, seed = 0 } = {}) {
  const g = new THREE.Group(), t = 0.0045;
  const wall = (W, H) => rbox(W, H, t, 0.0018, 1);
  const add = (geo, mat, x, y, z, ry = 0) => { const m = mesh(geo, mat); place(m, x, y, z, 0, ry, 0); g.add(m); return m; };
  add(wall(w, h), mats.board, 0, h / 2, d / 2 - t / 2);
  add(wall(w, h), mats.board, 0, h / 2, -d / 2 + t / 2);
  add(wall(d - 2 * t, h), mats.board, w / 2 - t / 2, h / 2, 0, Math.PI / 2);
  add(wall(d - 2 * t, h), mats.board, -w / 2 + t / 2, h / 2, 0, Math.PI / 2);
  const fl = rbox(w - 0.004, t, d - 0.004, 0.0018, 1); add(fl, mats.boardInside, 0, t / 2, 0);
  // inner floor flaps seam
  // flaps: long flaps on z sides (depth d/2), short flaps on x sides
  const flap = (len, depth, pivot, axis, sign, angle) => {
    const p = new THREE.Group(); p.position.copy(pivot);
    const m = mesh(rbox(axis === 'x' ? len : t, depth, axis === 'x' ? t : len, 0.0018, 1), mats.board);
    m.position.y = depth / 2; p.add(m);
    if (axis === 'x') p.rotation.x = sign * angle; else p.rotation.z = -sign * angle;
    g.add(p); return p;
  };
  const a = flapAngle;
  flap(w - 0.004, d / 2 - 0.004, new THREE.Vector3(0, h, d / 2 - t / 2), 'x', 1, a * 0.5 + 0.02 * seed);
  flap(w - 0.004, d / 2 - 0.004, new THREE.Vector3(0, h, -d / 2 + t / 2), 'x', -1, a * 0.5 - 0.015 * seed);
  flap(d - 0.01, d / 2 - 0.01, new THREE.Vector3(w / 2 - t / 2, h, 0), 'z', 1, a * 0.48);
  flap(d - 0.01, d / 2 - 0.01, new THREE.Vector3(-w / 2 + t / 2, h, 0), 'z', -1, a * 0.47);
  // tape on the bottom seam, running up the short sides
  const tp = mesh(new THREE.BoxGeometry(0.0485, 0.0006, d + 0.004), mats.tape, { cast: false }); place(tp, 0, -0.0003, 0); g.add(tp);
  for (const s of [-1, 1]) { const u = mesh(new THREE.BoxGeometry(0.0485, 0.06, 0.0006), mats.tape, { cast: false }); place(u, 0, 0.03, s * (d / 2 + 0.0003)); g.add(u); }
  // shipping label on the front long side
  const lb = mesh(new THREE.PlaneGeometry(0.1, 0.15), mats.label, { cast: false }); place(lb, w * 0.22, h * 0.5, d / 2 + 0.0012); lb.rotation.z = Math.PI / 2; g.add(lb);
  return g;
}

/**
 * Merge every static, non-instanced mesh under `root` into one mesh per material (world space, then
 * re-parented under `root` with an identity transform). Cuts draw calls; skip anything that moves.
 */
export function bakeStatic(root, { castShadow = true } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map(), remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic) return;
    let p = o.parent, dyn = false; while (p && p !== root) { if (p.userData.dynamic) dyn = true; p = p.parent; }
    if (dyn) return;
    let g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const key = o.material;
    if (!byMat.has(key)) byMat.set(key, { geos: [], receive: o.receiveShadow, cast: o.castShadow });
    byMat.get(key).geos.push(g); remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const [mat, { geos, receive, cast }] of byMat) {
    const merged = mergeGeometries(geos); if (!merged) continue;
    const m = new THREE.Mesh(merged, mat); m.castShadow = cast && castShadow; m.receiveShadow = receive; m.name = 'baked:' + (mat.name || mat.type);
    root.add(m);
  }
  return root;
}
