// Place: the back-of-house laundry room of a hotel. Painted block walls and a painted concrete floor with a
// drain; a row of stacked commercial dryers along the back wall (one lower door ajar with laundry inside),
// their exhaust duct above; a chrome wire rack of folded linen; a detergent drum with a pump; a lint bin, a
// clock with no numerals, an electrical panel and conduit; surface LED battens on the ceiling.
import * as THREE from 'three';
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { wireShelf, colorMaterial, commercialDryer, detergentDrum, floorDrain, wallClock, ledFixture, foldedStack, lintBin, laundryBasket, terryMaterial, tumbledHeap } from '../props/index.js';
import { keyLight, envFromHDR, loadTexture, cached } from './common.js';

export const ROOM = { x: [-3.0, 3.0], z: [-2.45, 3.4], ceiling: 2.85, dryerFront: -1.56 };

/** Painted concrete block (CMU), 400 x 200 mm courses, light warm grey; colour and bump. */
function blockWall(seed = 3) {
  const W = 1024, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'), r = rng(seed);
  const img = g.createImageData(W, W), d = img.data, bw = W / 4, bh = W / 8; // 4 x 8 blocks per 1.6 m tile
  const pits = []; for (let i = 0; i < 2600; i++) pits.push([r() * W, r() * W, 0.6 + r() * 1.6]);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / bh), xo = (x + (row % 2) * bw / 2) % bw, yo = y % bh;
    const joint = xo < 4 || yo < 4 ? 1 : 0, edge = (xo < 7 || yo < 7) && !joint ? 1 : 0;
    const n = Math.sin(x * 0.05 + y * 0.031) * 3 + Math.sin(x * 0.27 - y * 0.19) * 2 + Math.sin(y * 0.6 + x * 0.013) * 1.5;
    let v = 232 + n - joint * 20 - edge * 5, bump = 200 + n * 2 - joint * 120 - edge * 30;
    const grime = Math.max(0, (y / W) - 0.8) * 0; v -= grime;
    const i = (y * W + x) * 4; d[i] = v + 2; d[i + 1] = v - 1; d[i + 2] = v - 12; d[i + 3] = bump;
  }
  g.putImageData(img, 0, 0);
  const col = document.createElement('canvas'), bmp = document.createElement('canvas'); col.width = col.height = bmp.width = bmp.height = W;
  const cg = col.getContext('2d'), bg = bmp.getContext('2d'), ci = cg.createImageData(W, W), bi = bg.createImageData(W, W);
  for (let i = 0; i < d.length; i += 4) { ci.data[i] = d[i]; ci.data[i + 1] = d[i + 1]; ci.data[i + 2] = d[i + 2]; ci.data[i + 3] = 255; bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = d[i + 3]; bi.data[i + 3] = 255; }
  for (const [x, y, s] of pits) { const k = ((Math.floor(y) * W + Math.floor(x)) * 4); bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = 120; ci.data[k] -= 10 * s; ci.data[k + 1] -= 10 * s; ci.data[k + 2] -= 10 * s; }
  cg.putImageData(ci, 0, 0); bg.putImageData(bi, 0, 0);
  const t = new THREE.CanvasTexture(col), b = new THREE.CanvasTexture(bmp);
  t.colorSpace = THREE.SRGBColorSpace; b.colorSpace = THREE.NoColorSpace;
  for (const x of [t, b]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; }
  return { map: t, bumpMap: b };
}

/** Painted concrete floor (Poly Haven concrete_floor_painted), turned to a worn dark blue-grey epoxy. */
async function paintedFloor(ctx, { w, d }) {
  const [dm, n, r] = await Promise.all(['diff', 'nor_gl', 'rough'].map((k) => loadTexture(ctx, `concrete_floor_painted_${k}_1k.jpg`)));
  const diff = cached(ctx, 'laundryfloor:diff', () => {
    const img = dm.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const id = g.getImageData(0, 0, c.width, c.height), a = id.data;
    for (let i = 0; i < a.length; i += 4) { // lift to grey paint; worn patches (lighter, warmer in the source) show as scuffs
      const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2], wear = Math.max(0, l - 70) / 90;
      const base = 78 + (l - 60) * 0.35; a[i] = base + wear * 16; a[i + 1] = base + 3 + wear * 13; a[i + 2] = base + 7 + wear * 6;
    }
    g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
  const rep = [w / 2.2, d / 2.2];
  for (const t of [diff, n, r]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; }
  const mat = new THREE.MeshPhysicalMaterial({ map: diff, normalMap: n, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: r, roughness: 0.8, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.name = 'floor'; return m;
}

/** The terry material for this place (loop texture: Poly Haven curly_teddy_natural normal map, tiled small). */
export async function terryFor(ctx) {
  return cached(ctx, 'terry', async () => {
    const n = await loadTexture(ctx, 'curly_teddy_natural_nor_gl_1k.jpg'); n.colorSpace = THREE.NoColorSpace;
    return terryMaterial({ normalMap: n, tile: 0.045 });
  });
}

/** The same terry dyed a soft blue (the hotel's second towel colour). */
export async function terryBlueFor(ctx) {
  const white = await terryFor(ctx);
  return cached(ctx, 'terry:blue', () => { const m = white.clone(); m.color.set(0x9db6cf); m.sheenColor?.set(0xc9d8e6); m.name = 'terryBlue'; return m; });
}

export async function create(ctx, o = {}) {
  const g = new THREE.Group(), r = rng(o.seed ?? 5), [x0, x1] = ROOM.x, [z0, z1] = ROOM.z, Hc = ROOM.ceiling;
  const terry = await terryFor(ctx), terryBlue = await terryBlueFor(ctx);
  g.add(place(await paintedFloor(ctx, { w: x1 - x0, d: z1 - z0 }), (x0 + x1) / 2, 0, (z0 + z1) / 2));

  // walls (block, painted), vinyl cove base, ceiling
  const bw = blockWall(), wallM = new THREE.MeshStandardMaterial({ map: bw.map, bumpMap: bw.bumpMap, bumpScale: 1.2, roughness: 0.78 });
  const wall = (w, h, x, z, ry) => {
    const geo = new THREE.PlaneGeometry(w, h); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.6, uv.getY(i) * h / 1.6);
    g.add(place(mesh(geo, wallM, { cast: false }), x, h / 2, z, 0, ry, 0));
  };
  wall(x1 - x0, Hc, 0, z0, 0); wall(z1 - z0, Hc, x0, (z0 + z1) / 2, Math.PI / 2); wall(z1 - z0, Hc, x1, (z0 + z1) / 2, -Math.PI / 2); wall(x1 - x0, Hc, 0, z1, Math.PI);
  const cove = colorMaterial(0x3a3b3c, { roughness: 0.6 });
  g.add(place(mesh(rbox(x1 - x0, 0.1, 0.006, 0.002), cove), 0, 0.05, z0 + 0.003));
  for (const x of [x0, x1]) g.add(place(mesh(rbox(0.006, 0.1, z1 - z0, 0.002), cove), x + Math.sign(-x) * 0.003, 0.05, (z0 + z1) / 2));
  const ceil = new THREE.PlaneGeometry(x1 - x0, z1 - z0); ceil.rotateX(Math.PI / 2);
  g.add(place(mesh(ceil, colorMaterial(0xd9d8d2, { roughness: 0.9 }), { cast: false }), 0, Hc, (z0 + z1) / 2));

  // LED battens (real emissive meshes) in two rows
  for (const z of [-1.5, -0.35, 0.8]) for (const x of [-1.6, 0, 1.6]) { const f = ledFixture({ length: 1.22 }); place(f, x, Hc, z); g.add(f); }

  // dryers along the back wall, exhaust duct above
  const xs = [-1.85, -1.05, -0.25, 0.55], dz = z0 + 0.45;
  xs.forEach((x, i) => { const d = commercialDryer({ seed: 11 + i, finish: 'enamel', ajar: i === 1 ? 0 : -1, angle: 0.75, laundryMat: terry }); place(d, x, 0, dz); g.add(d); });
  const galv = colorMaterial(0xb2b6b8, { roughness: 0.38, metalness: 0.9, wear: 0.3, seed: 7 });
  const duct = mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.7, 28), galv); place(duct, -0.65, 2.32, z0 + 0.22, 0, 0, Math.PI / 2); g.add(duct);
  for (const x of xs) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.32, 24), galv), x, 2.12, dz - 0.2));
    g.add(place(mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 24), galv), x, 1.99, dz - 0.2, Math.PI / 2, 0, 0));
  }
  for (let i = 0; i < 6; i++) g.add(place(mesh(new THREE.TorusGeometry(0.112, 0.006, 6, 28), galv), -2.4 + i * 0.7, 2.32, z0 + 0.22, 0, Math.PI / 2, 0)); // duct joints
  // gas line and electrical conduit along the back wall
  const pipe = colorMaterial(0xc9a23a, { roughness: 0.5, wear: 0.4, seed: 3 }), cond = colorMaterial(0xa9adb0, { roughness: 0.35, metalness: 0.85 });
  g.add(place(mesh(new THREE.CylinderGeometry(0.016, 0.016, 3.8, 12), pipe), -0.65, 2.02, z0 + 0.04, 0, 0, Math.PI / 2));
  g.add(place(mesh(new THREE.CylinderGeometry(0.011, 0.011, 5.6, 10), cond), -0.2, 2.6, z0 + 0.03, 0, 0, Math.PI / 2));
  const panel = new THREE.Group(); place(panel, 2.55, 1.55, z0 + 0.07); g.add(panel);
  panel.add(mesh(rbox(0.42, 0.7, 0.12, 0.01), colorMaterial(0x9ea3a2, { roughness: 0.5, metalness: 0.3, wear: 0.4, seed: 8 })));
  panel.add(place(mesh(rbox(0.03, 0.1, 0.02, 0.005), colorMaterial(0x2a2b2c, { roughness: 0.5 })), 0.16, 0, 0.065));
  panel.add(place(mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.05, 10), cond), 0, 0.88, 0));

  // wire rack of folded linen (right of the dryers)
  const rack = wireShelf({ w: 1.22, d: 0.46, h: 1.83, levels: [0.16, 0.6, 1.04, 1.48], finish: 'chrome' });
  place(rack.group, 1.72, 0, z0 + 0.3); g.add(rack.group);
  const onRack = (obj, lv, x, z = 0, ry = 0) => { obj.position.set(x, rack.levels[lv] + 0.004, z); obj.rotation.y = ry; rack.group.add(obj); };
  const fill = [[0, 'bath', [-0.31, 0.3], [6, 7]], [1, 'bath', [-0.31, 0.3], [5, 8]], [2, 'hand', [-0.42, -0.04, 0.36], [7, 5, 8]], [3, 'wash', [-0.45, -0.22, 0.02, 0.27, 0.48], [6, 8, 4, 7, 5]]];
  for (const [lv, kind, xsR, counts] of fill) xsR.forEach((x, i) => {
    const st = foldedStack({ kind, count: counts[i], seed: 100 + lv * 10 + i, material: (lv + i) % 3 === 1 ? terryBlue : terry });
    onRack(st, lv, x + r.range(-0.015, 0.015), r.range(-0.02, 0.02), (kind === 'bath' ? 0 : 0) + r.range(-0.04, 0.04));
  });
  // laundry basket of rumpled towels on the floor by the rack
  const bk = laundryBasket({ seed: 2 }); place(bk, 1.55, 0, -1.25, 0, 0.12, 0); g.add(bk);
  const bh = tumbledHeap({ w: 0.52, d: 0.34, floorY: 0.012, rimY: 0.28, base: [0.12, 0.08], count: 4, seed: 21, kinds: ['bath', 'hand', 'bath', 'wash'], materials: [[terry, 2], [terryBlue, 1]] }); place(bh, 1.55, 0, -1.25, 0, 0.12, 0); g.add(bh);

  // drum with pump, lint bin, clock
  const drum = detergentDrum({ seed: 4 }); place(drum, 2.55, 0, -1.6, 0, 0.6, 0); g.add(drum);
  const drip = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshPhysicalMaterial({ color: 0x6f8fa8, roughness: 0.08, transmission: 0.0, clearcoat: 1, opacity: 1 }));
  drip.rotation.x = -Math.PI / 2; drip.scale.set(1, 0.6, 1); drip.position.set(2.42, 0.0008, -1.3); g.add(drip);
  const bin = lintBin(); place(bin, -2.55, 0, -1.55); g.add(bin);
  const clock = wallClock(); place(clock, 1.15, 2.25, z0 + 0.005); g.add(clock);
  const drain = floorDrain(); place(drain, -0.62, 0, 0.62); g.add(drain);
  // a utility sink on the left wall
  const sink = new THREE.Group(); place(sink, x0 + 0.3, 0, -0.4, 0, Math.PI / 2, 0); g.add(sink);
  const steel = colorMaterial(0xbfc3c5, { roughness: 0.3, metalness: 0.9, wear: 0.4, seed: 6 });
  sink.add(place(mesh(rbox(0.6, 0.3, 0.5, 0.02), steel), 0, 0.75, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) sink.add(place(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 10), steel), sx * 0.26, 0.31, sz * 0.2));
  bakeStatic(g);

  const key = keyLight(0xfffaf2, 2.6, [0.25, 1.0, 0.45], { shadowRadius: 6 });
  const fill2 = new THREE.HemisphereLight(0xf2f4f6, 0x8a8782, 0.45);
  return {
    group: g, lights: [key, fill2],
    envMap: await envFromHDR(ctx, 'storeroom_1k.hdr'), envIntensity: 0.55, envRotation: 0.0,
    background: new THREE.Color(0x9c9b96), backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { room: ROOM, terry, terryBlue, cell: { x: [-1.5, 1.5], z: [-1.3, 0.5] } },
  };
}
