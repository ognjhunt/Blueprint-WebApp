// A generic vacuum tool built in code: a mounting plate, a row of bellows cups and a vacuum hose.
// Grey and black, no maker's design. Built in the tool flange frame (+z out of the flange).
import * as THREE from 'three';
import { mesh, place, rbox } from '../stage/geometry.js';
import { colorMaterial } from '../props/wear.js';

/** Returns { group, tcpZ, setVacuum(v) } — v 0..1 compresses the bellows slightly (gripping). */
export function suctionTool({ cups = 4, pitch = 0.045, cupR = 0.016 } = {}) {
  const g = new THREE.Group(), grey = colorMaterial(0x8e9396, { roughness: 0.4, metalness: 0.7 }), dark = colorMaterial(0x2b2d2f, { roughness: 0.5 });
  const black = colorMaterial(0x141516, { roughness: 0.7 });
  // adapter puck, then a bar plate across the cups
  g.add(place(mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 32).rotateX(Math.PI / 2), grey), 0, 0, 0.006));
  g.add(place(mesh(rbox(0.04, 0.04, 0.03, 0.004), dark), 0, 0, 0.027)); // vacuum generator block
  const L = pitch * (cups - 1) + 0.05;
  g.add(place(mesh(rbox(L, 0.04, 0.012, 0.003), grey), 0, 0, 0.048));
  // bellows: lathe profile with 2.5 folds
  const pts = [new THREE.Vector2(0.004, 0), new THREE.Vector2(0.007, 0)];
  for (let i = 0; i <= 10; i++) { const s = i / 10; pts.push(new THREE.Vector2(cupR * (0.55 + 0.35 * Math.abs(Math.sin(s * Math.PI * 2.5))), 0.004 + s * 0.024)); }
  pts.push(new THREE.Vector2(cupR * 1.05, 0.03), new THREE.Vector2(cupR * 1.08, 0.032), new THREE.Vector2(cupR * 0.9, 0.0325));
  const bellowGeo = new THREE.LatheGeometry(pts, 20).rotateX(Math.PI / 2);
  const bellows = [];
  for (let i = 0; i < cups; i++) {
    const x = (i - (cups - 1) / 2) * pitch;
    g.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 12).rotateX(Math.PI / 2), grey), x, 0, 0.06)); // fitting
    const b = mesh(bellowGeo, black); place(b, x, 0, 0.066); g.add(b); bellows.push(b);
  }
  // vacuum hose: from the block's side, looping back toward the wrist
  const hose = new THREE.CatmullRomCurve3([[0.02, 0, 0.027], [0.06, 0.01, 0.02], [0.085, 0.03, -0.03], [0.06, 0.05, -0.09], [0.02, 0.05, -0.12]].map((p) => new THREE.Vector3(...p)));
  g.add(mesh(new THREE.TubeGeometry(hose, 24, 0.006, 8), colorMaterial(0x3a3d40, { roughness: 0.45 })));
  for (const t of [0, 1]) { const f = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12), grey); f.position.copy(hose.getPoint(t)); f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hose.getTangent(t)); g.add(f); }
  const tcpZ = 0.066 + 0.0325;
  return { group: g, tcpZ, setVacuum(v) { for (const b of bellows) b.scale.z = 1 - 0.12 * v; } };
}
