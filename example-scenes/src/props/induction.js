// Equipment at a parcel sorter's induction station: the induction belt (with yellow guard brackets and a
// turning tail roller), a sloped receiving tray fed by a gravity chute, a stack light, a small status
// screen on a post, and a gaylord of rejects. Unbranded. Origins at the floor; metres.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { rbox, mesh, place, beam } from '../stage/geometry.js';
import { rng } from '../stage/rng.js';
import { colorMaterial, worn } from './wear.js';

const H = Math.PI / 2;
const yellowPaint = () => colorMaterial(0xd6a922, { roughness: 0.5, wear: 0.55, seed: 7 });
const greyPaint = () => colorMaterial(0x6f777d, { roughness: 0.55, metalness: 0.25, wear: 0.4, seed: 4 });
const stainless = () => worn(materials().alu, 0.6, 2);
let slideMat = null;
/** Used stainless slide sheet: darker brushed base, polished lanes and grime along the slide direction (u). */
function slideMaterial() {
  if (slideMat) return slideMat;
  const W = 1024, Hh = 256, c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d'), r = rng(91);
  g.fillStyle = '#7b7f83'; g.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 1400; i++) { const y = r() * Hh, v = 120 + Math.floor(r() * 50); g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.25)`; g.fillRect(r() * W, y, 20 + r() * 200, 1); }
  // parcel-worn lanes (brighter, polished) and grime at the edges
  for (const [y0, h] of [[60, 40], [140, 55]]) { const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(200,204,208,0)'); gr.addColorStop(0.5, 'rgba(200,204,208,0.25)'); gr.addColorStop(1, 'rgba(200,204,208,0)'); g.fillStyle = gr; g.fillRect(0, y0, W, h); }
  for (const y0 of [0, Hh - 26]) { const gr = g.createLinearGradient(0, y0, 0, y0 + 26); gr.addColorStop(y0 ? 0 : 1, 'rgba(60,55,48,0)'); gr.addColorStop(y0 ? 1 : 0, 'rgba(60,55,48,0.45)'); g.fillStyle = gr; g.fillRect(0, y0, W, 26); }
  g.globalAlpha = 0.18; for (let i = 0; i < 60; i++) { g.fillStyle = r() < 0.5 ? '#4a4540' : '#d8d6d0'; g.fillRect(r() * W, r() * Hh, 2 + r() * 40, 1 + r() * 2); }
  for (let i = 0; i < 6; i++) { g.fillStyle = '#5a4a3a'; const x = r() * W, y = 40 + r() * 170; g.beginPath(); g.ellipse(x, y, 30 + r() * 60, 6 + r() * 10, 0, 0, Math.PI * 2); g.fill(); } // tape residue and scuff patches
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  slideMat = new THREE.MeshPhysicalMaterial({ map: t, metalness: 0.6, roughness: 0.5, roughnessMap: worn(materials().alu, 0.6, 2).roughnessMap }); slideMat.name = 'chuteSlide';
  return slideMat;
}

let beltMat = null;
function beltMaterial() {
  if (beltMat) return beltMat;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), r = rng(77);
  g.fillStyle = '#262728'; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 3000; i++) { const v = 30 + Math.floor(r() * 18); g.fillStyle = `rgb(${v},${v},${v + 1})`; g.fillRect(r() * 512, r() * 128, 1 + r() * 3, 1); }
  // wear lane where parcels ride, a few scuffs and a splice
  g.fillStyle = 'rgba(120,120,118,0.07)'; g.fillRect(0, 34, 512, 46);
  g.strokeStyle = 'rgba(160,155,150,0.12)'; for (let i = 0; i < 40; i++) { g.lineWidth = 0.5 + r(); g.beginPath(); const x = r() * 512, y = r() * 128; g.moveTo(x, y); g.lineTo(x + r.range(10, 60), y + r.range(-2, 2)); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  beltMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.78 }); beltMat.name = 'beltRubber';
  return beltMat;
}

/**
 * Induction belt along +x from x0 (tail) to x1. top: belt surface height. The belt itself does not
 * scroll: setTravel(d) turns the tail roller; show motion by what rides on it.
 * Far side (+z): side guide on yellow brackets. Near side (-z): a low edge lip, open for reaching.
 */
export function inductionBelt({ x0 = -0.3, x1 = 4.6, z = 0.5, width = 0.56, top = 0.8 } = {}) {
  const m = materials(), g = new THREE.Group(), len = x1 - x0, rr = 0.045, paint = greyPaint(), yellow = yellowPaint();
  // belt: top run, return run, wrapped round the tail drum
  g.add(place(mesh(rbox(len, 0.008, width, 0.003, 1), beltMaterial()), x0 + len / 2, top - 0.004, z));
  g.add(place(mesh(rbox(len, 0.008, width, 0.003, 1), beltMaterial()), x0 + len / 2, top - 2 * rr + 0.004, z));
  const wrapG = new THREE.CylinderGeometry(rr, rr, width, 32, 1, true, Math.PI, Math.PI); wrapG.rotateX(H);
  const wrapM = mesh(wrapG, beltMaterial()); place(wrapM, x0, top - rr, z); wrapM.scale.set(1.0, 1, 1); g.add(wrapM);
  // slider bed under the top run, side frames (channel), end plates
  g.add(place(mesh(rbox(len, 0.006, width - 0.02, 0.002, 1), m.steelPaint), x0 + len / 2, top - 0.012, z));
  for (const s of [-1, 1]) {
    const zf = z + s * (width / 2 + 0.012);
    g.add(place(mesh(rbox(len + 0.06, 0.14, 0.006, 0.002, 1), paint), x0 + len / 2 - 0.03, top - 0.06, zf));
    g.add(place(mesh(rbox(len + 0.06, 0.006, 0.035, 0.002, 1), paint), x0 + len / 2 - 0.03, top - 0.128, zf - s * 0.016));
    // tail bearing housing
    g.add(place(mesh(rbox(0.07, 0.06, 0.03, 0.006, 2), colorMaterial(0x2b2d30, { roughness: 0.5 })), x0, top - rr, zf + s * 0.018));
  }
  // near-side edge lip (low, rounded) so the robot can reach over
  g.add(place(mesh(rbox(len, 0.018, 0.012, 0.005, 2), paint), x0 + len / 2, top + 0.006, z - width / 2 - 0.016));
  // legs with feet and cross ties
  for (let lx = x0 + 0.55; lx < x1; lx += 1.5) {
    for (const s of [-1, 1]) {
      const zl = z + s * (width / 2 - 0.01);
      g.add(place(mesh(rbox(0.05, top - 0.14, 0.05, 0.004, 1), paint), lx, (top - 0.14) / 2, zl));
      g.add(place(mesh(rbox(0.1, 0.01, 0.1, 0.003, 1), paint), lx, 0.005, zl));
      g.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), m.steelPaint), lx + 0.03, 0.02, zl + 0.03));
    }
    g.add(place(mesh(rbox(0.04, 0.04, width, 0.003, 1), paint), lx, 0.3, z));
  }
  // far-side guide: yellow brackets carrying a UHMW-faced rail
  for (let bx = x0 + 0.25; bx < x1 - 0.1; bx += 0.6) {
    const b = new THREE.Group(); place(b, bx, top, z + width / 2 + 0.02);
    b.add(place(mesh(rbox(0.06, 0.2, 0.008, 0.002, 1), yellow), 0, 0.02, 0.008));       // upright plate bolted to the frame
    b.add(place(mesh(rbox(0.06, 0.008, 0.07, 0.002, 1), yellow), 0, 0.12, -0.022));      // arm over the rail
    b.add(place(mesh(rbox(0.06, 0.1, 0.008, 0.002, 1), yellow), 0, 0.075, -0.055));      // rail holder
    for (const dy of [-0.04, -0.0]) b.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 8), m.steelPaint), 0.018, dy, 0.016, H, 0, 0));
    b.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 12), m.blackPlastic), 0, 0.075, -0.04, H, 0, 0)); // adjust knob
    g.add(b);
  }
  g.add(place(mesh(rbox(len - 0.1, 0.07, 0.012, 0.003, 1), colorMaterial(0xe8e6df, { roughness: 0.4, wear: 0.4, seed: 3 })), x0 + len / 2 + 0.05, top + 0.055, z + width / 2 - 0.045));
  g.add(place(mesh(rbox(len - 0.1, 0.06, 0.004, 0.001, 1), colorMaterial(0x7b8187, { roughness: 0.4, metalness: 0.6 })), x0 + len / 2 + 0.05, top + 0.075, z + width / 2 - 0.036));
  // motor box under the head end and a photo-eye pair across the belt downstream of the station
  g.add(place(mesh(rbox(0.22, 0.16, 0.18, 0.01), colorMaterial(0x3b4a5a, { roughness: 0.5 })), x1 - 0.4, top - 0.24, z - width / 2 - 0.12));
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(0.03, 0.05, 0.03, 0.004), colorMaterial(0x24262a, { roughness: 0.5 })), 0.95, top + 0.04, z + s * (width / 2 + 0.035)));
    g.add(place(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.15, 6), m.steelPaint), 0.95, top - 0.06, z + s * (width / 2 + 0.035)));
  }
  // tail drum (turns): shaft plus drum with a lagging seam so rotation shows
  const drum = new THREE.Group(); drum.position.set(x0, top - rr, z); g.add(drum);
  const dg = new THREE.CylinderGeometry(rr - 0.005, rr - 0.005, width + 0.006, 28); dg.rotateX(H);
  drum.add(mesh(dg, m.roller));
  for (const s of [-1, 1]) {
    const cap = new THREE.CylinderGeometry(0.022, 0.022, 0.006, 20); cap.rotateX(H);
    const c = mesh(cap, m.aluDark); c.position.z = s * (width / 2 + 0.006); drum.add(c);
    const bolt = rbox(0.008, 0.008, 0.008, 0.002); const b = mesh(bolt, m.steelPaint); b.position.set(0.012, 0.0, s * (width / 2 + 0.01)); drum.add(b);
    const key = rbox(0.022, 0.004, 0.004, 0.001); const k = mesh(key, colorMaterial(0xd6a922, { roughness: 0.5 })); k.position.set(0.0, 0.006, s * (width / 2 + 0.011)); drum.add(k);
  }
  function setTravel(d) { drum.rotation.z = -d / rr; }
  return { group: g, setTravel, top, z, width, x0, x1, drum };
}

/**
 * Receiving tray at the foot of a gravity chute. The tray floor slopes down toward +x (the robot) at
 * `slope`; front lip at x = front. The chute rises toward -x (and out of frame) at `chuteAngle`.
 * Returns { group, floorY(x), frame: {front, back, z0, z1, slope}, chute: {start, dir, angle, width} }.
 */
export function chuteTray({ front = -0.46, back = -1.08, z0 = 0.0, z1 = 0.58, lowY = 0.76, slope = 0.24, lip = 0.07, side = 0.16, chuteAngle = 0.62, chuteLen = 2.2, drop = 0, gate = false, chuteZ = null, chuteW = null, seed = 1 } = {}) {
  const g = new THREE.Group(), steel = stainless(), paint = greyPaint(), m = materials(), r = rng(seed);
  const t = 0.004, L = front - back, W = z1 - z0, zc = (z0 + z1) / 2;
  const cz = chuteZ ?? zc, CW = chuteW ?? W; // the chute can be narrower than the tray
  const floorY = (x) => lowY + (front - x) * Math.tan(slope);
  // floor plate (tilted), front lip with a rolled edge, side walls (trapezoids), back opening to the chute
  const fl = mesh(rbox(L / Math.cos(slope), t, W, 0.0015, 1), slideMaterial());
  place(fl, (front + back) / 2, (floorY(front) + floorY(back)) / 2 - t / 2, zc, 0, 0, -slope); g.add(fl);
  g.add(place(mesh(rbox(t, lip, W, 0.0015, 1), steel), front + t / 2, lowY + lip / 2 - 0.004, zc));
  const roll = new THREE.CylinderGeometry(0.009, 0.009, W + 0.008, 16); roll.rotateX(H);
  g.add(place(mesh(roll, steel), front + 0.004, lowY + lip, zc));
  for (const z of [z0 - t / 2, z1 + t / 2]) {
    const sh = new THREE.Shape(); // in (x, y): along the floor, side wall height `side` above it
    sh.moveTo(front, lowY - 0.01); sh.lineTo(back, floorY(back) - 0.01); sh.lineTo(back, floorY(back) + side + 0.05); sh.lineTo(front, lowY + side * 0.6); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); eg.translate(0, 0, -t / 2);
    g.add(place(mesh(eg, steel), 0, 0, z));
    // top edge of the side wall, folded
    const a = new THREE.Vector3(front, lowY + side * 0.6, z), b = new THREE.Vector3(back, floorY(back) + side + 0.05, z);
    const e = mesh(new THREE.BoxGeometry(a.distanceTo(b), 0.004, 0.025), steel); e.position.copy(a).add(b).multiplyScalar(0.5); e.position.z += (z < zc ? -1 : 1) * 0.011;
    e.rotation.z = Math.atan2(b.y - a.y, b.x - a.x); g.add(e);
  }
  // support frame under the tray
  for (const x of [front - 0.05, back + 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) g.add(place(mesh(rbox(0.05, floorY(x) - 0.03, 0.05, 0.004, 1), paint), x, (floorY(x) - 0.03) / 2, z));
  for (const x of [front - 0.05, back + 0.05]) g.add(place(mesh(rbox(0.04, 0.04, W - 0.1, 0.003, 1), paint), x, 0.25, zc));
  for (const x of [front - 0.05, back + 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) g.add(place(mesh(rbox(0.1, 0.01, 0.1, 0.003, 1), paint), x, 0.005, z));
  // gravity chute: a trough rising toward -x from the back of the tray
  const ca = chuteAngle, start = new THREE.Vector3(back + 0.02, floorY(back) + 0.005 + drop, cz), dir = new THREE.Vector3(-Math.cos(ca), Math.sin(ca), 0);
  for (const [za, zb] of [[z0, cz - CW / 2], [cz + CW / 2, z1]]) { // back wall where the tray is wider than the chute
    if (zb - za < 0.01) continue;
    g.add(place(mesh(rbox(t, side + 0.05, zb - za, 0.0015, 1), steel), back + t / 2, floorY(back) + (side + 0.05) / 2 - 0.01, (za + zb) / 2));
  }
  if (drop > 0) { // the chute ends above the tray floor: a back plate closes the gap under its lip
    g.add(place(mesh(rbox(t, drop + 0.02, W, 0.0015, 1), steel), back + t / 2, floorY(back) + (drop + 0.02) / 2 - 0.004, zc));
  }
  const chute = new THREE.Group(); chute.position.copy(start); chute.rotation.z = -ca; g.add(chute); // local -x runs up the chute
  // stainless slide surface on a painted steel trough (paint outside, under and on the wall tops)
  chute.add(place(mesh(rbox(chuteLen, t, CW, 0.0015, 1), slideMaterial()), -chuteLen / 2, -t / 2, 0));
  chute.add(place(mesh(rbox(chuteLen, 0.003, CW + 0.02, 0.001, 1), paint), -chuteLen / 2, -t - 0.0016, 0));
  for (const s of [-1, 1]) {
    chute.add(place(mesh(rbox(chuteLen, 0.2, 0.0025, 0.001, 1), steel), -chuteLen / 2, 0.1, s * (CW / 2 + 0.0013)));
    chute.add(place(mesh(rbox(chuteLen, 0.21, 0.003, 0.001, 1), paint), -chuteLen / 2, 0.1, s * (CW / 2 + 0.0042)));
    chute.add(place(mesh(rbox(chuteLen, 0.004, 0.025, 0.001, 1), paint), -chuteLen / 2, 0.2, s * (CW / 2 + 0.012)));
  }
  // chute underside stiffeners, a hanging support post at mid length
  for (let i = 1; i < 6; i++) chute.add(place(mesh(rbox(0.03, 0.03, CW, 0.003, 1), paint), -i * chuteLen / 6, -0.02, 0));
  // metering flap at the chute exit: hangs across the chute and swings up toward the tray to let one parcel go
  let gateArm = null;
  if (gate) {
    const gh = 0.155, gl = 0.14;
    gateArm = new THREE.Group(); gateArm.name = 'chuteGate'; gateArm.userData.dynamic = true;
    gateArm.position.set(-0.014, gh, 0); chute.add(gateArm);
    const shaft = new THREE.CylinderGeometry(0.009, 0.009, CW + 0.05, 16); shaft.rotateX(H);
    gateArm.add(mesh(shaft, steel));
    gateArm.add(place(mesh(rbox(0.004, gl, CW - 0.012, 0.0015, 1), slideMaterial()), 0, -gl / 2 - 0.006, 0));
    gateArm.add(place(mesh(rbox(0.012, 0.02, CW - 0.012, 0.003, 1), paint), 0, -gl - 0.004, 0)); // rubber-tipped lower edge
    for (const s of [-1, 1]) chute.add(place(mesh(rbox(0.05, 0.05, 0.035, 0.004, 1), paint), -0.014, gh, s * (CW / 2 + 0.03))); // bearing blocks
    chute.add(place(mesh(rbox(0.09, 0.06, 0.06, 0.005, 1), greyPaint()), -0.05, gh + 0.01, CW / 2 + 0.065)); // actuator
  }
  const mid = start.clone().addScaledVector(dir, chuteLen * 0.55);
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.05, mid.y - 0.05, 0.05, 0.004, 1), paint), mid.x, (mid.y - 0.05) / 2, cz + s * (CW / 2 + 0.05)));
  g.add(place(mesh(rbox(0.05, 0.05, CW + 0.16, 0.004, 1), paint), mid.x, mid.y - 0.05, cz));
  // a scuff-worn wear strip and a grime line where parcels land
  g.add(place(mesh(rbox(0.25, 0.0008, CW - 0.08, 0.0003, 1), colorMaterial(0x6d6a64, { roughness: 0.7 }), { cast: false }), back + 0.18, floorY(back + 0.18) + 0.0005, cz, 0, 0, -slope));
  void r; void m;
  return { group: g, floorY, frame: { front, back, z0, z1, slope, lowY }, chute: { start, dir, angle: ca, width: CW, length: chuteLen, gate: gateArm } };
}

/** Stack light on a short mast: red / amber / green, the green lit. Origin at its base. */
export function stackLight({ lit = 'green' } = {}) {
  const g = new THREE.Group(), m = materials();
  g.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 12), m.alu), 0, 0.06, 0));
  g.add(place(mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.03, 24), colorMaterial(0x1c1d1f, { roughness: 0.5 })), 0, 0.135, 0));
  [[0x2f9a4a, 'green'], [0xd99a1c, 'amber'], [0xb3261e, 'red']].forEach(([c, k], i) => {
    const on = k === lit;
    g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.055, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, transmission: 0, emissive: c, emissiveIntensity: on ? 1.6 : 0.02, clearcoat: 0.6 })), 0, 0.18 + i * 0.058, 0));
    g.add(place(mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 24), colorMaterial(0xcfd0cc, { roughness: 0.4 })), 0, 0.2095 + i * 0.058, 0));
  });
  g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.02, 24), colorMaterial(0x1c1d1f, { roughness: 0.5 })), 0, 0.334, 0));
  return g;
}

/** A small status screen showing coloured blocks only. Origin at the screen centre, facing +z. */
export function statusScreen({ w = 0.3, h = 0.2, seed = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'), r = rng(seed);
  x.fillStyle = '#10161c'; x.fillRect(0, 0, 300, 200);
  x.fillStyle = '#1f6f45'; x.fillRect(10, 10, 280, 34);
  const cols = ['#2b5d8a', '#2b5d8a', '#3a7a55', '#8a6d1f', '#2b5d8a', '#4a4f57'];
  for (let i = 0; i < 6; i++) { x.fillStyle = cols[i]; x.fillRect(10 + (i % 3) * 94, 56 + Math.floor(i / 3) * 62, 86, 54); }
  x.fillStyle = '#3a4048'; for (let i = 0; i < 6; i++) x.fillRect(10, 182 - i * 0 + 0, 40 + r() * 0, 8);
  x.fillStyle = '#2f9a4a'; x.fillRect(10, 182, 180, 8); x.fillStyle = '#3a4048'; x.fillRect(190, 182, 100, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  g.add(mesh(rbox(w + 0.03, h + 0.03, 0.035, 0.006, 2), colorMaterial(0x1d1f22, { roughness: 0.45 })));
  g.add(place(mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.25 }), { cast: false }), 0, 0, 0.0181));
  g.add(place(mesh(rbox(0.08, 0.08, 0.04, 0.005), colorMaterial(0x2a2c2f, { roughness: 0.5 })), 0, 0, -0.035));
  return g;
}

/** Station post: a square tube on a base plate with the screen and stack light. Origin at the floor. */
export function stationPost({ h = 1.55, yaw = 0, seed = 1 } = {}) {
  const g = new THREE.Group(), paint = greyPaint();
  g.add(place(mesh(rbox(0.06, h, 0.06, 0.004, 1), paint), 0, h / 2, 0));
  g.add(place(mesh(rbox(0.24, 0.012, 0.24, 0.003, 1), paint), 0, 0.006, 0));
  for (const [x, z] of [[-0.09, -0.09], [0.09, -0.09], [-0.09, 0.09], [0.09, 0.09]]) g.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8), materials().steelPaint), x, 0.016, z));
  const sc = statusScreen({ seed }); place(sc, 0, h - 0.28, 0.07, -0.12, 0, 0); g.add(sc);
  const sl = stackLight(); place(sl, 0, h, 0); g.add(sl);
  // e-stop and a conduit down the post
  const es = new THREE.Group(); place(es, 0.045, 1.0, 0.0);
  es.add(mesh(rbox(0.06, 0.08, 0.06, 0.006), yellowPaint()));
  es.add(place(mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.02, 20), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 })), 0, 0, 0.038, H, 0, 0));
  g.add(es);
  g.add(place(mesh(new THREE.CylinderGeometry(0.01, 0.01, h - 0.1, 8), colorMaterial(0x2a2c2f, { roughness: 0.6 })), -0.045, (h - 0.1) / 2, -0.02));
  g.rotation.y = yaw; return g;
}

/** Gaylord (bulk corrugated box) on a pallet, flaps flopped open. Origin at the floor. */
export function gaylord({ w = 1.15, d = 0.98, h = 0.8, seed = 1 } = {}) {
  const m = materials(), g = new THREE.Group(), r = rng(seed), t = 0.012, board = worn(m.board, 0.5, seed);
  const pal = new THREE.Group(); g.add(pal);
  const wood = colorMaterial(0x9c7e58, { roughness: 0.85, wear: 0.5, seed });
  for (let i = -3; i <= 3; i++) pal.add(place(mesh(rbox(1.2, 0.02, 0.1, 0.003), wood), 0, 0.134, i * 0.155));
  for (const s of [-1, 0, 1]) pal.add(place(mesh(rbox(1.2, 0.1, 0.1, 0.004), wood), 0, 0.072, s * 0.45));
  const y0 = 0.144;
  g.add(place(mesh(rbox(w, t, d, 0.003, 1), board), 0, y0 + t / 2, 0));
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(w, h, t, 0.003, 1), board), 0, y0 + h / 2, s * (d / 2 - t / 2)));
    g.add(place(mesh(rbox(t, h, d - 2 * t, 0.003, 1), board), s * (w / 2 - t / 2), y0 + h / 2, 0));
  }
  // flaps hanging outward at varied angles
  const flap = (len, dep, px, pz, axis, s) => {
    const p = new THREE.Group(); p.position.set(px, y0 + h, pz);
    const f = mesh(rbox(axis === 'x' ? len : t, dep, axis === 'x' ? t : len, 0.003, 1), board); f.position.y = dep / 2; p.add(f);
    const a = r.range(1.9, 2.5);
    if (axis === 'x') p.rotation.x = s * a; else p.rotation.z = -s * a;
    g.add(p);
  };
  flap(w - 0.01, d * 0.48, 0, d / 2 - t / 2, 'x', 1); flap(w - 0.01, d * 0.48, 0, -d / 2 + t / 2, 'x', -1);
  flap(d - 0.02, d * 0.45, w / 2 - t / 2, 0, 'z', 1); flap(d - 0.02, d * 0.45, -w / 2 + t / 2, 0, 'z', -1);
  // banding strap
  g.add(place(mesh(new THREE.BoxGeometry(w + 0.004, 0.016, 0.0012), colorMaterial(0x2a2d30, { roughness: 0.4 }), { cast: false }), 0, y0 + h * 0.35, d / 2 + 0.0006));
  g.add(place(mesh(new THREE.BoxGeometry(0.0012, 0.016, d + 0.004), colorMaterial(0x2a2d30, { roughness: 0.4 }), { cast: false }), w / 2 + 0.0006, y0 + h * 0.35, 0));
  g.userData.inside = { y: y0 + t, w: w - 2 * t, d: d - 2 * t, h };
  return g;
}
