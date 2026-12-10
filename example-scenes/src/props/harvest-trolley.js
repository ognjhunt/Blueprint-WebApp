/**
 * Plain pipe-rail battery trolley for an arm, and a truss-harvesting tool for the arm's flange. No marks.
 *
 *   pipeRailTrolley({ gauge, railY, railR })  -> { group, wheels[], wheelR, armMount (Vector3), armMountY,
 *                                                crate: {x, z, y}, mastHead (Object3D) }   origin: floor, centre
 *                                                between the rails; front is -z.
 *   harvestTool()  -> { group, tcp, setGrip(0 open..1 closed), setBlade(0 rest..1 through) }   in the flange
 *                     frame (tool0: +z out of the flange). The tool point is between the finger pads.
 */
import * as THREE from 'three';
import { rbox as rbox2, mesh, place } from '../stage/geometry.js';

// rounded boxes with one bevel step (the parts are small in the picture)
const rbox = (w, h, d, r = 0.004, seg = 1) => rbox2(w, h, d, r, seg);
import { colorMaterial, wearMap } from './wear.js';
import { mergeAll, rod } from './greenhouse.js';

const H = Math.PI / 2;
const mats = {};
const M = () => (mats.paint ||= {
  frame: new THREE.MeshPhysicalMaterial({ name: 'trolleyFrame', color: 0x9da3a2, roughness: 1, roughnessMap: wearMap(81, 0.8, 0.5), metalness: 0.35, clearcoat: 0.1 }),
  body: new THREE.MeshPhysicalMaterial({ name: 'trolleyBody', color: 0x59605f, roughness: 1, roughnessMap: wearMap(82, 0.7, 0.55), metalness: 0.1, clearcoat: 0.15 }),
  deck: new THREE.MeshStandardMaterial({ name: 'deck', color: 0xb9bdbf, roughness: 1, roughnessMap: wearMap(83, 0.9, 0.45), metalness: 0.8 }),
  wheel: new THREE.MeshStandardMaterial({ name: 'wheelPoly', color: 0x2b2c2b, roughness: 0.6 }),
  hub: new THREE.MeshStandardMaterial({ name: 'hub', color: 0x8d9295, roughness: 0.4, metalness: 0.85 }),
  rubber: new THREE.MeshStandardMaterial({ name: 'rubber', color: 0x161616, roughness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ name: 'darkPlastic', color: 0x1e1f20, roughness: 0.5 }),
  glass: new THREE.MeshPhysicalMaterial({ name: 'lens', color: 0x060708, roughness: 0.05, clearcoat: 1 }),
  copper: new THREE.MeshStandardMaterial({ name: 'contacts', color: 0xb07a4a, roughness: 0.35, metalness: 1 }),
  steel: new THREE.MeshStandardMaterial({ name: 'steel', color: 0xc9ccce, roughness: 0.28, metalness: 1 }),
  anod: new THREE.MeshPhysicalMaterial({ name: 'toolBody', color: 0x2c2f33, roughness: 0.42, metalness: 0.55, clearcoat: 0.2 }),
  silicone: new THREE.MeshPhysicalMaterial({ name: 'pad', color: 0xaeb3ad, roughness: 0.72, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }),
  cable: new THREE.MeshStandardMaterial({ name: 'cable', color: 0x18191a, roughness: 0.55 }),
});

/** Grooved polyurethane wheel for a pipe, axis along x. */
function wheelGeometry(R = 0.07, groove = 0.06, w = 0.05) {
  const pts = [];
  pts.push(new THREE.Vector2(0.02, -w / 2), new THREE.Vector2(R - 0.004, -w / 2), new THREE.Vector2(R, -w / 2 + 0.004));
  for (let i = 0; i <= 10; i++) { const s = -1 + (2 * i) / 10, y = s * w * 0.36; pts.push(new THREE.Vector2(groove + (R - groove) * Math.pow(Math.abs(s), 1.6), y)); }
  pts.push(new THREE.Vector2(R, w / 2 - 0.004), new THREE.Vector2(R - 0.004, w / 2), new THREE.Vector2(0.02, w / 2));
  const g = new THREE.LatheGeometry(pts, 24); g.rotateZ(H); return g;
}

export function pipeRailTrolley({ gauge = 0.55, railY = 0.115, railR = 0.0255 } = {}) {
  const m = M(), g = new THREE.Group(); g.name = 'trolley';
  const wR = 0.07, groove = 0.058, wy = railY + railR + groove, wheels = [];
  const half = gauge / 2, L = 1.3, chY = 0.3;
  // wheels in forks under the side channels
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Group(); place(w, sx * half, wy, sz * 0.47);
    w.add(mesh(wheelGeometry(wR, groove, 0.052), m.wheel));
    w.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.058, 20).rotateZ(H), m.hub));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; w.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.062, 6).rotateZ(H), m.steel), 0, Math.cos(a) * 0.021, Math.sin(a) * 0.021)); }
    g.add(w); wheels.push(w);
    for (const fx of [-1, 1]) g.add(place(mesh(rbox(0.006, chY - wy + 0.03, 0.07, 0.002), m.frame), sx * half + fx * 0.034, (chY + wy) / 2 - 0.005, sz * 0.47));
    g.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 12).rotateZ(H), m.steel), sx * half, wy, sz * 0.47));
    for (const fx of [-1, 1]) g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 6).rotateZ(H), m.steel), sx * half + fx * 0.04, wy, sz * 0.47));
  }
  // side channels and cross members
  for (const sx of [-1, 1]) {
    g.add(place(mesh(rbox(0.08, 0.05, L, 0.003), m.frame), sx * half, chY + 0.025, 0));
    g.add(place(mesh(rbox(0.012, 0.03, L - 0.08, 0.002), m.frame), sx * (half - 0.034), chY + 0.06, 0));
  }
  for (const z of [-0.6, -0.2, 0.2, 0.6]) g.add(place(mesh(rbox(gauge, 0.04, 0.05, 0.003), m.frame), 0, chY + 0.02, z));
  // battery / drive box between the pipes, vents and a charge port
  g.add(place(mesh(rbox(0.4, 0.3, 1.12, 0.02), m.body), 0, 0.2 + 0.15 - 0.03, 0));
  for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) g.add(place(mesh(new THREE.BoxGeometry(0.006, 0.012, 0.16), m.dark), sx * 0.2015, 0.24 + i * 0.016, 0.28));
  g.add(place(mesh(rbox(0.07, 0.05, 0.012, 0.004), m.dark), 0.09, 0.3, -0.563));
  for (const x of [-0.04, 0.04]) g.add(place(mesh(rbox(0.05, 0.016, 0.008, 0.002), m.copper), x, 0.22, -0.565));
  // deck plate
  g.add(place(mesh(rbox(0.64, 0.012, L + 0.02, 0.003), m.deck), 0, 0.506, 0));
  const deckY = 0.512;
  for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.6, 0.12, 0.04, 0.012), m.rubber), 0, 0.42, sz * (L / 2 + 0.02))); // bumpers
  // arm pedestal
  const armMount = new THREE.Vector3(0.1, deckY + 0.138, -0.25);
  g.add(place(mesh(rbox(0.24, 0.014, 0.24, 0.003), m.frame), armMount.x, deckY + 0.007, armMount.z));
  g.add(place(mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.11, 24), m.frame), armMount.x, deckY + 0.069, armMount.z));
  g.add(place(mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.014, 24), m.frame), armMount.x, armMount.y - 0.007, armMount.z));
  for (let k = 0; k < 4; k++) { const a = k * H + 0.785; g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), m.steel), armMount.x + Math.cos(a) * 0.1, deckY + 0.018, armMount.z + Math.sin(a) * 0.1)); }
  // crate holder: low angle frame with corner posts
  const crate = { x: -0.045, z: 0.31, y: deckY + 0.008 };
  for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.43, 0.03, 0.012, 0.002), m.frame), crate.x, deckY + 0.015, crate.z + sz * 0.307));
  for (const sx of [-1, 1]) g.add(place(mesh(rbox(0.012, 0.03, 0.62, 0.002), m.frame), crate.x + sx * 0.207, deckY + 0.015, crate.z));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(place(mesh(rbox(0.025, 0.08, 0.025, 0.003), m.frame), crate.x + sx * 0.212, deckY + 0.04, crate.z + sz * 0.312));
  // camera mast at the front left, camera head aimed by the scene
  const mx = 0.235, mz = -0.58, top = 1.15;
  g.add(place(mesh(rbox(0.03, top - deckY, 0.03, 0.003), m.frame), mx, (top + deckY) / 2, mz));
  g.add(place(mesh(rbox(0.07, 0.008, 0.07, 0.002), m.frame), mx, deckY + 0.004, mz));
  g.add(mesh(rod([mx + 0.02, deckY, mz + 0.01], [mx + 0.02, top - 0.04, mz + 0.01], 0.0035, 6), m.cable));
  const mastHead = new THREE.Group(); place(mastHead, mx, top + 0.02, mz); g.add(mastHead);
  mastHead.add(place(mesh(rbox(0.04, 0.03, 0.04, 0.004), m.frame), 0, -0.005, 0));
  const head = new THREE.Group(); head.position.set(0, 0.03, 0); mastHead.add(head); mastHead.userData.head = head;
  head.add(mesh(rbox(0.035, 0.032, 0.11, 0.006), m.dark)); // lenses on the -x face before aiming
  for (const z of [-0.035, 0.035]) head.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 18).rotateZ(H), m.glass), -0.0185, 0, z));
  head.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 12).rotateZ(H), m.glass), -0.0185, 0.008, 0));
  // e-stop on the rear corner, status lamp, arm cable from the box to the base
  const es = new THREE.Group(); place(es, 0.24, deckY, 0.6); g.add(es);
  es.add(place(mesh(rbox(0.06, 0.06, 0.06, 0.006), colorMaterial(0xcda433, { roughness: 0.5, wear: 0.5, seed: 9 })), 0, 0.03, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.016, 24), new THREE.MeshPhysicalMaterial({ color: 0x9e1d16, roughness: 0.35, clearcoat: 0.6 })), 0, 0.068, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.05, 16), m.dark), -0.24, deckY + 0.025, -0.6));
  g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 16), new THREE.MeshPhysicalMaterial({ color: 0x4f8a5c, roughness: 0.3, emissive: 0x3f8a52, emissiveIntensity: 0.5 })), -0.24, deckY + 0.06, -0.6));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.18, deckY, -0.4), new THREE.Vector3(0.17, deckY + 0.02, -0.33), new THREE.Vector3(0.155, deckY + 0.05, -0.3), new THREE.Vector3(0.15, deckY + 0.07, -0.27)]), 10, 0.0065, 8), m.cable));
  g.add(place(mesh(rbox(0.05, 0.012, 0.03, 0.003), m.dark), 0.18, deckY + 0.006, -0.41));
  return { group: g, wheels, wheelR: groove, armMount, crate, mastHead, deckY };
}

/** Truss harvesting tool: two soft fingers on a slide, a pivoting blade in front of them, a fixed anvil. */
export function harvestTool() {
  const m = M(), g = new THREE.Group(); g.name = 'harvestTool';
  const z = (o, x, y, zz, rx = 0, ry = 0, rz = 0) => { place(o, x, y, zz, rx, ry, rz); g.add(o); return o; };
  z(mesh(new THREE.CylinderGeometry(0.0315, 0.0315, 0.008, 32).rotateX(H), m.anod), 0, 0, 0.004);
  z(mesh(rbox(0.062, 0.06, 0.07, 0.008), m.anod), 0, 0.004, 0.043);
  z(mesh(rbox(0.056, 0.018, 0.028, 0.004), m.anod), 0, -0.022, 0.09);
  z(mesh(rbox(0.012, 0.004, 0.05, 0.001), m.steel), 0, -0.0315, 0.09); // slide rail
  // cable gland on the side
  z(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 12).rotateZ(H), m.dark), 0.034, 0.015, 0.03);
  const fingers = [];
  for (const s of [-1, 1]) {
    const f = new THREE.Group(); g.add(f);
    f.add(place(mesh(rbox(0.012, 0.026, 0.016, 0.002), m.anod), 0, -0.035, 0.093)); // carrier on the slide
    const pad = mesh(rbox(0.011, 0.022, 0.05, 0.0045, 2), m.silicone); place(pad, -s * 0.0005, -0.045, 0.125); f.add(pad);
    for (let i = 0; i < 4; i++) f.add(place(mesh(rbox(0.0015, 0.02, 0.003, 0.0006), m.silicone), -s * 0.006, -0.045, 0.107 + i * 0.012)); // grip ribs
    f.userData.side = s; fingers.push(f);
  }
  // blade: pivot bracket on +x, blade swinging across the finger line just in front of the pads; anvil on -x
  z(mesh(rbox(0.004, 0.006, 0.066, 0.001), m.anod), 0.035, -0.018, 0.124);
  z(mesh(rbox(0.004, 0.02, 0.006, 0.001), m.anod), 0.035, -0.026, 0.155);
  z(mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.045, 16).rotateX(H), m.dark), 0.035, -0.008, 0.115); // blade actuator
  z(mesh(rbox(0.004, 0.006, 0.066, 0.001), m.anod), -0.035, -0.018, 0.124);
  z(mesh(rbox(0.004, 0.038, 0.006, 0.001), m.anod), -0.035, -0.035, 0.155);
  z(mesh(rbox(0.026, 0.006, 0.004, 0.001), m.steel), -0.021, -0.052, 0.155);
  const pivot = new THREE.Group(); place(pivot, 0.026, -0.03, 0.157); g.add(pivot);
  pivot.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 12).rotateX(H), m.steel));
  const bs = new THREE.Shape(); bs.moveTo(0, -0.004); bs.quadraticCurveTo(0.02, -0.007, 0.037, 0.002); bs.quadraticCurveTo(0.02, 0.0015, 0, 0.004); bs.lineTo(0, -0.004);
  const blade = new THREE.ExtrudeGeometry(bs, { depth: 0.0012, bevelEnabled: false, curveSegments: 6 }); blade.translate(0, 0, -0.0006);
  pivot.add(mesh(blade, m.steel));
  const tcp = new THREE.Object3D(); tcp.name = 'tcp'; tcp.position.set(0, -0.045, 0.125); g.add(tcp);
  const open = 0.042, closed = 0.006, rest = -0.5, through = -2.85;
  const setGrip = (c) => { const gap = open + (closed - open) * c; for (const f of fingers) f.position.x = f.userData.side * (gap / 2 + 0.0055); };
  const setBlade = (b) => { pivot.rotation.z = rest + (through - rest) * b; };
  setGrip(0); setBlade(0);
  return { group: g, tcp, setGrip, setBlade, fingers, pivot };
}
