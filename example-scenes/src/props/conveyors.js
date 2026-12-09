// Conveyor sections along x. Both return { group, setTravel(d), top, z, width }: setTravel moves the
// rollers or belt by distance d (a pure function of d, so scenes drive it from t).
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place, beam } from '../stage/geometry.js';

function frame(g, m, { x0, x1, z, width, railY, legsTo, legStep = 1.25 }) {
  const len = x1 - x0;
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(len, 0.11, 0.012, 0.003), m.steelPaint), (x0 + x1) / 2, railY, z + s * width / 2));
    g.add(place(mesh(rbox(len, 0.012, 0.04, 0.003), m.steelPaint), (x0 + x1) / 2, railY - 0.055, z + s * (width / 2 - 0.014)));
  }
  for (let lx = x0 + 0.3; lx < x1; lx += legStep) {
    for (const s of [-1, 1]) {
      g.add(beam(m.steelPaint, [lx, 0.02, z + s * (width / 2 - 0.02)], [lx, legsTo, z + s * (width / 2 - 0.02)], 0.045));
      g.add(place(mesh(rbox(0.08, 0.012, 0.08, 0.003), m.steelPaint), lx, 0.006, z + s * (width / 2 - 0.02)));
    }
    g.add(beam(m.steelPaint, [lx, 0.25, z - width / 2 + 0.02], [lx, 0.25, z + width / 2 - 0.02], 0.035));
  }
}

/** Gravity/driven roller conveyor. top: height of the roller tops. */
export function rollerConveyor({ x0 = -2.6, x1 = 2.8, z = 0.22, width = 0.46, top = 0.865, pitch = 0.075, guards = true, motor = true } = {}) {
  const m = materials(), g = new THREE.Group(), rr = 0.024;
  const n = Math.floor((x1 - x0) / pitch), axleY = top - rr, xs = [];
  const rollerGeo = new THREE.CylinderGeometry(rr, rr, width - 0.03, 24, 1); rollerGeo.rotateX(Math.PI / 2);
  const rollers = new THREE.InstancedMesh(rollerGeo, m.roller, n); rollers.castShadow = rollers.receiveShadow = true;
  for (let i = 0; i < n; i++) xs.push(x0 + (i + 0.5) * pitch);
  g.add(rollers);
  frame(g, m, { x0, x1, z, width, railY: axleY - 0.02, legsTo: axleY - 0.08 });
  if (guards) for (const s of [-1, 1]) g.add(place(mesh(rbox(x1 - x0, 0.025, 0.014, 0.004), m.steelPaint), (x0 + x1) / 2, top + 0.03, z + s * (width / 2 + 0.001)));
  if (motor) g.add(place(mesh(rbox(0.16, 0.12, 0.14, 0.01), m.blackPlastic), x1 - 0.5, axleY - 0.15, z + width / 2 + 0.05));
  const q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3();
  function setTravel(d) {
    q.setFromAxisAngle(axis, -d / rr);
    for (let i = 0; i < n; i++) rollers.setMatrixAt(i, M4.compose(p.set(xs[i], axleY, z), q, one));
    rollers.instanceMatrix.needsUpdate = true;
  }
  setTravel(0);
  return { group: g, setTravel, top, z, width, x0, x1 };
}

let beltTex = null;
function beltTexture() {
  if (beltTex) return beltTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#2a2b2c'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 400; i++) { const v = 30 + Math.floor(((i * 7919) % 97) / 4); g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect((i * 37) % 64, (i * 53) % 64, 2, 1); }
  beltTex = new THREE.CanvasTexture(c); beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.colorSpace = THREE.SRGBColorSpace;
  return beltTex;
}
/** Flat belt conveyor: a dark rubber belt between side rails; setTravel scrolls the belt texture. */
export function beltConveyor({ x0 = -1.5, x1 = 1.5, z = 0, width = 0.5, top = 0.8 } = {}) {
  const m = materials(), g = new THREE.Group(), len = x1 - x0;
  const tex = beltTexture().clone(); tex.repeat.set(len / 0.1, width / 0.1); tex.needsUpdate = true;
  const belt = mesh(rbox(len, 0.01, width - 0.03, 0.004, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  place(belt, (x0 + x1) / 2, top - 0.005, z); g.add(belt);
  for (const x of [x0, x1]) { const d = mesh(new THREE.CylinderGeometry(0.03, 0.03, width - 0.03, 20).rotateX(Math.PI / 2), m.roller); place(d, x, top - 0.03, z); g.add(d); }
  frame(g, m, { x0, x1, z, width, railY: top - 0.04, legsTo: top - 0.1 });
  function setTravel(d) { tex.offset.x = -(d / 0.1) % 1; }
  return { group: g, setTravel, top, z, width, x0, x1 };
}
