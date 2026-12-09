// Wire shelving and pallet racking. Origins at the floor; units face +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { colorMaterial } from './wear.js';

const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const geoCache = new Map();
const cachedGeo = (key, f) => { if (!geoCache.has(key)) geoCache.set(key, f()); return geoCache.get(key); };

/** Finish of wire shelving: epoxy white, chrome, or black. */
export function wireFinish(kind = 'white') {
  return { white: colorMaterial(0xe4e4df, { roughness: 0.42, clearcoat: 0.3 }), chrome: colorMaterial(0xd0d4d8, { roughness: 0.22, metalness: 1 }), black: colorMaterial(0x2a2b2d, { roughness: 0.45 }) }[kind];
}

/** One wire deck (w x d) as merged geometry: frame, truss wires underneath, deck wires on top. */
function wireDeck(w, d) {
  return cachedGeo(`deck:${w}:${d}`, () => {
    const parts = [], rod = (len, r = 0.0025) => new THREE.CylinderGeometry(r, r, len, 5, 1);
    for (const z of [-d / 2, d / 2]) parts.push(rod(w, 0.004).rotateZ(Math.PI / 2).translate(0, 0, z), rod(w, 0.004).rotateZ(Math.PI / 2).translate(0, -0.025, z));
    for (const x of [-w / 2, w / 2]) parts.push(rod(d, 0.004).rotateX(Math.PI / 2).translate(x, 0, 0));
    for (let x = -w / 2 + 0.025; x < w / 2; x += 0.025) parts.push(rod(d, 0.0018).rotateX(Math.PI / 2).translate(x, 0.001, 0));
    for (let z = -d / 2 + 0.1; z < d / 2 - 0.05; z += 0.1) parts.push(rod(w, 0.0018).rotateZ(Math.PI / 2).translate(0, -0.002, z));
    // zig-zag truss on the long sides
    for (const z of [-d / 2, d / 2]) for (let x = -w / 2; x < w / 2 - 0.05; x += 0.05) {
      const a = new THREE.Vector3(x, 0, z), b = new THREE.Vector3(x + 0.05, -0.025, z), len = a.distanceTo(b);
      const g = rod(len, 0.0015); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, z); parts.push(g);
    }
    return mergeGeometries(parts.map(strip));
  });
}

/**
 * Wire shelving unit: four round posts, wire decks at `levels` (heights of the deck tops).
 * Returns { group, levels, w, d } with group origin at the floor centre.
 */
export function wireShelf({ w = 0.91, d = 0.46, h = 1.83, levels = [0.15, 0.6, 1.05, 1.5], finish = 'white' } = {}) {
  const g = new THREE.Group(), mat = wireFinish(finish);
  const post = cachedGeo(`post:${h}`, () => {
    const p = new THREE.CylinderGeometry(0.0125, 0.0125, h, 12); p.translate(0, h / 2, 0);
    const parts = [p];
    for (let y = 0.0254; y < h; y += 0.0254) parts.push(new THREE.CylinderGeometry(0.0128, 0.0128, 0.002, 12).translate(0, y, 0)); // groove rings
    return mergeGeometries(parts.map(strip));
  });
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    g.add(place(mesh(post, mat), x, 0, z));
    g.add(place(mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.02, 12), colorMaterial(0x2a2b2d, { roughness: 0.6 })), x, 0.01, z));
  }
  for (const y of levels) {
    g.add(place(mesh(wireDeck(w - 0.02, d - 0.01), mat), 0, y, 0));
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) g.add(place(mesh(new THREE.CylinderGeometry(0.017, 0.014, 0.04, 10), mat), x, y - 0.02, z)); // collars
  }
  return { group: g, levels, w, d };
}

/** Steel pallet racking row: uprights (frames) every bayW, beam pairs at `levels`, wire decks. */
export function palletRack({ bays = 3, bayW = 2.7, depth = 0.9, levels = [0.15, 1.45, 2.75, 4.05], H = 5.2, upright = 0x4f6a7d, beam = 0xb87545, decks = true } = {}) {
  const g = new THREE.Group(), mu = colorMaterial(upright, { roughness: 0.5, metalness: 0.2 }), mb = colorMaterial(beam, { roughness: 0.5, metalness: 0.15 });
  const deckMat = colorMaterial(0x9aa0a4, { roughness: 0.45, metalness: 0.6 }), x0 = -bays * bayW / 2;
  for (let b = 0; b <= bays; b++) {
    for (const dz of [0, -depth]) {
      g.add(place(mesh(rbox(0.08, H, 0.06, 0.006, 1), mu), x0 + b * bayW, H / 2, dz));
      g.add(place(mesh(rbox(0.15, 0.01, 0.15, 0.003), mu), x0 + b * bayW, 0.005, dz));
    }
    // frame bracing between front and back upright
    for (let y = 0.3; y < H - 0.3; y += 0.9) {
      const a = new THREE.Vector3(x0 + b * bayW, y, 0), c = new THREE.Vector3(x0 + b * bayW, y + 0.9, -depth), len = a.distanceTo(c);
      const br = mesh(new THREE.BoxGeometry(0.03, len, 0.02), mu); br.position.copy(a).add(c).multiplyScalar(0.5);
      br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); g.add(br);
    }
  }
  const bayLevels = [];
  for (let b = 0; b < bays; b++) for (const ly of levels) {
    for (const dz of [0, -depth]) g.add(place(mesh(rbox(bayW - 0.08, 0.11, 0.05, 0.006, 1), mb), x0 + (b + 0.5) * bayW, ly, dz));
    if (decks) g.add(place(mesh(rbox(bayW - 0.1, 0.02, depth, 0.004, 1), deckMat), x0 + (b + 0.5) * bayW, ly + 0.065, -depth / 2));
    bayLevels.push({ bay: b, x0: x0 + b * bayW + 0.05, x1: x0 + (b + 1) * bayW - 0.05, y: ly + 0.075, z0: -depth, z1: 0 });
  }
  return { group: g, bays: bayLevels, depth, H };
}
