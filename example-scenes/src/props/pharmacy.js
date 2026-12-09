// Pharmacy props: steel gondola shelving with price strips and header panels, small medicine cartons
// (instanced, printed with colour blocks and shapes only, no words), paper prescription bags (open and
// folded), a pickup locker bank, a packing bench, a kick stool and a ceiling dome camera.
// Origins at the floor; fronts face +z. Metres. Seeded, no randomness at run time.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';

const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const memo = new Map();
const cached = (key, f) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const canvasTex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };

// ---------------------------------------------------------------- materials
export function pharmacyMaterials() {
  return cached('mats', () => {
    const std = (o) => new THREE.MeshStandardMaterial(o), phys = (o) => new THREE.MeshPhysicalMaterial(o);
    const M = {
      shelf: std({ color: 0xeceeec, roughness: 1, roughnessMap: wearMap(61, 0.35, 0.42), metalness: 0.05 }),     // white powder coat
      shelfShade: std({ color: 0xdfe2e0, roughness: 0.5, metalness: 0.05 }),
      upright: std({ color: 0xe6e8e6, roughness: 0.45, metalness: 0.05 }),
      slot: std({ color: 0x3b3d3f, roughness: 0.7 }),
      kick: std({ color: 0xd9dcda, roughness: 1, roughnessMap: wearMap(62, 0.8, 0.5), metalness: 0.05 }),
      stripBlue: phys({ color: 0x2d62a8, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
      stripGrey: phys({ color: 0xb9bec4, roughness: 0.4, clearcoat: 0.2 }),
      acrylic: phys({ color: 0xffffff, roughness: 0.06, metalness: 0, transmission: 1, thickness: 0.002, ior: 1.49, specularIntensity: 1 }),
      pusher: phys({ color: 0x2b2e31, roughness: 0.4, clearcoat: 0.3 }),
      steel: std({ color: 0xb8bcbf, roughness: 0.35, metalness: 0.85 }),
      steelDark: std({ color: 0x55595d, roughness: 0.45, metalness: 0.6 }),
      laminate: phys({ color: 0xd8d4ca, roughness: 1, roughnessMap: wearMap(63, 0.55, 0.5), clearcoat: 0.1 }),
      edgeBand: std({ color: 0x77736c, roughness: 0.5 }),
      lockerBody: std({ color: 0xcfd2d3, roughness: 0.45, metalness: 0.25 }),
      lockerDoor: std({ color: 0xe9ebea, roughness: 1, roughnessMap: wearMap(64, 0.45, 0.4), metalness: 0.2 }),
      lockerGap: std({ color: 0x202223, roughness: 0.8 }),
      ledGreen: std({ color: 0x1d3b26, emissive: 0x47d46a, emissiveIntensity: 1.6, roughness: 0.3 }),
      ledOff: std({ color: 0x2c2f31, roughness: 0.3 }),
      paperWhite: std({ color: 0xf1efe8, roughness: 0.86, side: THREE.DoubleSide }),
      paperKraft: std({ color: 0xb48a5e, roughness: 0.9, side: THREE.DoubleSide }),
      rubber: std({ color: 0x232425, roughness: 0.85 }),
      stoolBlue: phys({ color: 0x3f6f9e, roughness: 1, roughnessMap: wearMap(65, 0.7, 0.45), clearcoat: 0.15 }),
      domeBase: std({ color: 0xf0f0ee, roughness: 0.5 }),
      domeGlass: phys({ color: 0x111316, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),
      tape: phys({ color: 0xd9cfb4, roughness: 0.3, clearcoat: 0.5 }),
    };
    for (const [k, v] of Object.entries(M)) v.name = 'pharm:' + k;
    return M;
  });
}

// ---------------------------------------------------------------- medicine carton prints (no words)
// Colours a pharmacy shelf is full of: white boards with a strong band and a shape, some full-colour boxes.
const INKS = ['#1f5fae', '#d0312d', '#1c8a5a', '#f08a1c', '#6a3d9a', '#0f8c9b', '#e7b416', '#16365c', '#c2185b', '#7a8a99', '#2e9e44', '#e0533a', '#3b7dd8', '#8d1b3d', '#5aa9c6', '#9c6b2f'];
const BOARDS = ['#f6f5f0', '#f3f4f6', '#eef3f7', '#f7f2ea', '#f1f6ef', '#fbfbf8'];
export const BOX_DESIGNS = 30;

function drawShape(g, kind, x, y, s, col, r) {
  g.fillStyle = col; g.strokeStyle = col;
  if (kind === 0) { g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); }
  else if (kind === 1) { g.beginPath(); g.arc(x, y, s, Math.PI, 0); g.fill(); }
  else if (kind === 2) { const k = s * 0.35; g.beginPath(); g.roundRect(x - s, y - s * 0.7, s * 2, s * 1.4, k); g.fill(); }
  else if (kind === 3) { g.lineWidth = s * 0.28; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - s, y - s * 0.4 + i * s * 0.5); g.lineTo(x, y + i * s * 0.5); g.lineTo(x + s, y - s * 0.4 + i * s * 0.5); g.stroke(); } }
  else if (kind === 4) { for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { g.beginPath(); g.arc(x + i * s * 0.42, y + j * s * 0.42, s * 0.13, 0, Math.PI * 2); g.fill(); } }
  else if (kind === 5) { g.lineWidth = s * 0.16; for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(x, y + s * 0.5, s * 0.36 * i, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); } }
  else if (kind === 6) { g.beginPath(); g.moveTo(x - s, y + s * 0.6); for (let i = 0; i <= 20; i++) g.lineTo(x - s + i * s / 10, y + Math.sin(i / 20 * Math.PI * 2 + r) * s * 0.3); g.lineTo(x + s, y + s * 0.6); g.closePath(); g.fill(); }
  else if (kind === 7) { g.beginPath(); g.ellipse(x, y, s * 1.1, s * 0.45, -0.5, 0, Math.PI * 2); g.fill(); g.globalAlpha = 0.5; g.beginPath(); g.ellipse(x, y, s * 0.55, s * 0.45, -0.5, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); g.globalAlpha = 1; } // capsule-like oval
  else { g.beginPath(); g.moveTo(x - s, y + s * 0.6); g.lineTo(x, y - s * 0.7); g.lineTo(x + s, y + s * 0.6); g.closePath(); g.fill(); }
}

/** Two materials for one carton design: [side, front]. Seeded by design index. */
export function boxDesign(i) {
  i = ((i % BOX_DESIGNS) + BOX_DESIGNS) % BOX_DESIGNS;
  return cached('design' + i, () => {
    const r = rng(i * 977 + 31), full = r() < 0.22;
    const board = full ? r.pick(INKS) : r.pick(BOARDS), a = r.pick(INKS); let b = r.pick(INKS); if (b === a) b = INKS[(INKS.indexOf(a) + 5) % INKS.length];
    const F = canvas(256, 256), g = F.getContext('2d');
    g.fillStyle = board; g.fillRect(0, 0, 256, 256);
    const layout = Math.floor(r() * 5), ink = full ? '#ffffff' : a;
    if (layout === 0) { g.fillStyle = ink; g.fillRect(0, 0, 256, 70 + r() * 40); }
    else if (layout === 1) { g.fillStyle = ink; g.beginPath(); g.moveTo(0, 256); g.lineTo(0, 150 + r() * 40); g.lineTo(256, 90 + r() * 50); g.lineTo(256, 256); g.fill(); }
    else if (layout === 2) { g.fillStyle = ink; g.fillRect(0, 0, 70 + r() * 30, 256); }
    else if (layout === 3) { g.fillStyle = ink; for (let k = 0; k < 4; k++) g.fillRect(0, 150 + k * 22, 256, 11); }
    else { g.fillStyle = ink; g.fillRect(0, 196, 256, 60); g.fillStyle = b; g.fillRect(0, 186, 256, 8); }
    drawShape(g, Math.floor(r() * 9), 100 + r() * 70, 110 + r() * 50, 28 + r() * 26, full ? a === board ? '#ffffff' : (r() < 0.5 ? '#ffffff' : b) : b, r() * 6);
    // unreadable blocks where a pack has its small print, plus a coloured strength tab
    g.globalAlpha = full ? 0.55 : 0.4; g.fillStyle = full ? '#ffffff' : '#30353a';
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) g.fillRect(18, 20 + k * 14 + (layout === 0 ? 120 : 0), 50 + r() * 90, 6);
    g.globalAlpha = 1; g.fillStyle = b; g.fillRect(196 + r() * 20, 18, 40, 22);
    const S = canvas(128, 256), h = S.getContext('2d');
    h.fillStyle = board; h.fillRect(0, 0, 128, 256);
    h.fillStyle = ink; if (layout === 0) h.fillRect(0, 0, 128, 70); else if (layout === 3 || layout === 4) h.fillRect(0, 196, 128, 60); else h.fillRect(0, 0, 128, 18);
    h.globalAlpha = 0.35; h.fillStyle = full ? '#ffffff' : '#30353a'; for (let k = 0; k < 6; k++) h.fillRect(12, 110 + k * 12, 30 + r() * 80, 5);
    h.globalAlpha = 1;
    const rough = r.range(0.38, 0.7), gloss = r() < 0.4;
    const mk = (c) => gloss ? new THREE.MeshPhysicalMaterial({ map: canvasTex(c), roughness: rough, clearcoat: 0.5, clearcoatRoughness: 0.25 }) : new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: rough });
    const side = mk(S), front = mk(F); side.name = `carton${i}:side`; front.name = `carton${i}:front`;
    return [side, front];
  });
}
/** Unit carton geometry (1 x 1 x 1, small bevel); BoxGeometry face groups: +x -x +y -y +z -z. */
export const cartonGeometry = () => cached('cartonGeo', () => new THREE.BoxGeometry(1, 1, 1));
const cartonMats = (i) => { const [s, f] = boxDesign(i); return [s, s, s, s, f, f]; };
/** One carton mesh (front +z), origin at its centre. */
export function medicineBox(design, w, h, d) {
  const m = mesh(cartonGeometry(), cartonMats(design)); m.scale.set(w, h, d); return m;
}
/** Instanced cartons: list of {design, matrix} (matrix includes the size as scale). One mesh per design. */
export function cartonInstances(list) {
  const g = new THREE.Group(), by = new Map();
  for (const it of list) { if (!by.has(it.design)) by.set(it.design, []); by.get(it.design).push(it); }
  for (const [d, arr] of by) {
    const im = new THREE.InstancedMesh(cartonGeometry(), cartonMats(d), arr.length); im.castShadow = true; im.receiveShadow = true;
    arr.forEach((it, k) => im.setMatrixAt(k, it.matrix)); im.name = 'cartons' + d; g.add(im);
  }
  return g;
}

/** A product range: seeded list of carton products {design, w, h, d}. */
export function cartonCatalog(seed = 1, n = 80) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const k = r();
    let w, h, d;
    if (k < 0.45) { w = r.range(0.085, 0.13); h = r.range(0.05, 0.08); d = r.range(0.02, 0.035); }       // flat blister packs
    else if (k < 0.7) { w = r.range(0.05, 0.08); h = r.range(0.09, 0.14); d = r.range(0.03, 0.05); }     // upright cartons
    else if (k < 0.85) { w = r.range(0.035, 0.05); h = r.range(0.09, 0.15); d = r.range(0.035, 0.05); }  // bottle and tube cartons
    else { w = r.range(0.1, 0.15); h = r.range(0.08, 0.12); d = r.range(0.04, 0.07); }                    // bigger packs
    out.push({ design: Math.floor(r() * BOX_DESIGNS), w, h, d });
  }
  return out;
}

// ---------------------------------------------------------------- price tags (shelf-edge labels, no figures)
function tagMaterial(k) {
  return cached('tag' + k, () => {
    const r = rng(500 + k), c = canvas(128, 96), g = c.getContext('2d');
    g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, 128, 96);
    g.fillStyle = ['#e3c21b', '#f2f2ee', '#d9e7f5', '#f4d7d2'][k % 4]; g.fillRect(0, 0, 128, 22);
    g.fillStyle = '#2b2f33'; g.globalAlpha = 0.55; for (let i = 0; i < 2; i++) g.fillRect(8, 30 + i * 11, 40 + r() * 50, 5);
    g.globalAlpha = 0.85; g.fillRect(70, 52, 46, 22);     // the price block, as a solid bar
    g.globalAlpha = 1; let x = 8; while (x < 60) { const w = 1 + Math.floor(r() * 3); g.fillRect(x, 64, w, 24); x += w + 1 + Math.floor(r() * 3); }
    const m = new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.45 }); m.name = 'pharm:tag' + k; return m;
  });
}

// ---------------------------------------------------------------- gondola run
/**
 * A run of steel gondola shelving units side by side, front line of the shelves at z = 0, back toward -z,
 * from x = 0 to the sum of `units`. levels = deck heights (the first is the base deck).
 * Returns { group, shelves: [{unit, level, x0, x1, y, z0, z1, top}], width, depth }.
 * group holds static parts only (bake them); the caller fills the shelves.
 */
export function gondolaRun({ units = [1, 1, 1, 1], depth = 0.3, baseDepth = 0.36, levels = [0.14, 0.42, 0.69, 0.96, 1.23, 1.5, 1.76], height = 2.0, headers = [0x2a7f62, 0x2a7f62, 0x3a6ea8, 0x3a6ea8], strip = 'blue', fences = [], ends = [true, true], seed = 1 } = {}) {
  const M = pharmacyMaterials(), g = new THREE.Group(), r = rng(seed), shelves = [];
  const T = 0.0012, lip = 0.04, back = -depth - 0.018, postW = 0.05, postD = 0.03;
  const width = units.reduce((a, b) => a + b, 0);
  const stripMat = strip === 'blue' ? M.stripBlue : M.stripGrey;
  const tags = [[], [], [], []];
  // uprights (slotted posts) at every unit boundary, back panel between them
  let x = 0;
  const xs = [0]; for (const u of units) { x += u; xs.push(x); }
  for (const px of xs) {
    g.add(place(mesh(rbox(postW, height, postD, 0.003, 1), M.upright), px, height / 2, back + postD / 2 - 0.002));
    for (let y = 0.2; y < height - 0.05; y += 0.05) for (const sx of [-0.012, 0.012]) g.add(place(mesh(new THREE.BoxGeometry(0.004, 0.022, 0.0012), M.slot, { cast: false }), px + sx, y, back + postD - 0.0013));
    g.add(place(mesh(rbox(0.06, 0.02, baseDepth + 0.03, 0.004, 1), M.steelDark), px, 0.01, back + (baseDepth + 0.03) / 2 - 0.02)); // foot
  }
  for (let u = 0; u < units.length; u++) {
    const x0 = xs[u], x1 = xs[u + 1], w = x1 - x0, cx = (x0 + x1) / 2;
    g.add(place(mesh(new THREE.BoxGeometry(w - postW, height - 0.02, 0.002), M.shelf), cx, height / 2, back + 0.006));
    // header panel: plain colour with a light frame
    const hc = colorMaterial(headers[u % headers.length], { roughness: 0.6 });
    g.add(place(mesh(rbox(w - 0.004, 0.22, 0.014, 0.003, 1), hc), cx, height + 0.13, back + 0.01));
    g.add(place(mesh(rbox(w - 0.004, 0.018, 0.02, 0.003, 1), M.steel), cx, height + 0.012, back + 0.01));
    g.add(place(mesh(rbox(w - 0.004, 0.012, 0.02, 0.003, 1), M.steel), cx, height + 0.246, back + 0.01));
    // base: kick plate and deck
    const bz1 = baseDepth - depth;
    g.add(place(mesh(new THREE.BoxGeometry(w - 0.004, levels[0], T), M.kick), cx, levels[0] / 2, bz1));
    // shelves
    levels.forEach((y, li) => {
      const isBase = li === 0, z0 = isBase ? back + 0.004 : -depth + 0.002, z1 = isBase ? bz1 : 0;
      g.add(place(mesh(new THREE.BoxGeometry(w - 0.005, T, z1 - z0), M.shelf), cx, y - T / 2, (z0 + z1) / 2));
      if (!isBase) {
        g.add(place(mesh(new THREE.BoxGeometry(w - 0.005, lip, T), M.shelf), cx, y - lip / 2, z1 - T / 2));                 // folded front lip
        g.add(place(mesh(new THREE.BoxGeometry(w - 0.005, T, 0.012), M.shelfShade), cx, y - lip + T / 2, z1 - 0.006 - T));  // return fold
        g.add(place(mesh(new THREE.BoxGeometry(w - 0.005, 0.02, T), M.shelf), cx, y + 0.01, z0 + T / 2));                  // back flange
        for (const sx of [x0 + 0.03, x1 - 0.03]) {                                                                              // brackets
          const br = new THREE.Shape(); br.moveTo(0, 0); br.lineTo(depth - 0.03, 0); br.lineTo(depth - 0.03, -0.03); br.lineTo(0.03, -0.11); br.lineTo(0, -0.11); br.closePath();
          const bg = new THREE.ExtrudeGeometry(br, { depth: 0.003, bevelEnabled: false }); bg.rotateY(-Math.PI / 2);
          g.add(place(mesh(bg, M.shelfShade), sx + 0.0015, y - T, back + 0.02));
        }
      }
      // price-strip channel on the front edge, tags along it
      const sy = isBase ? levels[0] - 0.03 : y - 0.0215, sz = z1 + 0.0035;
      g.add(place(mesh(rbox(w - 0.006, 0.039, 0.004, 0.0015, 1), stripMat), cx, sy, sz));
      let tx = x0 + r.range(0.04, 0.1);
      while (tx < x1 - 0.06) { tags[Math.floor(r() * 4)].push(new THREE.Matrix4().compose(new THREE.Vector3(tx, sy + r.range(-0.002, 0.002), sz + 0.0026), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), r.range(-0.03, 0.03)), new THREE.Vector3(1, 1, 1))); tx += r.range(0.07, 0.2); }
      const fence = fences.find((f) => f[0] === u && f[1] === li), fh = fence?.[2] ?? 0.025;
      if (fence) g.add(place(mesh(new THREE.BoxGeometry(w - 0.01, fh, 0.003), M.acrylic, { cast: false }), cx, y + fh / 2, z1 - 0.0045));
      shelves.push({ unit: u, level: li, x0: x0 + postW / 2 + 0.004, x1: x1 - postW / 2 - 0.004, y, z0: z0 + 0.018, z1: z1 - (fences.some((f) => f[0] === u && f[1] === li) ? 0.007 : 0.002), top: li + 1 < levels.length ? levels[li + 1] - lip - 0.006 : height + 0.15 });
    });
  }
  // end panels
  for (const [i, ex] of [[0, 0], [1, width]]) if (ends[i]) g.add(place(mesh(rbox(0.016, height, baseDepth + 0.02, 0.004, 1), M.shelf), ex + (i ? 0.008 : -0.008), height / 2, back + (baseDepth + 0.02) / 2));
  const tagGeo = new THREE.PlaneGeometry(0.034, 0.028);
  tags.forEach((list, k) => { if (!list.length) return; const im = new THREE.InstancedMesh(tagGeo, tagMaterial(k), list.length); list.forEach((m, j) => im.setMatrixAt(j, m)); im.castShadow = false; im.receiveShadow = true; g.add(im); });
  return { group: g, shelves, width, depth };
}

/**
 * Fill one shelf with lanes of cartons, several deep, front-faced. Returns [{design, matrix}] in the run frame.
 * opts.skip: [[xa, xb]] ranges left empty; opts.short: [[xa, xb, maxH]] ranges with shorter cartons;
 * opts.pushed (true): lanes are pushed to the front; mess (0..1): gaps, missing fronts, turned and fallen cartons.
 */
export function fillShelf(shelf, catalog, seed, { skip = [], short = [], mess = 0.5, full = 1, dividers = null } = {}) {
  const r = rng(seed), out = [], up = new THREE.Vector3(0, 1, 0);
  const hMax = shelf.top - shelf.y - 0.012, depth = shelf.z1 - shelf.z0;
  let x = shelf.x0 + r.range(0.0, 0.012), prod = null, run = 0;
  const add = (p, cx, cy, cz, ry = 0, rz = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ'));
    out.push({ design: p.design, matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(p.w, p.h, p.d)) });
  };
  while (x < shelf.x1 - 0.03) {
    const sk = skip.find(([a, b]) => x + 0.03 > a && x < b);
    if (sk) { x = sk[1]; prod = null; continue; }
    const sh = short.find(([a, b]) => x + 0.12 > a && x < b);
    if (!prod || run <= 0 || (sh && prod.h > sh[2])) {
      let tries = 0;
      do { prod = catalog[Math.floor(r() * catalog.length)]; tries++; } while (tries < 40 && (prod.h > hMax || (sh && prod.h > sh[2]) || prod.w > 0.14 && r() < 0.5));
      if (prod.h > hMax || (sh && prod.h > sh[2])) prod = { design: prod.design, w: Math.min(prod.w, 0.09), h: Math.min(hMax, sh ? sh[2] : hMax) * 0.92, d: prod.d };
      run = 1 + Math.floor(r() * (prod.w < 0.06 ? 4 : 3));
    }
    run--;
    const gap = r.range(0.003, 0.012), w = prod.w, cx = x + w / 2;
    if (cx + w / 2 > shelf.x1) break;
    const n = Math.max(1, Math.floor(depth / (prod.d + 0.002)));
    const kind = r();
    let filled = Math.max(1, Math.round(n * (full < 1 ? r.range(full, 1) : 1)));
    if (kind < 0.04 * mess) { x += w + gap; continue; }                               // an empty lane
    let front = 0;
    if (kind < 0.16 * mess) front = 1 + Math.floor(r() * 2);                          // front cartons sold, row not pulled forward
    const stack = prod.h * 2 + 0.004 < hMax && r() < 0.3 ? 2 : 1;
    for (let k = front; k < filled; k++) for (let s = 0; s < stack; s++) {
      const z = shelf.z1 - (k + 0.5) * (prod.d + 0.0015) + r.range(-0.002, 0.002);
      if (z - prod.d / 2 < shelf.z0 - 0.01) break;
      let ry = r.range(-0.03, 0.03), rz = 0, px = cx + r.range(-0.002, 0.002), py = shelf.y + prod.h / 2 + s * (prod.h + 0.0005);
      if (k === front && s === stack - 1 && r() < 0.05 * mess) ry = r.range(0.15, 0.4) * (r() < 0.5 ? -1 : 1);       // twisted front carton
      add(prod, px, py, z, ry, rz);
    }
    if (front === 0 && r() < 0.035 * mess && prod.h > prod.w) {                     // one carton fallen over at the front
      const z = shelf.z1 - prod.d / 2 - 0.004; out.pop(); add(prod, cx + (prod.h - w) / 2 * (r() < 0.5 ? 1 : -1) * 0.5, shelf.y + w / 2, z, r.range(-0.08, 0.08), Math.PI / 2);
    }
    x += w + gap;
    if (dividers) dividers.push(x - gap / 2);
  }
  return out;
}

// ---------------------------------------------------------------- paper bags
function offsetPolygon(pts, t) { // inward offset of a CCW polygon (simple, no self-intersection checks)
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const e1 = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize(), e2 = new THREE.Vector2(c.x - b.x, c.y - b.y).normalize();
    const n1 = new THREE.Vector2(-e1.y, e1.x), n2 = new THREE.Vector2(-e2.y, e2.x), m = n1.clone().add(n2);
    const k = t / Math.max(0.2, 1 + n1.dot(n2));
    out.push(new THREE.Vector2(b.x + m.x * k, b.y + m.y * k));
  }
  return out;
}
/**
 * Open paper bag standing on its base: w across (x), d deep (z, the gusseted sides), h tall. Walls 0.8 mm.
 * The gussets fold in a little at the sides; a thumb notch on the front and back panels; the top is cut straight.
 */
export function paperBag({ w = 0.2, d = 0.11, h = 0.3, kraft = false, seed = 1 } = {}) {
  return cached(`bag:${w}:${d}:${h}:${kraft}:${seed}`, () => {
    const M = pharmacyMaterials(), r = rng(seed), mat = kraft ? M.paperKraft : M.paperWhite, t = 0.0008, notch = 0.012 + r() * 0.006;
    const P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2 - notch, 0], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2 + notch, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.Shape(P); shape.holes.push(new THREE.Path(offsetPolygon(P, t).reverse()));
    const walls = new THREE.ExtrudeGeometry(shape, { depth: h - 0.002, bevelEnabled: false, curveSegments: 1 });
    walls.rotateX(-Math.PI / 2); walls.translate(0, 0.002, 0);
    // walls taper inward at the top a touch (a stood-up bag is never quite square): object transform only, done once here
    const pos = walls.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / h; pos.setX(i, pos.getX(i) * (1 - 0.03 * y)); pos.setZ(i, pos.getZ(i) * (1 + 0.06 * y * y)); }
    walls.computeVertexNormals();
    const base = rbox(w - 0.004, 0.002, d - 0.004, 0.0008, 1); base.translate(0, 0.001, 0);
    const parts = [walls, base];
    // serrated top edge on the wide panels (the cut a bag roll leaves), and pressed creases where it was folded flat
    const kx = 1 - 0.03, kz = 1 + 0.06, tooth = 0.0045, n = Math.floor((w * kx - 0.01) / tooth);
    for (const sz of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const tri = new THREE.Shape([new THREE.Vector2(-tooth / 2, 0), new THREE.Vector2(tooth / 2, 0), new THREE.Vector2(0, 0.0032)]);
        const tg = new THREE.ExtrudeGeometry(tri, { depth: t, bevelEnabled: false }); tg.translate((i - (n - 1) / 2) * tooth, h - 0.0002, sz * d / 2 * kz - t / 2 - sz * t / 2); parts.push(tg);
      }
      for (const fx of [-0.42, 0.42]) { const c = new THREE.BoxGeometry(0.0016, h * 0.9, 0.0007); c.translate(fx * w, h * 0.47, sz * (d / 2 * (1 + 0.03) + 0.0004)); parts.push(c); }
      const hb = new THREE.BoxGeometry(w * 0.9, 0.0016, 0.0007); hb.translate(0, d * 0.5 + 0.01, sz * (d / 2 + 0.0004)); parts.push(hb); // bottom fold line
    }
    const g = new THREE.Group(); g.add(mesh(mergeGeometries(parts.map(strip)), mat));
    // thumb notch: a dark half disc just inside each wide panel at the top reads as the cut-out
    return g;
  }).clone();
}

/** Filled and folded prescription bag: top rolled down twice, a label stapled across the fold. */
export function foldedBag({ w = 0.2, d = 0.1, h = 0.2, kraft = false, seed = 1 } = {}) {
  const M = pharmacyMaterials(), r = rng(seed), mat = kraft ? M.paperKraft : M.paperWhite, g = new THREE.Group();
  const body = mesh(rbox(w, h, d * (0.85 + r() * 0.15), 0.01, 2), mat); body.position.y = h / 2; g.add(body);
  const fold = mesh(rbox(w * 0.99, 0.045, d * 0.55, 0.006, 1), mat); fold.position.set(0, h + 0.012, -d * 0.12); fold.rotation.x = 0.25; g.add(fold);
  const lab = cached('baglabel' + (seed % 3), () => {
    const c = canvas(128, 192), x = c.getContext('2d'), q = rng(700 + seed % 3);
    x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, 128, 192); x.fillStyle = '#2b2f33'; x.globalAlpha = 0.6;
    for (let i = 0; i < 6; i++) x.fillRect(10, 14 + i * 14, 40 + q() * 70, 6);
    x.globalAlpha = 1; let bx = 12; while (bx < 116) { const ww = 1 + Math.floor(q() * 3); x.fillRect(bx, 120, ww, 50); bx += ww + 1 + Math.floor(q() * 3); }
    const m = new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.55 }); m.name = 'pharm:baglabel'; return m;
  });
  const L = mesh(new THREE.BoxGeometry(0.07, 0.1, 0.0004), lab, { cast: false }); L.position.set(r.range(-0.03, 0.03), h - 0.03, d * 0.46 + 0.0012); g.add(L);
  for (const sx of [-0.02, 0.02]) g.add(place(mesh(new THREE.BoxGeometry(0.012, 0.0012, 0.0012), M.steel, { cast: false }), L.position.x + sx, h + 0.008, d * 0.46 + 0.0015));
  return g;
}

/** A stack of flat folded paper bags (for the bench shelf). */
export function flatBags({ w = 0.2, d = 0.3, count = 30, kraft = false } = {}) {
  const M = pharmacyMaterials(), g = new THREE.Group(), r = rng(count);
  for (let i = 0; i < count; i += 5) g.add(place(mesh(rbox(w, 0.0095, d, 0.001, 1), kraft ? M.paperKraft : M.paperWhite), r.range(-0.004, 0.004), 0.005 + i * 0.002, r.range(-0.004, 0.004), 0, r.range(-0.02, 0.02), 0));
  return g;
}

// ---------------------------------------------------------------- furniture
/** Pickup locker bank: cols x rows small doors, a plinth, door gaps, a status light per door. Front +z. */
export function lockerBank({ cols = 3, rows = 6, cell = 0.3, depth = 0.45, plinth = 0.1, seed = 1 } = {}) {
  const M = pharmacyMaterials(), g = new THREE.Group(), r = rng(seed);
  const W = cols * cell + 0.04, H = rows * cell + plinth + 0.04;
  g.add(place(mesh(rbox(W, H, depth, 0.004, 1), M.lockerBody), 0, H / 2, -depth / 2));
  g.add(place(mesh(new THREE.BoxGeometry(W - 0.03, rows * cell + 0.006, 0.002), M.lockerGap, { cast: false }), 0, plinth + 0.02 + rows * cell / 2, 0.0011));
  g.add(place(mesh(rbox(W - 0.02, plinth - 0.01, 0.01, 0.002, 1), M.steelDark), 0, plinth / 2, 0.0));
  for (let c = 0; c < cols; c++) for (let k = 0; k < rows; k++) {
    const x = -cols * cell / 2 + (c + 0.5) * cell, y = plinth + 0.02 + (k + 0.5) * cell;
    g.add(place(mesh(rbox(cell - 0.005, cell - 0.005, 0.016, 0.002, 1), M.lockerDoor), x, y, 0.009));
    g.add(place(mesh(rbox(0.012, 0.07, 0.006, 0.002, 1), M.lockerGap, { cast: false }), x + cell / 2 - 0.04, y, 0.0185));
    g.add(place(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 10).rotateX(Math.PI / 2), r() < 0.3 ? M.ledGreen : M.ledOff, { cast: false }), x + cell / 2 - 0.04, y + 0.06, 0.0185));
  }
  g.userData.size = { W, H, depth };
  return g;
}

/** Packing bench: steel frame, laminate top (edge banded), lower shelf. Front +z, origin floor centre. */
export function packingBench({ w = 1.1, d = 0.6, h = 0.9 } = {}) {
  const M = pharmacyMaterials(), g = new THREE.Group(), tt = 0.025, leg = 0.035;
  g.add(place(mesh(rbox(w, tt, d, 0.003, 1), M.laminate), 0, h - tt / 2, 0));
  g.add(place(mesh(new THREE.BoxGeometry(w + 0.001, tt - 0.002, 0.002), M.edgeBand), 0, h - tt / 2, d / 2 + 0.0005));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(place(mesh(rbox(leg, h - tt, leg, 0.003, 1), M.steelDark), sx * (w / 2 - 0.04), (h - tt) / 2, sz * (d / 2 - 0.04)));
    g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.012, 14), M.rubber), sx * (w / 2 - 0.04), 0.006, sz * (d / 2 - 0.04)));
  }
  for (const sz of [-1, 1]) g.add(place(mesh(rbox(w - 0.06, 0.04, 0.02, 0.002, 1), M.steelDark), 0, h - tt - 0.02, sz * (d / 2 - 0.04)));
  g.add(place(mesh(rbox(w - 0.08, 0.018, d - 0.08, 0.002, 1), M.laminate), 0, 0.22, 0));
  return g;
}

/** Round kick step stool (the kind that rolls and locks when stood on). */
export function kickStool() {
  const M = pharmacyMaterials(), g = new THREE.Group();
  const prof = [[0, 0.004], [0.2, 0.004], [0.212, 0.012], [0.205, 0.03], [0.16, 0.38], [0.155, 0.4], [0.0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, 40), M.stoolBlue));
  g.add(place(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 40), M.rubber), 0, 0.405, 0));
  g.add(place(mesh(new THREE.TorusGeometry(0.205, 0.008, 8, 40).rotateX(Math.PI / 2), M.rubber), 0, 0.012, 0));
  return g;
}

/** Ceiling dome camera, hanging from y = 0 downward. */
export function domeCamera() {
  const M = pharmacyMaterials(), g = new THREE.Group();
  g.add(place(mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.03, 40), M.domeBase), 0, -0.015, 0));
  const dome = mesh(new THREE.SphereGeometry(0.058, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.domeGlass); dome.position.y = -0.03; g.add(dome);
  g.add(place(mesh(new THREE.TorusGeometry(0.06, 0.004, 8, 40).rotateX(Math.PI / 2), M.domeBase), 0, -0.031, 0));
  return g;
}
