// Pallets, carts and small equipment found at packing benches. All unbranded.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial } from './wear.js';
import { closedCarton } from './cartons.js';

/** Wooden pallet 1.2 x 1.0 m (x along the stringers). Origin at the floor centre. Deck top at 0.144. */
export function pallet({ wear = 0.4, seed = 1 } = {}) {
  const p = new THREE.Group(), r = rng(seed), wood = colorMaterial(0x9c7e58, { roughness: 0.85, wear, seed });
  for (let i = -2; i <= 2; i++) p.add(place(mesh(rbox(1.2, 0.022, 0.1, 0.003), wood), 0, 0.133, i * 0.22 + r.range(-0.005, 0.005)));
  for (const s of [-1, 0, 1]) p.add(place(mesh(rbox(1.2, 0.1, 0.1, 0.004), wood), 0, 0.072, s * 0.45));
  for (let i = -2; i <= 2; i += 2) p.add(place(mesh(rbox(1.2, 0.022, 0.1, 0.003), wood), 0, 0.011, i * 0.22));
  p.userData.top = 0.144; return p;
}

/** A pallet stacked with taped cartons (cols x rows x layers). */
export function palletLoad({ cols = 2, rows = 2, layers = 3, box = [0.56, 0.36, 0.45], seed = 1, wrap = false } = {}) {
  const p = pallet({ seed }), r = rng(seed + 3), [bw, bh, bd] = box;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) for (let k = 0; k < layers; k++) {
    if (k === layers - 1 && r() < 0.25) continue;
    const c = closedCarton({ w: bw, d: bd, h: bh, taped: true, label: r() < 0.3, seed: seed * 100 + i * 10 + j + k });
    place(c, (i - (cols - 1) / 2) * (bw + 0.01) + r.range(-0.01, 0.01), 0.144 + k * bh, (j - (rows - 1) / 2) * (bd + 0.01), 0, r.range(-0.02, 0.02), 0); p.add(c);
  }
  if (wrap) { // stretch film: a faint glossy shell
    const film = mesh(new THREE.BoxGeometry(cols * (bw + 0.01) + 0.01, layers * bh, rows * (bd + 0.01) + 0.01), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.15, clearcoat: 1 }), { cast: false });
    film.position.y = 0.144 + layers * bh / 2; p.add(film);
  }
  return p;
}

/** Wire hand cart / order-picking cart with two wire shelves and a push handle. Origin at the floor. */
export function wireCart({ w = 0.9, d = 0.5, h = 0.95, seed = 1 } = {}) {
  const g = new THREE.Group(), steel = colorMaterial(0xc4c8cc, { roughness: 0.3, metalness: 1 }), rubber = materials().rubber;
  const rod = (a, b, r = 0.006) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const m = mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 6), steel); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    g.add(rod([x, 0.1, z], [x, h * 0.75, z], 0.011));
    const wheel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16).rotateZ(Math.PI / 2), rubber); place(wheel, x, 0.05, z); g.add(wheel);
  }
  for (const y of [0.25, h * 0.72]) {
    for (const z of [-d / 2, d / 2]) g.add(rod([-w / 2, y, z], [w / 2, y, z], 0.007));
    for (let x = -w / 2; x <= w / 2 + 1e-6; x += w / 14) g.add(rod([x, y, -d / 2], [x, y, d / 2], 0.0025));
  }
  for (const z of [-d / 2, d / 2]) g.add(rod([w / 2, h * 0.75, z], [w / 2 + 0.05, h, z], 0.011));
  g.add(rod([w / 2 + 0.05, h, -d / 2], [w / 2 + 0.05, h, d / 2], 0.012));
  g.userData.shelves = [0.25, h * 0.72]; return g;
}

/**
 * Desktop thermal label printer: rounded grey-black body, hinged lid seam, label exit slot with a
 * blank label coming out, a few indicator lights. ~0.2 x 0.17 x 0.26 m. Origin at the base, front +z.
 */
export function labelPrinter({ seed = 1 } = {}) {
  const g = new THREE.Group(), body = colorMaterial(0x2c2e31, { roughness: 0.5 }), lid = colorMaterial(0x45484c, { roughness: 0.45 });
  g.add(place(mesh(rbox(0.2, 0.09, 0.26, 0.02, 3), body), 0, 0.045, 0));
  g.add(place(mesh(rbox(0.19, 0.08, 0.2, 0.035, 3), lid), 0, 0.105, -0.025));
  g.add(place(mesh(new THREE.BoxGeometry(0.15, 0.004, 0.012), colorMaterial(0x0c0c0d, { roughness: 0.8 }), { cast: false }), 0, 0.093, 0.126)); // exit slot
  const label = mesh(new THREE.PlaneGeometry(0.1, 0.06), materials().label, { cast: false });
  place(label, 0, 0.098, 0.15, -1.1, 0, 0); g.add(label);
  [0x3f9a58, 0x9a9a92].forEach((c, i) => g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.002, 10), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i ? 0 : 0.8 })), 0.07 - i * 0.015, 0.09, 0.118, Math.PI / 2, 0, 0)));
  g.add(place(mesh(rbox(0.02, 0.012, 0.012, 0.004), colorMaterial(0x1b1c1d)), -0.07, 0.09, 0.124));
  // a short cable out of the back
  const cable = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.05, 0.03, -0.13), new THREE.Vector3(0.06, 0.012, -0.2), new THREE.Vector3(0.1, 0.006, -0.28)]), 8, 0.003, 5), colorMaterial(0x161718, { roughness: 0.6 }));
  g.add(cable);
  g.userData.size = { w: 0.2, h: 0.145, d: 0.26 }; return g;
}

/** Roll of packing tape (tan) lying on its side or standing. */
export function tapeRoll({ standing = false } = {}) {
  const g = new THREE.Group();
  const outer = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.048, 32, 1, true), materials().tape);
  const core = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.049, 24, 1, true), colorMaterial(0xb99f78, { roughness: 0.9 }));
  core.material.side = THREE.DoubleSide;
  const ring = mesh(new THREE.RingGeometry(0.038, 0.05, 32), colorMaterial(0xb68d56, { roughness: 0.4 }));
  const ring2 = ring.clone(); ring.position.y = 0.024; ring.rotation.x = -Math.PI / 2; ring2.position.y = -0.024; ring2.rotation.x = Math.PI / 2;
  const r = new THREE.Group(); r.add(outer, core, ring, ring2);
  if (standing) r.position.y = 0.024; else { r.rotation.z = Math.PI / 2; r.position.y = 0.05; }
  g.add(r); return g;
}

/** Handheld tape gun lying on the bench (plain dark body, roll in place). */
export function tapeGun() {
  const g = new THREE.Group(), body = colorMaterial(0x3b3e42, { roughness: 0.5 });
  const roll = tapeRoll({ standing: false }); roll.scale.setScalar(0.95); place(roll, 0, 0, 0, 0, Math.PI / 2, 0); g.add(roll);
  g.add(place(mesh(rbox(0.012, 0.11, 0.14, 0.004), body), 0.032, 0.06, 0.02));
  g.add(place(mesh(rbox(0.03, 0.03, 0.12, 0.01), colorMaterial(0x1d1e1f)), 0.032, 0.025, 0.12, 0.3, 0, 0));
  return g;
}
