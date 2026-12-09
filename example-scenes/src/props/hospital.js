// Hospital back-of-house props: a chrome wire supply cart with casters and a push handle, wall
// protection (bumper rail, corner guard), a hand-sanitiser dispenser, a pin board with blank notices,
// a folded wet-floor sign, a linen hamper, a fire extinguisher, a swing door with kick plate and vision
// panel, and boxed / bagged supplies with colour-bar labels. Origins at the floor (or wall face) centre,
// metres, +Y up, front toward +z. Nothing carries text, a brand or a logo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial } from './wear.js';
import { stackBin, PLASTIC } from './containers.js';
import { boardTone } from './cartons.js';

const H = Math.PI / 2;
const clean = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const merge = (parts) => mergeGeometries(parts.map(clean));
const geoCache = new Map();
const cachedGeo = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

/** Rod (cylinder) geometry between two points. */
export function rodGeo(a, b, r, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

let HM = null;
/** Shared materials for this file. */
export function hospitalMaterials() {
  if (HM) return HM;
  HM = {
    chrome: new THREE.MeshStandardMaterial({ color: 0xd6d9dc, metalness: 1, roughness: 0.16, name: 'cartChrome' }),
    chromeDull: new THREE.MeshStandardMaterial({ color: 0xc2c6ca, metalness: 1, roughness: 0.32, name: 'cartChromeDull' }),
    zinc: new THREE.MeshStandardMaterial({ color: 0xaeb3b6, metalness: 0.9, roughness: 0.42, name: 'zinc' }),
    stainless: new THREE.MeshStandardMaterial({ color: 0xc8cbcd, metalness: 1, roughness: 0.42, name: 'stainless' }),
    poly: colorMaterial(0x8e9296, { roughness: 0.5, wear: 0.4, seed: 21 }),           // polyurethane caster tyre
    hubGrey: colorMaterial(0x3a3d40, { roughness: 0.55 }),
    bumper: colorMaterial(0x2b2c2e, { roughness: 0.8 }),
    gripBlack: colorMaterial(0x1e1f21, { roughness: 0.7 }),
    whitePlastic: colorMaterial(0xe9e8e3, { roughness: 0.45, wear: 0.25, seed: 7 }),
    greyPlastic: colorMaterial(0x9a9ea1, { roughness: 0.5 }),
    yellow: colorMaterial(0xe0b21e, { roughness: 0.42, wear: 0.5, seed: 9 }),
    red: colorMaterial(0xb0201b, { roughness: 0.32, clearcoat: 0.5 }),
    black: colorMaterial(0x1b1c1d, { roughness: 0.55 }),
    cork: colorMaterial(0x6f7f88, { roughness: 0.95 }),     // fabric-covered pin board
    frameAlu: new THREE.MeshStandardMaterial({ color: 0xb9bcbe, metalness: 0.85, roughness: 0.4, name: 'frameAlu' }),
    paper: colorMaterial(0xf1efe8, { roughness: 0.85 }),
    linen: colorMaterial(0x7e9cb8, { roughness: 0.92, wear: 0.3, seed: 4 }),
    linenWhite: colorMaterial(0xe4e2dc, { roughness: 0.95 }),
    film: new THREE.MeshPhysicalMaterial({ color: 0xf4f6f7, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.45, clearcoat: 0.6, name: 'packFilm' }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fa9ad, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.55, ior: 1.5, name: 'visionGlass' }),
  };
  return HM;
}

// ------------------------------------------------------------------------------------------------ cart

/** One wire deck, top surface at y = 0, w across (x), d along (z). Merged geometry. */
function cartDeckGeo(w, d) {
  return cachedGeo(`cdeck:${w}:${d}`, () => {
    const p = [], t = 0.03; // truss depth
    // frame: top and bottom rails round the edge
    for (const s of [-1, 1]) {
      p.push(rodGeo([s * w / 2, -0.003, -d / 2], [s * w / 2, -0.003, d / 2], 0.003, 6));
      p.push(rodGeo([s * w / 2, -t, -d / 2], [s * w / 2, -t, d / 2], 0.0028, 6));
      p.push(rodGeo([-w / 2, -0.003, s * d / 2], [w / 2, -0.003, s * d / 2], 0.003, 6));
      p.push(rodGeo([-w / 2, -t, s * d / 2], [w / 2, -t, s * d / 2], 0.0028, 6));
      // zig-zag truss on the long sides and the ends
      const n = Math.round(d / 0.06);
      for (let i = 0; i < n; i++) { const z0 = -d / 2 + (i * d) / n, z1 = -d / 2 + ((i + 1) * d) / n; p.push(rodGeo([s * w / 2, i % 2 ? -t : -0.003, z0], [s * w / 2, i % 2 ? -0.003 : -t, z1], 0.0017, 5)); }
      const m = Math.round(w / 0.06);
      for (let i = 0; i < m; i++) { const x0 = -w / 2 + (i * w) / m, x1 = -w / 2 + ((i + 1) * w) / m; p.push(rodGeo([x0, i % 2 ? -t : -0.003, s * d / 2], [x1, i % 2 ? -0.003 : -t, s * d / 2], 0.0017, 5)); }
    }
    // support wires along the length, under the deck wires
    for (const x of [-w / 4, 0, w / 4]) p.push(rodGeo([x, -0.0045, -d / 2], [x, -0.0045, d / 2], 0.0024, 5));
    // deck wires across, 1 in pitch
    for (let z = -d / 2 + 0.0254; z < d / 2 - 0.01; z += 0.0254) p.push(rodGeo([-w / 2, -0.0012, z], [w / 2, -0.0012, z], 0.0017, 5));
    // corner collars (split sleeves) where the deck meets the posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const c = new THREE.CylinderGeometry(0.0175, 0.0165, 0.042, 14, 1, true); c.translate(sx * w / 2, -0.019, sz * d / 2); p.push(c);
    }
    return merge(p);
  });
}

/** Chrome post with 1 in grooves, from y0 to y1. */
function postGeo(y0, y1) {
  return cachedGeo(`cpost:${y0}:${y1}`, () => {
    const p = [new THREE.CylinderGeometry(0.0127, 0.0127, y1 - y0, 12).translate(0, (y0 + y1) / 2, 0)];
    for (let y = y0 + 0.02; y < y1 - 0.01; y += 0.0254) p.push(new THREE.CylinderGeometry(0.01295, 0.01295, 0.0022, 12, 1, true).translate(0, y, 0));
    p.push(new THREE.CylinderGeometry(0.0115, 0.0127, 0.006, 12).translate(0, y1 + 0.003, 0)); // end cap
    return merge(p);
  });
}

/** Swivel caster, 125 mm polyurethane wheel. Returns { group (swivel pivot at its origin), wheel }. */
function caster(hm, top, trail = 0.038) {
  const R = 0.0635, g = new THREE.Group();
  g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 20), hm.zinc), 0, -0.003, 0));           // top plate
  g.add(place(mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.012, 20), hm.zinc), 0, -0.012, 0));         // raceway
  const yokeH = top - 0.018 - R;
  for (const s of [-1, 1]) {
    const plate = mesh(rbox(0.004, yokeH + 0.02, 0.05, 0.0015, 1), hm.zinc);
    place(plate, s * 0.021, -0.018 - (yokeH + 0.02) / 2 + 0.006, -trail * 0.55, -0.35, 0, 0); g.add(plate);
  }
  g.add(place(mesh(rbox(0.046, 0.004, 0.05, 0.0015, 1), hm.zinc), 0, -0.02, -0.01));
  const wheel = new THREE.Group(); wheel.position.set(0, R - top, -trail); g.add(wheel);
  const tyre = mesh(new THREE.CylinderGeometry(R, R, 0.03, 32), hm.poly); tyre.rotation.z = H; wheel.add(tyre);
  for (const s of [-1, 1]) {
    const hub = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.002, 24), hm.hubGrey, { cast: false }); hub.rotation.z = H; hub.position.x = s * 0.0155; wheel.add(hub);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, rib = mesh(new THREE.BoxGeometry(0.0015, 0.008, 0.028), hm.hubGrey, { cast: false }); rib.position.set(s * 0.0165, Math.cos(a) * 0.012, Math.sin(a) * 0.012); rib.rotation.x = a; wheel.add(rib); }
  }
  const axle = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 10), hm.zinc); axle.rotation.z = H; wheel.add(axle);
  return { group: g, wheel, R };
}

/** A label as a thin coloured card with a colour bar and fake text bars (nothing readable). */
function colourLabel(w, h, barHex, seed) {
  const g = new THREE.Group(), r = rng(seed);
  g.add(mesh(new THREE.BoxGeometry(w, h, 0.0004), colorMaterial(0xf2f1ec, { roughness: 0.7 }), { cast: false }));
  const bar = mesh(new THREE.BoxGeometry(w, h * 0.32, 0.0004), colorMaterial(barHex, { roughness: 0.6 }), { cast: false }); bar.position.set(0, h * 0.34, 0.0003); g.add(bar);
  const ink = colorMaterial(0x6b6e72, { roughness: 0.7 });
  for (let i = 0; i < 2; i++) { const lw = w * r.range(0.35, 0.8), l = mesh(new THREE.BoxGeometry(lw, h * 0.09, 0.0004), ink, { cast: false }); l.position.set(-w / 2 + 0.006 + lw / 2, -h * 0.05 - i * h * 0.22, 0.0003); g.add(l); }
  return g;
}

const BIN_COLOURS = [PLASTIC.blue, 0x2f6f8f, PLASTIC.white, 0x3f7a4e, 0xd4a72c, PLASTIC.red, 0x7a8790];
const LABEL_BARS = [0x2f5f9a, 0x3f7a4e, 0xc9562e, 0xd4a72c, 0x7b4f9a, 0x3a8a8a, 0xa8352c];

/** Small boxed supplies (glove boxes, dressing packs): plain board or white board, colour-bar end panel. */
export function supplyBox({ w = 0.24, h = 0.09, d = 0.125, seed = 1, white = true } = {}) {
  const g = new THREE.Group(), r = rng(seed), hm = hospitalMaterials();
  const board = white ? colorMaterial(0xeceae4, { roughness: 0.72, wear: 0.2, seed: seed % 5 }) : boardTone(seed % 3);
  g.add(place(mesh(rbox(w, h, d, 0.002, 1), board), 0, h / 2, 0));
  const band = mesh(new THREE.BoxGeometry(w * 0.999, h * 0.38, 0.0006), colorMaterial(r.pick(LABEL_BARS), { roughness: 0.55 }), { cast: false });
  band.position.set(0, h * 0.62, d / 2 + 0.0006); g.add(band);
  if (r() < 0.7) { const slot = mesh(new THREE.BoxGeometry(w * 0.45, 0.0006, d * 0.35), hm.film, { cast: false }); slot.position.set(0, h + 0.0006, 0); g.add(slot); } // dispensing slot film
  const lab = colourLabel(Math.min(0.07, w * 0.4), 0.028, r.pick(LABEL_BARS), seed + 3); lab.position.set(w * 0.22, h * 0.28, d / 2 + 0.0009); g.add(lab);
  return g;
}

/** Sterile pack in film: flat soft pillow (white paper inside clear film). */
export function sterilePack({ w = 0.2, d = 0.3, h = 0.035, seed = 1 } = {}) {
  const g = new THREE.Group(), r = rng(seed), hm = hospitalMaterials();
  const core = mesh(rbox(w - 0.01, h, d - 0.012, h * 0.45, 3), hm.paper); core.position.y = h / 2; g.add(core);
  const seal = mesh(rbox(w, 0.002, d, 0.001, 1), hm.film, { cast: false }); seal.position.y = h * 0.5; g.add(seal);
  const stripe = mesh(new THREE.BoxGeometry(w * 0.5, 0.0006, 0.02), colorMaterial(r.pick([0x3a7fb8, 0x3f9a6a, 0xd18a2a]), { roughness: 0.6 }), { cast: false }); stripe.position.set(0, h + 0.0006, d * 0.3); g.add(stripe);
  return g;
}

/** Roll of bagged items / bundle: a soft rounded block. */
function softBundle(w, h, d, hex) { return place(mesh(rbox(w, h, d, Math.min(w, h, d) * 0.35, 3), colorMaterial(hex, { roughness: 0.85 })), 0, h / 2, 0); }

/**
 * Chrome wire supply cart, about 0.61 x 1.22 m (24 x 48 in), three shelves, a push handle at the -z end
 * and four 125 mm swivel casters. Long axis along z. Origin at the floor under the cart centre.
 * load: 'full' | 'half' | 'light' | 'none' fills the shelves with labelled bins, boxes and packs (seeded).
 * Returns { group, handle: { y, z, halfSpan, grips: [xL, xR] }, casters: [{ swivel, wheel, x, z, R }],
 *           setCasters(angles[4], spin) }  (angles about +y, 0 = wheel trailing toward -z).
 */
export function supplyCart({ w = 0.61, d = 1.22, seed = 1, load = 'full', shelves = [0.25, 0.585, 0.92] } = {}) {
  const hm = hospitalMaterials(), g = new THREE.Group(), r = rng(seed);
  const casterTop = 0.165, postTop = 0.985;
  // posts and decks, merged into one chrome mesh
  const parts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(postGeo(casterTop, postTop).clone().translate(sx * w / 2, 0, sz * d / 2));
  for (const y of shelves) parts.push(cartDeckGeo(w, d).clone().translate(0, y, 0));
  // push handle at -z: two arms from the posts out and up, a bar across
  const hy = 1.03, hz = -d / 2 - 0.095, hx = w / 2 - 0.035;
  for (const s of [-1, 1]) {
    parts.push(rodGeo([s * w / 2, 0.80, -d / 2 - 0.016], [s * hx, hy, hz], 0.0125, 12));
    parts.push(new THREE.SphereGeometry(0.0125, 12, 8).translate(s * hx, hy, hz));
    for (const y of [0.80, 0.93]) parts.push(rodGeo([s * w / 2, y, -d / 2], [s * w / 2, y, -d / 2 - 0.016 - (y - 0.8) * 0.53], 0.008, 8)); // clamp lugs
  }
  parts.push(rodGeo([-hx, hy, hz], [hx, hy, hz], 0.0125, 14));
  const frame = mesh(merge(parts), hm.chrome); g.add(frame);
  // clamps on the posts (two per side), dull castings
  const clampParts = [];
  for (const sx of [-1, 1]) for (const y of [0.80, 0.93]) clampParts.push(new THREE.CylinderGeometry(0.019, 0.019, 0.03, 14).translate(sx * w / 2, y, -d / 2));
  g.add(mesh(merge(clampParts), hm.chromeDull));
  // rubber grips where hands go
  for (const s of [-1, 1]) { const grip = mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.13, 16), hm.gripBlack); grip.rotation.z = H; grip.position.set(s * 0.17, hy, hz); g.add(grip); }
  // donut bumpers at the post bottoms
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = mesh(new THREE.TorusGeometry(0.031, 0.013, 10, 24), hm.bumper); b.rotation.x = H; b.position.set(sx * w / 2, casterTop + 0.03, sz * d / 2); g.add(b); }
  // casters
  const casters = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const c = caster(hm, casterTop); c.group.position.set(sx * w / 2, casterTop, sz * d / 2); c.group.userData.dynamic = true; g.add(c.group);
    casters.push({ swivel: c.group, wheel: c.wheel, x: sx * w / 2, z: sz * d / 2, R: c.R });
  }
  // load
  if (load !== 'none') fillCart(g, { w, d, shelves, seed, load, handleEnd: -d / 2 });
  const p0 = g.position.clone(); g.position.set(0, 0, 0); g.updateMatrixWorld(true); bakeStatic(g); g.position.copy(p0); // one mesh per material
  function setCasters(angles, spin = 0) { casters.forEach((c, i) => { c.swivel.rotation.y = angles[i]; c.wheel.rotation.x = spin; }); }
  return { group: g, handle: { y: hy, z: hz, halfSpan: hx, grips: [0.17, -0.17], r: 0.0155 }, casters, setCasters, w, d, shelves };
}

/** Fill a cart's shelves: bins with labels at the front edge, boxes, packs; low things near the handle on top. */
function fillCart(g, { w, d, shelves, seed, load, handleEnd }) {
  const r = rng(seed * 31 + 7), fullness = { full: 0.95, half: 0.6, light: 0.35 }[load] ?? 0.8;
  shelves.forEach((y, li) => {
    const clear = li === 2 ? 0.17 : li === 0 ? 0.03 : 0.12; // top shelf: keep the handle end low and clear
    const headroom = li === 2 ? 0.2 : shelves[li + 1] - y - 0.06;
    let z = d / 2 - 0.02;
    while (z > handleEnd + clear) {
      const k = r();
      if (r() > fullness) { z -= r.range(0.08, 0.22); continue; }
      if (k < 0.45 && headroom > 0.13) { // a row of shelf bins across the deck, fronts facing the side (+x or -x)
        const bd = 0.15, bw = r.pick([0.105, 0.15]), bh = bw > 0.11 ? 0.124 : 0.1;
        if (z - bw < handleEnd + clear) break;
        const col = r.pick(BIN_COLOURS), n = Math.floor((w - 0.02) / (bd + 0.008));
        for (let i = 0; i < n; i++) {
          const side = i < n / 2 ? -1 : 1;
          const b = stackBin({ w: bw, d: bd, h: bh, color: col, seed: Math.floor(r() * 3) });
          b.rotation.y = side * H; b.position.set(-w / 2 + 0.015 + bd / 2 + i * (bd + 0.008), y + 0.001, z - bw / 2 + r.range(-0.004, 0.004));
          const lab = colourLabel(bw * 0.5, 0.02, r.pick(LABEL_BARS), Math.floor(r() * 99)); lab.position.set(0, bh * 0.34, bd / 2 + 0.0026); b.add(lab);
          // contents: soft packs poking up
          if (r() < 0.85) { const c = softBundle(bw - 0.02, bh * r.range(0.5, 1.05), bd * 0.55, r.pick([0xe9e7e0, 0xdfe7ee, 0xf0e8d8, 0xcfd9d0])); c.position.z = -bd * 0.12; b.add(c); }
          g.add(b);
        }
        z -= bw + 0.012;
      } else if (k < 0.75) { // boxes, sometimes stacked two high
        const bw = r.range(0.2, 0.26), bh = r.range(0.07, 0.1), bdp = r.range(0.11, 0.14);
        if (z - bdp < handleEnd + clear) break;
        const n = Math.floor((w - 0.02) / (bw + 0.01)), stack = headroom > 0.25 && r() < 0.6 ? 2 : 1;
        for (let i = 0; i < n; i++) for (let s = 0; s < stack; s++) {
          if (li === 2 && s > 0) continue;
          const b = supplyBox({ w: bw, h: bh, d: bdp, seed: Math.floor(r() * 999), white: r() < 0.75 });
          b.position.set(-w / 2 + 0.012 + bw / 2 + i * (bw + 0.01) + r.range(-0.006, 0.006), y + 0.001 + s * bh, z - bdp / 2);
          b.rotation.y = (i % 2 ? Math.PI : 0) + r.range(-0.03, 0.03); g.add(b);
        }
        z -= bdp + 0.012;
      } else { // flat sterile packs in a pile
        const pw = r.range(0.2, 0.28), pd = r.range(0.25, 0.32), n = 1 + Math.floor(r() * (li === 2 ? 2 : 4));
        if (z - pd < handleEnd + clear) break;
        for (let i = 0; i < n; i++) { const p = sterilePack({ w: pw, d: pd, seed: Math.floor(r() * 999) }); p.position.set(r.range(-0.12, 0.12), y + 0.001 + i * 0.034, z - pd / 2 + r.range(-0.01, 0.01)); p.rotation.y = H + r.range(-0.08, 0.08); g.add(p); }
        z -= pd + 0.015;
      }
    }
  });
  // a clipboard card hooked on the handle-end posts: blank sheet in a clear sleeve
  const card = new THREE.Group(); card.position.set(0.12, 0.72, handleEnd - 0.016);
  card.add(mesh(new THREE.BoxGeometry(0.16, 0.22, 0.002), colorMaterial(0xe7e5df, { roughness: 0.6 })));
  const bar = mesh(new THREE.BoxGeometry(0.16, 0.03, 0.0006), colorMaterial(LABEL_BARS[seed % LABEL_BARS.length], { roughness: 0.6 }), { cast: false }); bar.position.set(0, 0.085, -0.0014); card.add(bar);
  card.rotation.y = Math.PI; g.add(card);
}

// ------------------------------------------------------------------------------------------------ walls

/** Vinyl-faced bumper rail along x (length len), face toward +z, mounted on a wall at z = 0. Centre at origin. */
export function bumperRail({ len = 2, h = 0.14, depth = 0.032, color = 0xbfb8aa, seed = 1 } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials();
  const sh = new THREE.Shape(); // profile in (z, y): flat back, rounded face
  sh.moveTo(0, -h / 2); sh.lineTo(depth * 0.55, -h / 2); sh.quadraticCurveTo(depth, -h / 2, depth, -h / 4); sh.lineTo(depth, h / 4); sh.quadraticCurveTo(depth, h / 2, depth * 0.55, h / 2); sh.lineTo(0, h / 2); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len - 0.04, bevelEnabled: false, curveSegments: 6 });
  geo.rotateY(-H); geo.translate((len - 0.04) / 2, 0, 0);
  g.add(mesh(geo, colorMaterial(color, { roughness: 0.55, wear: 0.7, seed })));
  for (const s of [-1, 1]) { const cap = mesh(rbox(0.022, h * 0.98, depth * 0.95, 0.008, 2), hm.greyPlastic); cap.position.set(s * (len / 2 - 0.011), 0, depth * 0.47); g.add(cap); }
  const ret = mesh(new THREE.BoxGeometry(len - 0.05, 0.012, 0.006), hm.frameAlu); ret.position.set(0, 0, 0.003); g.add(ret);
  return g;
}

/** L-section corner guard, height h, legs 50 mm, along +y from the floor; outside corner at origin, legs along +x and +z. */
export function cornerGuard({ h = 1.2, leg = 0.05, t = 0.0015, mat } = {}) {
  const m = mat || hospitalMaterials().stainless, g = new THREE.Group();
  g.add(place(mesh(new THREE.BoxGeometry(leg, h, t), m), leg / 2 - t / 2, h / 2, -t / 2 + t));
  g.add(place(mesh(new THREE.BoxGeometry(t, h, leg), m), -t / 2 + t, h / 2, leg / 2 - t / 2));
  for (const y of [0.15, h / 2, h - 0.12]) g.add(place(mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.0012, 10), m, { cast: false }), leg * 0.6, y, t + 0.0006, H, 0, 0));
  return g;
}

/** Wall-mounted hand-sanitiser dispenser with drip tray. Back at z = 0 (wall), front +z, mounted height by caller. */
export function handSanitiser({ seed = 1 } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials();
  g.add(place(mesh(rbox(0.12, 0.27, 0.1, 0.018, 3), hm.whitePlastic), 0, 0, 0.05));
  g.add(place(mesh(rbox(0.1, 0.1, 0.02, 0.008, 2), hm.greyPlastic), 0, -0.06, 0.098, -0.12, 0, 0));        // push lever
  g.add(place(mesh(rbox(0.04, 0.05, 0.003, 0.0015, 1), colorMaterial(0xc4d6dd, { roughness: 0.2 })), 0, 0.07, 0.1005)); // sight window
  g.add(place(mesh(rbox(0.11, 0.012, 0.09, 0.004, 1), hm.greyPlastic), 0, -0.25, 0.045));                  // drip tray
  g.add(place(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.11, 8), hm.zinc), 0, -0.19, 0.012));          // tray stem
  const stain = mesh(new THREE.CircleGeometry(0.02, 16), colorMaterial(0xcfd3cc, { roughness: 0.2 }), { cast: false }); stain.rotation.x = -H; stain.position.set(0.01, -0.243, 0.05); g.add(stain);
  return g;
}

/** Pin board (fabric) with an aluminium frame and notices as plain colour blocks. Back at z = 0. */
export function pinBoard({ w = 0.9, h = 0.6, seed = 1 } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials(), r = rng(seed);
  g.add(place(mesh(new THREE.BoxGeometry(w, h, 0.012), hm.cork), 0, 0, 0.006));
  for (const s of [-1, 1]) { g.add(place(mesh(rbox(w + 0.03, 0.018, 0.02, 0.004, 1), hm.frameAlu), 0, s * (h / 2 + 0.006), 0.01)); g.add(place(mesh(rbox(0.018, h + 0.03, 0.02, 0.004, 1), hm.frameAlu), s * (w / 2 + 0.006), 0, 0.01)); }
  const cols = [0xf3f1ea, 0xf0e7b8, 0xd9e6f0, 0xf3f1ea, 0xe8d6d2, 0xf3f1ea, 0xdfe9d6];
  let x = -w / 2 + 0.04;
  while (x < w / 2 - 0.15) {
    const pw = r.pick([0.21, 0.148, 0.148, 0.105]), ph = pw > 0.2 ? 0.297 : pw * 1.414, y = r.range(-h / 2 + ph / 2 + 0.03, h / 2 - ph / 2 - 0.03);
    if (x + pw > w / 2 - 0.03) break;
    const sheet = new THREE.Group(); sheet.position.set(x + pw / 2, y, 0.0125 + 0.0006); sheet.rotation.z = r.range(-0.04, 0.04);
    const base = r.pick(cols);
    sheet.add(mesh(new THREE.BoxGeometry(pw, ph, 0.0003), colorMaterial(base, { roughness: 0.8 }), { cast: false }));
    // blurred blocks: a heading band, a grey block, maybe a coloured box
    const ink = colorMaterial(r.pick([0x8c9094, 0x9aa3ab, 0xa8a49a]), { roughness: 0.8 });
    const hb = mesh(new THREE.BoxGeometry(pw * 0.8, ph * 0.08, 0.0003), colorMaterial(r.pick([0x5c7fa3, 0x6b9a76, 0xb5634e, 0x707479]), { roughness: 0.8 }), { cast: false }); hb.position.set(0, ph * 0.36, 0.0004); sheet.add(hb);
    const tb = mesh(new THREE.BoxGeometry(pw * 0.78, ph * 0.38, 0.0003), ink, { cast: false }); tb.position.set(0, -ph * 0.02, 0.0004); tb.scale.set(1, 1, 1); sheet.add(tb);
    if (r() < 0.5) { const cb = mesh(new THREE.BoxGeometry(pw * 0.35, ph * 0.16, 0.0003), colorMaterial(r.pick([0xd8b04a, 0x7fa4c4, 0xc77b6a]), { roughness: 0.8 }), { cast: false }); cb.position.set(pw * 0.18, -ph * 0.33, 0.0004); sheet.add(cb); }
    const pin = mesh(new THREE.SphereGeometry(0.005, 8, 6), colorMaterial(r.pick([0xc23b2e, 0x2f6fae, 0xe0c13a]), { roughness: 0.35 })); pin.position.set(0, ph / 2 - 0.012, 0.004); sheet.add(pin);
    g.add(sheet);
    x += pw + r.range(0.01, 0.05);
  }
  return g;
}

/** Wet-floor A-frame sign, folded flat (two yellow panels), to lean against a wall. Origin at its feet, panels in the x-y plane. */
export function wetFloorSignFolded({ seed = 1 } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials(), w = 0.3, h = 0.62;
  for (const s of [0, 1]) {
    const p = new THREE.Group(); p.position.z = s * 0.009;
    p.add(place(mesh(rbox(w, h, 0.008, 0.01, 2), hm.yellow), 0, h / 2, 0));
    p.add(place(mesh(rbox(0.11, 0.025, 0.01, 0.006, 1), hm.yellow), 0, h + 0.005, 0)); // handle top
    g.add(p);
  }
  const hole = mesh(rbox(0.08, 0.018, 0.0204, 0.006, 1), colorMaterial(0x3a3326, { roughness: 0.8 })); hole.position.set(0, h - 0.01, 0.0045); g.add(hole);
  // pictogram plate: a dark triangle outline as three thin bars (no text)
  const ink = colorMaterial(0x1e1e1c, { roughness: 0.6 });
  for (const [x, y, a] of [[0, 0.36, 0], [-0.045, 0.43, 1.05], [0.045, 0.43, -1.05]]) g.add(place(mesh(new THREE.BoxGeometry(0.105, 0.012, 0.0006), ink, { cast: false }), x, y, 0.0137, 0, 0, a));
  return g;
}

/** Linen hamper: tubular frame on casters with a fabric bag hung in a ring. */
export function linenHamper({ seed = 1, fill = 0.6 } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials(), r = rng(seed), ringY = 0.86, R = 0.24;
  const tube = hm.chromeDull;
  const ring = mesh(new THREE.TorusGeometry(R, 0.009, 8, 40), tube); ring.rotation.x = H; ring.position.y = ringY; g.add(ring);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * R, z = Math.sin(a) * R;
    g.add(mesh(rodGeo([x, ringY, z], [x * 1.12, 0.12, z * 1.12], 0.009, 8), tube));
    const c = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 14), hm.zinc); c.position.set(x * 1.12, 0.1, z * 1.12); g.add(c);
    const wh = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.022, 18), hm.bumper); wh.rotation.z = H; wh.position.set(x * 1.12, 0.038, z * 1.12 - 0.015); g.add(wh);
  }
  g.add(mesh(rodGeo([-R * 1.06, 0.3, 0], [R * 1.06, 0.3, 0], 0.007, 8), tube));
  // bag: lathe with a sagging bottom and a lip folded over the ring
  const pts = [new THREE.Vector2(0, 0.22), new THREE.Vector2(R * 0.7, 0.24), new THREE.Vector2(R * 0.95, 0.32), new THREE.Vector2(R * 1.02, 0.55), new THREE.Vector2(R * 1.0, ringY - 0.01), new THREE.Vector2(R + 0.014, ringY + 0.01), new THREE.Vector2(R + 0.02, ringY - 0.08), new THREE.Vector2(R + 0.012, ringY - 0.1)];
  const bag = mesh(new THREE.LatheGeometry(pts, 36), hm.linen); g.add(bag);
  bag.material.side = THREE.DoubleSide;
  // contents: a heap of white linen near the top
  const heap = mesh(new THREE.SphereGeometry(R * 0.92, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hm.linenWhite); heap.scale.set(1, 0.35, 1); heap.position.y = 0.3 + fill * 0.42; g.add(heap);
  for (let i = 0; i < 3; i++) { const f = mesh(rbox(0.16, 0.03, 0.08, 0.012, 2), hm.linenWhite); f.position.set(r.range(-0.1, 0.1), 0.3 + fill * 0.42 + 0.06, r.range(-0.1, 0.1)); f.rotation.set(r.range(-0.3, 0.3), r() * 3, r.range(-0.3, 0.3)); g.add(f); }
  return g;
}

/** Fire extinguisher on a wall bracket. Back at z = 0, origin at the bracket. */
export function fireExtinguisher() {
  const g = new THREE.Group(), hm = hospitalMaterials();
  const pts = [new THREE.Vector2(0, -0.3), new THREE.Vector2(0.07, -0.3), new THREE.Vector2(0.078, -0.28), new THREE.Vector2(0.078, 0.12), new THREE.Vector2(0.06, 0.17), new THREE.Vector2(0.02, 0.19), new THREE.Vector2(0, 0.19)];
  const body = mesh(new THREE.LatheGeometry(pts, 28), hm.red); body.position.set(0, 0, 0.09); g.add(body);
  g.add(place(mesh(rbox(0.05, 0.06, 0.04, 0.008, 1), hm.black), 0, 0.22, 0.09));
  g.add(place(mesh(rbox(0.1, 0.012, 0.03, 0.003, 1), hm.black), 0.03, 0.26, 0.09, 0, 0, -0.15));
  g.add(place(mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 20, Math.PI * 1.4), hm.black), -0.04, 0.06, 0.12, 0, H, 0));
  g.add(place(mesh(rbox(0.06, 0.12, 0.02, 0.004, 1), hm.zinc), 0, 0.05, 0.01));
  const band = mesh(new THREE.CylinderGeometry(0.0795, 0.0795, 0.07, 28, 1, true), colorMaterial(0xe9e6dc, { roughness: 0.6 }), { cast: false }); band.position.set(0, -0.05, 0.09); g.add(band);
  return g;
}

/**
 * Swing door in a hollow-metal frame for a wall opening. Frame outer at the wall plane z = 0 (corridor
 * side +z). w x h is the clear opening. open: angle (rad) the leaf swings away from the corridor.
 * Leaf has a stainless kick plate, a narrow vision panel, a lever and a closer arm.
 * hinge: -1 (left jamb, looking from the corridor) or 1. Origin at the floor, opening centre.
 */
export function swingDoor({ w = 0.92, h = 2.1, open = 0, hinge = -1, leafHex = 0xc9c2b4, frameHex = 0x9aa3a6, seed = 1, wallT = 0.14, vision = true, plate = true } = {}) {
  const g = new THREE.Group(), hm = hospitalMaterials();
  const fm = colorMaterial(frameHex, { roughness: 0.45, metalness: 0.2, wear: 0.5, seed: seed + 2 });
  const fw = 0.05, fd = wallT + 0.03;
  for (const s of [-1, 1]) g.add(place(mesh(rbox(fw, h + fw, fd, 0.006, 1), fm), s * (w / 2 + fw / 2), (h + fw) / 2, -fd / 2 + 0.015));
  g.add(place(mesh(rbox(w + 2 * fw, fw, fd, 0.006, 1), fm), 0, h + fw / 2, -fd / 2 + 0.015));
  const pivot = new THREE.Group(); pivot.position.set(hinge * w / 2, 0, -0.03); pivot.rotation.y = -hinge * open; g.add(pivot);
  const leaf = new THREE.Group(); leaf.position.set(-hinge * w / 2, 0, 0); pivot.add(leaf);
  const lt = 0.045, leafMat = colorMaterial(leafHex, { roughness: 0.55, wear: 0.55, seed: seed + 5 });
  if (vision) {
    const vx = 0, vw = 0.12, vy0 = 1.0, vh = 0.6;
    // leaf built from pieces round the vision panel
    g.userData.vision = true;
    leaf.add(place(mesh(rbox(w - 0.006, vy0, lt, 0.004, 1), leafMat), 0, vy0 / 2, 0));
    leaf.add(place(mesh(rbox(w - 0.006, h - vy0 - vh - 0.004, lt, 0.004, 1), leafMat), 0, vy0 + vh + (h - vy0 - vh - 0.004) / 2, 0));
    const sideW = (w - 0.006 - vw) / 2;
    for (const s of [-1, 1]) leaf.add(place(mesh(rbox(sideW, vh, lt, 0.003, 1), leafMat), vx + s * (vw / 2 + sideW / 2), vy0 + vh / 2, 0));
    const glass = mesh(new THREE.BoxGeometry(vw, vh, 0.006), hm.glass); glass.position.set(vx, vy0 + vh / 2, 0); leaf.add(glass);
    for (const s of [-1, 1]) for (const zz of [-1, 1]) {
      leaf.add(place(mesh(rbox(vw + 0.03, 0.015, 0.008, 0.003, 1), hm.frameAlu), vx, vy0 + (s > 0 ? vh : 0), zz * (lt / 2 + 0.003)));
      leaf.add(place(mesh(rbox(0.015, vh + 0.03, 0.008, 0.003, 1), hm.frameAlu), vx + s * (vw / 2), vy0 + vh / 2, zz * (lt / 2 + 0.003)));
    }
  } else leaf.add(place(mesh(rbox(w - 0.006, h - 0.004, lt, 0.004, 1), leafMat), 0, h / 2, 0));
  // kick plates both faces
  for (const zz of [-1, 1]) leaf.add(place(mesh(new THREE.BoxGeometry(w - 0.05, 0.25, 0.0012), hm.stainless), 0, 0.135, zz * (lt / 2 + 0.0008)));
  // lever and rose on the corridor face, latch side
  const lx = -hinge * (w / 2 - 0.07);
  for (const zz of [-1, 1]) {
    leaf.add(place(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 18), hm.stainless), lx, 1.02, zz * (lt / 2 + 0.005), H, 0, 0));
    const lev = mesh(rbox(0.13, 0.019, 0.019, 0.008, 2), hm.stainless); lev.position.set(lx + hinge * 0.055, 1.02, zz * (lt / 2 + 0.045)); leaf.add(lev);
    leaf.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.04, 10), hm.stainless), lx, 1.02, zz * (lt / 2 + 0.025), H, 0, 0));
  }
  // closer body on the far face and arm
  const cb = mesh(rbox(0.28, 0.06, 0.05, 0.008, 1), hm.frameAlu); cb.position.set(hinge * (w / 2 - 0.22), h - 0.08, -lt / 2 - 0.025); leaf.add(cb);
  // room plate on the frame side: blank colour block (no text)
  if (plate) { const p = mesh(rbox(0.2, 0.08, 0.006, 0.003, 1), colorMaterial(0x4f6d7a, { roughness: 0.4 })); p.position.set(-hinge * (w / 2 + fw + 0.16), 1.55, 0.02); g.add(p); const pb = mesh(new THREE.BoxGeometry(0.15, 0.014, 0.0006), colorMaterial(0xd8dde0, { roughness: 0.5 }), { cast: false }); pb.position.set(-hinge * (w / 2 + fw + 0.16), 1.55, 0.0236); g.add(pb); }
  g.userData.leaf = pivot;
  return g;
}
