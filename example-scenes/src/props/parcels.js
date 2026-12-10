// Small parcels as they arrive at a sorter's induction: crinkled poly mailers, padded paper mailers and
// small kraft boxes, each with one shipping label (bars and blocks only, nothing readable).
// Origins at the parcel centre; local x = length, z = width, y = thickness; the label is on the +y face.
// Soft parcels expose shape(params): a pure function that bends and flattens the mesh by moving its
// vertices (userData.deforms = true), so a held bag can droop and a pat can flatten it.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { wearMap } from './wear.js';

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };

/** Smooth seeded 2D value noise on a lattice of `cell` metres. */
function noise2(seed, cell) {
  const h = (i, j) => { let x = (i * 374761393 + j * 668265263 + seed * 982451653) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
  return (x, z) => {
    const u = x / cell, v = z / cell, i = Math.floor(u), j = Math.floor(v); let fu = u - i, fv = v - j;
    fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
    const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv - 0.5;
  };
}

// ------------------------------------------------------------------ labels
/**
 * A 4 x 6 in style thermal shipping label: ruled boxes, grey text-like bars, a square matrix code, a
 * routing block and a long barcode. Bars and blocks only. aspect: height / width of the label.
 */
export function shippingLabelTexture(seed = 1, aspect = 1.5) {
  return memo(`plabel:${seed}:${aspect}`, () => {
    const r = rng(seed * 31 + 7), W = 320, H = Math.round(W * aspect), c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, W, H);
    const ink = '#1a1a1a', grey = 'rgba(26,26,26,0.55)';
    const bars = (x, y, w, rows, hgt = 7, gap = 5) => { g.fillStyle = grey; for (let i = 0; i < rows; i++) g.fillRect(x, y + i * (hgt + gap), w * r.range(0.45, 1), hgt); };
    const rule = (y) => { g.fillStyle = ink; g.fillRect(8, y, W - 16, 3); };
    const pad = 12, u = H / 12;
    bars(pad, pad, W * 0.38, 4, 6, 5); bars(W * 0.55, pad, W * 0.3, 3, 6, 5);
    g.fillStyle = ink; g.fillRect(W - pad - 46, pad, 46, 40); // service block (solid)
    rule(u * 1.55);
    // matrix code + routing blocks
    const ms = Math.min(W * 0.34, u * 2.4), mx = pad, my = u * 1.75, cells = 18, cs = ms / cells;
    g.fillStyle = ink;
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const edge = i === 0 || j === cells - 1 || (j === 0 && i % 2 === 0) || (i === cells - 1 && j % 2 === 1);
      if (edge || r() < 0.48) g.fillRect(mx + i * cs, my + j * cs, Math.ceil(cs), Math.ceil(cs));
    }
    bars(mx + ms + 14, my + 4, W - ms - 2 * pad - 14, 3, 12, 8);
    g.fillStyle = ink; g.fillRect(mx + ms + 14, my + ms - 26, W * 0.2, 24);
    rule(my + ms + 10);
    // long barcode
    const by = my + ms + 22, bh = u * 2.0;
    let x = pad + 6; while (x < W - pad - 6) { const w = 1 + Math.floor(r() * 4); g.fillStyle = ink; g.fillRect(x, by, w, bh); x += w + 1 + Math.floor(r() * 3); }
    bars(W * 0.3, by + bh + 6, W * 0.4, 1, 6, 0);
    rule(by + bh + 20);
    // second barcode, smaller, and bottom bars
    const b2 = by + bh + 32; x = pad + 6;
    while (x < W * 0.62) { const w = 1 + Math.floor(r() * 3); g.fillStyle = ink; g.fillRect(x, b2, w, u * 1.1); x += w + 1 + Math.floor(r() * 3); }
    bars(W * 0.67, b2, W * 0.28, 4, 6, 6);
    bars(pad, b2 + u * 1.1 + 12, W * 0.8, Math.max(1, Math.floor((H - (b2 + u * 1.1 + 20)) / 13)), 6, 7);
    // thermal print fade and a little grime
    g.globalAlpha = 0.06; g.fillStyle = '#7a6a50';
    for (let i = 0; i < 12; i++) { const gx = r() * W, gy = r() * H, rad = 10 + r() * 40; const gr = g.createRadialGradient(gx, gy, 0, gx, gy, rad); gr.addColorStop(0, '#6d5d44'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(gx - rad, gy - rad, rad * 2, rad * 2); }
    g.globalAlpha = 1;
    return tex(c);
  });
}

const labelMats = new Map();
export function labelMaterial(seed = 1, aspect = 1.5) {
  const k = seed + ':' + aspect;
  if (!labelMats.has(k)) { const m = new THREE.MeshStandardMaterial({ map: shippingLabelTexture(seed, aspect), roughness: 0.55 }); m.name = 'shipLabel'; labelMats.set(k, m); }
  return labelMats.get(k);
}

// ------------------------------------------------------------------ materials
function polyTexture(seed, base) {
  return memo(`poly:${seed}:${base}`, () => {
    const W = 256, c = canvas(W, W), g = c.getContext('2d'), r = rng(seed);
    const col = new THREE.Color(base), n = noise2(seed, 0.12), n2 = noise2(seed + 5, 0.03);
    const img = g.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const v = 1 + 0.05 * n(x / W, y / W) + 0.03 * n2(x / W, y / W), i = (y * W + x) * 4;
      img.data[i] = Math.min(255, col.r * 255 * v); img.data[i + 1] = Math.min(255, col.g * 255 * v); img.data[i + 2] = Math.min(255, col.b * 255 * v); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // scuffs and handling marks
    g.globalAlpha = 0.08; g.strokeStyle = '#3a3a3a';
    for (let i = 0; i < 25; i++) { g.lineWidth = 0.5 + r() * 2; g.beginPath(); const x0 = r() * W, y0 = r() * W; g.moveTo(x0, y0); g.lineTo(x0 + r.range(-40, 40), y0 + r.range(-15, 15)); g.stroke(); }
    g.globalAlpha = 1;
    return tex(c);
  });
}
function polyRough(seed) {
  return memo('polyR:' + seed, () => {
    const W = 256, c = canvas(W, W), g = c.getContext('2d'), n = noise2(seed + 9, 0.08), img = g.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = 120 + 70 * n(x / W, y / W), i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0); return tex(c, false);
  });
}
/** Poly mailer film: 'grey', 'white' or 'charcoal'. */
export function polyMaterial(kind = 'grey', seed = 1) {
  return memo(`polyM:${kind}:${seed}`, () => {
    const base = { grey: 0x9a9ea2, white: 0xdedfdc, charcoal: 0x45484c, pearl: 0xc9cbca }[kind] ?? kind;
    const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: polyTexture(seed, base), roughness: 1, roughnessMap: polyRough(seed), clearcoat: 0.12, clearcoatRoughness: 0.5, sheen: 0.3, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xffffff) });
    m.roughness = 0.78; m.name = 'polybag:' + kind; return m;
  });
}
function kraftPaperTexture(seed, base, { flapEnd = true } = {}) {
  return memo(`kraft:${seed}:${base}:${flapEnd}`, () => {
    const W = 512, H = 384, c = canvas(W, H), g = c.getContext('2d'), r = rng(seed + 50), col = new THREE.Color(base);
    const n = noise2(seed, 0.05), n2 = noise2(seed + 3, 0.006), img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = 1 + 0.06 * n(x / W, y / W) + 0.05 * n2(x / W, y / W), i = (y * W + x) * 4;
      img.data[i] = Math.min(255, col.r * 255 * v); img.data[i + 1] = Math.min(255, col.g * 255 * v); img.data[i + 2] = Math.min(255, col.b * 255 * v); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    if (flapEnd) { // closing flap along the u = 1 end: fold shadow line, tear strip
      g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(W * 0.885, 0, 3, H);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(W * 0.9, 0, W * 0.05, H);
      g.fillStyle = 'rgba(60,40,20,0.18)'; for (let y = 0; y < H; y += 10) g.fillRect(W * 0.93, y, 2, 5);
    }
    // crimped seal at the u = 0 end
    g.fillStyle = 'rgba(40,25,10,0.22)'; for (let y = 0; y < H; y += 6) g.fillRect(0, y, W * 0.05, 2);
    g.globalAlpha = 0.1; g.strokeStyle = '#4a3a28';
    for (let i = 0; i < 20; i++) { g.lineWidth = 0.6 + r() * 1.5; g.beginPath(); const x0 = r() * W, y0 = r() * H; g.moveTo(x0, y0); g.quadraticCurveTo(x0 + r.range(-30, 30), y0 + r.range(-30, 30), x0 + r.range(-60, 60), y0 + r.range(-20, 20)); g.stroke(); }
    g.globalAlpha = 1;
    return tex(c);
  });
}
/** Padded paper mailer: 'kraft' or 'white'. */
export function mailerMaterial(kind = 'kraft', seed = 1) {
  return memo(`mailerM:${kind}:${seed}`, () => {
    const base = kind === 'white' ? 0xe4e0d6 : 0xbc9a6c;
    const m = new THREE.MeshStandardMaterial({ map: kraftPaperTexture(seed, base), roughness: 1, roughnessMap: wearMap(seed + 20, 0.4, 0.82) });
    m.name = 'mailer:' + kind; return m;
  });
}

// ------------------------------------------------------------------ soft parcel geometry
/**
 * Pillow-shaped grid mesh between two height fields (top and bottom faces, joined by a thin seam).
 * Returns { geometry, X, Z, side } where X/Z are the rest coordinates of each vertex and side = +1 top, -1 bottom.
 */
function pillowGeometry(w, d, nx, nz) {
  const pos = [], uv = [], idx = [], X = [], Z = [], side = [];
  const grid = (s) => {
    const o = pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + (w * i) / nx, z = -d / 2 + (d * j) / nz;
      pos.push(x, 0, z); uv.push(i / nx, s > 0 ? 1 - j / nz : j / nz); X.push(x); Z.push(z); side.push(s);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = o + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
      if (s > 0) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c);
    }
    return o;
  };
  const top = grid(1), bot = grid(-1);
  // seam: walk the boundary, quads between top and bottom rings (own vertices: crisp edge)
  const ring = [];
  for (let i = 0; i < nx; i++) ring.push([i, 0]);
  for (let j = 0; j < nz; j++) ring.push([nx, j]);
  for (let i = nx; i > 0; i--) ring.push([i, nz]);
  for (let j = nz; j > 0; j--) ring.push([0, j]);
  const so = pos.length / 3;
  ring.forEach(([i, j], k) => {
    for (const s of [1, -1]) { const x = -w / 2 + (w * i) / nx, z = -d / 2 + (d * j) / nz; pos.push(x, 0, z); uv.push(k / ring.length, s > 0 ? 1 : 0); X.push(x); Z.push(z); side.push(s * 2); }
  });
  for (let k = 0; k < ring.length; k++) {
    const a = so + 2 * k, b = so + 2 * ((k + 1) % ring.length);
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return { geometry: geo, X, Z, side, top, bot };
}

/**
 * A soft parcel: the shared builder behind polybag() and paddedMailer().
 * fields: thickness profile and crinkle; returns the object API described at the top of the file.
 */
function softParcel({ w, d, t, edge, lip, lipEnd = 1, crinkle, creases, square, material, seed, label, labelSize, labelAt, nx = 30, nz = 22, sticker }) {
  const r = rng(seed * 13 + 1), nA = noise2(seed, 0.035), nB = noise2(seed + 1, 0.035), nC = noise2(seed + 2, 0.012);
  const cs = [];
  for (let i = 0; i < creases; i++) cs.push({ x: r.range(-w / 2, w / 2), z: r.range(-d / 2, d / 2), a: r.range(0, Math.PI), h: r.range(-1, 1) * crinkle * 1.6, s: r.range(0.003, 0.007), top: r() < 0.5 ? 1 : -1, len: r.range(0.04, 0.14) });
  const cx = -lipEnd * lip / 2, hw = (w - lip) / 2;
  const profile = (x, z) => {
    const X = (x - cx) / hw, Zc = z / (d / 2);
    if (Math.abs(X) >= 1 || Math.abs(Zc) >= 1) return 0;
    return Math.pow(1 - Math.pow(Math.abs(X), 4), square) * Math.pow(1 - Math.pow(Math.abs(Zc), 4), square);
  };
  const face = (x, z, s) => {
    const p = profile(x, z);
    let y = edge / 2 + (t / 2 - edge / 2) * p;
    // crinkle: soft noise plus a few sharp creases, strongest where the film is loose (edges of the pillow)
    const loose = p * (1 - p) * 4 + 0.25 * p;
    y += crinkle * loose * (s > 0 ? nA(x, z) : nB(x, z)) * 2 + crinkle * 0.5 * p * nC(x, z);
    for (const c of cs) {
      if (c.top !== s) continue;
      const dx = x - c.x, dz = z - c.z, ca = Math.cos(c.a), sa = Math.sin(c.a);
      const along = dx * ca + dz * sa, across = -dx * sa + dz * ca;
      y += c.h * Math.exp(-(across * across) / (c.s * c.s)) * Math.exp(-(along * along) / (c.len * c.len)) * (0.3 + p);
    }
    // puckering along the seams
    const ex = Math.min(1, (w / 2 - Math.abs(x)) / 0.03), ez = Math.min(1, (d / 2 - Math.abs(z)) / 0.03);
    y += 0.0012 * (1 - Math.min(ex, ez)) * Math.sin(x * 260 + z * 310) * (p > 0 ? 1 : 0.5);
    return Math.max(edge / 2, y);
  };
  const G = pillowGeometry(w, d, nx, nz);
  const n = G.X.length, base = new Float32Array(n);
  for (let i = 0; i < n; i++) { const s = G.side[i]; base[i] = Math.abs(s) === 2 ? Math.sign(s) * edge / 2 : s * face(G.X[i], G.Z[i], s); }
  const g = new THREE.Group();
  const body = mesh(G.geometry, material); body.userData.deforms = true; g.add(body);
  // label: a grid laid on the top face, 0.8 mm above it, deformed with it
  let lab = null, labBase = null, LX = null, LZ = null;
  const extras = [];
  const decal = (lw, ld, at, mat, lift, ny = 6, nxx = 8) => {
    const lg = new THREE.PlaneGeometry(lw, ld, nxx, ny); lg.rotateX(-Math.PI / 2);
    const p = lg.attributes.position, bx = [], bz = [], by = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * Math.cos(at.a) - p.getZ(i) * Math.sin(at.a) + at.x, z = p.getX(i) * Math.sin(at.a) + p.getZ(i) * Math.cos(at.a) + at.z;
      bx.push(x); bz.push(z); by.push(face(x, z, 1) + lift); p.setXYZ(i, x, by[i], z);
    }
    const m = mesh(lg, mat, { cast: false }); m.userData.deforms = true; g.add(m);
    return { m, bx, bz, by };
  };
  if (label) { const D = decal(labelSize[0], labelSize[1], labelAt, label, 0.0008); lab = D.m; labBase = D.by; LX = D.bx; LZ = D.bz; extras.push(D); }
  if (sticker) extras.push(decal(sticker.w, sticker.d, sticker.at, sticker.mat, 0.0008, 1, 1));

  /**
   * shape({ bend, axis, from, flatten }): bend (metres, along local y) grows with the square of the
   * distance from the held edge: axis 'x' measures along x from x = from (sign of from says which end
   * is held), 'z' along z. flatten scales the thickness (1 = as made, 0.8 = patted down).
   */
  let last = '';
  function shape({ bend = 0, axis = 'z', from = -d / 2, flatten = 1 } = {}) {
    const key = [bend.toFixed(5), axis, from.toFixed(4), flatten.toFixed(4)].join('|');
    if (key === last) return; last = key;
    const L = axis === 'x' ? w : d;
    const D = (x, z) => { const u = Math.max(0, ((axis === 'x' ? x : z) - from) * Math.sign(-from) / L); return bend * u * u; };
    const p = G.geometry.attributes.position;
    for (let i = 0; i < n; i++) p.setY(i, base[i] * flatten + D(G.X[i], G.Z[i]));
    p.needsUpdate = true; G.geometry.computeVertexNormals(); G.geometry.computeBoundingSphere();
    for (const E of extras) {
      const q = E.m.geometry.attributes.position;
      for (let i = 0; i < q.count; i++) q.setY(i, (E.by[i] - 0.0008) * flatten + 0.0008 + D(E.bx[i], E.bz[i]));
      q.needsUpdate = true; E.m.geometry.computeBoundingSphere();
    }
  }
  shape({});
  g.userData.size = { w, d, t };
  return { group: g, body, label: lab, shape, size: { w, d, t }, rest: t / 2, kind: 'soft' };
}

/**
 * Poly mailer: a flattened, sagging pillow of crinkled film with a heat-sealed lip at one end.
 * Typical sizes 0.25-0.38 x 0.19-0.3 m, 2-6 cm thick when filled with soft goods.
 */
export function polybag({ w = 0.32, d = 0.24, t = 0.045, color = 'grey', seed = 1, label = true, sticker = false } = {}) {
  const r = rng(seed + 400);
  const lw = Math.min(0.1, w * 0.36), ld = lw * 1.5;
  const at = { x: r.range(-0.03, 0.02), z: r.range(-0.02, 0.02), a: Math.PI / 2 + r.range(-0.08, 0.08) };
  const st = sticker ? { w: 0.05, d: 0.03, at: { x: at.x - 0.1, z: r.range(-0.06, 0.06), a: r.range(-0.3, 0.3) }, mat: new THREE.MeshStandardMaterial({ color: [0xd8642a, 0x3d78b5, 0xd9c23a][seed % 3], roughness: 0.5 }) } : null;
  return softParcel({ w, d, t, edge: 0.0026, lip: 0.035, crinkle: 0.0016, creases: 9, square: 0.42, material: polyMaterial(color, seed), seed, label: label ? labelMaterial(seed, 1.5) : null, labelSize: [ld, lw], labelAt: at, sticker: st });
}

/** Padded paper mailer: thin, stiff-ish, crimped seal at one end and a closing flap at the other. */
export function paddedMailer({ w = 0.27, d = 0.18, t = 0.016, color = 'kraft', seed = 1, label = true } = {}) {
  const r = rng(seed + 500);
  const lw = Math.min(0.075, d * 0.45), ld = lw * 1.5;
  const at = { x: r.range(-0.02, 0.01), z: r.range(-0.015, 0.015), a: Math.PI / 2 + r.range(-0.05, 0.05) };
  return softParcel({ w, d, t, edge: 0.0034, lip: 0.012, crinkle: 0.0005, creases: 4, square: 0.3, material: mailerMaterial(color, seed), seed, label: label ? labelMaterial(seed + 100, 1.5) : null, labelSize: [ld, lw], labelAt: at, nx: 24, nz: 16 });
}

/** Small kraft box, taped along its length, label on top. */
export function smallBox({ w = 0.22, d = 0.155, h = 0.1, seed = 1, label = true, tone = 0 } = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(seed + 600);
  const board = tone ? (() => { const b = m.board.clone(); b.color.setHex(0xd6cbbd); return b; })() : m.board;
  g.add(mesh(rbox(w, h, d, 0.004, 2), board));
  // top seam and tape along the length, down over both ends
  g.add(place(mesh(new THREE.BoxGeometry(w - 0.006, 0.0006, 0.0015), m.boardInside, { cast: false }), 0, h / 2 + 0.0003, 0));
  const tw = 0.048, tp = r.range(-0.004, 0.004);
  g.add(place(mesh(new THREE.BoxGeometry(w + 0.0016, 0.0008, tw), m.tape, { cast: false }), 0, h / 2 + 0.0006, tp));
  for (const s of [-1, 1]) g.add(place(mesh(new THREE.BoxGeometry(0.0008, 0.05 + r() * 0.015, tw), m.tape, { cast: false }), s * (w / 2 + 0.0006), h / 2 - 0.028, tp));
  if (label) {
    const lw = Math.min(0.1, w * 0.45), ld = Math.min(d - 0.06, lw * 0.75);
    const lb = mesh(new THREE.PlaneGeometry(lw, ld), labelMaterial(seed + 200, ld / lw), { cast: false });
    lb.rotation.x = -Math.PI / 2; lb.rotation.z = Math.PI / 2 * 0 + r.range(-0.04, 0.04);
    // beside the tape: on the larger half of the top
    lb.position.set(r.range(-0.02, 0.02), h / 2 + 0.0012, (tp > 0 ? -1 : 1) * (tw / 2 + ld / 2 + 0.004));
    lb.rotation.order = 'YXZ'; lb.rotation.set(-Math.PI / 2, r.range(-0.04, 0.04), 0);
    g.add(lb);
  }
  g.userData.size = { w, d, t: h };
  return { group: g, shape: () => {}, size: { w, d, t: h }, rest: h / 2, kind: 'box' };
}

/**
 * A heap of parcels drawn with instancing: one InstancedMesh per part of each template prop.
 * templates: prop groups at rest (polybag(), paddedMailer(), smallBox() ...); items: [{ t: template index, m: Matrix4 }].
 * Returns a Group (leave it out of bakeStatic; instanced meshes are skipped there anyway).
 */
export function instanceHeap(templates, items, name = 'heap') {
  const out = new THREE.Group(); out.name = name;
  templates.forEach((tpl, ti) => {
    const mine = items.filter((it) => it.t === ti);
    if (!mine.length) return;
    tpl.updateMatrixWorld(true);
    const inv = tpl.matrixWorld.clone().invert();
    tpl.traverse((o) => {
      if (!o.isMesh) return;
      const local = inv.clone().multiply(o.matrixWorld);
      const im = new THREE.InstancedMesh(o.geometry, o.material, mine.length);
      mine.forEach((it, i) => im.setMatrixAt(i, it.m.clone().multiply(local)));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = o.castShadow; im.receiveShadow = o.receiveShadow;
      im.name = `${name}:${o.material.name || o.name || 'part'}`;
      im.computeBoundingSphere(); im.computeBoundingBox?.();
      out.add(im);
    });
  });
  return out;
}
