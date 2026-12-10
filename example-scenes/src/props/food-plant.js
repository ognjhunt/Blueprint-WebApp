// Food-plant props: stainless hotel pans, two-compartment meal trays, food beds (a base surface plus instanced
// grains or vegetable pieces), sheet-pan speed racks, a hand-wash sink, a hose reel, a squeegee, a clipboard,
// a gown on a hook, a glove-box holder, a pedal bin, a dunnage rack, a trench drain and floor water marks.
// Origins at the floor or base centre, metres, +Y up, front toward +z. No marks or readable text anywhere.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { brushed } from '../stage/textures.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';

const H = Math.PI / 2;

// ---------------------------------------------------------------- materials
const matCache = new Map();
const cachedMat = (key, f) => { if (!matCache.has(key)) matCache.set(key, f()); return matCache.get(key); };

/** Stainless steel. kind: 'brushed' (sheet, frames), 'satin' (pans, utensils), 'dull' (old, scratched). */
export function stainless(kind = 'brushed') {
  return cachedMat('ss:' + kind, () => {
    const o = { color: 0xd0d3d5, metalness: 1, roughness: 0.5, roughnessMap: brushed().roughnessMap };
    if (kind === 'satin') Object.assign(o, { color: 0xd6d8da, roughness: 0.42 });
    if (kind === 'dull') Object.assign(o, { color: 0xc4c7c9, roughness: 1, roughnessMap: wearMap(77, 0.9, 0.42) });
    const m = new THREE.MeshPhysicalMaterial(o); m.name = 'stainless:' + kind; return m;
  });
}
/** Food materials: rice, rice base, vegetables. */
export const FOOD = {
  rice: () => cachedMat('rice', () => new THREE.MeshPhysicalMaterial({ name: 'rice', color: 0xece6d8, roughness: 0.5, sheen: 0.2, sheenColor: new THREE.Color(0xffffff), clearcoat: 0.1, clearcoatRoughness: 0.5 })),
  riceBase: () => cachedMat('riceBase', () => new THREE.MeshStandardMaterial({ name: 'riceBase', color: 0xe6e0d0, roughness: 0.55 })),
  carrot: () => cachedMat('carrot', () => new THREE.MeshPhysicalMaterial({ name: 'carrot', color: 0xd9671a, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.35 })),
  pea: () => cachedMat('pea', () => new THREE.MeshPhysicalMaterial({ name: 'pea', color: 0x5d9a2c, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 })),
  corn: () => cachedMat('corn', () => new THREE.MeshPhysicalMaterial({ name: 'corn', color: 0xe9b62c, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.3 })),
  bean: () => cachedMat('bean', () => new THREE.MeshPhysicalMaterial({ name: 'bean', color: 0x46782a, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.35 })),
  vegBase: () => cachedMat('vegBase', () => new THREE.MeshStandardMaterial({ name: 'vegBase', color: 0x55561f, roughness: 0.45 })),
};
/** Black polypropylene for meal trays. */
export const trayPlastic = () => cachedMat('trayPP', () => new THREE.MeshPhysicalMaterial({ name: 'trayPP', color: 0x1b1c1e, roughness: 0.34, clearcoat: 0.3, clearcoatRoughness: 0.25 }));

// ---------------------------------------------------------------- geometry helpers
/** Points of a rounded rectangle (half sizes hw along x, hd along z, corner radius rc), counter-clockwise from +x. */
export function roundedRectRing(hw, hd, rc, n = 6) {
  rc = Math.max(0.0004, Math.min(rc, hw - 1e-4, hd - 1e-4));
  const pts = [];
  for (let q = 0; q < 4; q++) {
    const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1;
    for (let j = 0; j < n; j++) { const a = q * H + (j / (n - 1)) * H; pts.push([sx * (hw - rc) + rc * Math.cos(a), sz * (hd - rc) + rc * Math.sin(a)]); }
  }
  return pts;
}

/**
 * A rounded-rectangle "lathe": the cross-section `profile` swept around a w (x) by d (z) rounded rectangle.
 * profile: [[inset, y, cornerRadius], ...], inset measured inward from the w x d outline. A cap closes the first
 * ring (facing down) and the last (facing up) when capStart/capEnd. Gives shells with real wall thickness:
 * pans, trays, basins. Creased normals.
 */
export function rectLathe(w, d, profile, { n = 7, capStart = true, capEnd = true, crease = 0.7 } = {}) {
  const rings = profile.map(([inset, y, rc]) => roundedRectRing(w / 2 - inset, d / 2 - inset, rc, n).map(([x, z]) => [x, y, z]));
  const N = rings[0].length, pos = [], uv = [];
  let vacc = 0; const vs = [0];
  for (let i = 1; i < profile.length; i++) { vacc += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]); vs.push(vacc); }
  const tri = (a, b, c, ua, ub, uc) => { pos.push(...a, ...b, ...c); uv.push(...ua, ...ub, ...uc); };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N, A = rings[i][j], B = rings[i][j1], C = rings[i + 1][j1], D = rings[i + 1][j];
      const u0 = j / N * 2, u1 = (j + 1) / N * 2;
      tri(A, C, B, [u0, vs[i]], [u1, vs[i + 1]], [u1, vs[i]]);
      tri(A, D, C, [u0, vs[i]], [u0, vs[i + 1]], [u1, vs[i + 1]]);
    }
  }
  const cap = (ring, up) => {
    const c = [0, ring.reduce((s, p) => s + p[1], 0) / N, 0];
    for (let j = 0; j < N; j++) { const a = ring[j], b = ring[(j + 1) % N]; if (up) tri(c, b, a, [0.5, 0.5], [0.5 + b[0], 0.5 + b[2]], [0.5 + a[0], 0.5 + a[2]]); else tri(c, a, b, [0.5, 0.5], [0.5 + a[0], 0.5 + a[2]], [0.5 + b[0], 0.5 + b[2]]); }
  };
  if (capStart) cap(rings[0], false);
  if (capEnd) cap(rings[rings.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return toCreasedNormals(g, crease);
}

/** Smooth seeded 2D value noise in [0,1], period-free. */
export function noise2(seed = 1, cell = 0.05) {
  const hash = (i, j) => { let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  return (x, z) => {
    const fx = x / cell, fz = z / cell, i = Math.floor(fx), j = Math.floor(fz); let u = fx - i, v = fz - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), e = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
  };
}

const geoCache = new Map();
const cachedGeo = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

// ---------------------------------------------------------------- hotel pan
/** Profile of a stainless hotel pan of depth h, 1 mm sheet, flat flange with a rolled lip. */
function panProfile(h) {
  return [
    [0.046, 0, 0.014], [0.037, 0.0012, 0.02], [0.0335, 0.006, 0.024], [0.0318, 0.013, 0.026],
    [0.0178, h - 0.0025, 0.03], [0.003, h - 0.0025, 0.034], [0.0012, h - 0.0045, 0.035], [0.001, h - 0.0078, 0.035],
    [0.0, h - 0.0081, 0.036], [-0.0003, h - 0.004, 0.036], [0.0007, h - 0.0011, 0.035], [0.003, h - 0.0003, 0.034],
    [0.0168, h - 0.0003, 0.03], [0.0188, h - 0.0035, 0.03], [0.0328, 0.014, 0.026], [0.0345, 0.0068, 0.024], [0.038, 0.0023, 0.02], [0.047, 0.001, 0.014],
  ];
}
/**
 * Full-size stainless hotel pan (outer flange w x d, depth h), origin at the bottom centre. The interior at
 * height y is inset by inner(y) from the flange outline: use it to fit food.
 */
export function hotelPan({ w = 0.53, d = 0.325, h = 0.1, kind = 'satin' } = {}) {
  const geo = cachedGeo(`pan:${w}:${d}:${h}`, () => rectLathe(w, d, panProfile(h), { n: 7 }));
  const m = mesh(geo, stainless(kind));
  m.userData.inner = (y) => 0.0345 - (0.0345 - 0.0188) * Math.min(1, Math.max(0, (y - 0.0068) / (h - 0.0035 - 0.0068)));
  m.userData.size = { w, d, h };
  return m;
}
/** Flat stainless pan lid with a recessed handle. */
export function panLid({ w = 0.53, d = 0.325 } = {}) {
  const g = new THREE.Group(), ss = stainless('satin');
  g.add(mesh(rectLathe(w, d, [[0.012, 0, 0.03], [0.002, 0.0008, 0.034], [0, 0.004, 0.035], [0.001, 0.008, 0.034], [0.012, 0.009, 0.03]]), ss));
  g.add(place(mesh(rbox(0.12, 0.012, 0.022, 0.005), ss), 0, 0.014, 0));
  return g;
}

// ---------------------------------------------------------------- meal tray
export const TRAY = { w: 0.15, d: 0.2, h: 0.04, divider: 0.022 }; // w along x, d along z; divider at local z
/** Inner half-size of the tray at height y (x and z), for fitting food. */
export function trayInner(y) {
  const t = Math.min(1, Math.max(0, (y - 0.0016) / (TRAY.h - 0.0012 - 0.0016))), inset = 0.0113 - (0.0113 - 0.0055) * t;
  return { hw: TRAY.w / 2 - inset, hd: TRAY.d / 2 - inset };
}
/** The two compartments at floor level: { a: far (-z, larger), b: near (+z) } as {cx, cz, hw, hd}. */
export function trayCompartments() {
  const f = trayInner(0.002), dv = TRAY.divider, half = 0.0028;
  return {
    a: { cx: 0, cz: (-f.hd + dv - half) / 2, hw: f.hw, hd: (dv - half + f.hd) / 2 },
    b: { cx: 0, cz: (dv + half + f.hd) / 2, hw: f.hw, hd: (f.hd - dv - half) / 2 },
  };
}
/** Two-compartment black PP meal tray, 1 mm wall, rolled flange, hollow divider rib. Origin bottom centre. */
export function mealTray() {
  const geo = cachedGeo('tray', () => {
    const h = TRAY.h;
    const shell = rectLathe(TRAY.w, TRAY.d, [
      [0.014, 0, 0.01], [0.0105, 0.0008, 0.014], [0.0095, 0.004, 0.016], [0.0045, h - 0.004, 0.018], [0.0015, h - 0.004, 0.02],
      [0.0002, h - 0.0058, 0.021], [-0.0003, h - 0.0045, 0.021], [0.0, h - 0.0008, 0.021], [0.0012, h, 0.02], [0.004, h, 0.019],
      [0.0055, h - 0.0012, 0.018], [0.0103, 0.0045, 0.016], [0.0113, 0.0016, 0.014], [0.0145, 0.0009, 0.01],
    ], { n: 6 });
    // divider: a trapezoid rib across the tray, 5 mm thick, top 3 mm under the flange
    const b = trayInner(0.0016), tp = trayInner(h - 0.004), s = new THREE.Shape();
    s.moveTo(-b.hw - 0.001, 0.0012); s.lineTo(b.hw + 0.001, 0.0012); s.lineTo(tp.hw + 0.001, h - 0.0045); s.lineTo(-tp.hw - 0.001, h - 0.0045); s.closePath();
    const rib = new THREE.ExtrudeGeometry(s, { depth: 0.0035, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0008, bevelSegments: 2 });
    rib.translate(0, 0, TRAY.divider - 0.00175);
    return mergeGeometries([shell, rib.toNonIndexed()].map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }));
  });
  return mesh(geo, trayPlastic());
}

// ---------------------------------------------------------------- food
const PIECE_GEOS = { // kept light: thousands of each are instanced (path-trace export carries them)
  grain: () => cachedGeo('grain', () => { const g = new THREE.SphereGeometry(1, 6, 3); g.scale(0.0031, 0.00115, 0.00125); return g; }),
  carrot: () => cachedGeo('carrot', () => new THREE.BoxGeometry(0.0085, 0.0085, 0.0085)),
  pea: () => cachedGeo('pea', () => new THREE.IcosahedronGeometry(0.0043, 1)),
  corn: () => cachedGeo('corn', () => new THREE.BoxGeometry(0.0068, 0.0052, 0.0058)),
  bean: () => cachedGeo('bean', () => { const g = new THREE.CapsuleGeometry(0.0033, 0.014, 1, 6); g.rotateZ(H); return g; }),
};
/** Recipes: base material and pieces (kind, share of the count, scale jitter). */
export const RECIPES = {
  rice: { base: 'riceBase', pieces: [{ kind: 'grain', mat: 'rice', share: 1, jitter: 0.18, tilt: 0.5 }], density: 46000 },
  veg: {
    base: 'vegBase', density: 21000,
    pieces: [{ kind: 'pea', mat: 'pea', share: 0.34, jitter: 0.12, tilt: 3 }, { kind: 'carrot', mat: 'carrot', share: 0.3, jitter: 0.2, tilt: 3 },
      { kind: 'corn', mat: 'corn', share: 0.24, jitter: 0.15, tilt: 3 }, { kind: 'bean', mat: 'bean', share: 0.12, jitter: 0.2, tilt: 0.5 }],
  },
};

/** Instanced pieces from a list of {kind, matrix}; one InstancedMesh per kind. */
export function pieceInstances(list, recipe) {
  const g = new THREE.Group(), by = new Map();
  for (const p of list) { if (!by.has(p.kind)) by.set(p.kind, []); by.get(p.kind).push(p.matrix); }
  for (const [kind, ms] of by) {
    const pc = recipe.pieces.find((q) => q.kind === kind);
    const im = new THREE.InstancedMesh(PIECE_GEOS[kind](), FOOD[pc.mat](), ms.length);
    ms.forEach((m4, i) => im.setMatrixAt(i, m4)); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'food:' + kind;
    g.add(im);
  }
  return g;
}

/**
 * Food lying in a container: a heightfield surface over a rounded-rect footprint plus instanced pieces on it.
 * @param {object} o
 * @param {'rice'|'veg'} o.recipe
 * @param {{hw:number, hd:number, rc:number, cx?:number, cz?:number}} o.footprint   area covered (local x/z)
 * @param {(x:number, z:number) => number} o.height    surface height (local y) at x, z
 * @param {number} [o.seed]
 * @param {number} [o.res]    grid spacing of the base surface (m)
 * @param {number} [o.fill]   share of the full piece density to place (0..1)
 * Returns a Group; group.userData.height is the surface function.
 */
export function foodBed({ recipe = 'rice', footprint, height, seed = 1, res = 0.006, fill = 1, margin = recipe === 'veg' ? 0.0045 : 0.002 }) {
  const R = RECIPES[recipe], r = rng(seed), g = new THREE.Group();
  const { hw, hd, rc } = footprint, cx = footprint.cx || 0, cz = footprint.cz || 0;
  const inside = (x, z) => { const ax = Math.abs(x - cx) - (hw - rc), az = Math.abs(z - cz) - (hd - rc); return ax <= 0 || az <= 0 ? Math.abs(x - cx) <= hw && Math.abs(z - cz) <= hd : Math.hypot(ax, az) <= rc; };
  const clampIn = (x, z) => { // project onto the footprint (corners)
    let dx = x - cx, dz = z - cz; dx = Math.max(-hw, Math.min(hw, dx)); dz = Math.max(-hd, Math.min(hd, dz));
    const ax = Math.abs(dx) - (hw - rc), az = Math.abs(dz) - (hd - rc);
    if (ax > 0 && az > 0) { const l = Math.hypot(ax, az); if (l > rc) { dx = Math.sign(dx) * (hw - rc + ax / l * rc); dz = Math.sign(dz) * (hd - rc + az / l * rc); } }
    return [cx + dx, cz + dz];
  };
  const nx = Math.max(4, Math.round((2 * hw) / res)), nz = Math.max(4, Math.round((2 * hd) / res));
  const geo = new THREE.PlaneGeometry(2 * hw, 2 * hd, nx, nz); geo.rotateX(-H);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const [x, z] = clampIn(p.getX(i) + cx, p.getZ(i) + cz); p.setXYZ(i, x, height(x, z), z); }
  geo.computeVertexNormals();
  const base = mesh(geo, FOOD[R.base]()); base.name = 'food:base'; g.add(base);
  const area = 4 * hw * hd - (4 - Math.PI) * rc * rc, count = Math.round(area * R.density * fill), list = [];
  const e = new THREE.Euler(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  for (const pc of R.pieces) {
    const n = Math.round(count * pc.share);
    for (let k = 0, tries = 0; k < n && tries < n * 4; tries++) {
      const x = cx + r.range(-hw, hw), z = cz + r.range(-hd, hd);
      if (!inside(x, z) || !inside(x + Math.sign(x - cx) * margin, z + Math.sign(z - cz) * margin)) continue;
      k++;
      const sc = 1 + r.range(-pc.jitter, pc.jitter);
      e.set(r.range(-pc.tilt, pc.tilt) * 0.6, r() * Math.PI * 2, r.range(-pc.tilt, pc.tilt) * 0.6, 'YXZ'); q.setFromEuler(e);
      v.set(x, height(x, z) + r.range(-0.0012, 0.0006), z);
      list.push({ kind: pc.kind, matrix: new THREE.Matrix4().compose(v, q, s.set(sc, sc * r.range(0.9, 1.1), sc)) });
    }
  }
  g.add(pieceInstances(list, R));
  g.userData.height = height; g.userData.pieces = list.length;
  return g;
}

/**
 * Lumpy mound height function: a few seeded clumps (never a clean dome), fading to `edge` at the footprint
 * border. Returns (x, z) => y.
 */
export function lumpyMound({ footprint, peak = 0.04, clumps = 7, seed = 1, edge = 0.004, floor = 0, spread = 0.75, offset = [0, 0], size = [0.5, 0.85], soft = 0.7 }) {
  const r = rng(seed), { hw, hd } = footprint, cx = (footprint.cx || 0) + offset[0], cz = (footprint.cz || 0) + offset[1], C = [];
  for (let i = 0; i < clumps; i++) C.push({ x: cx + r.range(-0.45, 0.45) * hw * spread, z: cz + r.range(-0.45, 0.45) * hd * spread, sx: r.range(size[0], size[1]) * hw, sz: r.range(size[0], size[1]) * hd, a: r.range(0.45, 1) });
  const nz = noise2(seed + 3, 0.012), nz2 = noise2(seed + 9, 0.005);
  let max = 0; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) max = Math.max(max, raw(cx + (i / 10 - 1) * hw * 0.5, cz + (j / 10 - 1) * hd * 0.5));
  function raw(x, z) { let h = 0; for (const c of C) h += c.a * Math.exp(-(((x - c.x) / c.sx) ** 2 + ((z - c.z) / c.sz) ** 2)); return h; }
  return (x, z) => {
    const fx = 1 - Math.min(1, Math.abs(x - (footprint.cx || 0)) / footprint.hw), fz = 1 - Math.min(1, Math.abs(z - (footprint.cz || 0)) / footprint.hd);
    const fall = Math.min(1, Math.min(fx, fz) * 5);
    const h = Math.pow(raw(x, z) / max, soft) * peak * (0.85 + 0.3 * nz(x, z)) + (nz2(x, z) - 0.5) * 0.003;
    return floor + Math.max(edge * 0.5, edge + (h - edge) * (fall * fall * (3 - 2 * fall)));
  };
}

/**
 * Pan surface: level food with old scoop hollows (troughs with a raised lip) and noise.
 * hollows: [{x, z, len, r, depth, yaw}]
 */
export function scoopedSurface({ level = 0.07, hollows = [], seed = 1, amp = 0.006 } = {}) {
  const n1 = noise2(seed, 0.06), n2 = noise2(seed + 1, 0.018), n3 = noise2(seed + 2, 0.006);
  return (x, z) => {
    let y = level + (n1(x, z) - 0.5) * amp * 1.6 + (n2(x, z) - 0.5) * amp * 0.7 + (n3(x, z) - 0.5) * 0.002;
    for (const ho of hollows) {
      const c = Math.cos(ho.yaw || 0), s = Math.sin(ho.yaw || 0), dx = x - ho.x, dz = z - ho.z;
      const u = dx * c - dz * s, w = dx * s + dz * c;
      const along = Math.max(0, Math.abs(u) - ho.len / 2), d = Math.hypot(along, w) / ho.r;
      if (d < 1) y -= ho.depth * Math.sqrt(1 - d * d);
      else if (d < 1.5) y += ho.depth * 0.18 * Math.sin((d - 1) / 0.5 * Math.PI); // pushed-up lip
    }
    return y;
  };
}

/** A pan filled with food: the pan, the food bed fitted inside, and a few grains stuck on the rim. */
export function filledPan({ recipe = 'rice', level = 0.07, hollows = [], seed = 1, fill = 1, rimGrains = 10, kind = 'satin' } = {}) {
  const g = new THREE.Group(), pan = hotelPan({ kind }); g.add(pan);
  const { w, d, h } = pan.userData.size, inset = pan.userData.inner(level) + 0.0015;
  const fp = { hw: w / 2 - inset, hd: d / 2 - inset, rc: 0.026 };
  const height = scoopedSurface({ level, hollows, seed, amp: recipe === 'rice' ? 0.007 : 0.009 });
  const bed = foodBed({ recipe, footprint: fp, height, seed: seed + 5, fill, res: 0.007 }); g.add(bed);
  if (rimGrains) { // a few pieces stuck on the flange
    const r = rng(seed + 11), list = [], R = RECIPES[recipe];
    for (let i = 0; i < rimGrains; i++) {
      const side = r.pick([0, 1, 2, 3]), t = r.range(-0.42, 0.42), off = r.range(0.004, 0.013);
      const x = side < 2 ? t * w : (side === 2 ? 1 : -1) * (w / 2 - off), z = side < 2 ? (side === 0 ? 1 : -1) * (d / 2 - off) : t * d;
      const kind = R.pieces[Math.floor(r() * R.pieces.length)].kind;
      list.push({ kind, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, h + 0.0006, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6.28, 0)), new THREE.Vector3(1, 0.8, 1)) });
    }
    g.add(pieceInstances(list, R));
  }
  g.userData.height = height; g.userData.pan = pan;
  return g;
}

// ---------------------------------------------------------------- racks and kit around the room
/**
 * Aluminium sheet-pan speed rack on casters (outer w x d x h), with `slots` angle slides. contents: array
 * (bottom up) of null | 'sheet' | 'sheetTrays' | 'hotel' | 'lid'.
 */
export function speedRack({ w = 0.52, d = 0.66, h = 1.75, slots = 20, contents = [], seed = 1 } = {}) {
  const g = new THREE.Group(), al = cachedMat('rackAl', () => new THREE.MeshPhysicalMaterial({ name: 'rackAl', color: 0xc9ccce, metalness: 0.9, roughness: 1, roughnessMap: wearMap(31, 0.5, 0.42) }));
  const r = rng(seed), ct = 0.13, top = h - 0.03, pitch = (top - 0.25) / slots;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.025, h - ct, 0.025, 0.002), al), sx * (w / 2 - 0.0125), ct + (h - ct) / 2, sz * (d / 2 - 0.0125)));
  for (const y of [ct + 0.01, h - 0.012]) { for (const sz of [-1, 1]) g.add(place(mesh(rbox(w, 0.025, 0.025, 0.002), al), 0, y, sz * (d / 2 - 0.0125))); for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.025, 0.025, d, 0.002), al), sx * (w / 2 - 0.0125), y, 0)); }
  for (let i = 0; i < slots; i++) for (const sx of [-1, 1]) { // angle slides
    const y = 0.25 + i * pitch;
    g.add(place(mesh(rbox(0.022, 0.003, d - 0.05, 0.001, 1), al), sx * (w / 2 - 0.036), y, 0));
    g.add(place(mesh(rbox(0.003, 0.02, d - 0.05, 0.001, 1), al), sx * (w / 2 - 0.026), y + 0.009, 0));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(caster(sx * (w / 2 - 0.035), sz * (d / 2 - 0.035), ct, r()));
  const sheetGeo = cachedGeo('sheetpan', () => rectLathe(0.457, 0.66, [[0.02, 0, 0.01], [0.004, 0.0006, 0.014], [0.0, 0.022, 0.016], [-0.003, 0.025, 0.018], [0.0, 0.0255, 0.016], [0.0012, 0.0225, 0.015], [0.005, 0.002, 0.012], [0.02, 0.0012, 0.01]]));
  const sheetMat = cachedMat('sheetAl', () => new THREE.MeshPhysicalMaterial({ name: 'sheetAl', color: 0xbfc2c4, metalness: 0.85, roughness: 1, roughnessMap: wearMap(44, 0.8, 0.5) }));
  contents.forEach((c, i) => {
    if (!c) return; const y = 0.25 + i * pitch + 0.004, jit = r.range(-0.03, 0.06);
    if (c === 'sheet' || c === 'sheetTrays') {
      const s = mesh(sheetGeo, sheetMat); place(s, 0, y, jit, 0, 0, 0); g.add(s);
      if (c === 'sheetTrays') { // nested stacks of empty meal trays on the sheet
        const tg = new THREE.Group(); const tr = mealTray();
        for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) for (let k = 0; k < 2 + ((a + b + i) % 3); k++) { const t = tr.clone(); place(t, (a - 0.5) * 0.205, 0.002 + k * 0.009, (b - 1) * 0.165, 0, H, 0); tg.add(t); }
        place(tg, 0, y + 0.0012, jit); g.add(tg);
      }
    } else if (c === 'hotel') { const p = hotelPan({ kind: 'dull' }); place(p, 0, y - 0.09, jit, 0, H, 0); g.add(p); }
    else if (c === 'lid') { const l = panLid(); place(l, 0, y, jit, 0, H, 0); g.add(l); }
  });
  return g;
}

/** Swivel caster with a grey polyurethane wheel (stem height ct). */
export function caster(x, z, ct = 0.13, turn = 0) {
  const c = new THREE.Group(), ss = stainless('dull'), wheel = colorMaterial(0x8a8d90, { roughness: 0.7 });
  c.add(place(mesh(rbox(0.07, 0.006, 0.07, 0.002), ss), 0, ct - 0.003, 0));
  c.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 16), ss), 0, ct - 0.014, 0));
  const fork = new THREE.Group(); fork.rotation.y = turn * 6.28; c.add(fork);
  for (const s of [-1, 1]) fork.add(place(mesh(rbox(0.004, 0.07, 0.034, 0.0015), ss), s * 0.019, ct - 0.055, -0.01));
  const wh = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 24), wheel); wh.rotation.z = H; wh.position.set(0, 0.045, -0.02); fork.add(wh);
  c.position.set(x, 0, z); return c;
}

/** Wall-mounted stainless hand-wash basin with knee valve, gooseneck spout, soap and towel dispensers. Origin: wall face, floor. */
export function handSink({ seed = 1 } = {}) {
  const g = new THREE.Group(), ss = stainless('satin'), white = colorMaterial(0xeeeeea, { roughness: 0.4, clearcoat: 0.3 }), dark = colorMaterial(0x2a2c2e, { roughness: 0.5 });
  const bw = 0.45, bd = 0.36, rim = 0.86;
  const basin = mesh(rectLathe(bw, bd, [[0.06, 0, 0.03], [0.03, 0.01, 0.05], [0.0, 0.16, 0.02], [-0.004, 0.165, 0.02], [0.0, 0.17, 0.02], [0.012, 0.165, 0.02], [0.045, 0.012, 0.03], [0.065, 0.006, 0.02]]), ss);
  place(basin, 0, rim - 0.17, bd / 2 + 0.005); g.add(basin);
  g.add(place(mesh(rbox(bw, 0.26, 0.012, 0.003), ss), 0, rim + 0.12, 0.006));              // splash back
  g.add(place(mesh(rbox(bw - 0.02, 0.16, 0.18, 0.006), ss), 0, rim - 0.26, 0.1));           // valve box under the basin
  g.add(place(mesh(rbox(0.12, 0.08, 0.012, 0.004), ss), 0.06, rim - 0.3, 0.195, -0.25, 0, 0)); // knee paddle
  g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 14), colorMaterial(0x9a9d9f, { roughness: 0.4, metalness: 0.6 })), -0.05, rim - 0.6, 0.06)); // drain pipe to floor
  const spout = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, rim + 0.03, 0.03), new THREE.Vector3(0, rim + 0.26, 0.05), new THREE.Vector3(0, rim + 0.27, 0.16), new THREE.Vector3(0, rim + 0.17, 0.2)]), 24, 0.009, 10);
  g.add(mesh(spout, ss));
  g.add(place(mesh(rbox(0.11, 0.24, 0.1, 0.012), white), -0.34, rim + 0.38, 0.05));          // soap dispenser
  g.add(place(mesh(rbox(0.05, 0.012, 0.03, 0.004), white), -0.34, rim + 0.25, 0.07));
  g.add(place(mesh(rbox(0.3, 0.36, 0.12, 0.012), white), 0.42, rim + 0.48, 0.06));           // towel dispenser
  g.add(place(mesh(rbox(0.2, 0.004, 0.05, 0.0015), dark), 0.42, rim + 0.3, 0.1));
  g.add(place(mesh(rbox(0.18, 0.06, 0.0015, 0.0006), colorMaterial(0xf3f1ea, { roughness: 0.9 })), 0.42, rim + 0.27, 0.115, 0.2, 0, 0)); // towel edge
  return g;
}

/** Wall hose reel: drum with coiled hose, a hanging length and a spray gun on a hook. Origin: wall face at the reel axis height 0. */
export function hoseReel({ hose = 0x2f5d9e } = {}) {
  const g = new THREE.Group(), ss = stainless('brushed'), hm = colorMaterial(hose, { roughness: 0.45, clearcoat: 0.2 });
  for (const z of [0.05, 0.27]) { const disc = mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.006, 40), ss); disc.rotation.x = H; disc.position.z = z; g.add(disc); }
  const hub = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 28), ss); hub.rotation.x = H; hub.position.z = 0.16; g.add(hub);
  g.add(place(mesh(rbox(0.12, 0.34, 0.05, 0.006), ss), 0, -0.1, 0.025));
  for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { const t = mesh(new THREE.TorusGeometry(0.115 + k * 0.024, 0.0115, 10, 48), hm); t.position.z = 0.065 + i * 0.0235 + (k % 2) * 0.006; g.add(t); }
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.21, -0.02, 0.16), new THREE.Vector3(0.26, -0.3, 0.18), new THREE.Vector3(0.18, -0.75, 0.2), new THREE.Vector3(0.0, -0.95, 0.16), new THREE.Vector3(-0.22, -0.7, 0.09), new THREE.Vector3(-0.34, -0.42, 0.06)]);
  g.add(mesh(new THREE.TubeGeometry(curve, 64, 0.0115, 10), hm));
  const gun = new THREE.Group(); place(gun, -0.34, -0.42, 0.06, 0, 0, 0.3); g.add(gun);
  gun.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.24, 16), colorMaterial(0x2a2c2e, { roughness: 0.5 })), 0, 0.12, 0));
  gun.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.03, 16), ss), 0, 0.25, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 8), ss), -0.33, -0.27, 0.035, H, 0, 0)); // hook
  return g;
}

/** Floor squeegee leaning on a wall: blue frame, black rubber blade, long handle. Origin: blade on the floor. */
export function squeegee({ lean = 0.22 } = {}) {
  const g = new THREE.Group(), blue = colorMaterial(0x2e64a8, { roughness: 0.5, wear: 0.4, seed: 4 });
  g.add(place(mesh(rbox(0.6, 0.045, 0.03, 0.006), blue), 0, 0.045, 0));
  g.add(place(mesh(rbox(0.6, 0.03, 0.012, 0.003), colorMaterial(0x1b1b1c, { roughness: 0.8 })), 0, 0.015, 0.0));
  const handle = new THREE.Group(); handle.position.set(0, 0.06, 0); handle.rotation.x = -lean; g.add(handle);
  handle.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.45, 14), colorMaterial(0xb8bcbf, { roughness: 0.35, metalness: 0.8 })), 0, 0.73, 0));
  handle.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 14), blue), 0, 1.42, 0));
  return g;
}

let paperTex = null;
function paperTexture() { // ruled form with blank boxes and pencil ticks: no letters
  if (paperTex) return paperTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 352; const x = c.getContext('2d'), r = rng(5);
  x.fillStyle = '#f4f3ee'; x.fillRect(0, 0, 256, 352); x.strokeStyle = '#9aa0a6'; x.lineWidth = 1;
  x.strokeRect(14, 40, 228, 296); for (let y = 60; y < 336; y += 14) { x.beginPath(); x.moveTo(14, y); x.lineTo(242, y); x.stroke(); }
  for (const cx of [70, 130, 190]) { x.beginPath(); x.moveTo(cx, 40); x.lineTo(cx, 336); x.stroke(); }
  x.fillStyle = 'rgba(40,40,60,0.18)'; x.fillRect(14, 14, 120, 12);
  x.strokeStyle = 'rgba(30,40,90,0.7)'; x.lineWidth = 1.6;
  for (let y = 60; y < 230; y += 14) for (const cx of [70, 130, 190]) { const ox = cx + 15 + r() * 20; x.beginPath(); x.moveTo(ox, y + 9); x.lineTo(ox + 4, y + 12); x.lineTo(ox + 12, y + 3); x.stroke(); }
  paperTex = new THREE.CanvasTexture(c); paperTex.colorSpace = THREE.SRGBColorSpace; return paperTex;
}
/** Clipboard with a ruled check sheet (no text), hanging from a wall hook. Origin: hook on the wall face. */
export function clipboard() {
  const g = new THREE.Group(), ss = stainless('brushed');
  g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 10), ss), 0, 0, 0.02, H, 0, 0));
  const b = new THREE.Group(); place(b, 0, -0.012, 0.012, 0.05, 0, 0); g.add(b);
  b.add(place(mesh(rbox(0.23, 0.32, 0.003, 0.004), colorMaterial(0x46515c, { roughness: 0.45, wear: 0.4, seed: 7 })), 0, -0.16, 0));
  for (let i = 0; i < 3; i++) b.add(place(mesh(new THREE.BoxGeometry(0.21, 0.28, 0.0004), new THREE.MeshStandardMaterial({ map: paperTexture(), roughness: 0.85 })), 0.002 * i, -0.175 - i * 0.003, 0.0018 + i * 0.0006, 0, 0, 0.006 * (i - 1)));
  b.add(place(mesh(rbox(0.1, 0.03, 0.012, 0.004), ss), 0, -0.02, 0.006));
  return g;
}

/** Disposable gown hanging by its neck loop from a hook, folds pressed against the wall. Origin: hook on the wall face. */
export function gownOnHook({ color = 0x86b3da, seed = 1 } = {}) {
  const geo = cachedGeo('gown:' + seed, () => {
    const r = rng(seed), pts = [];
    for (let i = 0; i <= 16; i++) { const v = i / 16; pts.push(new THREE.Vector2(0.03 + 0.17 * Math.sin(Math.min(1, v * 9) * H) + 0.07 * v, -v * 1.05)); }
    const g = new THREE.LatheGeometry(pts, 48), p = g.attributes.position, ph = r() * 6;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), v = -y / 1.05;
      const fold = 1 + 0.08 * v * Math.sin(a * 7 + ph + v * 2) + 0.04 * Math.sin(a * 13 + ph * 2);
      p.setXYZ(i, x * fold, y + 0.015 * Math.sin(a * 3 + ph) * v, z * fold * 0.22 + 0.05 + 0.02 * v);
    }
    g.computeVertexNormals(); return g;
  });
  const g = new THREE.Group();
  const m = mesh(geo, cachedMat('gown' + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, sheen: 0.6, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide })));
  m.position.y = -0.01; g.add(m);
  for (const sd of [-1, 1]) { // sleeves hanging from the shoulders, flattened against the body
    const sl = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.55, 16, 1, true).scale(1, 1, 0.45), m.material); place(sl, sd * 0.2, -0.36, 0.09, 0, 0, sd * 0.12); g.add(sl);
  }
  g.add(place(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.05, 10), stainless('brushed')), 0, 0, 0.025, H, 0, 0));
  return g;
}

/** Wall holder with three glove boxes (plain colours, no print), a tuft showing at each opening. Origin: wall face, bottom. */
export function gloveBoxes({ colors = [0x3d6fb5, 0x3d6fb5, 0xe8e6e0] } = {}) {
  const g = new THREE.Group(), ss = stainless('brushed');
  g.add(place(mesh(rbox(0.28, 0.42, 0.01, 0.003), ss), 0, 0.21, 0.005));
  colors.forEach((c, i) => {
    const y = 0.02 + i * 0.135;
    g.add(place(mesh(rbox(0.28, 0.006, 0.13, 0.002), ss), 0, y - 0.003, 0.07));
    g.add(place(mesh(rbox(0.25, 0.115, 0.125, 0.004), colorMaterial(c, { roughness: 0.8 })), 0, y + 0.058, 0.07));
    g.add(place(mesh(new THREE.SphereGeometry(0.028, 12, 8).scale(1.4, 0.7, 0.6), colorMaterial(i === 2 ? 0xe9eef2 : 0x4b84c9, { roughness: 0.5 })), 0.01, y + 0.07, 0.134));
  });
  return g;
}

/** Pedal bin: grey round body, hinged lid, foot pedal. */
export function pedalBin({ r = 0.2, h = 0.62, color = 0x8f9497 } = {}) {
  const g = new THREE.Group(), m = colorMaterial(color, { roughness: 0.5, wear: 0.5, seed: 9 });
  g.add(mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.92, 0), new THREE.Vector2(r, 0.02), new THREE.Vector2(r * 1.04, h - 0.04), new THREE.Vector2(r * 1.06, h - 0.035), new THREE.Vector2(0, h - 0.035)], 36), m));
  g.add(place(mesh(new THREE.CylinderGeometry(r * 1.07, r * 1.08, 0.04, 36), m), 0, h - 0.015, 0));
  g.add(place(mesh(rbox(0.14, 0.02, 0.1, 0.006), colorMaterial(0x2a2b2c, { roughness: 0.6 })), 0, 0.03, r + 0.04));
  return g;
}

/** Grey plastic dunnage rack (slatted, 0.3 m high) to keep cases off the floor. */
export function dunnageRack({ w = 1.2, d = 0.6, h = 0.3 } = {}) {
  const g = new THREE.Group(), m = colorMaterial(0x8b9196, { roughness: 0.55, wear: 0.5, seed: 12 });
  for (let i = 0; i < 9; i++) g.add(place(mesh(rbox(w, 0.025, 0.04, 0.004), m), 0, h - 0.0125, -d / 2 + 0.02 + i * (d - 0.04) / 8));
  for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(place(mesh(rbox(0.08, h - 0.025, 0.08, 0.008), m), x, (h - 0.025) / 2, z));
  for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(place(mesh(rbox(w, 0.05, 0.05, 0.006), m), 0, h - 0.05, z));
  return g;
}

/**
 * Trench drain along x, flush with the floor: a stainless channel and a slotted grate. Returns the group; the
 * floor must leave a gap of width w around z.
 */
export function trenchDrain({ x0 = -3, x1 = 3, w = 0.16, depth = 0.12 } = {}) {
  const g = new THREE.Group(), ss = stainless('dull'), len = x1 - x0, cx = (x0 + x1) / 2;
  g.add(place(mesh(new THREE.BoxGeometry(len, 0.003, w), colorMaterial(0x26282a, { roughness: 0.5 })), cx, -depth, 0));
  for (const s of [-1, 1]) {
    g.add(place(mesh(new THREE.BoxGeometry(len, depth, 0.003), ss), cx, -depth / 2, s * (w / 2 - 0.0015)));
    g.add(place(mesh(new THREE.BoxGeometry(len, 0.004, 0.02), ss), cx, -0.002, s * (w / 2 - 0.01)));
  }
  const bars = Math.floor(len / 0.012), bg = new THREE.BoxGeometry(0.004, 0.02, w - 0.03), im = new THREE.InstancedMesh(bg, ss, bars), M = new THREE.Matrix4();
  for (let i = 0; i < bars; i++) im.setMatrixAt(i, M.makeTranslation(x0 + 0.006 + i * 0.012, -0.0105, 0));
  im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
  for (let x = x0 + 0.5; x < x1; x += 1.0) g.add(place(mesh(new THREE.BoxGeometry(0.008, 0.02, w - 0.03), ss), x, -0.0105, 0));
  return g;
}

/**
 * Water on the floor: a glossy, slightly darker, irregular film (opaque, 0.6 mm above the floor) and an
 * optional dried ring around it. size: radius (m).
 */
export function puddle({ seed = 1, size = 0.3, stretch = 1.6, dried = true } = {}) {
  const r = rng(seed), g = new THREE.Group(), n = 48, outline = [];
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 1 + 0.22 * Math.sin(a * 3 + ph[0]) + 0.12 * Math.sin(a * 5 + ph[1]) + 0.06 * Math.sin(a * 11 + ph[2]); outline.push([Math.cos(a) * size * k * stretch, Math.sin(a) * size * k]); }
  const shape = (scale) => { const s = new THREE.Shape(); outline.forEach(([x, z], i) => (i ? s.lineTo(x * scale, z * scale) : s.moveTo(x * scale, z * scale))); s.closePath(); return s; };
  const wet = cachedMat('wet', () => new THREE.MeshPhysicalMaterial({ name: 'wetFloor', color: 0x85898b, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }));
  const film = new THREE.ShapeGeometry(shape(1), 2); film.rotateX(H); film.scale(1, 1, -1);
  const m = mesh(film, wet, { cast: false }); m.position.y = 0.0006; g.add(m);
  if (dried) {
    const ring = shape(1.18); ring.holes.push(new THREE.Path(outline.map(([x, z]) => new THREE.Vector2(x * 1.08, z * 1.08))));
    const rg = new THREE.ShapeGeometry(ring, 2); rg.rotateX(H); rg.scale(1, 1, -1);
    const d = mesh(rg, cachedMat('driedMark', () => new THREE.MeshStandardMaterial({ name: 'driedMark', color: 0xb3b5b4, roughness: 0.85 })), { cast: false }); d.position.y = 0.0006; g.add(d);
  }
  return g;
}

/** Probe thermometer (stainless stem, grey head with a dark blank display), origin at the stem tip. */
export function probeThermometer({ stem = 0.13 } = {}) {
  const g = new THREE.Group(), ss = stainless('satin');
  g.add(place(mesh(new THREE.CylinderGeometry(0.0018, 0.0012, stem, 10), ss), 0, stem / 2, 0));
  const head = new THREE.Group(); head.position.y = stem + 0.012; g.add(head);
  head.add(mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.022, 28), colorMaterial(0x9aa0a4, { roughness: 0.45, wear: 0.4, seed: 13 })));
  head.add(place(mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.002, 24), new THREE.MeshPhysicalMaterial({ color: 0x1d2224, roughness: 0.1, clearcoat: 1 })), 0, 0.0115, 0));
  return g;
}
