/**
 * Laundry room props. Origins at the floor (or base) centre, metres, +Y up, front toward +z.
 *
 *   canvasCart       canvas basket truck on casters (returns { group, rimY, inner })
 *   towelHeap        rumpled clean towels filling a container to a mound (static meshes)
 *   foldedTowel      one folded towel (hand / bath / wash) made by folding a TowelSheet; foldedStack: a soft stack
 *   commercialDryer  stacked two-pocket dryer, round glass doors; a door can stand ajar with laundry inside
 *   detergentDrum    HDPE drum with a hand pump; floorDrain; wallClock (no numerals); ledFixture (emissive)
 *   laundryBasket, sprayBottle, bagRoll, lintBin
 * The towel models themselves live in towel.js (re-exported here).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';
import { TowelSheet, TOWEL, terryMaterial } from './towel.js';

export * from './towel.js';

const H = Math.PI / 2, TAU_ = Math.PI * 2;
const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const tube = (a, b, r, mat, seg = 10) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B), m = mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return m;
};

/** Canvas texture of woven duck canvas (colour + bump), with grime toward the bottom. */
const texCache = new Map();
function canvasCloth(seed = 1, base = [206, 202, 190]) {
  const key = 'canvas' + seed + base;
  if (texCache.has(key)) return texCache.get(key);
  const W = 512, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'), r = rng(seed);
  const img = g.createImageData(W, W), d = img.data;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const weave = ((x >> 1) + (y >> 1)) % 2 ? 6 : -6, grime = Math.max(0, (y / W - 0.55)) * 60, n = (Math.sin(x * 0.07 + y * 0.013) + Math.sin(y * 0.11 - x * 0.02)) * 4;
    const i = (y * W + x) * 4; d[i] = base[0] + weave + n - grime; d[i + 1] = base[1] + weave + n - grime * 1.05; d[i + 2] = base[2] + weave + n - grime * 1.2; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 26; i++) { // scuffs and stains
    const x = r() * W, y = W * (0.3 + 0.7 * r()), rad = 6 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(90,82,70,${0.05 + 0.12 * r()})`); gr.addColorStop(1, 'rgba(90,82,70,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  texCache.set(key, t); return t;
}

/**
 * Canvas basket truck: a vinyl-coated canvas bag hung on a steel rim, on a wooden deck with four casters.
 * w (x) by d (z), rim height h. The bag walls bow slightly outward and sag between the corner posts.
 */
export function canvasCart({ w = 0.6, d = 0.9, h = 0.8, seed = 1, color = [204, 200, 188] } = {}) {
  const g = new THREE.Group(), r = rng(seed);
  const steel = colorMaterial(0x8e9396, { roughness: 0.42, metalness: 0.7, wear: 0.4, seed });
  const cloth = new THREE.MeshStandardMaterial({ map: canvasCloth(seed, color), roughness: 0.82, side: THREE.DoubleSide, bumpMap: canvasCloth(seed, color), bumpScale: 0.6 });
  const deck = colorMaterial(0x7a6a55, { roughness: 0.8, wear: 0.6, seed: seed + 3 }), rubber = colorMaterial(0x222324, { roughness: 0.85 });
  const deckY = 0.15, bagBottom = deckY + 0.025;
  // casters and deck
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Group(); place(c, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.08), 0, r() * 6, 0);
    c.add(place(mesh(rbox(0.07, 0.01, 0.07, 0.002), steel), 0, deckY - 0.01, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.005, 0.07, 0.035, 0.002), steel), s * 0.02, deckY - 0.05, -0.01));
    const wh = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 22), rubber); wh.rotation.z = H; wh.position.set(0, 0.05, -0.015); c.add(wh);
    g.add(c);
  }
  g.add(place(mesh(rbox(w + 0.02, 0.022, d + 0.02, 0.004), deck), 0, deckY + 0.011, 0));
  g.add(place(mesh(rbox(w + 0.04, 0.04, d + 0.04, 0.008), rubber), 0, deckY + 0.02, 0)); // bumper
  // rim and corner posts (tube 19 mm)
  const rimY = h, tr = 0.0095;
  for (const sz of [-1, 1]) g.add(tube([-w / 2, rimY, sz * d / 2], [w / 2, rimY, sz * d / 2], tr, steel));
  for (const sx of [-1, 1]) g.add(tube([sx * w / 2, rimY, -d / 2], [sx * w / 2, rimY, d / 2], tr, steel));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(tube([sx * w / 2, deckY + 0.03, sz * d / 2], [sx * w / 2, rimY, sz * d / 2], tr * 0.9, steel));
  // bag: four walls as subdivided planes with a slight bow and sag below the rim hem; floor
  const wall = (len, x0, z0, ry) => {
    const hh = rimY - bagBottom, geo = new THREE.PlaneGeometry(len, hh, 16, 10), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), fx = 1 - (2 * x / len) ** 2, fy = (y + hh / 2) / hh;
      p.setZ(i, 0.018 * fx * Math.sin(Math.PI * fy) + 0.004 * Math.sin(x * 21 + y * 9) * fx);
      if (fy > 0.9) p.setZ(i, p.getZ(i) - 0.006 * fx);
    }
    geo.computeVertexNormals(); geo.translate(0, bagBottom + hh / 2, 0);
    const m = mesh(geo, cloth); place(m, x0, 0, z0, 0, ry, 0); g.add(m);
  };
  wall(w, 0, d / 2 - 0.004, 0); wall(w, 0, -d / 2 + 0.004, Math.PI); wall(d, w / 2 - 0.004, 0, H); wall(d, -w / 2 + 0.004, 0, -H);
  g.add(place(mesh(rbox(w - 0.01, 0.006, d - 0.01, 0.002), cloth), 0, bagBottom, 0));
  // hem wrapped over the rim
  for (const sz of [-1, 1]) g.add(place(mesh(rbox(w + 0.012, 0.035, 0.024, 0.008), cloth), 0, rimY - 0.008, sz * d / 2));
  for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.024, 0.035, d + 0.012, 0.008), cloth), sx * w / 2, rimY - 0.008, 0));
  return { group: g, rimY, deckY, bagBottom, inner: { x: [-w / 2 + 0.02, w / 2 - 0.02], z: [-d / 2 + 0.02, d / 2 - 0.02] } };
}

/**
 * Rumpled towels heaped in a container (local frame, origin at the container's floor centre): count
 * sheets, each laid on a mound of height peak (centre) falling to edge at the walls, gathered into soft folds.
 */
export function towelHeap({ w = 0.56, d = 0.86, floorY = 0, peak = 0.62, edge = 0.5, count = 6, seed = 1, material, kinds = ['hand', 'bath', 'hand', 'wash', 'bath', 'hand'] } = {}) {
  const g = new THREE.Group(), r = rng(seed), mound = (x, z) => {
    const fx = x / (w / 2), fz = z / (d / 2), q = Math.min(1, fx * fx + fz * fz * 0.9);
    return floorY + edge + (peak - edge) * (1 - q) ** 1.3;
  };
  const soft = (x, lim) => lim * Math.tanh(x / lim); // smooth confinement to the walls
  for (let n = 0; n < count; n++) {
    const kind = kinds[n % kinds.length], T = TOWEL[kind], sheet = new TowelSheet({ W: T.W, D: T.D, nu: Math.round(10 + T.W * 40), nv: Math.round(8 + T.D * 40), seed: seed * 17 + n });
    const arr = sheet.flat(sheet.tmp[0], { rumple: 0 });
    // each towel is a bunched lump: the sheet wrapped most of the way round a flattened ellipsoid with deep soft
    // folds, the last towels draped more loosely over the others
    const loose = n >= count - 2, sz = Math.sqrt(T.W * T.D);
    const rx = sz * r.range(0.32, 0.42) * (loose ? 1.5 : 1), rz = sz * r.range(0.26, 0.36) * (loose ? 1.5 : 1), ry = sz * r.range(0.14, 0.2) * (loose ? 0.5 : 1);
    const cx = r.range(-w * 0.28, w * 0.28), cz = r.range(-d * 0.32, d * 0.32), yaw = r() * TAU_, ca = Math.cos(yaw), sa = Math.sin(yaw);
    const ph = Array.from({ length: 8 }, () => r() * TAU_), fr = Array.from({ length: 4 }, () => r.range(9, 16));
    const wrap = loose ? r.range(0.45, 0.6) : r.range(0.8, 0.95), base = mound(cx, cz) - ry * 0.35;
    for (let k = 0; k < sheet.count; k++) {
      const u = sheet.U[k] / T.W, v = sheet.V[k] / T.D;
      const th = (u - 0.5) * TAU_ * wrap + ph[6], phi = (v - 0.5) * Math.PI * (loose ? 0.55 : 0.85);
      const fold = 1 + 0.22 * Math.sin(u * fr[0] + ph[0]) * Math.sin(v * fr[1] + ph[1]) + 0.12 * Math.sin(u * fr[2] * 1.7 + v * 5 + ph[2]) + 0.08 * Math.sin(v * fr[3] * 2 + ph[3]);
      let x = Math.cos(th) * Math.cos(phi) * rx * fold, z = Math.sin(phi) * rz * fold, y = Math.sin(th) * Math.cos(phi) * ry * fold;
      if (loose) y = Math.abs(y) * 0.6 + 0.04 * Math.sin(u * 13 + ph[4]) * Math.sin(v * 11 + ph[5]);
      const wx = cx + x * ca - z * sa, wz = cz + x * sa + z * ca;
      const X = soft(wx, w / 2 - 0.025), Z = soft(wz, d / 2 - 0.025), over = Math.abs(wx - X) + Math.abs(wz - Z);
      arr[3 * k] = X; arr[3 * k + 2] = Z;
      arr[3 * k + 1] = Math.max(floorY + 0.01, (loose ? mound(X, Z) : base) + y + over * 0.4) + sheet.Lr[k] * sheet.th * (Math.cos(th) > 0 || loose ? 1 : -1);
    }
    sheet.commit(arr);
    g.add(sheet.snapshot(material));
  }
  g.userData.mound = mound;
  return g;
}

/**
 * Tumbled towels in a container (local frame, origin at the container's floor centre). Each towel is a full
 * sheet (hems, edges, both faces): folded over once or twice on soft radii at random lines, wrinkled, then
 * dropped onto the towels already in, one after another (a height field the next one drapes over). Towels
 * whose index is in `spill` roll over the rim on the +z side and hang down the outside.
 *  w, d: inner size; floorY, rimY: bag bottom and rim height; base: mound under the towels (centre, walls)
 *  materials: [[material, weight], ...]; at: [x, z, y] makes the heap's surface pass through height y at (x, z).
 */
export function tumbledHeap({ w = 0.56, d = 0.86, floorY = 0.18, rimY = 0.8, base = [0.7, 0.62], count = 10, seed = 1,
  materials, kinds = ['hand', 'bath', 'hand', 'wash', 'hand', 'bath', 'hand', 'hand', 'wash', 'hand'], spill = [], outer = d / 2 + 0.04, at = null } = {}) {
  const g = new THREE.Group(), r = rng(seed), cell = 0.012;
  const nx = Math.ceil((w + 0.3) / cell), nz = Math.ceil((d + 0.3) / cell), Hm = new Float32Array(nx * nz);
  const ix = (x) => Math.round((x + w / 2 + 0.15) / cell), iz = (z) => Math.round((z + d / 2 + 0.15) / cell);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = i * cell - w / 2 - 0.15, z = j * cell - d / 2 - 0.15, q = Math.min(1, (x / (w / 2)) ** 2 + (z / (d / 2)) ** 2 * 0.9);
    Hm[j * nx + i] = floorY + base[1] + (base[0] - base[1]) * (1 - q) ** 1.2;
  }
  const hAt = (x, z) => { // bilinear
    const fx = (x + w / 2 + 0.15) / cell, fz = (z + d / 2 + 0.15) / cell;
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(nz - 2, Math.floor(fz))), a = Math.min(1, Math.max(0, fx - i)), b = Math.min(1, Math.max(0, fz - j));
    return (Hm[j * nx + i] * (1 - a) + Hm[j * nx + i + 1] * a) * (1 - b) + (Hm[(j + 1) * nx + i] * (1 - a) + Hm[(j + 1) * nx + i + 1] * a) * b;
  };
  const total = materials.reduce((s, [, wt]) => s + wt, 0);
  const pickMat = () => { let x = r() * total; for (const [m, wt] of materials) { if ((x -= wt) <= 0) return m; } return materials[0][0]; };
  const meshes = [];
  for (let n = 0; n < count; n++) {
    const kind = kinds[n % kinds.length], T = TOWEL[kind];
    const sheet = new TowelSheet({ W: T.W, D: T.D, nu: { bath: 30, hand: 22, wash: 11 }[kind], nv: { bath: 16, hand: 14, wash: 11 }[kind], seed: seed * 29 + n });
    const N = sheet.N, nu = sheet.nu;
    // mid-surface per grid node in a local frame: x, z in plane, h above it, (nn) normal as [x, y, z]
    const P = new Float32Array(N * 3), Nr = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) { const i = k % nu, j = Math.floor(k / nu); P[3 * k] = (i / (nu - 1)) * T.W - T.W / 2 + sheet.jx[k]; P[3 * k + 2] = (j / (nv_(sheet)) ) * T.D - T.D / 2 + sheet.jz[k]; Nr[3 * k + 1] = 1; }
    const spills = spill.includes(n), folds = spills ? 1 : kind === 'wash' ? Math.floor(r() * 2) : 1 + Math.floor(r() * 2);
    for (let f = 0; f < folds; f++) {
      // a fold line near the middle of what is left, at a random angle; the far side rolls over it
      let cx = 0, cz = 0; for (let k = 0; k < N; k++) { cx += P[3 * k]; cz += P[3 * k + 2]; } cx /= N; cz /= N;
      const a = r() * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a), off = r.range(-0.25, 0.15) * Math.sqrt(T.W * T.D) * 0.5;
      let hmax = 0; for (let k = 0; k < N; k++) hmax = Math.max(hmax, P[3 * k + 1]);
      const R = hmax / 2 + r.range(0.009, 0.016);
      for (let k = 0; k < N; k++) {
        const s = (P[3 * k] - cx) * ux + (P[3 * k + 2] - cz) * uz - off; if (s <= 0) continue;
        const h = P[3 * k + 1], fx = P[3 * k] - ux * s, fz = P[3 * k + 2] - uz * s;
        let inp, hy, an;
        if (s <= Math.PI * R) { an = s / R; inp = R * Math.sin(an) - h * Math.sin(an); hy = R * (1 - Math.cos(an)) + h * Math.cos(an); }
        else { an = Math.PI; inp = -(s - Math.PI * R); hy = 2 * R - h; }
        P[3 * k] = fx + ux * inp; P[3 * k + 2] = fz + uz * inp; P[3 * k + 1] = hy;
        const nn = Nr[3 * k] * ux + Nr[3 * k + 2] * uz, ny = Nr[3 * k + 1], ca = Math.cos(an), sa = Math.sin(an);
        const nn2 = nn * ca - ny * sa, ny2 = nn * sa + ny * ca, px = Nr[3 * k] - nn * ux, pz = Nr[3 * k + 2] - nn * uz;
        Nr[3 * k] = px + nn2 * ux; Nr[3 * k + 1] = ny2; Nr[3 * k + 2] = pz + nn2 * uz;
      }
    }
    // gather in a little (tumbled towels never lie spread) and wrinkle: the sheet's own rumple field, deeper
    const sq = spills ? 0.95 : r.range(0.78, 0.92), sa2 = r() * Math.PI, sqx = Math.cos(sa2), sqz = Math.sin(sa2), amp = r.range(0.016, 0.03);
    const lobes = [r.range(7, 12), r.range(7, 12), r() * 9, r() * 9];
    for (let k = 0; k < N; k++) {
      const along = P[3 * k] * sqx + P[3 * k + 2] * sqz, lost = along * (1 - sq);
      P[3 * k] -= sqx * lost; P[3 * k + 2] -= sqz * lost;
      const lob = 0.5 + 0.5 * Math.sin(P[3 * k] * lobes[0] + lobes[2]) * Math.sin(P[3 * k + 2] * lobes[1] + lobes[3]);
      P[3 * k + 1] += amp * (0.2 * sheet.rum[k] + 0.85 * lob * lob);
    }
    // drop it in: random place and turn, then drape onto what is below
    const yaw = spills ? r.range(-0.4, 0.4) : r() * Math.PI * 2, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const px0 = r.range(-w * 0.25, w * 0.25), pz0 = spills ? d / 2 - r.range(0.0, 0.04) : r.range(-d * 0.3, d * 0.3);
    const hw = w / 2 - 0.02, hd = d / 2 - 0.02, out = sheet.tmp[0], W3 = new Float32Array(N * 3);
    let hmin = 1e9; for (let k = 0; k < N; k++) hmin = Math.min(hmin, P[3 * k + 1]);
    for (let k = 0; k < N; k++) {
      let x = px0 + P[3 * k] * cy - P[3 * k + 2] * sy, z = pz0 + P[3 * k] * sy + P[3 * k + 2] * cy, y;
      const lift = P[3 * k + 1] - hmin;
      let ex = Math.abs(x) - hw; if (ex > 0) { x = Math.sign(x) * (hw - 0.012 * (1 - Math.exp(-ex / 0.012))); }
      const ez = z - hd, ezb = -z - hd; let hang = 0;
      if (spills && ez > 0) { // over the front rim and down the outside
        const ro = outer - hd + 0.008, arc = ro * Math.PI / 2; // rolls over the rim on radius ro, then hangs clear of the wall
        if (ez < arc) { const t = ez / arc; z = hd + ro * Math.sin(t * Math.PI / 2); hang = -ro * (1 - Math.cos(t * Math.PI / 2)); }
        else { const dn = Math.min(1, (ez - arc) / 0.08); z = hd + ro + dn * (0.016 * (1 + Math.sin(x * 19 + n)) + 0.008 * (1 + Math.sin(x * 41 + 2 * n))); hang = -ro - (ez - arc); }
        y = Math.max(rimY + 0.02, hAt(x, hd)) + lift * 0.6 + hang;
      } else {
        if (ez > 0) z = hd - 0.012 * (1 - Math.exp(-ez / 0.012)); if (ezb > 0) z = -hd + 0.012 * (1 - Math.exp(-ezb / 0.012));
        y = hAt(x, z) + lift - Math.max(0, ex, ez, ezb) * 0.6; // tucked down beside the wall
      }
      y = Math.max(y, floorY + 0.01);
      W3[3 * k] = x; W3[3 * k + 1] = y; W3[3 * k + 2] = z;
    }
    for (let k = 0; k < sheet.count; k++) {
      const gk = sheet.J[k] * nu + sheet.I[k], t = sheet.Lr[k] * sheet.th * sheet.tf[gk];
      out[3 * k] = W3[3 * gk] + Nr[3 * gk] * t; out[3 * k + 1] = W3[3 * gk + 1] + Nr[3 * gk + 1] * t; out[3 * k + 2] = W3[3 * gk + 2] + Nr[3 * gk + 2] * t;
    }
    // what lies under the next towel: splat this one into the height field, spread a few cells (cloth bridges gaps)
    for (let k = 0; k < N; k++) {
      const x = W3[3 * k], z = W3[3 * k + 2], y = W3[3 * k + 1] + 0.006, i0 = ix(x), j0 = iz(z);
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const v = y - 0.004 * (di * di + dj * dj); if (v > Hm[j * nx + i]) Hm[j * nx + i] = v;
      }
    }
    sheet.commit(out);
    const m = sheet.snapshot(pickMat()); m.name = 'towel:heap'; meshes.push(m); g.add(m);
  }
  if (at) { const dy = at[2] - hAt(at[0], at[1]); for (const m of meshes) m.position.y += dy; }
  g.userData.surface = (x, z) => hAt(x, z) + (at ? at[2] - hAt(at[0], at[1]) : 0);
  return g;
}
const nv_ = (s) => s.nv - 1;

/**
 * One folded towel at rest, bottom centre at the origin: folded in half lengthwise, then in half across
 * (as the scene folds them). squash < 1 for towels lower in a stack.
 */
export function foldedTowelGeometry({ kind = 'hand', seed = 1, nu = { bath: 30, hand: 22, wash: 12 }[kind], nv = { bath: 16, hand: 14, wash: 12 }[kind], rumple = 0.004, R1 = 0.011, R2 = 0.014, th = 0.004, puff = 0.007 } = {}) {
  const T = TOWEL[kind], s = new TowelSheet({ W: T.W, D: T.D, nu, nv, seed, th });
  const a = s.tmp[0], b = s.tmp[1], c = s.tmp[2];
  foldTwice(s, a, b, c, { rumple, R1, R2 });
  s.commit(c); const g = s.geometry.clone(); g.attributes.position = g.attributes.position.clone();
  g.computeBoundingBox(); const bb = g.boundingBox; g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  const p = g.attributes.position, hx = (bb.max.x - bb.min.x) / 2, hz = (bb.max.z - bb.min.z) / 2, hy = bb.max.y - bb.min.y, r = rng(seed * 3 + 1), tw = r.range(-1, 1) * 0.004;
  for (let i = 0; i < p.count; i++) { // the middle puffs up, the open edges splay a little
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), fx = 1 - (x / hx) ** 2, fz = 1 - (z / hz) ** 2;
    p.setY(i, y + puff * Math.max(0, fx * fz) * (y / hy) + tw * (x / hx) * (z / hz));
  }
  g.computeVertexNormals(); g.computeBoundingBox(); return g;
}

/** Folds sheet s (spread at the origin on y = 0): a = flat, b = folded in half lengthwise, c = in half again. */
export function foldTwice(s, a, b, c, { rumple = 0.003, R1 = 0.007, R2 = 0.01, x0 = 0, z0 = 0, top = 0 } = {}) {
  s.flat(a, { x0, z0, top, rumple });
  s.fold(a, b, { axis: 'z', base: z0 - s.D / 2, dir: 1, Ls: s.D, top, hc: 0, R: R1, key: () => 0, hold: () => [0.006, 2 * R1] });
  s.fold(b, c, { axis: 'x', base: x0 + s.W / 2, dir: -1, Ls: s.W, top, hc: R1, R: R2, key: () => 0, hold: () => [0.005, 2 * R2] });
  return c;
}

/**
 * A soft stack of folded towels: each one a little off-square, the lower ones pressed flatter. Returns a group
 * (origin at the bottom centre) with userData.top (height of the top of the stack).
 */
export function foldedStack({ kind = 'hand', count = 5, seed = 1, material, squash = 0.8, shift = 0.012 } = {}) {
  const g = new THREE.Group(), r = rng(seed); let y = 0;
  for (let i = 0; i < count; i++) {
    const geo = foldedTowelGeometry({ kind, seed: seed * 31 + i, rumple: 0.003 + 0.003 * r() });
    const hgt = geo.boundingBox.max.y, sq = i === count - 1 ? 1 : squash + (1 - squash) * (i / count) * 0.5;
    const m = mesh(geo, material); m.scale.set(1, sq, 1); place(m, r.range(-shift, shift), y, r.range(-shift, shift), 0, r.range(-0.05, 0.05) + (r() < 0.3 ? Math.PI : 0), 0);
    m.scale.y = sq; g.add(m); y += hgt * sq - 0.001;
  }
  g.userData.top = y; return g;
}

/** Brushed stainless sheet material (roughness streaks). */
export function laundrySteel(seed = 1) { return stainless(seed); }
function stainless(seed = 1) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xc9ccce, metalness: 0.88, roughness: 0.34, roughnessMap: wearMap(seed, 0.35, 0.34), clearcoat: 0.05 });
  m.name = 'stainless'; return m;
}

/**
 * Commercial stacked dryer, two pockets, 0.79 wide x 1.93 high. ajar: index of the pocket (0 lower, 1 upper)
 * whose door stands open by `angle` with laundry visible; laundryMat for the clothes inside.
 */
export function commercialDryer({ seed = 1, ajar = -1, angle = 0.7, laundryMat = null, finish = 'stainless' } = {}) {
  const g = new THREE.Group(), r = rng(seed), W = 0.79, Ht = 1.93, Dp = 0.86;
  const body = finish === 'stainless' ? stainless(seed) : colorMaterial(0xe9e8e3, { roughness: 0.4, clearcoat: 0.35, wear: 0.3, seed });
  const dark = colorMaterial(0x1d1f21, { roughness: 0.5 }), chrome = colorMaterial(0xd5d8da, { roughness: 0.18, metalness: 1 });
  const grey = colorMaterial(0x6c7175, { roughness: 0.5, metalness: 0.3 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transmission: 0.9, thickness: 0.006, ior: 1.5, attenuationColor: new THREE.Color(0x353b3a), attenuationDistance: 0.008 }); // smoked
  const drumM = new THREE.MeshStandardMaterial({ color: 0x9fa4a7, metalness: 0.85, roughness: 0.42, side: THREE.DoubleSide });
  const cavity = colorMaterial(0x2a2c2e, { roughness: 0.7 });
  // cabinet: sides, top, back as one shell; front panels per pocket
  g.add(place(mesh(rbox(W, Ht, Dp - 0.02, 0.006, 1), colorMaterial(0x9a9fa3, { roughness: 0.5, metalness: 0.4 })), 0, Ht / 2, -0.01));
  const pocketH = 0.86, doorR = 0.3, glassR = 0.235;
  for (let p = 0; p < 2; p++) {
    const y0 = 0.1 + p * (pocketH + 0.03), cy = y0 + 0.36;
    // front panel with a round opening: a ring-shaped shape
    const sh = new THREE.Shape(); sh.moveTo(-W / 2 + 0.005, y0); sh.lineTo(W / 2 - 0.005, y0); sh.lineTo(W / 2 - 0.005, y0 + pocketH); sh.lineTo(-W / 2 + 0.005, y0 + pocketH); sh.closePath();
    sh.holes.push(new THREE.Path().absarc(0, cy, doorR - 0.03, 0, Math.PI * 2, true));
    const panel = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 40 });
    g.add(place(mesh(panel, body), 0, 0, Dp / 2 - 0.012));
    // controls strip (top of pocket): dark glass display and two keys, no text
    g.add(place(mesh(rbox(0.5, 0.09, 0.01, 0.004), dark), 0, y0 + pocketH - 0.07, Dp / 2 + 0.006));
    g.add(place(mesh(rbox(0.12, 0.035, 0.004, 0.002), colorMaterial(0x0c1412, { roughness: 0.15 })), -0.13, y0 + pocketH - 0.07, Dp / 2 + 0.012));
    for (let k = 0; k < 4; k++) g.add(place(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 16), grey), 0.02 + k * 0.045, y0 + pocketH - 0.07, Dp / 2 + 0.013, H, 0, 0));
    // drum, seen through the opening: perforated cylinder (dark ring texture by banding)
    const drum = new THREE.CylinderGeometry(doorR - 0.035, doorR - 0.035, 0.55, 40, 1, true); drum.rotateX(H);
    g.add(place(mesh(drum, drumM), 0, cy, Dp / 2 - 0.3));
    g.add(place(mesh(new THREE.CircleGeometry(doorR - 0.035, 40), cavity), 0, cy, Dp / 2 - 0.57));
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, lift = mesh(rbox(0.05, 0.04, 0.5, 0.01), drumM); place(lift, Math.cos(a) * (doorR - 0.055), cy + Math.sin(a) * (doorR - 0.055), Dp / 2 - 0.3, 0, 0, a + H); g.add(lift); } // lifters
    // door: chrome ring, black gasket frame, glass bowl; hinged on the left
    const door = new THREE.Group(), hinge = new THREE.Group(); hinge.position.set(-doorR - 0.01, cy, Dp / 2 + 0.01); g.add(hinge); hinge.add(door); door.position.set(doorR + 0.01, 0, 0);
    const ring = new THREE.TorusGeometry(doorR - 0.02, 0.022, 14, 48); door.add(place(mesh(ring, chrome), 0, 0, 0.02));
    door.add(place(mesh(new THREE.RingGeometry(glassR, doorR - 0.02, 48), dark), 0, 0, 0.03));
    const bowl = new THREE.SphereGeometry(glassR / Math.sin(0.55), 36, 8, 0, Math.PI * 2, 0, 0.55); bowl.rotateX(H); bowl.translate(0, 0, -glassR / Math.tan(0.55) + 0.02);
    door.add(place(mesh(bowl, glass, { cast: false }), 0, 0, 0.02));
    door.add(place(mesh(rbox(0.04, 0.12, 0.03, 0.01), dark), doorR - 0.01, 0, 0.04)); // handle
    if (p === ajar) {
      hinge.rotation.y = -angle;
      if (laundryMat) { // a heap in the drum, one towel lolling over the lip
        const s = new TowelSheet({ W: TOWEL.hand.W, D: TOWEL.hand.D, nu: 20, nv: 12, seed: seed * 7 + p }), arr = s.flat(s.tmp[0], { rumple: 0 });
        for (let k = 0; k < s.count; k++) {
          const u = s.U[k] / s.W, v = s.V[k] / s.D, ang = Math.PI * (0.95 + 1.1 * u), rr = (doorR - 0.06) * (0.55 + 0.45 * v);
          const zz = Dp / 2 - 0.42 + 0.42 * u + 0.02 * Math.sin(v * 13);
          arr[3 * k] = Math.cos(ang) * rr * 0.9 + 0.02 * Math.sin(u * 17); arr[3 * k + 1] = cy + Math.sin(ang) * rr * 0.6 - 0.11 + 0.025 * Math.sin(u * 23 + v * 7) + s.Lr[k] * s.th; arr[3 * k + 2] = zz;
          if (u > 0.82) { const f = (u - 0.82) / 0.18; arr[3 * k + 2] = Dp / 2 + 0.01 + f * 0.05; arr[3 * k + 1] = cy - (doorR - 0.04) - f * 0.16 + 0.01 * Math.sin(v * 17) + s.Lr[k] * s.th; arr[3 * k] = -0.1 + v * 0.2 * (1 - 0.4 * f); }
        }
        s.commit(arr); g.add(s.snapshot(laundryMat));
        const heap = new THREE.SphereGeometry(0.17, 20, 12); const hp = heap.attributes.position;
        for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i); const k = 1 + 0.12 * Math.sin(x * 40 + z * 23) * Math.sin(y * 31); hp.setXYZ(i, x * k * 1.2, y * k * 0.6, z * k * 1.5); }
        heap.computeVertexNormals(); g.add(place(mesh(heap, laundryMat), 0.02, cy - 0.15, Dp / 2 - 0.3));
      }
    }
  }
  // kick plate with lint drawer, louvres
  g.add(place(mesh(rbox(W - 0.01, 0.09, 0.012, 0.003), grey), 0, 0.05, Dp / 2 - 0.006));
  for (let k = 0; k < 6; k++) g.add(place(mesh(rbox(0.08, 0.006, 0.006, 0.002), dark), -0.25 + k * 0.1, 0.05, Dp / 2 + 0.002));
  g.add(place(mesh(rbox(W, 0.04, 0.04, 0.004), grey), 0, Ht - 0.02, Dp / 2 - 0.02));
  for (const sx of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.03, 12), dark), sx * (W / 2 - 0.05), 0.015, Dp / 2 - 0.06));
  // exhaust collar on top
  g.add(place(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 24), colorMaterial(0xb7bbbe, { roughness: 0.35, metalness: 0.9 })), 0, Ht + 0.05, -0.2));
  return g;
}

/** Blue HDPE drum (about 208 L) with ribs, bung caps and a lever pump. */
export function detergentDrum({ color = 0x2f5f9a, seed = 1, pump = true } = {}) {
  const g = new THREE.Group(), m = colorMaterial(color, { roughness: 0.45, wear: 0.35, seed, clearcoat: 0.2 });
  const pts = [], R = 0.29, Hh = 0.88;
  pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(R - 0.02, 0), new THREE.Vector2(R, 0.02));
  for (const y of [0.25, 0.62]) { pts.push(new THREE.Vector2(R, y - 0.03), new THREE.Vector2(R + 0.012, y - 0.015), new THREE.Vector2(R + 0.012, y + 0.015), new THREE.Vector2(R, y + 0.03)); }
  pts.push(new THREE.Vector2(R, Hh - 0.03), new THREE.Vector2(R + 0.008, Hh - 0.01), new THREE.Vector2(R - 0.01, Hh), new THREE.Vector2(0, Hh - 0.005));
  g.add(mesh(new THREE.LatheGeometry(pts, 40), m));
  const cap = colorMaterial(0x24486f, { roughness: 0.5 });
  g.add(place(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 20), cap), -0.15, Hh + 0.005, 0.08));
  if (pump) {
    const steel = colorMaterial(0x9aa0a4, { roughness: 0.35, metalness: 0.8 }), blk = colorMaterial(0x202122, { roughness: 0.5 });
    g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), blk), 0.12, Hh + 0.02, -0.05));
    g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 12), steel), 0.12, Hh + 0.17, -0.05));
    g.add(tube([0.12, Hh + 0.27, -0.05], [0.25, Hh + 0.24, -0.05], 0.007, steel));
    g.add(tube([0.12, Hh + 0.3, -0.05], [0.0, Hh + 0.36, -0.05], 0.009, blk));
  }
  return g;
}

/** Round floor drain: cast grate (slots) in a bronze-grey ring, set 1 mm above the floor. */
export function floorDrain({ r = 0.085 } = {}) {
  const g = new THREE.Group(), metal = colorMaterial(0x6d6657, { roughness: 0.55, metalness: 0.75, wear: 0.7, seed: 9 }), dark = colorMaterial(0x111111, { roughness: 0.9 });
  g.add(place(mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.024, 0.004, 40), metal), 0, 0.002, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(r, r, 0.002, 40), dark), 0, 0.0035, 0));
  const parts = [];
  for (let i = -5; i <= 5; i++) { const x = i * r / 6, len = 2 * Math.sqrt(Math.max(0, r * r - x * x)) - 0.006; if (len > 0.01) parts.push(strip(rbox(0.006, 0.004, len, 0.001, 1).translate(x, 0.0045, 0))); }
  parts.push(strip(rbox(2 * r - 0.01, 0.004, 0.008, 0.001, 1).translate(0, 0.005, 0)));
  g.add(mesh(mergeGeometries(parts), metal));
  return g;
}

/** Wall clock, 30 cm, white face with plain tick marks and no numerals; hands set by `minutes`. */
export function wallClock({ minutes = 7 * 60 + 52 } = {}) {
  const g = new THREE.Group(), rimM = colorMaterial(0x2b2c2e, { roughness: 0.4 }), face = colorMaterial(0xf1efe8, { roughness: 0.6 }), ink = colorMaterial(0x161616, { roughness: 0.5 });
  const R = 0.15;
  g.add(place(mesh(new THREE.TorusGeometry(R, 0.014, 12, 48), rimM), 0, 0, 0.02));
  g.add(place(mesh(new THREE.CylinderGeometry(R, R, 0.03, 48), face), 0, 0, 0.012, H, 0, 0));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, l = i % 3 ? 0.014 : 0.028; g.add(place(mesh(new THREE.BoxGeometry(0.006, l, 0.001), ink), Math.sin(a) * (R - 0.02 - l / 2), Math.cos(a) * (R - 0.02 - l / 2), 0.0285, 0, 0, -a)); }
  const hand = (len, w, a, z) => { const m = mesh(new THREE.BoxGeometry(w, len, 0.0015), ink); m.geometry.translate(0, len / 2 - 0.015, 0); place(m, 0, 0, z, 0, 0, -a); g.add(m); };
  hand(0.085, 0.008, (minutes / 720) * Math.PI * 2, 0.0295); hand(0.12, 0.005, ((minutes % 60) / 60) * Math.PI * 2, 0.0312);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.002 });
  g.add(place(mesh(new THREE.CircleGeometry(R - 0.005, 48), glass, { cast: false }), 0, 0, 0.034));
  return g;
}

/** Surface LED batten (emissive diffuser, userData.fixture). length along x; origin at the ceiling. */
export function ledFixture({ length = 1.22, emissive = 0xfff4e4, intensity = 5 } = {}) {
  const g = new THREE.Group(), housing = colorMaterial(0xe6e6e2, { roughness: 0.5 });
  g.add(place(mesh(rbox(length, 0.045, 0.085, 0.006), housing), 0, -0.0225, 0));
  const lamp = new THREE.Mesh(rbox(length - 0.03, 0.022, 0.065, 0.009), new THREE.MeshStandardMaterial({ color: 0xf2f2f0, emissive, emissiveIntensity: intensity, roughness: 0.6 }));
  lamp.position.set(0, -0.052, 0); lamp.userData.fixture = true; lamp.name = 'fixture'; g.add(lamp);
  g.userData.fixture = true; return g;
}

/** Rectangular plastic laundry basket with slotted sides (white or grey). */
export function laundryBasket({ w = 0.6, d = 0.42, h = 0.28, color = 0xdedcd6, seed = 1 } = {}) {
  const g = new THREE.Group(), m = colorMaterial(color, { roughness: 0.5, wear: 0.4, seed }), t = 0.006;
  g.add(place(mesh(rbox(w - 0.04, t, d - 0.04, 0.003), m), 0, t / 2, 0));
  const side = (len, x, z, ry) => {
    const sg = new THREE.Group(); place(sg, x, 0, z, 0, ry, 0);
    const bars = Math.floor(len / 0.045);
    sg.add(place(mesh(rbox(len, 0.05, t, 0.003), m), 0, 0.025, 0));
    sg.add(place(mesh(rbox(len, 0.05, t * 1.6, 0.004), m), 0, h - 0.025, 0));
    for (let i = 0; i <= bars; i++) sg.add(place(mesh(rbox(0.018, h - 0.1, t, 0.003), m), -len / 2 + 0.01 + i * (len - 0.02) / bars, h / 2, 0));
    for (const y of [0.1, 0.17]) sg.add(place(mesh(rbox(len, 0.012, t, 0.003), m), 0, y, 0));
    g.add(sg);
  };
  side(w, 0, d / 2, 0); side(w, 0, -d / 2, 0); side(d, w / 2, 0, H); side(d, -w / 2, 0, H);
  return g;
}

/** Trigger spray bottle (32 oz), translucent white body, coloured trigger head. */
export function sprayBottle({ color = 0x3f7f6a, seed = 1 } = {}) {
  const g = new THREE.Group(), body = new THREE.MeshPhysicalMaterial({ color: 0xe9ece8, roughness: 0.35, transmission: 0.25, thickness: 0.01, clearcoat: 0.3 });
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.042, 0), new THREE.Vector2(0.045, 0.006), new THREE.Vector2(0.045, 0.16), new THREE.Vector2(0.034, 0.2), new THREE.Vector2(0.015, 0.215), new THREE.Vector2(0.015, 0.235), new THREE.Vector2(0, 0.235)];
  const b = mesh(new THREE.LatheGeometry(pts, 28), body); b.scale.set(1, 1, 0.7); g.add(b);
  const head = colorMaterial(color, { roughness: 0.45 });
  g.add(place(mesh(rbox(0.035, 0.04, 0.075, 0.008), head), 0, 0.255, 0.012));
  g.add(place(mesh(rbox(0.012, 0.05, 0.016, 0.004), head), 0, 0.215, 0.04, 0.25, 0, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 10), colorMaterial(0x222222, { roughness: 0.5 })), 0, 0.26, 0.055, H, 0, 0));
  return g;
}

/** Roll of clear poly bags on a core, lying on its side. */
export function bagRoll({ r = 0.06, len = 0.3 } = {}) {
  const g = new THREE.Group();
  const film = new THREE.MeshPhysicalMaterial({ color: 0xe8eef0, roughness: 0.2, transmission: 0.5, thickness: 0.04, clearcoat: 0.6 });
  g.add(place(mesh(new THREE.CylinderGeometry(r, r, len, 32), film), 0, r, 0, 0, 0, H));
  g.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.022, len + 0.004, 20), colorMaterial(0x9b8163, { roughness: 0.85 })), 0, r, 0, 0, 0, H));
  return g;
}

/** Swing-lid bin (lint and waste), grey. */
export function lintBin({ color = 0x5d6266 } = {}) {
  const g = new THREE.Group(), m = colorMaterial(color, { roughness: 0.5, wear: 0.4, seed: 4 });
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.2, 0.62), new THREE.Vector2(0.205, 0.64), new THREE.Vector2(0.19, 0.64)];
  const body = mesh(new THREE.LatheGeometry(pts, 32), m); body.material = m; g.add(body);
  g.add(place(mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 32), m), 0, 0.66, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 32, 1, false, 0, Math.PI), m), 0, 0.73, 0, 0, 0, 0));
  return g;
}
