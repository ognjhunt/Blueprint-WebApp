// A plain mobile robot base for a single arm: a powder-coated cabinet on four swivel casters with
// foot-operated floor locks, a black bumper strip, an e-stop, a push handle, a 2D scanner, and a mast
// with a stack light, a downward camera and a small tablet on an arm. Generic design, no name or maker's look.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { colorMaterial } from './wear.js';

const H = Math.PI / 2;
const named = (m, name) => { m.name = name; return m; };

function tabletScreen() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 170; const g = c.getContext('2d');
  g.fillStyle = '#0d1114'; g.fillRect(0, 0, 256, 170);
  g.fillStyle = '#1d2a33'; g.fillRect(10, 10, 236, 22);
  g.fillStyle = '#2f6b4a'; g.fillRect(14, 14, 14, 14);
  g.fillStyle = '#26333c'; for (let i = 0; i < 3; i++) g.fillRect(10 + i * 80, 44, 74, 70);
  g.fillStyle = '#c9a54a'; g.fillRect(16, 96, 60, 10); // layer progress bar
  g.fillStyle = '#3c4a54'; g.fillRect(16, 96, 62, 10); g.fillStyle = '#4f8a63'; g.fillRect(16, 96, 50, 10);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i * 3 + j) < 7 ? '#8a7a5a' : '#3c4a54'; g.fillRect(100 + i * 22, 52 + j * 18, 20, 16); }
  g.fillStyle = '#26333c'; g.fillRect(10, 124, 236, 36); g.fillStyle = '#3b4a55'; for (let i = 0; i < 4; i++) g.fillRect(18 + i * 58, 132, 48, 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Small depth/RGB camera body (dark, two lenses), lens toward +z. */
export function depthCamera() {
  const g = new THREE.Group(), body = colorMaterial(0x26282a, { roughness: 0.4, metalness: 0.3 });
  g.add(mesh(rbox(0.1, 0.028, 0.026, 0.008), body));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.05, clearcoat: 1 });
  for (const x of [-0.03, 0.0, 0.03]) g.add(place(mesh(new THREE.CylinderGeometry(x === 0 ? 0.004 : 0.006, x === 0 ? 0.004 : 0.006, 0.002, 16).rotateX(H), glass), x, 0, 0.0135));
  return g;
}

/** Stack light: three segments (red, amber, green) on a short post; `lit` 0..2 which is lit (green by default). */
export function stackLight({ lit = 2 } = {}) {
  const g = new THREE.Group(), cols = [0xa3261d, 0xc99a2a, 0x2f8a4b];
  g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.033, 0.03, 24), colorMaterial(0x2a2c2e, { roughness: 0.5 })), 0, 0.015, 0));
  cols.forEach((c, i) => {
    const on = i === lit, m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, transmission: 0, emissive: c, emissiveIntensity: on ? 1.6 : 0.0, clearcoat: 0.6 });
    m.name = on ? 'stackLightOn' : 'stackLightOff';
    g.add(place(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.055, 24), m), 0, 0.03 + 0.0285 + (2 - i) * 0.057, 0));
  });
  g.add(place(mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.012, 24), colorMaterial(0x2a2c2e, { roughness: 0.5 })), 0, 0.03 + 3 * 0.057 + 0.006, 0));
  return g;
}

/**
 * The base. Cabinet W (x) x D (z) x Hc, front +z. Returns { group, top, armMount: Vector3 (world-in-group),
 * mast: Vector3 }. armAt and mastAt are [x, z] on the cabinet top.
 */
export function mobileArmBase({ W = 0.8, D = 0.7, Hc = 0.75, armAt = [0.18, -0.05], mastAt = [-0.32, -0.27], mastH = 2.0, color = 0x9fa4a7 } = {}) {
  const g = new THREE.Group(), m = materials();
  const coat = named(colorMaterial(color, { roughness: 0.55, wear: 0.45, seed: 17 }), 'baseCoat');
  const dark = colorMaterial(0x2b2e31, { roughness: 0.6 }), rubber = m.rubber, steel = colorMaterial(0x8b9095, { roughness: 0.35, metalness: 0.85 });
  const alu = m.alu, y0 = 0.13, top = y0 + Hc;
  g.add(place(mesh(rbox(W, Hc - 0.02, D, 0.018, 3), coat), 0, y0 + (Hc - 0.02) / 2, 0));
  g.add(place(mesh(rbox(W - 0.004, 0.02, D - 0.004, 0.008, 2), coat), 0, top - 0.01, 0)); // lid
  for (const s of [-1, 1]) { // lid gasket line (dark band just under the lid)
    g.add(place(mesh(new THREE.BoxGeometry(W - 0.03, 0.004, 0.002), dark, { cast: false }), 0, top - 0.022, s * (D / 2 + 0.0006)));
    g.add(place(mesh(new THREE.BoxGeometry(0.002, 0.004, D - 0.03), dark, { cast: false }), s * (W / 2 + 0.0006), top - 0.022, 0));
  }
  // bumper strip: rubber band around the bottom, rounded at the corners
  const by = y0 + 0.05, bh = 0.06, bt = 0.022;
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(W - 0.04, bh, bt, 0.006), rubber), 0, by, s * (D / 2 + bt / 2 - 0.004)));
    g.add(place(mesh(rbox(bt, bh, D - 0.04, 0.006), rubber), s * (W / 2 + bt / 2 - 0.004), by, 0));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, bh, 16), rubber), sx * (W / 2 - 0.012), by, sz * (D / 2 - 0.012)));
  // front panel: removable panel seams, screws, vent slots
  const fz = D / 2 + 0.0008;
  const seam = (w, h, x, y) => { for (const s of [-1, 1]) { g.add(place(mesh(new THREE.BoxGeometry(w, 0.003, 0.0012), dark, { cast: false }), x, y + s * h / 2, fz)); g.add(place(mesh(new THREE.BoxGeometry(0.003, h, 0.0012), dark, { cast: false }), x + s * w / 2, y, fz)); } };
  seam(0.62, 0.42, 0, y0 + 0.4);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 12).rotateX(H), steel), sx * 0.29, y0 + 0.4 + sy * 0.19, fz + 0.001));
  for (let i = 0; i < 7; i++) g.add(place(mesh(new THREE.BoxGeometry(0.22, 0.008, 0.002), dark, { cast: false }), 0.15, y0 + 0.24 + i * 0.022, fz));
  // side panel vents (+x, toward the pallet)
  for (let i = 0; i < 9; i++) g.add(place(mesh(new THREE.BoxGeometry(0.002, 0.008, 0.2), dark, { cast: false }), W / 2 + 0.0008, y0 + 0.5 + i * 0.02, 0.12));
  // e-stop on the top front corner, key switch and status light beside it
  const es = new THREE.Group(); place(es, W / 2 - 0.08, top, D / 2 - 0.08); g.add(es);
  es.add(place(mesh(rbox(0.07, 0.05, 0.07, 0.008), colorMaterial(0xd2a72b, { roughness: 0.5 })), 0, 0.025, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.02, 24), named(new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 }), 'estopRed')), 0, 0.06, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16), steel), W / 2 - 0.17, top + 0.006, D / 2 - 0.06));
  g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 16), new THREE.MeshStandardMaterial({ color: 0x3a8a55, emissive: 0x3a8a55, emissiveIntensity: 0.8 })), W / 2 - 0.22, top + 0.003, D / 2 - 0.06));
  // push handle on the -x end
  const hc = new THREE.CatmullRomCurve3([[-W / 2 + 0.01, top - 0.08, -0.22], [-W / 2 - 0.05, top - 0.08, -0.2], [-W / 2 - 0.055, top - 0.08, 0], [-W / 2 - 0.05, top - 0.08, 0.2], [-W / 2 + 0.01, top - 0.08, 0.22]].map((p) => new THREE.Vector3(...p)));
  g.add(mesh(new THREE.TubeGeometry(hc, 30, 0.014, 10), steel));
  // 2D scanner in the front-right corner, above the bumper
  const sc = new THREE.Group(); place(sc, W / 2 - 0.02, y0 + 0.13, D / 2 - 0.02); g.add(sc);
  sc.add(place(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 24), dark), 0, -0.035, 0));
  sc.add(place(mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.045, 24), named(new THREE.MeshPhysicalMaterial({ color: 0x0c0d0e, roughness: 0.08, clearcoat: 1 }), 'scannerWindow')), 0, 0, 0));
  sc.add(place(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 24), dark), 0, 0.032, 0));
  // casters (100 mm) and floor locks (engaged: rubber foot down on the floor)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Group(); place(c, sx * (W / 2 - 0.09), 0, sz * (D / 2 - 0.09), 0, sx * sz * 0.3, 0); g.add(c);
    c.add(place(mesh(rbox(0.09, 0.008, 0.09, 0.002), steel), 0, y0 - 0.004, 0));
    c.add(place(mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 16), steel), 0, y0 - 0.015, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.005, 0.075, 0.04, 0.0015), steel), s * 0.022, 0.075, -0.014));
    const wheel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.034, 28).rotateZ(H), rubber); place(wheel, 0, 0.05, -0.02); c.add(wheel);
    c.add(place(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.038, 16).rotateZ(H), colorMaterial(0x9aa0a4, { roughness: 0.5 })), 0, 0.05, -0.02));
    const lk = new THREE.Group(); place(lk, sx * (W / 2 - 0.2), 0, sz * (D / 2 - 0.05)); g.add(lk);
    lk.add(place(mesh(rbox(0.06, 0.01, 0.05, 0.002), steel), 0, y0 - 0.005, 0));
    lk.add(place(mesh(new THREE.CylinderGeometry(0.014, 0.014, y0 - 0.03, 14), steel), 0, (y0 - 0.03) / 2 + 0.02, 0));
    lk.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 16), rubber), 0, 0.01, 0));
    lk.add(place(mesh(rbox(0.05, 0.008, 0.03, 0.002), colorMaterial(0x3e4246, { roughness: 0.5 })), 0, 0.075, sz * 0.03, sz * 0.4, 0, 0)); // pedal
  }
  // arm mount plate
  const [ax, az] = armAt;
  g.add(place(mesh(rbox(0.24, 0.02, 0.24, 0.004), colorMaterial(0x6d7277, { roughness: 0.4, metalness: 0.7 })), ax, top + 0.01, az));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 6), steel), ax + sx * 0.1, top + 0.024, az + sz * 0.1));
  // grommet and hose from the cabinet to the arm base
  g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20), rubber), ax - 0.2, top + 0.006, az - 0.12));
  const hose = new THREE.CatmullRomCurve3([[ax - 0.2, top, az - 0.12], [ax - 0.2, top + 0.06, az - 0.12], [ax - 0.12, top + 0.06, az - 0.13], [ax - 0.06, top + 0.04, az - 0.1]].map((p) => new THREE.Vector3(...p)));
  g.add(mesh(new THREE.TubeGeometry(hose, 20, 0.011, 8), colorMaterial(0x1c1d1e, { roughness: 0.6 })));
  // mast: 60 mm square tube, base flange, cable conduit, camera bracket, stack light, tablet arm
  const [mx, mz] = mastAt, mastLen = mastH - top;
  g.add(place(mesh(rbox(0.14, 0.012, 0.14, 0.003), steel), mx, top + 0.006, mz));
  g.add(place(mesh(rbox(0.06, mastLen, 0.06, 0.004), alu), mx, top + mastLen / 2, mz));
  g.add(place(mesh(rbox(0.025, mastLen - 0.15, 0.02, 0.004), dark), mx + 0.04, top + (mastLen - 0.15) / 2 + 0.02, mz));
  const st = stackLight(); place(st, mx, mastH, mz); g.add(st);
  const cb = new THREE.Group(); place(cb, mx, mastH - 0.12, mz); g.add(cb);
  cb.add(place(mesh(rbox(0.36, 0.025, 0.025, 0.004), alu), 0.2, 0, 0.02));
  const cam = depthCamera(); place(cam, 0.36, -0.03, 0.03); cam.rotation.set(0, 0, 0); cam.rotateY(0.9); cam.rotateX(0.75); cb.add(cam);
  const tab = new THREE.Group(); place(tab, mx, top + 0.4, mz); g.add(tab);
  tab.add(place(mesh(rbox(0.04, 0.04, 0.03, 0.006), dark), 0, 0, 0.045));
  tab.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 12).rotateX(H), steel), 0, 0, 0.15));
  const pad = new THREE.Group(); place(pad, 0, 0.02, 0.26, -0.45, 0.25, 0); tab.add(pad);
  pad.add(mesh(rbox(0.26, 0.175, 0.012, 0.01), colorMaterial(0x161718, { roughness: 0.5 })));
  pad.add(place(mesh(new THREE.BoxGeometry(0.236, 0.152, 0.0004), named(new THREE.MeshPhysicalMaterial({ color: 0x000000, map: tabletScreen(), emissiveMap: tabletScreen(), emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.08, clearcoat: 1 }), 'tabletScreen'), { cast: false }), 0, 0, 0.0065));
  const armMount = new THREE.Vector3(ax, top + 0.02, az);
  return { group: g, top, armMount, mast: new THREE.Vector3(mx, mastH, mz) };
}
