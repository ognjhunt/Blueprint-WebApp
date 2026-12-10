// Place: a data hall cold aisle. Two rows of black 600 mm racks face each other across a 1.2 m aisle of
// perforated raised-floor tiles; the racks next to the work slot are open network racks full of dressed yellow
// fibre, the rest have perforated doors. Yellow fibre raceway and wire basket trays overhead, linear LED fixtures,
// cooling units at the end wall, a step stool and a crash cart in the aisle, a coiled spare cord on a rack top.
// The work slot (layout.workRack) is an empty rack frame with no door: a scene fills it.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
import { mesh, place, rbox, bakeStatic } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { DC, dcMaterials, rackFrame, networkRack, randomSpec, PlugSet, LedBank, fibreRunner, wireTray, ceilingLight, stepStool, crashCart } from '../props/datacentre.js';
import { cordCoil, mergeAll } from '../props/cords.js';
import { keyLight, envFromHDR } from './common.js';

export async function create(ctx, o = {}) {
  const m = dcMaterials(), g = new THREE.Group(), fixtures = new THREE.Group(); fixtures.name = 'fixtures';
  const AISLE = o.aisle ?? 1.2, N = o.racks ?? 6, r = rng(o.seed ?? 12);
  // ---- raised floor: perforated tiles in the cold aisle, solid elsewhere (one texture repeat = one 600 mm tile)
  const floorPlane = (x0, x1, z0, z1, mat) => {
    const w = x1 - x0, d = z1 - z0, geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.6, uv.getY(i) * d / 0.6);
    const f = new THREE.Mesh(geo, mat); f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); f.receiveShadow = true; f.name = 'floor'; return f;
  };
  const X0 = -0.3 - N * 0.6 - 2.4, X1 = 0.3 + N * 0.6 + 2.4;
  g.add(floorPlane(-0.3 - N * 0.6, 0.3 + N * 0.6, 0, AISLE, m.tilePerf));
  g.add(floorPlane(X0, X1, -4.2, 0, m.tileSolid));
  g.add(floorPlane(X0, X1, AISLE, AISLE + 4.2, m.tileSolid));
  g.add(floorPlane(X0, -0.3 - N * 0.6, 0, AISLE, m.tileSolid));
  g.add(floorPlane(0.3 + N * 0.6, X1, 0, AISLE, m.tileSolid));

  // ---- racks
  const plugs = new PlugSet('low'), leds = new LedBank({ seed: 21 });
  // the neighbours' equipment and cords are baked on their own and cast no shadow (the key light's shadow only
  // covers the work rack, and the merged mesh would otherwise go through the shadow pass whole)
  const fills = new THREE.Group(); fills.name = 'rack-fills';
  const rows = [{ z: 0, yaw: 0 }, { z: AISLE, yaw: Math.PI }];
  for (const [ri, row] of rows.entries()) for (let k = -N; k <= N; k++) {
    const x = k * 0.6, open = ri === 0 && Math.abs(k) <= 2, work = ri === 0 && k === 0;
    const rack = new THREE.Group(); rack.position.set(x, 0, row.z); rack.rotation.y = row.yaw; g.add(rack);
    rack.add(rackFrame({ door: open ? 'none' : 'mesh', seed: 100 + ri * 50 + k }));
    if (open && !work) {
      rack.updateMatrixWorld(true);
      const fill = networkRack({ spec: randomSpec(300 + k * 7), seed: 400 + k, detail: 'low', plugs, leds, matrix: rack.matrixWorld });
      const holder = new THREE.Group(); holder.position.copy(rack.position); holder.rotation.copy(rack.rotation);
      holder.add(fill.group); fills.add(holder);
    }
    if (!open) { // status lights on the closed doors, beside the handle
      rack.updateMatrixWorld(true);
      const sd = 100 + ri * 50 + k, rr = rng(sd), ajar = rr() < 0.3 ? rr.range(0.01, 0.03) : 0; // same draw as rackFrame's door
      const dm = new THREE.Matrix4().multiplyMatrices(rack.matrixWorld, new THREE.Matrix4().compose(V(0, 0, 0.012), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ajar), V(1, 1, 1)));
      const q = new THREE.Quaternion().setFromRotationMatrix(dm);
      leds.add(V(DC.W / 2 - 0.06, 1.22, 0.0032).applyMatrix4(dm), 'green', 'on', q);
      leds.add(V(DC.W / 2 - 0.06, 1.245, 0.0032).applyMatrix4(dm), (sd % 5) === 0 ? 'amber' : 'blue', (sd % 3) === 0 ? sd % 8 : 'on', q);
    }
  }
  // end panels and walls
  for (const sx of [-1, 1]) for (const z of [0, AISLE]) g.add(place(mesh(rbox(0.02, DC.H, DC.D, 0.004, 1), m.rack), sx * (N * 0.6 + 0.31), DC.H / 2, z === 0 ? -DC.D / 2 : AISLE + DC.D / 2));
  for (const sx of [-1, 1]) {
    const wx = sx * (N * 0.6 + 2.6);
    g.add(place(mesh(new THREE.PlaneGeometry(10, 4.2), m.wall, { cast: false }), wx, 2.1, AISLE / 2, 0, -sx * Math.PI / 2, 0));
    for (const z of [-1.6, -0.2, 1.4, 2.8]) { // perimeter cooling units with grilles
      const u = new THREE.Group(); place(u, wx - sx * 0.45, 0, z, 0, -sx * Math.PI / 2, 0);
      u.add(place(mesh(rbox(1.2, 1.95, 0.85, 0.01, 1), m.crah), 0, 0.975, 0));
      u.add(place(mesh(rbox(1.0, 0.9, 0.01, 0.004, 1), m.grille), 0, 1.35, 0.43));
      for (let i = 0; i < 14; i++) u.add(place(mesh(rbox(0.98, 0.006, 0.02, 0.002, 1), m.crah), 0, 0.93 + i * 0.06, 0.44));
      g.add(u);
    }
  }
  for (const z of [-4.2, AISLE + 4.2]) g.add(place(mesh(new THREE.PlaneGeometry(X1 - X0, 4.2), m.wall, { cast: false }), 0, 2.1, z, 0, z < 0 ? 0 : Math.PI, 0));
  g.add(place(mesh(new THREE.PlaneGeometry(X1 - X0, 9), m.ceiling, { cast: false }), 0, 4.0, AISLE / 2, Math.PI / 2, 0, 0));

  // ---- overhead: yellow fibre raceway over each row's front, wire basket trays behind, lights over the aisle
  const xr0 = -N * 0.6 - 0.3, xr1 = N * 0.6 + 0.3;
  g.add(fibreRunner(xr0, xr1, 2.32, -0.32));
  g.add(fibreRunner(xr0, xr1, 2.32, AISLE + 0.32));
  g.add(wireTray(xr0, xr1, 2.62, -0.78));
  g.add(wireTray(xr0, xr1, 2.62, AISLE + 0.78));
  // a vertical yellow drop from the raceway into the work rack's roof, and into two neighbours
  for (const x of [-0.08, -0.68, 0.58]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 18), m.trayYellow), x, 2.17, -0.25));
    g.add(place(mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.04, 18), m.trayYellow), x, 2.33, -0.25));
  }
  // power and copper in the basket trays: a few black and grey cables
  const cables = [];
  for (let i = 0; i < 7; i++) { const zz = -0.78 + (i - 3) * 0.045, pts = []; for (let x = xr0; x <= xr1 + 0.01; x += 0.5) pts.push(new THREE.Vector3(x, 2.635 + 0.008 * Math.sin(x * 2 + i), zz + 0.01 * Math.sin(x * 1.3 + i * 2))); cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.009, 6)); }
  g.add(mesh(mergeAll(cables), m.rubber));
  for (let i = -3; i <= 3; i++) for (const z of [-1.6, AISLE + 1.6]) {
    const l = ceilingLight(); l.position.set(i * 1.8, 3.15, z); fixtures.add(l);
  }
  for (let i = -5; i <= 5; i++) { const l = ceilingLight(); l.position.set(i * 1.3, 2.9, AISLE / 2); fixtures.add(l); } // cold aisle run, lower and closer

  // ---- loose kit in the aisle
  const stool = stepStool({ seed: 4 }); place(stool, -1.05, 0, 0.82, 0, 0.5, 0); g.add(stool);
  const cart = crashCart({ seed: 5 }); place(cart, -2.2, 0, 0.62, 0, -0.15, 0); g.add(cart);
  for (const [x, y, z, ry, sd] of [[-0.62, DC.H + 0.001, -0.35, 0.4, 3], [1.18, DC.H + 0.001, -0.55, 1.2, 8]]) { // spare cords coiled on rack tops
    const c = cordCoil({ r: 0.085, turns: 7, seed: sd }), cg = new THREE.Group(); place(cg, x, y, z, 0, ry, 0);
    cg.add(mesh(c.coil, m.fibre)); for (const t of c.ties) cg.add(mesh(t, m.velcro)); g.add(cg);
  }
  bakeStatic(g);
  bakeStatic(fills, { castShadow: false }); g.add(fills);
  const pg = plugs.build(); pg.traverse((o) => { o.castShadow = false; }); g.add(pg); g.add(leds.build()); g.add(fixtures);

  const key = keyLight(0xf4f7ff, 3.0, [0.35, 4.0, 1.4], { shadowRadius: 5 });
  const fill = new THREE.HemisphereLight(0xe9eef5, 0x5d6266, 0.9);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'unfinished_office_1k.hdr'), envIntensity: 0.55, envRotation: 0.8,
    background: new THREE.Color(0x8e9499), backgroundIntensity: 1, exposure: 1.0, floorY: 0,
    layout: { cell: { x: [-0.9, 0.9], z: [0, AISLE] }, workRack: { x: 0, z: 0 }, aisle: AISLE, rackPitch: 0.6 },
    update(t) { leds.update(t); },
  };
}
