// Tote-transfer props: a divided 600 x 400 x 250 tote with hand-holds, polybagged goods, a gravity flow
// lane cart, a belt conveyor that moves by transform only, a parked autonomous cart (plain design),
// fiducial tags, yellow guard rail, a scan tunnel with flap curtains. Origins at the floor / bottom
// centre, metres, +Y up. Pure: seeded, no clock.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place, beam } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, wearMap } from './wear.js';
import { plastic } from './containers.js';

const H = Math.PI / 2;
const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const clean = (g) => { if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const merge = (parts) => mergeGeometries(parts.map(clean));
const bx = (w, h, d, x, y, z, r = 0.0015) => rbox(w, h, d, r, 1).translate(x, y, z);

/** Light-blue and grey tote plastics seen at transfer stations (no maker's colours). */
export const TOTE_PLASTIC = { lightBlue: 0x7fb2c4, paleBlue: 0x9cc3cf, grey: 0x8d9398, darkGrey: 0x5d6368 };

// ---------------------------------------------------------------- divided tote
/**
 * Dimensions of the divided tote. Outer at the rim 0.6 (x) x 0.4 (z) x 0.25 (y). The body sits 10 mm
 * inside the rim; hand-hold openings in both short walls (x = +-0.29), 80 mm wide x 74 mm tall, right
 * under the rim skirt, with a 14 mm grip bar thickening the wall behind the rim above them. The opening
 * is sized for a hand held thumb-up with the fingers curled through it (four knuckles stacked). Dividers: one along x, two across.
 */
export const DIVIDED_TOTE = {
  w: 0.6, d: 0.4, h: 0.25, wall: 0.004, body: { w: 0.58, d: 0.38 },
  hold: { w: 0.08, y0: 0.15, y1: 0.224 }, // opening on the short walls, z in [-w/2, w/2], just under the rim
  dividerH: 0.165,
};

function dividedToteGeometry() {
  return memo('dividedTote', () => {
    const T = DIVIDED_TOTE, t = T.wall, bw = T.body.w, bd = T.body.d, h = T.h, hw = T.hold.w;
    const P = [];
    // floor (with a stacking foot band underneath)
    P.push(bx(bw - 0.004, 0.005, bd - 0.004, 0, 0.0145, 0));
    for (const s of [-1, 1]) { P.push(bx(bw - 0.03, 0.012, 0.006, 0, 0.006, s * (bd / 2 - 0.018))); P.push(bx(0.006, 0.012, bd - 0.03, s * (bw / 2 - 0.018), 0.006, 0)); }
    // long walls (z = +-bd/2), from the floor up to the rim
    for (const s of [-1, 1]) P.push(bx(bw, h - 0.012, t, 0, 0.012 + (h - 0.012) / 2, s * (bd / 2 - t / 2)));
    // short walls with the hand-hold opening
    const y0 = T.hold.y0, y1 = T.hold.y1;
    for (const s of [-1, 1]) {
      const x = s * (bw / 2 - t / 2), side = (bd - 2 * t - hw) / 2;
      P.push(bx(t, y0 - 0.012, bd - 2 * t, x, 0.012 + (y0 - 0.012) / 2, 0));
      P.push(bx(t, h - y1, bd - 2 * t, x, y1 + (h - y1) / 2, 0));
      for (const k of [-1, 1]) P.push(bx(t, y1 - y0, side, x, (y0 + y1) / 2, k * (hw / 2 + side / 2)));
      // grip bar: the wall thickens inward above the opening, and a lip frames the opening outside
      P.push(bx(0.014, 0.016, hw + 0.03, x - s * 0.009, y1 + 0.008, 0, 0.003));
      P.push(bx(0.006, 0.006, hw + 0.026, x + s * 0.004, y0 - 0.003, 0, 0.002));
      for (const k of [-1, 1]) P.push(bx(0.006, y1 - y0 + 0.012, 0.006, x + s * 0.004, (y0 + y1) / 2, k * (hw / 2 + 0.003), 0.002));
    }
    // rim: top ring out to the nominal outer size, and a 22 mm skirt
    const ring = (w, d, y, hh, th) => { for (const s of [-1, 1]) { P.push(bx(w, hh, th, 0, y, s * (d / 2 - th / 2))); P.push(bx(th, hh, d - 2 * th, s * (w / 2 - th / 2), y, 0)); } };
    ring(T.w, T.d, h - 0.002, 0.004, 0.012); // flat top of the rim (12 mm wide)
    ring(T.w, T.d, h - 0.013, 0.022, 0.003); // outer skirt
    // vertical ribs on the body, out to the skirt line (stop under the skirt)
    const ribH = h - 0.024 - 0.016;
    for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) P.push(bx(0.004, ribH, 0.008, i * 0.075, 0.016 + ribH / 2, s * (bd / 2 + 0.004)));
    for (const s of [-1, 1]) for (const z of [-0.155, -0.105, 0.105, 0.155]) P.push(bx(0.008, y0 - 0.022, 0.004, s * (bw / 2 + 0.004), 0.016 + (y0 - 0.022) / 2, z));
    // corner posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(bx(0.012, h - 0.03, 0.012, sx * (bw / 2 - 0.001), 0.012 + (h - 0.03) / 2, sz * (bd / 2 - 0.001), 0.004));
    return merge(P);
  });
}
/** Far version (racking, background stacks): plain walls, rim and a few ribs; dark patches for the hand-holds. */
function dividedToteLow() {
  return memo('dividedToteLow', () => {
    const T = DIVIDED_TOTE, t = 0.004, bw = T.body.w, bd = T.body.d, h = T.h, B = (w, hh, d, x, y, z) => new THREE.BoxGeometry(w, hh, d).translate(x, y, z);
    const P = [B(bw, 0.006, bd, 0, 0.012, 0)];
    for (const s of [-1, 1]) { P.push(B(bw, h, t, 0, h / 2, s * (bd / 2 - t / 2))); P.push(B(t, h, bd, s * (bw / 2 - t / 2), h / 2, 0)); }
    for (const s of [-1, 1]) { P.push(B(T.w, 0.022, 0.006, 0, h - 0.011, s * (T.d / 2 - 0.003))); P.push(B(0.006, 0.022, T.d, s * (T.w / 2 - 0.003), h - 0.011, 0)); }
    for (const s of [-1, 1]) for (let i = -3; i <= 3; i += 2) P.push(B(0.004, h - 0.04, 0.008, i * 0.075, (h - 0.04) / 2 + 0.014, s * (bd / 2 + 0.004)));
    return merge(P);
  });
}
function dividedToteLowHolds() {
  return memo('dividedToteLowHolds', () => {
    const T = DIVIDED_TOTE, P = [];
    for (const s of [-1, 1]) P.push(new THREE.BoxGeometry(0.001, T.hold.y1 - T.hold.y0, T.hold.w).translate(s * (T.body.w / 2 + 0.0008), (T.hold.y0 + T.hold.y1) / 2, 0));
    return merge(P);
  });
}
function dividerGeometry() {
  return memo('toteDividers', () => {
    const T = DIVIDED_TOTE, dh = T.dividerH - 0.017, y = 0.017 + dh / 2, iw = T.body.w - 2 * T.wall - 0.002, id = T.body.d - 2 * T.wall - 0.002;
    const P = [bx(iw, dh, 0.003, 0, y, 0, 0.001)];
    for (const x of [-0.095, 0.095]) P.push(bx(0.003, dh, id, x, y, 0, 0.001));
    // finger notches: a darker top edge strip is enough at this size; a rounded top bead stiffens the edge
    P.push(bx(iw, 0.004, 0.005, 0, T.dividerH, 0, 0.002));
    for (const x of [-0.095, 0.095]) P.push(bx(0.005, 0.004, id, x, T.dividerH, 0, 0.002));
    return merge(P);
  });
}

const BAG = {
  clear: () => new THREE.MeshPhysicalMaterial({ color: 0xe9ecee, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }),
  grey: () => new THREE.MeshPhysicalMaterial({ color: 0x6f7377, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
  black: () => new THREE.MeshPhysicalMaterial({ color: 0x232527, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
  white: () => new THREE.MeshPhysicalMaterial({ color: 0xd8d6d0, roughness: 0.6, clearcoat: 0.2 }),
  navy: () => new THREE.MeshPhysicalMaterial({ color: 0x2c3a52, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3 }),
  kraft: () => new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.85 }),
  labelW: () => new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.6 }),
};
const bagMats = () => memo('bagMats', () => Object.fromEntries(Object.entries(BAG).map(([k, f]) => { const m = f(); m.name = 'bag:' + k; return [k, m]; })));

/** A soft polybag: a flattened, slightly pillowed rounded box, sagging corners (geometry built once per seed). */
export function bagGeometry(w, h, d, seed) {
  const g = rbox(w, h, d, Math.min(h * 0.48, 0.02), 3), p = g.attributes.position, r = rng(seed);
  const k1 = r.range(-0.5, 0.5), k2 = r.range(-0.5, 0.5);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), y = p.getY(i), z = p.getZ(i) / (d / 2);
    const pillow = 1 - 0.35 * (x * x) - 0.35 * (z * z); // thinner toward the edges
    p.setY(i, y * Math.max(0.35, pillow) + h * 0.06 * (k1 * x + k2 * z) * (y > 0 ? 1 : 0));
  }
  g.computeVertexNormals(); return g;
}

/**
 * Goods in the six cells of a divided tote: polybags (frosted clear, white, grey, black, navy),
 * now and then a small kraft carton, many with a white label patch (raised 0.6 mm). endMax caps the
 * goods in the two end cell columns (bottom frame), so fingers through the hand-holds have room.
 * Returns a Group of merged meshes (one per material). fill 0..1 is how full the cells are.
 */
export function toteGoods({ seed = 1, fill = 0.7, endMax = 1, low = false } = {}) {
  return memo(`goods:${seed}:${fill}:${endMax}:${low}`, () => {
    const r = rng(seed * 31 + 7), mats = bagMats(), by = new Map();
    const add = (k, g) => { if (!by.has(k)) by.set(k, []); by.get(k).push(g); };
    const floor = 0.017;
    for (const cx of [-0.19, 0, 0.19]) for (const cz of [-0.094, 0.094]) {
      if (r() > fill + 0.2) continue;
      let y = floor;
      // stack bags until the cell is filled to its level (fill 1: near the rim; end cells capped by endMax)
      const level = Math.min(DIVIDED_TOTE.h - 0.03, cx !== 0 ? endMax : 1, 0.05 + fill * r.range(0.12, 0.17));
      for (let i = 0; i < 6 && y < level - 0.02; i++) {
        const kind = r() < 0.12 ? 'kraft' : r.pick(['clear', 'clear', 'grey', 'black', 'navy', 'white']);
        const cap = Math.min(DIVIDED_TOTE.h - 0.03, cx !== 0 ? endMax : 1); // goods stay under the rim (end cells: under endMax)
        if (cap - y < 0.028) break;
        const w = r.range(0.13, 0.158), d = r.range(0.12, 0.16), hh = Math.min(cap - y, kind === 'kraft' ? r.range(0.05, 0.08) : r.range(0.035, 0.085));
        const bseed = Math.floor(r() * 1e6);
        const geo = kind === 'kraft' || low ? (low ? new THREE.BoxGeometry(Math.min(w, 0.15), hh, Math.min(d, 0.14)) : rbox(Math.min(w, 0.15), hh, Math.min(d, 0.14), 0.002, 1)) : bagGeometry(w, hh, d, bseed);
        const ry = r.range(-0.18, 0.18), tilt = r.range(-0.08, 0.08);
        const M = new THREE.Matrix4().compose(new THREE.Vector3(cx + r.range(-0.007, 0.007), y + hh / 2, cz + r.range(-0.007, 0.007)), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, ry, -tilt * 0.6)), new THREE.Vector3(1, 1, 1));
        add(kind, geo.clone().applyMatrix4(M));
        if (r() < 0.6) { // label patch on top
          const lab = new THREE.BoxGeometry(0.07, 0.0008, 0.05).translate(r.range(-0.03, 0.03), hh / 2 + 0.001, r.range(-0.03, 0.03));
          add('labelW', lab.applyMatrix4(M));
        }
        y += hh * 0.82; // bags settle into each other
      }
    }
    const g = new THREE.Group();
    for (const [k, geos] of by) g.add(mesh(merge(geos), mats[k]));
    return g;
  }).clone();
}

/**
 * Divided tote (600 x 400 x 250) with hand-holds in the short walls. Origin at the bottom centre,
 * long side along x. color: hex; goods: false or {seed, fill}; dividers: true/false.
 */
export function dividedTote({ color = TOTE_PLASTIC.lightBlue, wear = 0.35, seed = 1, goods = { seed: 1, fill: 0.7 }, dividers = true, low = false } = {}) {
  const g = new THREE.Group(), mat = plastic(color, { wear, seed: seed % 5 + 1 });
  g.add(mesh(low ? dividedToteLow() : dividedToteGeometry(), mat));
  if (low) g.add(mesh(dividedToteLowHolds(), colorMaterial(0x1d2124, { roughness: 0.8 }), { cast: false }));
  if (dividers) g.add(mesh(dividerGeometry(), mat));
  if (goods) g.add(toteGoods({ ...goods, low }));
  g.userData.size = { w: DIVIDED_TOTE.w, d: DIVIDED_TOTE.d, h: DIVIDED_TOTE.h };
  return g;
}

/** A leaning, not-quite-neat stack of divided totes; the top one may hold goods. */
export function toteStack({ n = 4, color = TOTE_PLASTIC.lightBlue, seed = 1, topGoods = 0.5, mixed = false, low = false } = {}) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const col = mixed && r() < 0.3 ? TOTE_PLASTIC.grey : color;
    const top = i === n - 1;
    const t = dividedTote({ color: col, seed: seed * 10 + i, goods: top && topGoods > 0 ? { seed: seed * 10 + i, fill: topGoods } : false, dividers: top || (!low && r() < 0.3), low });
    place(t, r.range(-0.012, 0.012), i * (DIVIDED_TOTE.h - 0.004), r.range(-0.01, 0.01), 0, r.range(-0.035, 0.035), 0);
    g.add(t);
  }
  return g;
}

// ---------------------------------------------------------------- fiducial tags
/** Square fiducial tag (a black-bordered 6 x 6 bit pattern on white), 1.5 mm plate. size = outer edge. */
export function fiducialTag({ size = 0.12, seed = 1 } = {}) {
  const mat = memo('tagMat:' + seed, () => {
    const N = 10, px = 16, c = document.createElement('canvas'); c.width = c.height = N * px;
    const x = c.getContext('2d'), r = rng(seed * 97 + 5);
    x.fillStyle = '#f2f2ee'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#121212'; x.fillRect(px, px, (N - 2) * px, (N - 2) * px);
    x.fillStyle = '#f2f2ee';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (r() < 0.5) x.fillRect((2 + i) * px, (2 + j) * px, px, px);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
  });
  const back = colorMaterial(0xe8e8e2, { roughness: 0.6 });
  const g = new THREE.Group();
  g.add(place(mesh(rbox(size, size, 0.0015, 0.001, 1), back), 0, 0, 0.00075));
  g.add(place(mesh(new THREE.PlaneGeometry(size * 0.98, size * 0.98), mat, { cast: false }), 0, 0, 0.0021));
  return g; // faces +z, origin on the mounting surface
}

// ---------------------------------------------------------------- guard rail
/** Yellow floor-anchored guard rail along x from x0 to x1: posts on base plates, two rails. */
export function guardRail({ x0 = 0, x1 = 3, posts = 1.5, height = 1.0, wear = 0.6, seed = 1 } = {}) {
  const g = new THREE.Group(), y = colorMaterial(0xd6a925, { roughness: 0.55, metalness: 0.1, wear, seed }), bolt = colorMaterial(0x8d9296, { roughness: 0.4, metalness: 0.8 });
  const n = Math.max(1, Math.round((x1 - x0) / posts)), step = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * step;
    g.add(place(mesh(rbox(0.1, height, 0.1, 0.006, 1), y), x, height / 2 + 0.01, 0));
    g.add(place(mesh(rbox(0.2, 0.012, 0.2, 0.003, 1), y), x, 0.006, 0));
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 6), bolt), x + a * 0.075, 0.015, b * 0.075));
    g.add(place(mesh(rbox(0.11, 0.008, 0.11, 0.003, 1), y), x, height + 0.014, 0));
  }
  for (const ry of [0.42, height - 0.08]) g.add(place(mesh(rbox(x1 - x0, 0.1, 0.06, 0.006, 1), y), (x0 + x1) / 2, ry, 0));
  return g;
}

// ---------------------------------------------------------------- gravity flow lane cart
/**
 * Mobile gravity-flow cart along x: an upper feed lane (rollers, falling toward +x by `slope`) ending in a
 * stop bar at x1, a lower return lane falling the other way, side guides, casters, push handle.
 * top = roller top at x1; rr = roller radius (pick it so a tote pitch turns a roller a whole number of
 * times, for a seamless loop). The return lane is recessed 3 cm toward +z. Returns { group, rollers (dynamic, rotate by setRoll), laneY(x), slope, setRoll }.
 */
export function flowLaneCart({ x0 = -2.0, x1 = 0.3, z = 0.56, width = 0.46, top = 0.75, slope = 0.03, rr = 0.019, seed = 1 } = {}) {
  const g = new THREE.Group(), m = materials(), r = rng(seed);
  const frameM = colorMaterial(0x3d4246, { roughness: 0.5, metalness: 0.3, wear: 0.5, seed: 4 });
  const guideM = colorMaterial(0x9aa1a6, { roughness: 0.35, metalness: 0.8, wear: 0.4, seed: 6 });
  const len = x1 - x0, ang = Math.atan(slope);
  const laneY = (x) => top + (x1 - x) * slope;
  // feed lane: two side channels, rollers between
  const lane = new THREE.Group(); lane.position.set((x0 + x1) / 2, laneY((x0 + x1) / 2) - rr, z); lane.rotation.z = -ang; g.add(lane);
  for (const s of [-1, 1]) {
    lane.add(place(mesh(rbox(len, 0.06, 0.004, 0.001, 1), frameM), 0, 0.0, s * (width / 2 + 0.002)));
    lane.add(place(mesh(rbox(len, 0.004, 0.03, 0.001, 1), frameM), 0, -0.028, s * (width / 2 - 0.013)));
    // side guides: angle strip a few cm above the rollers
    lane.add(place(mesh(rbox(len - 0.1, 0.03, 0.004, 0.001, 1), guideM), -0.03, 0.05, s * (width / 2 + 0.03)));
    for (let x = -len / 2 + 0.2; x < len / 2; x += 0.6) lane.add(place(mesh(rbox(0.02, 0.05, 0.03, 0.002, 1), guideM), x, 0.03, s * (width / 2 + 0.016)));
  }
  // stop bar at the pick end, standing about 30 mm over the rollers
  lane.add(place(mesh(rbox(0.03, 0.08, width - 0.12, 0.004, 1), colorMaterial(0xd6a925, { roughness: 0.5, wear: 0.7, seed: 3 })), len / 2 + 0.005, 0.01 + rr, 0));
  const rollerGeo = new THREE.CylinderGeometry(rr, rr, width - 0.008, 18, 1).rotateX(H);
  const pitch = 0.1, n = Math.floor((len - 0.06) / pitch), xs = [];
  const rollers = new THREE.InstancedMesh(rollerGeo, m.roller, n); rollers.castShadow = rollers.receiveShadow = true; rollers.userData.dynamic = true;
  for (let i = 0; i < n; i++) xs.push(-len / 2 + 0.05 + i * pitch);
  lane.add(rollers);
  const q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3();
  function setRoll(d) { // d: distance travelled by what rides on the rollers (+x)
    for (let i = 0; i < n; i++) { q.setFromAxisAngle(axis, -d / rr + i * 0.7); rollers.setMatrixAt(i, M4.compose(p.set(xs[i], 0, 0), q, one)); }
    rollers.instanceMatrix.needsUpdate = true;
  }
  setRoll(0);
  // return lane underneath (empties go back toward -x), falls the other way, recessed 6 cm from the front
  const retY = 0.36, ret = new THREE.Group(); ret.position.set((x0 + x1) / 2 - 0.05, retY, z + 0.03); ret.rotation.z = ang; g.add(ret);
  for (const s of [-1, 1]) ret.add(place(mesh(rbox(len - 0.1, 0.05, 0.004, 0.001, 1), frameM), 0, 0, s * (width / 2 - 0.03)));
  const retRollers = new THREE.InstancedMesh(rollerGeo, m.roller, Math.floor((len - 0.2) / 0.12)); retRollers.castShadow = retRollers.receiveShadow = true;
  for (let i = 0; i < retRollers.count; i++) retRollers.setMatrixAt(i, M4.compose(p.set(-len / 2 + 0.1 + i * 0.12, 0.01, 0), q.setFromAxisAngle(axis, i * 1.3), new THREE.Vector3(1, 1, 0.88)));
  ret.add(retRollers);
  // uprights, braces, casters
  const legX = [x0 + 0.08, (x0 + x1) / 2, x1 - 0.08];
  for (const x of legX) for (const s of [-1, 1]) {
    const lz = z + s * (width / 2 - 0.01);
    g.add(place(mesh(rbox(0.035, laneY(x) - 0.17, 0.035, 0.003, 1), frameM), x, 0.13 + (laneY(x) - 0.17) / 2, lz));
    const c = new THREE.Group(); place(c, x, 0, lz, 0, r.range(-0.6, 0.6), 0);
    c.add(place(mesh(rbox(0.07, 0.008, 0.07, 0.002, 1), frameM), 0, 0.125, 0));
    for (const k of [-1, 1]) c.add(place(mesh(rbox(0.005, 0.07, 0.035, 0.001, 1), frameM), k * 0.02, 0.085, -0.01));
    c.add(place(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 22).rotateZ(H), m.rubber), 0, 0.05, -0.015));
    c.add(place(mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.034, 16).rotateZ(H), colorMaterial(0x9aa1a6, { roughness: 0.4, metalness: 0.7 })), 0, 0.05, -0.015));
    g.add(c);
  }
  for (const x of legX) g.add(place(mesh(rbox(0.03, 0.03, width, 0.003, 1), frameM), x, 0.16, z));
  g.add(place(mesh(rbox(len - 0.1, 0.03, 0.03, 0.003, 1), frameM), (x0 + x1) / 2, 0.16, z + width / 2 - 0.01));
  g.add(place(mesh(rbox(len - 0.1, 0.03, 0.03, 0.003, 1), frameM), (x0 + x1) / 2, 0.16, z - width / 2 + 0.01));
  // push handle at the far end
  for (const s of [-1, 1]) g.add(beam(guideM, [x0 + 0.02, laneY(x0) - 0.05, z + s * 0.18], [x0 - 0.06, laneY(x0) + 0.25, z + s * 0.18], 0.025));
  g.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.4, 14).rotateX(H), m.rubber), x0 - 0.06, laneY(x0) + 0.26, z));
  return { group: g, rollers, setRoll, laneY, slope, angle: ang, top, x0, x1, z, width };
}

// ---------------------------------------------------------------- belt conveyor (moves by transform)
/**
 * Belt conveyor along z from z0 (head, near) to z1 (tail, far), belt top at `top`. The belt surface is a
 * static 8 mm slab; motion shows through what rides on it and the drums and return rollers, which turn by
 * transform (setTravel(d), d = belt travel toward -z). Side channels, legs with foot plates every ~1.8 m.
 */
export function beltLine({ x = 1, z0 = 0.5, z1 = -6, width = 0.5, top = 0.8, seed = 1, legsAt = null, drumR = 0.045, returnR = 0.024 } = {}) {
  const g = new THREE.Group(), m = materials(), len = z0 - z1, zc = (z0 + z1) / 2;
  const frameM = colorMaterial(0x9ea4a8, { roughness: 0.45, metalness: 0.35, wear: 0.45, seed: seed + 1 });
  const beltM = colorMaterial(0x26282a, { roughness: 0.78, wear: 0.5, seed: seed + 2 });
  g.add(place(mesh(rbox(width - 0.03, 0.008, len - 2 * drumR, 0.003, 1), beltM), x, top - 0.004, zc)); // carrying side
  g.add(place(mesh(rbox(width - 0.03, 0.008, len - 2 * drumR, 0.003, 1), beltM), x, top - 2 * drumR - 0.004, zc)); // return side
  // belt wrapping around the drums: half-tubes (static), the drums inside them turn
  for (const [zz, s] of [[z0 - drumR, 1], [z1 + drumR, -1]]) {
    const wrapG = new THREE.CylinderGeometry(drumR + 0.004, drumR + 0.004, width - 0.03, 24, 1, true, s > 0 ? 0 : Math.PI, Math.PI).rotateZ(H);
    const w = mesh(wrapG, beltM); w.material = beltM; place(w, x, top - drumR - 0.004, zz); g.add(w);
  }
  // side channels (C-section: web + two flanges), with a low side guide above the belt
  for (const s of [-1, 1]) {
    const cx = x + s * (width / 2 + 0.004);
    g.add(place(mesh(rbox(0.004, 0.14, len, 0.001, 1), frameM), cx, top - 0.06, zc));
    g.add(place(mesh(rbox(0.03, 0.004, len, 0.001, 1), frameM), cx - s * 0.013, top - 0.128, zc));
    g.add(place(mesh(rbox(0.02, 0.004, len, 0.001, 1), frameM), cx - s * 0.008, top + 0.008, zc));
    g.add(place(mesh(rbox(0.004, 0.035, len - 0.2, 0.001, 1), frameM), cx + s * 0.006, top + 0.045, zc - 0.05));
    for (let zz = z0 - 0.15; zz > z1 + 0.1; zz -= 0.9) g.add(place(mesh(rbox(0.012, 0.05, 0.02, 0.002, 1), frameM), cx + s * 0.006, top + 0.02, zz));
  }
  // legs (H-frames) with foot plates and anchors
  const legs = legsAt ?? (() => { const a = []; for (let zz = z0 - 0.35; zz > z1 + 0.2; zz -= 1.8) a.push(zz); a.push(z1 + 0.3); return a; })();
  for (const zz of legs) {
    for (const s of [-1, 1]) {
      g.add(place(mesh(rbox(0.05, top - 0.13, 0.05, 0.003, 1), frameM), x + s * (width / 2 - 0.02), (top - 0.13) / 2 + 0.01, zz));
      g.add(place(mesh(rbox(0.12, 0.01, 0.12, 0.002, 1), frameM), x + s * (width / 2 - 0.02), 0.005, zz));
    }
    g.add(place(mesh(rbox(width - 0.04, 0.04, 0.04, 0.003, 1), frameM), x, 0.25, zz));
  }
  // turning parts: drums at each end, return rollers under
  const dyn = new THREE.Group(); dyn.userData.dynamic = true; g.add(dyn);
  const drumGeo = new THREE.CylinderGeometry(drumR, drumR, width - 0.02, 24).rotateZ(H);
  const spin = [];
  for (const zz of [z0 - drumR, z1 + drumR]) {
    const d = new THREE.Group(); place(d, x, top - drumR - 0.004, zz); dyn.add(d);
    d.add(mesh(drumGeo, m.roller));
    for (const s of [-1, 1]) d.add(place(mesh(rbox(0.006, 0.05, 0.012, 0.001, 1), m.blackPlastic), s * (width / 2 - 0.012), 0, 0)); // a key on the end face shows it turning
    spin.push({ o: d, r: drumR });
  }
  for (let zz = z0 - 0.6; zz > z1 + 0.4; zz -= 1.2) {
    const d = new THREE.Group(); place(d, x, top - 2 * drumR - 0.008 - returnR, zz); dyn.add(d);
    d.add(mesh(new THREE.CylinderGeometry(returnR, returnR, width - 0.03, 16).rotateZ(H), m.roller));
    d.add(place(mesh(rbox(0.006, returnR * 1.2, 0.008, 0.001, 1), m.blackPlastic), width / 2 - 0.012, 0, 0));
    for (const s of [-1, 1]) g.add(place(mesh(rbox(0.004, 0.04, 0.03, 0.001, 1), frameM), x + s * (width / 2 - 0.006), top - 2 * drumR - 0.02, zz));
    spin.push({ o: d, r: returnR, sign: -1 });
  }
  // drive: gear motor at the tail drum, outboard
  const mot = new THREE.Group(); place(mot, x + width / 2 + 0.09, top - drumR - 0.004, z1 + drumR); g.add(mot);
  mot.add(place(mesh(rbox(0.11, 0.13, 0.13, 0.008, 2), colorMaterial(0x4a5157, { roughness: 0.5, metalness: 0.3 })), 0, 0, 0));
  mot.add(place(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 24).rotateZ(H), colorMaterial(0x4a5157, { roughness: 0.5, metalness: 0.3 })), 0.14, -0.02, 0));
  function setTravel(d) { for (const s of spin) s.o.rotation.x = -(s.sign ?? 1) * d / s.r; }
  setTravel(0);
  return { group: g, setTravel, top, x, width, z0, z1 };
}

// ---------------------------------------------------------------- photo-eye sensor on a bracket
export function photoEye() {
  const g = new THREE.Group(), br = colorMaterial(0x9ea4a8, { roughness: 0.4, metalness: 0.6 });
  g.add(place(mesh(rbox(0.004, 0.09, 0.03, 0.001, 1), br), 0, 0.045, 0));
  g.add(place(mesh(rbox(0.03, 0.045, 0.02, 0.004, 2), colorMaterial(0x2b2d30, { roughness: 0.45 })), -0.017, 0.07, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 14).rotateZ(H), new THREE.MeshPhysicalMaterial({ color: 0x0a0b0c, roughness: 0.05, clearcoat: 1 })), -0.033, 0.072, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.002, 10), new THREE.MeshStandardMaterial({ color: 0xd08a20, emissive: 0xd08a20, emissiveIntensity: 1.2 })), -0.017, 0.0935, 0.004));
  const cable = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.017, 0.048, 0), new THREE.Vector3(-0.02, 0.0, 0.01), new THREE.Vector3(-0.005, -0.06, 0.02)]), 8, 0.0025, 6), materials().rubber);
  g.add(cable);
  return g;
}

// ---------------------------------------------------------------- parked autonomous cart (plain design)
/**
 * A plain autonomous mobile cart: a low dark drive base with bumpers and a sensor window, four black
 * posts carrying a tote shelf at ~0.76 m and a top frame at ~1.3 m, a tablet on an arm, a red emergency
 * stop on a yellow housing, a green LED strip along the shelf edge, a fiducial tag. Faces +x (driving
 * direction), origin at the floor centre. Returns { group, shelfY, topY, size }.
 */
export function autonomousCart({ seed = 1, w = 0.95, d = 0.6 } = {}) {
  const g = new THREE.Group(), m = materials();
  const dark = colorMaterial(0x23262a, { roughness: 0.5, wear: 0.5, seed: seed + 11 }), frame = colorMaterial(0x16181a, { roughness: 0.45, metalness: 0.4, wear: 0.4, seed: seed + 12 });
  const grey = colorMaterial(0x50555a, { roughness: 0.55 });
  const baseH = 0.3, shelfY = 0.76, topY = 1.3;
  g.add(place(mesh(rbox(w, baseH - 0.04, d, 0.03, 3), dark), 0, 0.04 + (baseH - 0.04) / 2, 0));
  // bumpers and a dark sensor window band front and back
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(0.03, 0.07, d - 0.06, 0.012, 2), m.rubber), s * (w / 2 + 0.01), 0.1, 0));
    g.add(place(mesh(rbox(0.004, 0.035, d * 0.6, 0.001, 1), new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.08, clearcoat: 1 })), s * (w / 2 - 0.0005), 0.2, 0));
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(place(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 20).rotateX(H), m.rubber), sx * (w / 2 - 0.13), 0.045, sz * (d / 2 - 0.04)));
  // posts, shelf deck, top frame
  const px = w / 2 - 0.04, pz = d / 2 - 0.04;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(place(mesh(rbox(0.04, topY - baseH, 0.04, 0.004, 1), frame), sx * px, baseH + (topY - baseH) / 2, sz * pz));
  g.add(place(mesh(rbox(w - 0.02, 0.025, d - 0.02, 0.004, 1), grey), 0, shelfY - 0.0125, 0));
  for (const s of [-1, 1]) g.add(place(mesh(rbox(w, 0.03, 0.03, 0.004, 1), frame), 0, shelfY - 0.03, s * pz));
  for (const s of [-1, 1]) { g.add(place(mesh(rbox(w, 0.035, 0.04, 0.004, 1), frame), 0, topY, s * pz)); g.add(place(mesh(rbox(0.04, 0.035, d, 0.004, 1), frame), s * px, topY, 0)); }
  // a shelf lip and a green LED strip in an aluminium channel along the front shelf edge (+x)
  g.add(place(mesh(rbox(0.012, 0.03, d - 0.08, 0.002, 1), frame), w / 2 - 0.02, shelfY + 0.01, 0));
  g.add(place(mesh(rbox(0.012, 0.018, d - 0.12, 0.002, 1), m.alu), w / 2 - 0.003, shelfY - 0.03, 0));
  g.add(place(mesh(rbox(0.006, 0.008, d - 0.14, 0.002, 1), new THREE.MeshStandardMaterial({ color: 0x3fd07a, emissive: 0x3fd07a, emissiveIntensity: 2.2, roughness: 0.4 })), w / 2 + 0.003, shelfY - 0.03, 0));
  // tablet on an arm, angled up, at the +z front corner
  const tab = new THREE.Group(); place(tab, w / 2 - 0.12, topY - 0.22, d / 2 + 0.02, 0, 0, 0); g.add(tab);
  tab.add(place(mesh(rbox(0.03, 0.12, 0.03, 0.004, 1), frame), 0, 0.0, -0.03));
  const scr = new THREE.Group(); place(scr, 0, 0.08, 0, -0.35, 0, 0); tab.add(scr);
  scr.add(mesh(rbox(0.25, 0.17, 0.016, 0.01, 2), frame));
  scr.add(place(mesh(rbox(0.22, 0.14, 0.002, 0.001, 1), new THREE.MeshStandardMaterial({ color: 0x1a2530, emissive: 0x2a4258, emissiveIntensity: 0.9, roughness: 0.15 })), 0, 0, 0.008));
  // pictogram blocks on the screen (no text): a bar and three tiles
  const ui = new THREE.MeshStandardMaterial({ color: 0x9fb7c9, emissive: 0x9fb7c9, emissiveIntensity: 0.8 });
  scr.add(place(mesh(new THREE.BoxGeometry(0.18, 0.016, 0.001), ui), 0, 0.045, 0.0096));
  for (let i = 0; i < 3; i++) scr.add(place(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.001), new THREE.MeshStandardMaterial({ color: [0x4f8f6a, 0x6a7a88, 0x6a7a88][i], emissive: [0x4f8f6a, 0x47525c, 0x47525c][i], emissiveIntensity: 0.9 })), -0.06 + i * 0.06, -0.015, 0.0096));
  // emergency stop: yellow housing with a red mushroom head, on the +z face of the base near the front
  const es = new THREE.Group(); place(es, w / 2 - 0.12, baseH + 0.04, d / 2 - 0.08); g.add(es);
  es.add(place(mesh(rbox(0.07, 0.06, 0.07, 0.008, 2), colorMaterial(0xd6a925, { roughness: 0.5 })), 0, 0, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 24), new THREE.MeshPhysicalMaterial({ color: 0xa31d16, roughness: 0.3, clearcoat: 0.6 })), 0, 0.04, 0));
  // status light ring on the base corner, fiducial tag on the base side, charging contacts
  g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 18), new THREE.MeshStandardMaterial({ color: 0x3fd07a, emissive: 0x3fd07a, emissiveIntensity: 1.6 })), -w / 2 + 0.08, baseH + 0.006, -d / 2 + 0.08));
  const tag = fiducialTag({ size: 0.1, seed: seed + 40 }); place(tag, 0.18, 0.17, d / 2, 0, 0, 0); g.add(tag);
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.004, 0.02, 0.06, 0.001, 1), m.alu), -w / 2 - 0.002, 0.12, s * 0.05));
  // the cart's own laminated instruction card: blocks only
  const card = new THREE.Group(); place(card, -w / 2 + 0.03, topY - 0.16, d / 2 + 0.001); g.add(card);
  card.add(mesh(rbox(0.12, 0.17, 0.0015, 0.001, 1), colorMaterial(0xeeece4, { roughness: 0.3, clearcoat: 0.5 })));
  [0xd6a925, 0x23262a, 0x7a8288, 0x7a8288, 0x7a8288].forEach((c, i) => card.add(place(mesh(new THREE.BoxGeometry(i < 2 ? 0.09 : 0.08, i ? 0.008 : 0.02, 0.0008), colorMaterial(c)), 0, 0.06 - i * 0.025, 0.0012)));
  return { group: g, shelfY, topY, size: { w, d } };
}

// ---------------------------------------------------------------- scan tunnel with flap curtains
/**
 * Sheet-metal tunnel over a conveyor running along -z (entry at z = 0, local). Inner clear height `ih`.
 * Rubber flap strips hang at the entry; setFlaps(k) swings them open (k 0..1, by transform).
 */
export function scanTunnel({ width = 0.62, ih = 0.36, length = 0.9, beltTop = 0.8 } = {}) {
  const g = new THREE.Group(), sheet = colorMaterial(0xb9bec2, { roughness: 0.45, metalness: 0.5, wear: 0.4, seed: 21 }), dark = colorMaterial(0x2c2f33, { roughness: 0.5 });
  const y0 = beltTop + 0.01, wt = 0.004;
  for (const s of [-1, 1]) g.add(place(mesh(rbox(wt, ih + 0.08, length, 0.001, 1), sheet), s * (width / 2 + 0.03), y0 + (ih + 0.08) / 2 - 0.06, -length / 2));
  g.add(place(mesh(rbox(width + 0.07, wt, length, 0.001, 1), sheet), 0, y0 + ih + 0.02, -length / 2));
  g.add(place(mesh(rbox(width * 0.7, 0.12, length * 0.5, 0.01, 2), dark), 0, y0 + ih + 0.08, -length / 2)); // scanner head housing
  g.add(place(mesh(rbox(width + 0.08, 0.05, 0.02, 0.003, 1), sheet), 0, y0 + ih - 0.005, 0.0)); // entry header
  const flaps = [], fm = colorMaterial(0x1e2022, { roughness: 0.7 }), n = 6, fw = (width + 0.04) / n;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Group(); place(p, -width / 2 - 0.02 + fw * (i + 0.5), y0 + ih - 0.03, -0.012); p.userData.dynamic = true; g.add(p);
    p.add(place(mesh(rbox(fw - 0.004, ih - 0.04, 0.003, 0.001, 1), fm), 0, -(ih - 0.04) / 2, 0));
    flaps.push(p);
  }
  function setFlaps(k, lateral = 0) { flaps.forEach((p, i) => { p.rotation.x = -k * 1.1 * (1 - 0.1 * Math.abs(i - 2.5)); p.rotation.z = lateral * 0.05 * (i - 2.5); }); }
  return { group: g, setFlaps };
}
