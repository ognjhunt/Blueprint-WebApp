// Place: the back room of a pharmacy where delivery and pickup orders are made up. Wood-look vinyl
// floor, painted walls, a suspended ceiling with LED panels, a dome camera. The shelving, bench and
// lockers belong to the scene (src/scenes/pharmacy.js) so they stay in the studio backdrop too.
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { colorMaterial } from '../props/index.js';
import { domeCamera } from '../props/pharmacy.js';
import { keyLight, envFromHDR, loadTexture, cached } from './common.js';

/** Room extents (world): the aisle runs along x; the scene's shelving sits inside. */
export const ROOM = { x: [-4.6, 3.4], z: [-1.0, 1.15], ceiling: 2.75 };

async function vinylFloor(ctx) {
  const [d, n, r] = await Promise.all(['diff', 'nor_gl', 'rough'].map((k) => loadTexture(ctx, `wood_floor_${k}_1k.jpg`)));
  const diff = cached(ctx, 'vinyl:diff', () => { // lighter, slightly greyed oak, as printed vinyl planks are
    const img = d.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const id = g.getImageData(0, 0, c.width, c.height), a = id.data;
    for (let i = 0; i < a.length; i += 4) { const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; for (let k = 0; k < 3; k++) a[i + k] = Math.min(255, (a[i + k] * 0.75 + l * 0.25) * 1.18 + 12); }
    g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
  const W = ROOM.x[1] - ROOM.x[0], D = ROOM.z[1] - ROOM.z[0];
  for (const t of [diff, n, r]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(W / 1.7, D / 1.7); t.anisotropy = 8; t.rotation = Math.PI / 2; }
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: diff, normalMap: n, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: r, roughness: 0.75, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  mat.name = 'vinylFloor';
  const g = new THREE.PlaneGeometry(W, D); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'floor'; m.position.set((ROOM.x[0] + ROOM.x[1]) / 2, 0, (ROOM.z[0] + ROOM.z[1]) / 2);
  return m;
}

export async function create(ctx) {
  const g = new THREE.Group(), [x0, x1] = ROOM.x, [z0, z1] = ROOM.z, H = ROOM.ceiling;
  g.add(await vinylFloor(ctx));
  const wall = colorMaterial(0xe3e1da, { roughness: 0.85, wear: 0.25, seed: 4 }), skirting = colorMaterial(0x8b8f91, { roughness: 0.6 });
  const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const [px, pz, ry, len] of [[cx, z0, 0, W], [cx, z1, Math.PI, W], [x0, cz, Math.PI / 2, D], [x1, cz, -Math.PI / 2, D]]) {
    g.add(place(mesh(new THREE.PlaneGeometry(len, H), wall, { cast: false }), px, H / 2, pz, 0, ry, 0));
    const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    g.add(place(mesh(new THREE.BoxGeometry(len, 0.08, 0.012), skirting, { cast: false }), px + n.x * 0.006, 0.04, pz + n.z * 0.006, 0, ry, 0));
  }
  // a door in the far end wall
  g.add(place(mesh(rbox(0.95, 2.1, 0.05, 0.004, 1), colorMaterial(0xc9ccc9, { roughness: 0.5, metalness: 0.2, wear: 0.4, seed: 7 })), x0 + 0.03, 1.05, 0.1, 0, Math.PI / 2, 0));
  // suspended ceiling: tiles, T-bar grid, LED panels (600 x 1200), a sprinkler head or two
  const tile = colorMaterial(0xeceae4, { roughness: 0.95 }), tbar = colorMaterial(0xf2f2f0, { roughness: 0.4, metalness: 0.3 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7ec, emissiveIntensity: 3.2, roughness: 0.6 }); lamp.name = 'ledPanel';
  g.add(place(mesh(new THREE.PlaneGeometry(W, D), tile, { cast: false }), cx, H, cz, Math.PI / 2, 0, 0));
  for (let x = x0 + 0.6; x < x1; x += 0.6) g.add(place(mesh(new THREE.BoxGeometry(0.024, 0.012, D), tbar, { cast: false }), x, H - 0.006, cz));
  for (let z = z0 + 0.6; z < z1; z += 0.6) g.add(place(mesh(new THREE.BoxGeometry(W, 0.012, 0.024), tbar, { cast: false }), cx, H - 0.006, z));
  // a row of panels down the aisle centre every 1.2 m, each filling two ceiling cells (edges on the grid),
  // the last two over the bench and lockers; the lit faces are kept out of the bake as fixtures
  const fixtures = new THREE.Group(); fixtures.name = 'fixtures';
  const lampZ = z0 + 0.6 + 0.3; // centre of the cell pair from z0 + 0.6 to z0 + 1.2
  const lamps = [-2.8, -1.6, -0.4, 0.8, 2.0].map((lx) => [lx, lampZ]);
  for (const [lx, lz] of lamps) {
    g.add(place(mesh(new THREE.BoxGeometry(1.2, 0.012, 0.6), colorMaterial(0xdedfdc, { roughness: 0.4, metalness: 0.4 }), { cast: false }), lx, H - 0.008, lz));
    const led = place(mesh(new THREE.BoxGeometry(1.16, 0.004, 0.56), lamp, { cast: false }), lx, H - 0.016, lz);
    led.userData.fixture = true; led.name = 'fixture:aisle'; fixtures.add(led);
  }
  for (const [sx, sz] of [[-0.3, 0.3], [1.8, -0.6], [-2.4, 0.3]]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 16), tbar, { cast: false }), sx, H - 0.004, sz));
    g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.04, 10), colorMaterial(0xb8a46a, { roughness: 0.3, metalness: 0.9 }), { cast: false }), sx, H - 0.028, sz));
  }
  const dome = domeCamera(); place(dome, -0.9, H, 0.25); g.add(dome);
  bakeStatic(g);
  g.add(fixtures);

  const key = keyLight(0xfff3e4, 1.6, [0.35, 6.0, 0.9], { shadowRadius: 6 });
  const fill = new THREE.HemisphereLight(0xf2f0ea, 0x8a7d6c, 0.35);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'gear_store_1k.hdr'), envIntensity: 0.85, envRotation: 0.6,
    background: new THREE.Color(0xd9d7d0), backgroundIntensity: 1, exposure: 1.05, floorY: 0,
    layout: { cell: { x: [-1.2, 1.2], z: [-0.6, 0.6] }, room: ROOM },
  };
}
