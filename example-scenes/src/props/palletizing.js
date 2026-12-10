// End-of-line props: taped shipping cases (each a little different), a 48 x 40 in stringer pallet, a low
// pallet dolly with marker tags, stretch-wrapped finished loads, a hand pallet jack and a conveyor end stop.
// All unbranded: labels are bars and blocks, prints are pictograms. Origins at the floor / bottom centre.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { shippingLabel } from '../stage/textures.js';
import { colorMaterial, worn } from './wear.js';
import { boardTone } from './cartons.js';
export * from './mobile-base.js';

const H = Math.PI / 2;
const named = (m, name) => { m.name = name; return m; };
const memo = new Map();
const cached = (key, f) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
function canvasTex(w, h, draw, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; return t;
}

// ---------------------------------------------------------------- shipping case
/** Printed marks on a case end: a this-way-up arrow pair and a coloured block (no text). */
function caseprintMaterial(v) {
  return cached('print' + v, () => {
    const ink = ['#2a2724', '#2c3b52', '#3d2a26'][v % 3], band = ['#4f6f5e', '#8a6a3a', '#5b5f6a'][v % 3];
    const map = canvasTex(256, 192, (g, W, Hh) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, Hh); g.globalCompositeOperation = 'multiply';
      g.fillStyle = band; g.fillRect(14, 14, 92, 30);
      g.fillStyle = ink; g.globalAlpha = 0.85;
      for (const x of [150, 200]) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 20, 70); g.lineTo(x + 7, 70); g.lineTo(x + 7, 120); g.lineTo(x - 7, 120); g.lineTo(x - 7, 70); g.lineTo(x - 20, 70); g.closePath(); g.fill(); }
      g.fillRect(132, 130, 88, 6);
      g.globalAlpha = 0.5; for (let i = 0; i < 3; i++) g.fillRect(14, 70 + i * 22, 60 + ((v * 37 + i * 23) % 40), 8);
    });
    // the print is ink on board: board colour comes from the material colour so it multiplies the kraft
    return named(new THREE.MeshStandardMaterial({ map, color: 0xb89a74, roughness: 0.88 }), 'casePrint');
  });
}
const labelMats = (seed) => cached('lab' + seed, () => named(new THREE.MeshStandardMaterial({ map: shippingLabel(seed), roughness: 0.55 }), 'caseLabel'));
/**
 * Other label layouts, bars and blocks only (nothing readable). 1: routing label, landscape: a dark band, a
 * square dot-code block, a wide bar code, grey text lines. 2: carton label, portrait: two stacked bar codes and
 * a coloured corner strip. 3: small lot sticker, landscape: one bar code under a few grey lines.
 */
function labelLayout(kind, seed) {
  return cached(`lay${kind}:${seed}`, () => {
    const r = rng(seed * 31 + kind), [W, Hh] = kind === 2 ? [256, 384] : [384, 256];
    const bars = (g, x0, x1, y0, h) => { let x = x0; while (x < x1) { const w = 1 + Math.floor(r() * 4); g.fillRect(x, y0, Math.min(w, x1 - x), h); x += w + 1 + Math.floor(r() * 3); } };
    const map = canvasTex(W, Hh, (g) => {
      g.fillStyle = '#f6f5f0'; g.fillRect(0, 0, W, Hh); g.strokeStyle = '#2a2a2a'; g.lineWidth = 2;
      if (kind === 1) {
        g.strokeRect(8, 8, W - 16, Hh - 16); g.fillStyle = '#1d1d1d'; g.fillRect(8, 8, W - 16, 34);
        g.fillStyle = '#f6f5f0'; g.fillRect(22, 20, 70 + r() * 60, 10); // knocked-out block in the band
        g.fillStyle = '#151515'; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) if (r() < 0.5 || i === 0 || j === 0) g.fillRect(24 + i * 8, 58 + j * 8, 8, 8);
        g.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < 5; i++) g.fillRect(140, 60 + i * 18, 60 + r() * 150, 8);
        g.fillStyle = '#151515'; bars(g, 24, W - 24, 168, 64);
      } else if (kind === 2) {
        g.strokeRect(8, 8, W - 16, Hh - 16); g.fillStyle = ['#c9762e', '#4d7a5a', '#3f5f8c'][seed % 3]; g.fillRect(8, 8, 46, 70);
        g.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < 4; i++) g.fillRect(66, 20 + i * 15, 60 + r() * 110, 7);
        g.fillStyle = '#151515'; bars(g, 22, W - 22, 98, 110); bars(g, 22, W - 22, 236, 70);
        g.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < 3; i++) g.fillRect(22, 324 + i * 14, 50 + r() * 140, 7);
      } else {
        g.fillStyle = 'rgba(0,0,0,0.22)'; for (let i = 0; i < 3; i++) g.fillRect(20, 22 + i * 20, 80 + r() * 200, 9);
        g.fillStyle = '#151515'; bars(g, 20, W - 20, 100, 120);
      }
    });
    return named(new THREE.MeshStandardMaterial({ map, roughness: 0.55 }), 'caseLabel');
  });
}

/**
 * Case geometry: a subdivided box with softened edges, long sides bowed out a little (board under load),
 * and an optional crushed corner. Returns geometry with origin at the bottom centre, and bulge(x, y) giving
 * how far the +z/-z face stands out at a point (so labels sit clear of it).
 */
function caseGeometry(w, h, d, { bow = 0.0012, dent = null } = {}) {
  const g = new THREE.BoxGeometry(w, h, d, 14, 9, 10), p = g.attributes.position, v = new THREE.Vector3();
  const r = 0.004, hw = w / 2, hh = h / 2, hd = d / 2;
  const bulge = (x, y) => bow * Math.max(0, 1 - (x / hw) ** 2) * Math.max(0, 1 - (y / hh) ** 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const inner = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -hw + r, hw - r), THREE.MathUtils.clamp(v.y, -hh + r, hh - r), THREE.MathUtils.clamp(v.z, -hd + r, hd - r));
    const off = v.clone().sub(inner); if (off.lengthSq() > 1e-12) v.copy(inner.add(off.normalize().multiplyScalar(r)));
    if (Math.abs(Math.abs(v.z) - hd) < 1e-4) v.z += Math.sign(v.z) * bulge(v.x, v.y);
    if (dent) { // crushed corner: push in toward the box centre with a soft falloff
      const c = new THREE.Vector3(dent.sx * hw, dent.sy * hh, dent.sz * hd), dist = v.distanceTo(c);
      if (dist < dent.R) { const k = (1 - dist / dent.R) ** 2 * dent.depth; v.x -= dent.sx * k; v.y -= dent.sy * k * 0.7; v.z -= dent.sz * k; }
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.translate(0, hh, 0); g.computeVertexNormals();
  return { geo: g, bulge: (x, y) => bulge(x, y - hh) };
}

/** Case board: the shared kraft board with the flute bump turned well down (flutes do not show through a printed liner). */
function caseBoard(tone, wear, seed) {
  return cached(`board:${tone}:${wear}:${seed}`, () => {
    const b = (wear ? worn(boardTone(tone), wear, seed) : boardTone(tone)).clone(); b.bumpScale = 0.06; b.name = 'caseBoard'; return b;
  });
}
export const CASE = { w: 0.4, d: 0.3, h: 0.25 };
/**
 * Taped kraft shipping case, w (x) x d (z) x h. Tape over the top seam (along x) and down both ends; a
 * shipping label on the +x end; a printed this-way-up mark on the -x end. Variation by seed: board tone,
 * wear, tape offset and length, label place and tilt, sometimes a crushed corner or a second tape strip.
 * Options override the seeded choices. Origin at the bottom centre; the label end is +x.
 */
export function shippingCase({ w = CASE.w, d = CASE.d, h = CASE.h, seed = 1, tone, wear, dent, label = true, print = true } = {}) {
  const r = rng(seed * 7 + 3), m = materials(), g = new THREE.Group();
  tone ??= r() < 0.7 ? 0 : 1 + Math.floor(r() * 2);
  wear ??= r() < 0.45 ? r.range(0.2, 0.6) : 0;
  if (dent === undefined) dent = r() < 0.22 ? { sx: r() < 0.5 ? -1 : 1, sy: r() < 0.6 ? 1 : -1, sz: r() < 0.5 ? -1 : 1, R: r.range(0.035, 0.06), depth: r.range(0.006, 0.013) } : null;
  else r(); // keep the sequence the same either way
  const key = `case:${w}:${h}:${d}:${dent ? [dent.sx, dent.sy, dent.sz, dent.R.toFixed(3), dent.depth.toFixed(3)].join() : '-'}`;
  const { geo, bulge } = cached(key, () => caseGeometry(w, h, d, { dent }));
  const board = caseBoard(tone, wear ? Number(wear.toFixed(1)) : 0, seed % 3);
  const body = mesh(geo, board); body.name = 'caseBody'; g.add(body);
  // tape: 48 mm, 0.5 mm thick, 0.6 mm clear of the board
  const tw = 0.048, tt = 0.0005, lift = 0.0006 + tt / 2, tz = r.range(-0.004, 0.004), tyaw = r.range(-0.012, 0.012);
  const topTape = mesh(new THREE.BoxGeometry(w + 0.0024, tt, tw), m.tape, { cast: false }); place(topTape, 0, h + lift, tz, 0, tyaw, 0); g.add(topTape);
  for (const s of [-1, 1]) {
    const len = r.range(0.05, 0.085), e = mesh(new THREE.BoxGeometry(tt, len, tw), m.tape, { cast: false });
    place(e, s * (w / 2 + lift), h - len / 2 + 0.001, tz + s * Math.sin(tyaw) * w / 2, 0, 0, 0); g.add(e);
  }
  if (r() < 0.25) { // a second, crooked strip where the first did not hold
    const t2 = mesh(new THREE.BoxGeometry(w * r.range(0.5, 0.8), tt, tw), m.tape, { cast: false }); place(t2, r.range(-0.05, 0.05), h + lift + tt, tz + r.range(-0.03, 0.03), 0, r.range(-0.08, 0.08), 0); g.add(t2);
  }
  // shipping label on the +x end (0.10 x 0.15 portrait or landscape), clear of the tape
  if (label) {
    const portrait = r() < 0.5, lw = portrait ? 0.1 : 0.15, lh = portrait ? 0.15 : 0.1;
    const lz = r.range(-(d / 2 - lw / 2 - 0.02), d / 2 - lw / 2 - 0.02), ly = r.range(lh / 2 + 0.02, h - 0.09 - lh / 2);
    const tilt = r.range(-0.03, 0.03), kind = (seed * 5 + 1) % 4; // drawn after the original draws, so older cases keep their tape and dents
    const lr = rng(seed * 13 + 7);
    if (kind === 0) { // the original style, where it always was
      const lb = mesh(new THREE.BoxGeometry(0.0003, lh, lw), labelMats(1 + (seed % 6)), { cast: false });
      place(lb, w / 2 + 0.0007, ly, lz, tilt, 0, 0); g.add(lb);
    } else { // routing label low and wide / carton label high in a corner / routing label plus a lot sticker
      const k = kind === 3 ? 1 : kind, sw = k === 1 ? 0.15 : 0.1, sh = k === 1 ? 0.1 : 0.15;
      const zEdge = d / 2 - sw / 2 - 0.015, sz = k === 2 ? (lr() < 0.5 ? -1 : 1) * zEdge : lr.range(-0.03, 0.03);
      const sy = k === 2 ? h - 0.075 - sh / 2 : lr.range(sh / 2 + 0.025, sh / 2 + 0.05);
      const lb = mesh(new THREE.BoxGeometry(0.0003, sh, sw), labelLayout(k, seed % 5), { cast: false });
      place(lb, w / 2 + 0.0007, sy, sz, tilt, 0, 0); g.add(lb);
      if (kind === 3) { // small lot sticker above it, a little crooked
        const st = mesh(new THREE.BoxGeometry(0.0003, 0.04, 0.06), labelLayout(3, seed % 4), { cast: false });
        place(st, w / 2 + 0.0007, sy + sh / 2 + 0.035, (lr() < 0.5 ? -1 : 1) * lr.range(0.06, 0.105), lr.range(-0.08, 0.08), 0, 0); g.add(st); // clear of the end tape
      }
    }
  }
  // printed mark on the -x end
  if (print) {
    const pm = mesh(new THREE.BoxGeometry(0.0003, 0.09, 0.12), caseprintMaterial(seed % 3), { cast: false });
    place(pm, -w / 2 - 0.0007, r.range(0.06, 0.1), r.range(-0.06, 0.06), 0, 0, 0); pm.rotation.y = Math.PI; g.add(pm);
  }
  g.userData.size = { w, d, h }; g.userData.bulge = bulge;
  return g;
}

// ---------------------------------------------------------------- wood
/** Rough-sawn pine: grain, saw marks, a few knots; colour + roughness. Variants differ in age and tone. */
function woodMaps(v) {
  return cached('wood' + v, () => {
    const r = rng(500 + v), base = [[201, 168, 122], [186, 152, 108], [170, 150, 122], [208, 182, 140]][v % 4];
    const lines = Array.from({ length: 60 }, () => [r() * 128, r.range(0.4, 2.2), r.range(-18, 10)]);
    const knots = Array.from({ length: 2 + Math.floor(r() * 2) }, () => [r() * 512, r() * 128, r.range(4, 9)]);
    const draw = (rough) => (g, W, Hh) => {
      g.fillStyle = rough ? '#d0d0d0' : `rgb(${base})`; g.fillRect(0, 0, W, Hh);
      for (const [y, lw, dv] of lines) { // grain lines, wavy along the board
        g.strokeStyle = rough ? `rgba(255,255,255,0.25)` : `rgba(${base.map((c) => Math.max(0, c + dv)).join(',')},0.7)`; g.lineWidth = lw; g.beginPath();
        for (let x = 0; x <= W; x += 16) g.lineTo(x, y + 3 * Math.sin(x * 0.01 + y) + 1.5 * Math.sin(x * 0.037 + y * 3));
        g.stroke();
      }
      for (let x = 0; x < W; x += 9 + (x % 5)) { g.fillStyle = rough ? 'rgba(255,255,255,0.10)' : 'rgba(80,55,30,0.05)'; g.fillRect(x, 0, 3, Hh); } // saw marks across
      for (const [x, y, k] of knots) { const gr = g.createRadialGradient(x, y, 0, x, y, k * 2); gr.addColorStop(0, rough ? 'rgba(90,90,90,0.8)' : 'rgba(95,62,30,0.9)'); gr.addColorStop(0.4, rough ? 'rgba(140,140,140,0.5)' : 'rgba(140,96,52,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - k * 2, y - k * 2, k * 4, k * 4); }
      if (!rough && v % 4 === 2) { g.fillStyle = 'rgba(90,90,96,0.18)'; g.fillRect(0, 0, W, Hh); } // weathered grey
      if (!rough) { const r2 = rng(900 + v); for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(40,32,24,${r2.range(0.04, 0.12)})`; g.beginPath(); g.ellipse(r2() * W, r2() * Hh, r2.range(6, 30), r2.range(2, 8), 0, 0, 7); g.fill(); } } // dirt, forklift scuffs
    };
    const map = canvasTex(512, 128, draw(false)), roughnessMap = canvasTex(512, 128, draw(true), { srgb: false });
    return named(new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1, color: 0xffffff }), 'palletWood');
  });
}
/** A board w (x, along the grain) x t x d with its UVs scaled to metres so the grain is the same size on all boards. */
function board(w, t, d, mat, seed) {
  const g = new THREE.BoxGeometry(w, t, d), uv = g.attributes.uv, r = rng(seed), ou = r(), ov = r();
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.2 + ou, uv.getY(i) * Math.max(d, t) / 0.3 + ov);
  return mesh(g, mat);
}

/**
 * Wooden stringer pallet 48 x 40 in (1.219 x 1.016 m): stringers along x, 7 top deck boards and 5 bottom
 * boards across, notched stringers, nail heads. Deck top at userData.top (0.127). Origin at the floor centre.
 */
export function pallet4840({ seed = 1, wear = true } = {}) {
  const p = new THREE.Group(), r = rng(seed), L = 1.219, W = 1.016, dt = 0.016, sh = 0.095, sw = 0.038;
  const mats = [0, 1, 2, 3].map(woodMaps), pick = () => mats[Math.floor(r() * (wear ? 4 : 2))];
  for (const z of [-W / 2 + sw / 2, 0, W / 2 - sw / 2]) { // notched stringers: three blocks + a bridge over each notch
    const sm = pick(), nw = 0.23, nd = 0.038;
    for (const [x0, x1] of [[-L / 2, -L / 4 - nw / 2], [-L / 4 + nw / 2, L / 4 - nw / 2], [L / 4 + nw / 2, L / 2]]) {
      const b = board(x1 - x0, sh, sw, sm, r() * 1e4); place(b, (x0 + x1) / 2, dt + sh / 2, z); p.add(b);
    }
    for (const xc of [-L / 4, L / 4]) { const b = board(nw, sh - nd, sw, sm, r() * 1e4); place(b, xc, dt + nd + (sh - nd) / 2, z); p.add(b); }
  }
  const top = dt + sh, tops = [0.14, 0.089, 0.089, 0.089, 0.089, 0.089, 0.14]; // lead boards wider
  const gap = (L - tops.reduce((a, b) => a + b, 0)) / (tops.length - 1);
  let x = -L / 2, nails = [];
  tops.forEach((bw, i) => {
    const b = board(W, dt, bw, pick(), r() * 1e4); b.rotation.y = H; // grain across the stringers
    place(b, x + bw / 2 + r.range(-0.003, 0.003), top + dt / 2 + (i % 3 === 1 ? 0.0008 : 0), r.range(-0.004, 0.004), 0, H + r.range(-0.006, 0.006), 0); p.add(b);
    for (const z of [-W / 2 + sw / 2, 0, W / 2 - sw / 2]) for (const k of bw > 0.1 ? [-1, 0, 1] : [-1, 1]) nails.push([x + bw / 2 + k * bw * 0.3, z + r.range(-0.006, 0.006)]);
    x += bw + gap;
  });
  const bots = [0.14, 0.089, 0.089, 0.089, 0.14], bg = (L - bots.reduce((a, b) => a + b, 0)) / (bots.length - 1); x = -L / 2;
  for (const bw of bots) { const b = board(W, dt, bw, pick(), r() * 1e4); place(b, x + bw / 2, dt / 2, 0, 0, H, 0); p.add(b); x += bw + bg; }
  const nailGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.0012, 10), nm = new THREE.InstancedMesh(nailGeo, named(colorMaterial(0x4a4744, { roughness: 0.45, metalness: 0.6 }), 'nail'), nails.length);
  nails.forEach(([nx, nz], i) => nm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(nx, top + dt + 0.0004, nz)));
  nm.castShadow = false; nm.receiveShadow = true; p.add(nm);
  p.userData.top = top + dt; p.userData.size = { L, W }; return p;
}

// ---------------------------------------------------------------- marker tag, dolly
/** Square fiducial marker (black border, seeded 6 x 6 bit field) on a white plate. Generic, no maker. */
export function markerTag({ size = 0.08, seed = 1 } = {}) {
  const mat = cached('tag' + seed, () => named(new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTex(160, 160, (g) => {
    const r = rng(seed * 13 + 1); g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 160, 160); g.fillStyle = '#111';
    g.fillRect(16, 16, 128, 128); g.fillStyle = '#f2f2ee';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (r() < 0.5) g.fillRect(32 + i * 16, 32 + j * 16, 16, 16);
  }) }), 'markerTag'));
  const g = new THREE.Group();
  g.add(place(mesh(new THREE.BoxGeometry(size + 0.012, size + 0.012, 0.002), colorMaterial(0x9ea2a4, { roughness: 0.4, metalness: 0.7 })), 0, 0, 0.001));
  g.add(place(mesh(new THREE.BoxGeometry(size, size, 0.0004), mat, { cast: false }), 0, 0, 0.0029));
  return g;
}

/** Low pallet dolly: painted steel frame a little larger than the pallet, four swivel casters, corner stops, marker tags. Top at userData.top. */
export function palletDolly({ L = 1.25, W = 1.05, seed = 1, color = 0x3f5566 } = {}) {
  const g = new THREE.Group(), r = rng(seed), paint = named(colorMaterial(color, { roughness: 0.5, metalness: 0.25, wear: 0.7, seed: seed + 2 }), 'dollyPaint');
  const steel = colorMaterial(0x8c9196, { roughness: 0.35, metalness: 0.8 }), rubber = materials().rubber;
  const top = 0.14, th = 0.05, tw = 0.04;
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(L, th, tw, 0.003), paint), 0, top - th / 2, s * (W / 2 - tw / 2)));
    g.add(place(mesh(rbox(tw, th, W - 2 * tw, 0.003), paint), s * (L / 2 - tw / 2), top - th / 2, 0));
  }
  for (const xc of [-0.3, 0.3]) g.add(place(mesh(rbox(0.03, 0.04, W - 2 * tw, 0.003), paint), xc, top - 0.02, 0)); // cross members
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // corner stops and casters
    g.add(place(mesh(rbox(0.08, 0.035, 0.006, 0.002), paint), sx * (L / 2 - 0.05), top + 0.0175, sz * (W / 2 - 0.003)));
    g.add(place(mesh(rbox(0.006, 0.035, 0.08, 0.002), paint), sx * (L / 2 - 0.003), top + 0.0175, sz * (W / 2 - 0.05)));
    const c = new THREE.Group(); place(c, sx * (L / 2 - 0.09), 0, sz * (W / 2 - 0.08), 0, r.range(-0.6, 0.6), 0);
    c.add(place(mesh(rbox(0.08, 0.006, 0.08, 0.002), steel), 0, top - th - 0.003, 0));
    c.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14), steel), 0, top - th - 0.012, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.004, 0.06, 0.035, 0.0015), steel), s * 0.02, 0.055, -0.012));
    const wheel = mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.03, 24).rotateZ(H), rubber); place(wheel, 0, 0.0375, -0.018); c.add(wheel);
    c.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.034, 14).rotateZ(H), steel), 0, 0.0375, -0.018));
    g.add(c);
  }
  // marker tags on the long sides and one end, hanging from the frame
  [[0, W / 2, 0], [L * 0.32, -W / 2, Math.PI], [L / 2, 0, H]].forEach(([x, z, ry], i) => {
    const t = markerTag({ size: 0.07, seed: seed * 10 + i }); place(t, x, top - 0.05, z, 0, ry, 0); t.translateZ(0.0005); g.add(t);
  });
  g.userData.top = top; return g;
}

// ---------------------------------------------------------------- finished loads
const filmMat = () => cached('film', () => named(new THREE.MeshPhysicalMaterial({ color: 0xf2f6f7, roughness: 0.1, metalness: 0, transmission: 0.92, thickness: 0.0004, ior: 1.49, clearcoat: 0.3, clearcoatRoughness: 0.2, side: THREE.DoubleSide }), 'stretchFilm'));
const filmBandMat = () => cached('filmBand', () => named(new THREE.MeshPhysicalMaterial({ color: 0xe6ebec, roughness: 0.4, transmission: 0.55, thickness: 0.004, ior: 1.49 }), 'stretchFilmRope'));
/** One wall of wrap: a thin slab len x ht, bowed out between ridges where wraps overlap, with soft wrinkles. */
function filmWall(len, ht, seed) {
  const g = new THREE.BoxGeometry(len, ht, 0.0005, Math.ceil(len / 0.04), Math.ceil(ht / 0.03), 1), p = g.attributes.position, r = rng(seed);
  const waves = Array.from({ length: 5 }, () => [r.range(4, 22), r.range(6, 30), r() * 6, r.range(0.0006, 0.002)]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), u = x / len + 0.5, v = y / ht + 0.5;
    let o = 0.004 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u)) * Math.max(0, Math.sin(Math.PI * v))); // stands off the load a little in the middle
    o += 0.0015 * Math.abs(Math.sin(v * ht / 0.24 * Math.PI)); // ridges where the wraps overlap
    for (const [a, b, ph, amp] of waves) o += amp * Math.sin(a * u + ph) * Math.sin(b * v + ph * 2);
    p.setZ(i, p.getZ(i) + o);
  }
  g.computeVertexNormals(); return g;
}
/**
 * Finished, stretch-wrapped pallet load: pallet, layers of cases (columns-rows block pattern), wrap from the
 * pallet deck to just over the top edge, a film rope at the deck and a loose tail. Origin at the floor centre.
 */
export function wrappedLoad({ seed = 1, layers = 5, box = [0.4, 0.25, 0.3], cols = 3, rows = 3, wrap = true, tail = true } = {}) {
  const g = new THREE.Group(), r = rng(seed), pal = pallet4840({ seed: seed + 1 }); pal.rotation.y = r() < 0.5 ? 0 : Math.PI; g.add(pal);
  const [bw, bh, bd] = box, y0 = pal.userData.top;
  const sx = (cols - 1) / 2, sz = (rows - 1) / 2;
  for (let k = 0; k < layers; k++) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const c = shippingCase({ w: bw, d: bd, h: bh, seed: seed * 1000 + k * 50 + i * 7 + j, label: r() < 0.6, print: r() < 0.5 });
    const outward = i === 0 ? Math.PI : i === cols - 1 ? 0 : j === 0 ? H : j === rows - 1 ? -H : 0; // label end out where it can be
    const swap = Math.abs(Math.sin(outward)) > 0.5; // label toward +-z: turn the case 90 degrees would change the pattern, so keep the yaw and flip
    place(c, (i - sx) * (bw + 0.004) + r.range(-0.003, 0.003), y0 + k * bh, (j - sz) * (bd + 0.004) + r.range(-0.003, 0.003), 0, (swap ? 0 : outward) + r.range(-0.01, 0.01), 0);
    g.add(c);
  }
  const LX = cols * (bw + 0.004) + 0.006, LZ = rows * (bd + 0.004) + 0.006, top = y0 + layers * bh;
  if (wrap) {
    const f = filmMat(), bottom = y0 - 0.06, ht = top - bottom - 0.01;
    for (const [len, x, z, ry, sd] of [[LX, 0, LZ / 2, 0, 1], [LX, 0, -LZ / 2, Math.PI, 2], [LZ, LX / 2, 0, H, 3], [LZ, -LX / 2, 0, -H, 4]]) {
      const w = mesh(filmWall(len + 0.004, ht, seed * 10 + sd), f, { cast: false }); place(w, x, bottom + ht / 2, z, 0, ry, 0); g.add(w);
      const lip = mesh(new THREE.BoxGeometry(len - 0.02, 0.0005, 0.09), f, { cast: false }); // folded over the top edge
      place(lip, x, top + 0.0012, z, 0, ry, 0); lip.translateZ(-0.045); g.add(lip);
    }
    const ring = new THREE.CatmullRomCurve3([[-LX / 2, LZ / 2], [LX / 2, LZ / 2], [LX / 2, -LZ / 2], [-LX / 2, -LZ / 2]].map(([x, z]) => new THREE.Vector3(x * 1.012, y0 - 0.03, z * 1.012)), true, 'catmullrom', 0.05);
    g.add(mesh(new THREE.TubeGeometry(ring, 80, 0.007, 6, true), filmBandMat(), { cast: false }));
    if (tail) { // a loose tail of film hanging at one corner
      const tg = new THREE.BoxGeometry(0.14, 0.32, 0.0005, 4, 8, 1), tp = tg.attributes.position;
      for (let i = 0; i < tp.count; i++) { const yy = tp.getY(i), xx = tp.getX(i); tp.setZ(i, tp.getZ(i) + 0.02 * Math.sin(yy * 14 + xx * 20) + 0.03 * (0.16 - yy)); tp.setX(i, xx * (0.6 + (yy + 0.16) * 1.5)); }
      tg.computeVertexNormals(); const t = mesh(tg, f, { cast: false });
      place(t, LX / 2 + 0.01, top - 0.45, LZ / 2 - 0.1, 0, H * 0.9, 0.05); g.add(t);
    }
  }
  g.userData.size = { LX, LZ, top }; return g;
}

// ---------------------------------------------------------------- hand pallet jack
/** Manual pallet jack, forks lowered, tiller upright. Painted steel with scuffed forks. Forks toward +x. */
export function handPalletJack({ seed = 1, color = 0x8f3427, tiller = 0.12 } = {}) {
  const g = new THREE.Group(), paint = named(colorMaterial(color, { roughness: 0.5, metalness: 0.2, wear: 0.8, seed: seed + 5 }), 'jackPaint');
  const steel = colorMaterial(0x7d8186, { roughness: 0.4, metalness: 0.85 }), black = materials().rubber, poly = colorMaterial(0x3a3c3e, { roughness: 0.6 });
  const fl = 1.15, fw = 0.16, fh = 0.075, spread = 0.54;
  for (const s of [-1, 1]) {
    const z = s * (spread / 2 - fw / 2), f = new THREE.Group(); place(f, 0, 0, z);
    f.add(place(mesh(rbox(fl, 0.006, fw, 0.002), paint), fl / 2, fh - 0.003, 0)); // channel top and sides (open below)
    for (const e of [-1, 1]) f.add(place(mesh(rbox(fl, fh - 0.02, 0.005, 0.0015), paint), fl / 2, (fh - 0.02) / 2 + 0.02, e * (fw / 2 - 0.0025)));
    f.add(place(mesh(rbox(0.06, fh - 0.01, fw, 0.006), paint), fl - 0.02, (fh - 0.01) / 2 + 0.01, 0, 0, 0, 0.25)); // tapered tip
    for (const dx of [fl - 0.12, fl - 0.22]) { const w = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 20).rotateX(H), poly); place(w, dx, 0.036, 0); f.add(w); }
    g.add(f);
  }
  g.add(place(mesh(rbox(0.12, 0.09, spread, 0.01), paint), -0.04, 0.09, 0)); // heel bar joining the forks
  const body = new THREE.Group(); place(body, -0.13, 0, 0); g.add(body);
  body.add(place(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.22, 24), paint), 0, 0.25, 0)); // pump
  body.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.08, 16), steel), 0, 0.39, 0));
  body.add(place(mesh(rbox(0.16, 0.05, 0.2, 0.01), paint), 0, 0.12, 0));
  for (const s of [-1, 1]) { const w = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 28).rotateX(H), poly); place(w, -0.02, 0.09, s * 0.07); body.add(w); const hub = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.054, 16).rotateX(H), steel); place(hub, -0.02, 0.09, s * 0.07); body.add(hub); }
  const t = new THREE.Group(); place(t, 0, 0.42, 0, 0, 0, tiller); body.add(t); // tiller, leaned back a little
  for (const s of [-1, 1]) t.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 12), paint), 0, 0.475, s * 0.025));
  const loop = new THREE.CatmullRomCurve3([[0, 0.92, -0.09], [0, 1.08, -0.1], [0, 1.12, 0], [0, 1.08, 0.1], [0, 0.92, 0.09], [0, 0.9, 0.03], [0, 0.9, -0.03]].map((p) => new THREE.Vector3(...p)), true);
  t.add(mesh(new THREE.TubeGeometry(loop, 40, 0.014, 10, true), black));
  t.add(place(mesh(rbox(0.02, 0.05, 0.03, 0.005), black), 0.01, 1.05, 0.0, 0, 0, -0.4)); // control lever
  return g;
}

// ---------------------------------------------------------------- conveyor end stop, photo-eye
/** End stop for a roller conveyor running toward +x: an upright steel angle across the end with a rubber face. Origin at the stop face, roller-top height. */
export function conveyorEndStop({ width = 0.46 } = {}) {
  const g = new THREE.Group(), steel = materials().steelPaint, rubber = materials().rubber;
  g.add(place(mesh(rbox(0.008, 0.11, width + 0.03, 0.002), steel), 0.016, 0.03, 0));
  g.add(place(mesh(rbox(0.05, 0.008, width + 0.03, 0.002), steel), 0.035, -0.03, 0));
  g.add(place(mesh(rbox(0.012, 0.06, width - 0.12, 0.004), rubber), 0.006, 0.04, 0));
  for (const s of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 10).rotateZ(H), colorMaterial(0x6e7276, { metalness: 0.8, roughness: 0.35 })), 0.024, 0.06, s * (width / 2 - 0.04)));
  return g;
}
/** Through-beam photo-eye on a small bracket (dark body, lens toward -z). */
export function photoEye() {
  const g = new THREE.Group();
  g.add(place(mesh(rbox(0.004, 0.08, 0.04, 0.001), materials().steelPaint), 0, 0.04, 0.01));
  g.add(place(mesh(rbox(0.018, 0.035, 0.03, 0.003), colorMaterial(0x2d3033, { roughness: 0.45 })), 0, 0.08, -0.01));
  g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 14).rotateX(H), colorMaterial(0x6a2620, { roughness: 0.1 })), 0, 0.085, -0.026));
  g.add(place(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.004, 8), new THREE.MeshStandardMaterial({ color: 0x2a7a3a, emissive: 0x2a7a3a, emissiveIntensity: 0.6 })), 0.005, 0.1, -0.01));
  return g;
}

// ---------------------------------------------------------------- scrap bin, clipboard
/** Bulk corrugated bin (gaylord) on a pallet: double-wall sides, top flaps folded out at uneven angles, scrap board inside. */
export function gaylordBin({ seed = 1, w = 1.1, d = 0.95, h = 0.85, fill = 0.75 } = {}) {
  const g = new THREE.Group(), r = rng(seed), pal = pallet4840({ seed: seed + 7 }); g.add(pal);
  const y0 = pal.userData.top, t = 0.009, board = caseBoard(2, 0.5, seed % 3), inside = materials().boardInside;
  for (const [len, x, z, ry] of [[w, 0, d / 2, 0], [w, 0, -d / 2, 0], [d, w / 2, 0, H], [d, -w / 2, 0, H]]) {
    g.add(place(mesh(rbox(len, h, t, 0.003, 1), board), x, y0 + h / 2, z, 0, ry, 0));
    const flapD = (ry ? w : d) / 2 * 0.9, p = new THREE.Group(); place(p, x, y0 + h, z, 0, ry, 0); g.add(p);
    const out = (Math.abs(z) > 0 ? Math.sign(z) : Math.sign(x)) * (ry ? -1 : 1), ang = r.range(0.5, 1.6);
    const f = mesh(rbox(len - 0.01, flapD, t, 0.003, 1), board); f.position.y = flapD / 2; const piv = new THREE.Group(); piv.rotation.x = out * ang; piv.add(f); p.add(piv);
  }
  g.add(place(mesh(rbox(w - 0.03, 0.01, d - 0.03, 0.003, 1), inside), 0, y0 + h * fill, 0)); // top of the heap
  for (let i = 0; i < 14; i++) { // scrap pieces on the heap, some leaning on the walls
    const sc = mesh(new THREE.BoxGeometry(r.range(0.15, 0.5), 0.005, r.range(0.1, 0.35)), r() < 0.6 ? caseBoard(r() < 0.5 ? 0 : 1, 0, i % 3) : inside);
    place(sc, r.range(-w / 2 + 0.2, w / 2 - 0.2), y0 + h * fill + 0.01 + r() * 0.12, r.range(-d / 2 + 0.15, d / 2 - 0.15), r.range(-0.7, 0.7), r() * 6.3, r.range(-0.6, 0.6)); g.add(sc);
  }
  return g;
}

/** Clipboard with a stacking sheet (layer sketch as grey blocks and bars, no text), hanging from a hook. Origin at the hook, board faces +z. */
export function clipboard({ seed = 1 } = {}) {
  const g = new THREE.Group();
  const sheet = cached('sheet' + seed, () => named(new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(200, 260, (c) => {
    const r = rng(seed); c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, 200, 260); c.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 4; i++) c.fillRect(16, 14 + i * 12, 60 + r() * 100, 5);
    c.strokeStyle = 'rgba(30,30,30,0.7)'; c.lineWidth = 2; c.strokeRect(30, 80, 140, 110);
    for (let i = 0; i < 4; i++) c.strokeRect(30, 80 + i * 27.5, 45, 27.5); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) c.strokeRect(75 + i * 47.5, 80 + j * 36.7, 47.5, 36.7);
    c.fillStyle = 'rgba(40,60,140,0.5)'; for (let i = 0; i < 6; i++) c.fillRect(40 + r() * 120, 200 + i * 8, 4 + r() * 12, 3); // pen ticks
  }) }), 'clipboardSheet'));
  g.add(place(mesh(rbox(0.23, 0.32, 0.004, 0.006), colorMaterial(0x7a5a3a, { roughness: 0.6 })), 0, -0.19, 0));
  g.add(place(mesh(new THREE.BoxGeometry(0.21, 0.28, 0.0006), sheet, { cast: false }), 0, -0.205, 0.0026));
  g.add(place(mesh(rbox(0.1, 0.035, 0.012, 0.004), colorMaterial(0xb8bcc0, { roughness: 0.3, metalness: 0.9 })), 0, -0.05, 0.006));
  g.add(place(mesh(new THREE.TorusGeometry(0.012, 0.002, 6, 16), colorMaterial(0x6a6e72, { metalness: 0.8, roughness: 0.4 })), 0, -0.01, 0.0));
  return g;
}

// ---------------------------------------------------------------- palletizing gripper
/**
 * Case vacuum gripper for a cobot palletizer, built in the tool-flange frame (+z out of the flange): flange
 * adapter, a 150 mm extension tube so the wrist clears the stack, a vacuum generator block with a muffler, a
 * 380 x 280 mm plate (about a case top) on two stiffening ribs, and 3 x 4 bellows cups. Returns
 * { group, tcpZ (cup lips, relaxed), squash (lip travel at full vacuum, m), setVacuum(v 0..1), hosePort (Vector3 in the frame) }.
 */
export function palletGripper({ plate = [0.38, 0.28], cols = 4, rows = 3, ext = 0.15 } = {}) {
  const g = new THREE.Group(), alu = named(colorMaterial(0xb9bdc0, { roughness: 0.35, metalness: 0.85 }), 'gripperAlu');
  const anod = named(colorMaterial(0x2c2f33, { roughness: 0.45, metalness: 0.5 }), 'gripperAnodised');
  const cupMat = named(colorMaterial(0x2b4f86, { roughness: 0.6 }), 'suctionCup'), black = colorMaterial(0x161718, { roughness: 0.6 });
  const zc = (geo) => geo.rotateX(H); // cylinders along +z
  let z = 0;
  g.add(place(mesh(zc(new THREE.CylinderGeometry(0.0315, 0.0315, 0.014, 32)), alu), 0, 0, z + 0.007)); z += 0.014;
  g.add(place(mesh(zc(new THREE.CylinderGeometry(0.025, 0.025, ext, 28)), anod), 0, 0, z + ext / 2)); // extension tube
  for (const zz of [z + 0.01, z + ext - 0.01]) g.add(place(mesh(zc(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 28)), alu), 0, 0, zz)); z += ext;
  g.add(place(mesh(rbox(0.12, 0.07, 0.05, 0.006), anod), 0, 0, z + 0.025)); // vacuum generator block
  g.add(place(mesh(zc(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 16)), black), 0.075, 0.02, z + 0.025, 0, H, 0)); // muffler
  const hosePort = new THREE.Vector3(-0.07, 0.0, z + 0.03);
  g.add(place(mesh(zc(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 16)), alu), -0.07, 0, z + 0.03, 0, H, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 10), new THREE.MeshStandardMaterial({ color: 0x3a8a55, emissive: 0x3a8a55, emissiveIntensity: 0.8 })), 0.03, 0.036, z + 0.02)); // status LED
  z += 0.05;
  for (const s of [-1, 1]) g.add(place(mesh(rbox(plate[0] - 0.04, 0.012, 0.03, 0.003), alu), 0, s * 0.06, z + 0.015)); z += 0.03; // ribs
  g.add(place(mesh(rbox(plate[0], plate[1], 0.012, 0.004), alu), 0, 0, z + 0.006)); z += 0.012;
  // bellows: 2.5 folds, lathe profile, 40 mm tall, with a fitting into the plate
  const cupR = 0.021, bh = 0.04, pts = [new THREE.Vector2(0.006, 0), new THREE.Vector2(0.01, 0)];
  for (let i = 0; i <= 12; i++) { const s = i / 12; pts.push(new THREE.Vector2(cupR * (0.62 + 0.3 * Math.abs(Math.sin(s * Math.PI * 2.5))), 0.004 + s * (bh - 0.008))); }
  pts.push(new THREE.Vector2(cupR * 1.05, bh - 0.002), new THREE.Vector2(cupR * 1.1, bh - 0.0005), new THREE.Vector2(cupR * 0.92, bh));
  const bellowGeo = new THREE.LatheGeometry(pts, 24).rotateX(H), bellows = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = (i - (cols - 1) / 2) * (plate[0] - 0.07) / (cols - 1), y = (j - (rows - 1) / 2) * (plate[1] - 0.07) / (rows - 1);
    g.add(place(mesh(zc(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 12)), alu), x, y, z + 0.004));
    const b = mesh(bellowGeo, cupMat); place(b, x, y, z + 0.008); g.add(b); bellows.push(b);
  }
  // a short hose run across the plate to every second row (manifold tubes)
  for (const y of [-(plate[1] - 0.07) / 2, (plate[1] - 0.07) / 2]) g.add(place(mesh(new THREE.CylinderGeometry(0.005, 0.005, plate[0] - 0.08, 10).rotateZ(H), black), 0, y, z - 0.035));
  const tcpZ = z + 0.008 + bh, squash = 0.12 * bh;
  return { group: g, tcpZ, squash, hosePort, setVacuum(v) { for (const b of bellows) b.scale.z = 1 - 0.12 * v; } };
}

/** Roll of hand stretch film (500 mm), optionally on a hand dispenser (core shaft, two grips, brake knob). Origin at the roll's centre, axis along y. */
export function stretchWrapRoll({ dispenser = false, r = 0.058, seed = 1 } = {}) {
  const g = new THREE.Group(), film = filmBandMat(), core = colorMaterial(0xb39a74, { roughness: 0.85 }), rr = rng(seed);
  g.add(mesh(new THREE.CylinderGeometry(r, r, 0.5, 36), film));
  g.add(mesh(new THREE.CylinderGeometry(0.0385, 0.0385, 0.504, 24), core));
  const tail = mesh(new THREE.BoxGeometry(0.42, 0.0004, 0.16, 1, 1, 4), filmMat(), { cast: false }); // a flap of film off the roll
  const tp = tail.geometry.attributes.position; for (let i = 0; i < tp.count; i++) tp.setY(i, tp.getY(i) - 0.15 * (tp.getZ(i) + 0.08) ** 2 * 4); tail.geometry.computeVertexNormals();
  place(tail, 0, 0, r + 0.08, 0, 0, H); tail.rotation.set(0, rr.range(-0.3, 0.3), H); g.add(tail);
  if (dispenser) {
    const steel = colorMaterial(0x8e9399, { roughness: 0.35, metalness: 0.8 }), grip = colorMaterial(0x2a2c2e, { roughness: 0.7 });
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 12), steel));
    for (const s of [-1, 1]) { g.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 16), grip), 0, s * 0.37, 0)); g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 18), steel), 0, s * 0.255, 0)); }
    g.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12), colorMaterial(0xa82a20, { roughness: 0.5 })), 0, 0.3, 0.03, H, 0, 0));
  }
  return g;
}

/** Slip sheet (tier sheet): a 3 mm board sheet, edges curling up a little. Origin at the bottom centre. */
export function slipSheet({ w = 1.035, d = 1.235, foot = [1.016, 1.216], seed = 1 } = {}) {
  // lies flat on the layer below; only the few millimetres that overhang the layer droop
  const geo = new THREE.BoxGeometry(w, 0.003, d, 30, 1, 34), p = geo.attributes.position, r = rng(seed), k = r.range(0.4, 0.9);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), ox = Math.max(0, Math.abs(x) - foot[0] / 2), oz = Math.max(0, Math.abs(z) - foot[1] / 2); p.setY(i, p.getY(i) + 0.0015 - k * (ox + oz)); }
  geo.computeVertexNormals();
  const m = mesh(geo, caseBoard(1, 0.4, seed % 3)); m.name = 'slipSheet'; return m;
}
export { filmMat as stretchFilmMaterial };
