/**
 * Scene "portion-food": a food-plant meal line. Two-compartment trays ride single file on a blue modular belt.
 * At the upstream station an arm portions mixed vegetables into the near compartment; at the main station,
 * the one in focus, a UR5e hanging from a stainless frame dips a stainless clamshell scoop into a hotel pan of
 * rice, closes it, lifts, swings over a moving tray, tracks it, opens and leaves a mound in the far
 * compartment. Two deposits per station per loop. Everything is a pure function of t (loop LOOP s).
 *
 * Motion: the tool point (the scoop's hinge axis) follows a Cartesian path of quintic segments (zero
 * acceleration at every waypoint, belt speed while tracking). Joint angles are solved from it at 120 Hz on a
 * bare kinematic copy of the arm when the scene loads, then interpolated.
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rbox, mesh, place, bakeStatic } from '../stage/geometry.js';
import { wrap, clamp, cyclicMoves } from '../stage/timeline.js';
import { rng } from '../stage/rng.js';
import { createArm, downPose } from '../rigs/index.js';
import { colorMaterial } from '../props/index.js';
import {
  stainless, probeThermometer, FOOD, RECIPES, mealTray, TRAY, trayCompartments, foodBed, lumpyMound, filledPan, hotelPan, panLid, pieceInstances, noise2, caster,
} from '../props/food-plant.js';

export const LOOP = 11.0;
const H = Math.PI / 2, G = 9.81;
export const HARDWARE = 'Real hardware shown: Universal Robots UR5e arms. Arm meshes come from the maker’s public ROS 2 description repository (BSD-3-Clause), simplified and with the maker’s marks removed; environment light from Poly Haven (CC0). The arm covers, the clamshell portioning scoop, the stainless frames, camera housings, belt, meal trays, hotel pans, food and the room are modelled in code. Full list: LICENSES.md.';

// ---------------------------------------------------------------- layout (world, metres)
const PITCH = 0.0254;                 // modular belt pitch
const S = 13 * PITCH;                 // tray spacing 0.3302 m
const V = (2 * S) / LOOP;             // mean belt speed: two trays per loop (0.060 m/s, 10.9 trays a minute)
// The belt is servo-driven: it slows to VS while a scoop deposits and tracks the tray, then advances the
// rest of a tray pitch with a smooth speed bump (peak about 0.12 m/s), so every tray visibly moves on.
const VS = 0.02, SLOW = [2.9, 4.1], CYC = LOOP / 2, FAST = CYC - (SLOW[1] - SLOW[0]);
const BUMP = (S - VS * CYC) / (FAST / 2);
/** Belt travel (m) at time t: increases by S every CYC seconds; pure function of t. */
function beltD(t) {
  const u = t - SLOW[0], n = Math.floor(u / CYC), tau = u - n * CYC, w = SLOW[1] - SLOW[0];
  let d = VS * tau; if (tau > w) { const f = tau - w; d += BUMP * (f / 2 - (FAST / (4 * Math.PI)) * Math.sin((2 * Math.PI * f) / FAST)); }
  return n * S + d;
}
const NT = 16, SPAN = NT * S;         // trays on the belt (wrap length)
const BELT = { x0: -3.78, x1: 2.3, z: 0, width: 0.457, top: 0.9 };
const TRAY_X0 = -3.6;                 // trays appear here, inside the tray feeder
const DRUM_R = (V * LOOP) / (2 * Math.PI * 2); // end drums turn exactly twice a loop
const STATIONS = [{ id: 'main', X: 0, recipe: 'rice', comp: 'a' }, { id: 'up', X: -5 * S, recipe: 'veg', comp: 'b' }];
const BASE = { x: -0.38, y: 1.74, z: -0.2 };    // arm base (inverted), station-local
const PAN = { z: -0.47, y: 0.83 };              // pan bottom; flange top at 0.93
const TCPZ = 0.168, R_SCOOP = 0.045, L_SCOOP = 0.075; // flange to hinge axis; bucket radius and length
const OPEN = 0.87, OPEN_DROP = 0.98;            // jaw angles (rad) when open for a dip, and when dropping
const Y = { hover: 1.0, dip: 0.893, lift: 1.045, over: 1.004, rise: 1.06 };
const PICKS = [{ x: -0.085, z: -0.43 }, { x: 0.1, z: -0.43 }];
const X_TRACK = -0.02;                          // station-local x where tracking starts (compartment centre)
// cycle (s from its start): dip 0-0.55, close 0.55-1.05, hold, lift 1.15-1.75, transfer -3.0, track 3.0-4.0, rise -4.4, return -5.5
const C = { dip: 0.55, close: 1.05, hold: 1.15, lift: 1.75, over: 3.0, trackEnd: 4.0, rise: 4.4, open0: 3.1, open1: 3.4, drop: 3.3, show: 0.8 };
const COMP = trayCompartments();
const DROP_H = Y.over - R_SCOOP * 0.4 - (BELT.top + 0.034); // clump fall height to the mound top

// ---------------------------------------------------------------- Cartesian path
function quintic(p0, v0, p1, v1, T, s, out) {
  const s2 = s * s, s3 = s2 * s, s4 = s3 * s, s5 = s4 * s;
  const h0 = 1 - 10 * s3 + 15 * s4 - 6 * s5, h1 = s - 6 * s3 + 8 * s4 - 3 * s5, h4 = -4 * s3 + 7 * s4 - 3 * s5, h5 = 10 * s3 - 15 * s4 + 6 * s5;
  for (let k = 0; k < 3; k++) out[k] = h0 * p0[k] + h1 * T * v0[k] + h4 * T * v1[k] + h5 * p1[k];
  return out;
}
/** Cyclic path through waypoints [{t, p, v | 'auto'}]; returns p(t) -> [x,y,z]. */
function cyclicPath(wps, L) {
  const W = wps.map((w) => ({ ...w, t: wrap(w.t, L) })).sort((a, b) => a.t - b.t), n = W.length;
  const at = (i) => { const j = ((i % n) + n) % n; return { w: W[j], t: W[j].t + Math.floor(i / n) * L }; };
  W.forEach((w, i) => {
    if (w.v !== 'auto') return;
    const a = at(i - 1), b = at(i + 1), v = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const vin = (w.p[k] - a.w.p[k]) / (w.t - a.t + (i === 0 ? L : 0)), vout = (b.w.p[k] - w.p[k]) / (b.t - w.t);
      v[k] = vin * vout <= 0 ? 0 : 0.5 * (vin + vout) * Math.min(1, 1.5 * Math.min(Math.abs(vin), Math.abs(vout)) / Math.max(Math.abs(vin), Math.abs(vout)));
    }
    w.vv = v;
  });
  for (const w of W) if (w.v !== 'auto') w.vv = w.v;
  return (t, out = [0, 0, 0]) => {
    t = wrap(t, L);
    let i = n - 1; for (let j = 0; j < n; j++) if (W[j].t <= t) i = j;
    let a = at(i), b = at(i + 1); if (t < W[0].t) { a = at(-1); b = at(0); }
    const T = b.t - a.t; return quintic(a.w.p, a.w.vv, b.w.p, b.w.vv, T, (t - a.t) / T, out);
  };
}
/** Waypoints of one station's two cycles (world). */
function stationPath(st, c0) {
  const X = st.X, zD = COMP[st.comp].cz, wps = [], Z = [0, 0, 0];
  for (let i = 0; i < 2; i++) {
    const c = c0 + i * (LOOP / 2), P = PICKS[i], Pn = PICKS[(i + 1) % 2], xT = X + X_TRACK;
    wps.push(
      { t: c, p: [X + P.x, Y.hover, P.z], v: Z },
      { t: c + C.dip, p: [X + P.x, Y.dip, P.z], v: Z },
      { t: c + C.close, p: [X + P.x + 0.016, Y.dip - 0.004, P.z + 0.004], v: Z },
      { t: c + C.hold, p: [X + P.x + 0.016, Y.dip - 0.003, P.z + 0.004], v: Z },
      { t: c + C.lift, p: [X + P.x + 0.02, Y.lift, P.z + 0.06], v: 'auto' },
      { t: c + C.over, p: [xT, Y.over, zD], v: [VS, 0, 0] },
      { t: c + C.trackEnd, p: [xT + VS * (C.trackEnd - C.over), Y.over - 0.002, zD], v: [VS, 0, 0] },
      { t: c + C.rise, p: [xT + VS * (C.trackEnd - C.over) + 0.05 * (C.rise - C.trackEnd), Y.rise, zD - 0.05], v: 'auto' },
    );
    void Pn;
  }
  return { wps, path: cyclicPath(wps, LOOP), c0 };
}

// ---------------------------------------------------------------- tray kinematics
const TRAY_PHI = STATIONS[0].X + X_TRACK - TRAY_X0 - beltD(C.over); // a tray centre is at the main tracking start at t = C.over
const trayX = (k, t) => TRAY_X0 + wrap(k * S + beltD(wrap(t, LOOP)) + TRAY_PHI, SPAN);
const depositX = (st) => st.X + X_TRACK + VS * (C.open1 + 0.02 - C.over); // tray x when its mound appears

// ---------------------------------------------------------------- modelled hardware
const coverMat = () => new THREE.MeshPhysicalMaterial({ name: 'armCover', color: 0xe4ddca, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.45 });
const bandMat = () => colorMaterial(0xb7bab9, { roughness: 0.45 });

function latheY(profile, segs = 36) { return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(0, r), h)), segs); }
/** Closed cylinder of radius r from h0 to h1 along y with rounded edges (radius rr). */
function roundCyl(r, h0, h1, rr = 0.01, segs = 40) {
  const p = [[0, h0]];
  for (let i = 0; i <= 5; i++) { const a = -H + (i / 5) * H; p.push([r - rr + rr * Math.cos(a), h0 + rr + rr * Math.sin(a)]); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * H; p.push([r - rr + rr * Math.cos(a), h1 - rr + rr * Math.sin(a)]); }
  p.push([0, h1]); return latheY(p, segs);
}
/** Slightly bulged sleeve along y from h0 to h1, radius r, ends tucked in. */
function sleeve(r, h0, h1, segs = 40) {
  const p = [[0, h0]], n = 18;
  for (let i = 0; i <= n; i++) { const s = i / n, end = Math.min(s, 1 - s), tuck = end < 0.07 ? Math.sqrt(1 - ((0.07 - end) / 0.07) ** 2) : 1; p.push([r * (0.985 + 0.03 * Math.sin(Math.PI * s)) * (0.55 + 0.45 * tuck), h0 + s * (h1 - h0)]); }
  p.push([0, h1]); return latheY(p, segs);
}
const alongZ = (g) => g.rotateX(H);              // lathe y -> link z
const alongNegX = (g) => g.rotateZ(H);           // lathe y -> link -x

/** Wipe-clean cover: rigid moulded sections fixed to each link (UR5e link frames). */
function addArmCover(arm) {
  const m = coverMat(), b = bandMat(), add = (parent, geo, mat = m, pos = [0, 0, 0]) => { const o = mesh(geo, mat); o.position.set(...pos); o.name = 'cover'; parent.add(o); return o; };
  const [shoulder, upper, fore, w1, w2, w3] = arm.joints;
  add(arm.base, alongZ(roundCyl(0.084, -0.002, 0.104, 0.01)));
  add(arm.base, alongZ(roundCyl(0.087, 0.088, 0.097, 0.003)), b);
  add(shoulder, alongZ(roundCyl(0.073, -0.074, 0.083, 0.016)));
  for (const x of [0, -0.425]) add(upper, alongZ(roundCyl(0.071, 0.054, 0.216, 0.016)), m, [x, 0, 0]);
  add(upper, alongNegX(sleeve(0.056, 0.05, 0.375)), m, [0, 0, 0.135]);
  for (const h of [0.085, 0.34]) add(upper, alongNegX(roundCyl(0.0585, h - 0.005, h + 0.005, 0.003)), b, [0, 0, 0.135]);
  add(upper, rbox(0.25, 0.006, 0.01, 0.002), b, [-0.2125, -0.057, 0.135]); // closure seam
  add(fore, alongZ(roundCyl(0.067, -0.057, 0.059, 0.015)));
  add(fore, alongNegX(sleeve(0.048, 0.045, 0.355)), m, [0, 0, 0.003]);
  for (const h of [0.075, 0.33]) add(fore, alongNegX(roundCyl(0.0505, h - 0.005, h + 0.005, 0.003)), b, [0, 0, 0.003]);
  add(fore, rbox(0.21, 0.006, 0.01, 0.002), b, [-0.2, -0.049, 0.003]);
  add(fore, alongZ(roundCyl(0.051, -0.053, 0.058, 0.012)), m, [-0.3922, 0, 0]);
  add(w1, alongZ(roundCyl(0.051, -0.081, 0.045, 0.012)));
  add(w2, alongZ(roundCyl(0.05, -0.053, 0.045, 0.012)));
  add(w3, alongZ(roundCyl(0.047, -0.047, -0.007, 0.006)));
}

/** Annular sector (angles from +z toward +y, radius r0..r1) extruded along x over len, centred. */
function sectorX(r0, r1, a0, a1, len, segs = 20) {
  const s = new THREE.Shape();
  for (let i = 0; i <= segs; i++) { const a = a0 + (a1 - a0) * i / segs; const x = r1 * Math.sin(a), y = r1 * Math.cos(a); i ? s.lineTo(x, y) : s.moveTo(x, y); }
  for (let i = segs; i >= 0; i--) { const a = a0 + (a1 - a0) * i / segs; s.lineTo(r0 * Math.sin(a), r0 * Math.cos(a)); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: segs });
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, -len / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)); // (sx,sy,ez) -> (ez - len/2, sx, sy)
  return g;
}

/**
 * Clamshell portioning scoop, built in the tool-point frame: hinge axis on x through the origin, jaws open
 * toward +/-y, the flange at z = -TCPZ (z points out of the tool, down when the arm points down).
 */
function buildScoop() {
  const g = new THREE.Group(), ss = stainless('satin'), ssB = stainless('brushed'), dark = colorMaterial(0x2b2d2f, { roughness: 0.5 });
  const R = R_SCOOP, LC = L_SCOOP, z0 = -TCPZ;
  const cyl = (r, h, mat, x, y, z, rx = H, ry = 0, rz = 0, seg = 28) => { const o = mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); place(o, x, y, z, rx, ry, rz); g.add(o); return o; };
  cyl(0.0315, 0.01, ssB, 0, 0, z0 + 0.005);                 // adapter plate on the flange
  cyl(0.034, 0.016, ss, 0, 0, z0 + 0.018);                  // quick-release collar
  g.add(place(mesh(rbox(0.012, 0.03, 0.008, 0.003), ss), 0.034, 0, z0 + 0.018)); // collar lever
  g.add(place(mesh(rbox(0.068, 0.05, 0.07, 0.008), ss), 0, 0, z0 + 0.061)); // sealed actuator body
  for (const z of [z0 + 0.045, z0 + 0.075]) { cyl(0.0055, 0.014, ssB, 0, 0.031, z, 0, 0, 0, 12); cyl(0.004, 0.02, colorMaterial(0x3a78c0, { roughness: 0.35 }), 0, 0.04, z, 0, 0, 0, 10); } // air fittings
  for (const s of [-1, 1]) g.add(place(mesh(rbox(0.003, 0.026, 0.084, 0.008), ss), s * (LC / 2 + 0.0045), 0, z0 + 0.096 + 0.042)); // yoke plates
  cyl(0.0065, LC + 0.018, ss, 0, 0, 0, 0, 0, H, 20);         // hinge pin bosses (through the yoke, ends only show)
  const rod = mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 1, 12), ssB); rod.rotation.x = H; g.add(rod); // piston rod, scaled per frame
  const head = mesh(rbox(LC + 0.024, 0.01, 0.007, 0.002), ss); g.add(head);
  const jaws = [], links = [];
  for (const side of [1, -1]) {
    const j = new THREE.Group(); g.add(j);
    const a0 = side > 0 ? 0 : -1.66, a1 = side > 0 ? 1.66 : 0;
    j.add(mesh(sectorX(R - 0.0012, R, a0, a1, LC), ss));                       // curved bucket wall, 1.2 mm
    for (const s of [-1, 1]) { const e = mesh(sectorX(0, R, a0, a1, 0.0015), ss); e.position.x = s * (LC / 2 - 0.00075); j.add(e); } // end plates
    const lip = mesh(new THREE.CylinderGeometry(0.0013, 0.0013, LC, 8), ss); lip.rotation.z = H; lip.position.set(side * 0.0006, 0, R - 0.0006); j.add(lip);
    for (const s of [-1, 1]) j.add(place(mesh(rbox(0.003, 0.012, 0.026, 0.004), ss), s * (LC / 2 + 0.008), -side * 0.012, -0.014, -side * 0.5, 0, 0)); // ears
    jaws.push(j);
    for (const s of [-1, 1]) { const l = mesh(new THREE.CylinderGeometry(0.002, 0.002, 1, 8), ssB); g.add(l); links.push({ l, side, s }); }
  }
  const cam = new THREE.Group(); place(cam, 0, -0.03, z0 + 0.03); g.add(cam); // small sealed wrist light (dark window)
  cam.add(mesh(rbox(0.03, 0.012, 0.02, 0.003), dark));
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function setOpen(phi) {
    jaws[0].rotation.x = -phi; jaws[1].rotation.x = phi;
    const hz = -0.04 + 0.009 * (phi / OPEN_DROP);   // crosshead moves down as the jaws open
    head.position.set(0, 0, hz); rod.position.set(0, 0, (z0 + 0.096 + hz) / 2); rod.scale.y = hz - (z0 + 0.096);
    for (const { l, side, s } of links) {
      const a = side > 0 ? -phi : phi, ey = -side * 0.012, ez = -0.024;
      tmpA.set(s * (LC / 2 + 0.008), ey * Math.cos(a) - ez * Math.sin(a), ey * Math.sin(a) + ez * Math.cos(a));
      tmpB.set(s * (LC / 2 + 0.008), side * 0.004, hz);
      l.position.copy(tmpA).add(tmpB).multiplyScalar(0.5); l.scale.y = Math.max(1e-4, tmpA.distanceTo(tmpB));
      l.quaternion.setFromUnitVectors(up, tmpB.sub(tmpA).normalize());
    }
  }
  setOpen(0);
  return { group: g, setOpen };
}

/** Food carried in the closed scoop, in the tool-point frame: fills the bucket and heaps above the hinge line. */
function scoopClump(recipe, seed) {
  const R = R_SCOOP - 0.0035, hx = L_SCOOP / 2 - 0.004, heap = recipe === 'rice' ? 0.024 : 0.02, nz = noise2(seed, 0.35), nz2 = noise2(seed + 4, 0.12);
  const geo = new THREE.SphereGeometry(1, 30, 22), p = geo.attributes.position;
  const shape = (dx, dy, dz) => { // unit sphere (y up) -> clump surface in tool-point frame
    const lump = 1 + 0.16 * (nz(dx * 3 + 5, dz * 3 + dy) - 0.5) + 0.08 * (nz2(dx * 7, dz * 7 + dy * 3) - 0.5);
    if (dy < 0) return [dx * hx * Math.min(1, 1.25 * Math.sqrt(1 - dy * dy) + 0.2), dz * R, -dy * R * 0.98];
    return [dx * hx * 1.06 * lump, dz * (R + 0.002) * lump, -dy * heap * lump * (0.8 + 0.4 * nz(dx * 2, dz * 2))];
  };
  for (let i = 0; i < p.count; i++) { const [x, y, z] = shape(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, x, y, z); }
  geo.computeVertexNormals();
  const g = new THREE.Group(), Rc = RECIPES[recipe];
  g.add(mesh(geo, FOOD[Rc.base]()));
  const r = rng(seed + 7), list = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  const n = recipe === 'rice' ? 340 : 120;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, c = Math.sqrt(r()) * 0.98, dy = Math.sqrt(1 - c * c) * (r() < 0.82 ? 1 : -0.35), dx = c * Math.cos(a), dz = c * Math.sin(a);
    const [x, y, z] = shape(dx, dy, dz), pc = Rc.pieces[Math.floor(r() * Rc.pieces.length)];
    e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e);
    list.push({ kind: pc.kind, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z - 0.0008), q, new THREE.Vector3(1, 1, 1)) });
  }
  g.add(pieceInstances(list, Rc));
  return g;
}

/** Stainless frame of one station (station-local): legs, top rails, arm beam, camera, control box, e-stop, cables. */
function buildFrame() {
  const g = new THREE.Group(), ss = stainless('brushed'), tube = (w, h, d, x, y, z) => g.add(place(mesh(rbox(w, h, d, 0.004, 1), ss), x, y, z));
  const lx = [-0.8, 0.62], lz = [0.36, -0.76], top = 1.98;
  for (const x of lx) for (const z of lz) {
    tube(0.05, top - 0.05, 0.05, x, 0.05 + (top - 0.05) / 2, z);
    g.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 16), ss), x, 0.025, z)); // bullet foot
  }
  for (const z of lz) tube(lx[1] - lx[0] + 0.05, 0.05, 0.05, (lx[0] + lx[1]) / 2, top, z);
  for (const x of lx) { tube(0.05, 0.05, lz[0] - lz[1], x, top, (lz[0] + lz[1]) / 2); tube(0.04, 0.04, lz[0] - lz[1], x, 0.22, (lz[0] + lz[1]) / 2); }
  // arm beam on drop brackets
  tube(0.06, 0.06, lz[0] - lz[1], BASE.x, BASE.y + 0.045, (lz[0] + lz[1]) / 2);
  for (const z of lz) tube(0.05, top - BASE.y - 0.04, 0.05, BASE.x, (top + BASE.y + 0.04) / 2 + 0.01, z);
  g.add(place(mesh(rbox(0.21, 0.015, 0.21, 0.003), ss), BASE.x, BASE.y + 0.0075, BASE.z)); // mount plate
  // vision camera: sealed stainless housing on a bracket from the front rail, looking down at the belt upstream
  const cam = new THREE.Group(); place(cam, -0.12, 1.74, 0.1, 0, 0, 0); g.add(cam);
  tube(0.03, top - 1.78, 0.03, -0.12, (top + 1.78) / 2, 0.36 - 0.0);
  g.add(place(mesh(rbox(0.03, 0.03, 0.27, 0.004, 1), ss), -0.12, 1.79, 0.235));
  const hous = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 28), stainless('satin')); hous.rotation.set(0, 0, 0); cam.add(hous);
  cam.add(place(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 28), new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, roughness: 0.04, clearcoat: 1 })), 0, -0.081, 0));
  cam.add(place(mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.012, 28), stainless('satin')), 0, -0.076, 0));
  cam.add(place(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 12), colorMaterial(0x2a2c2e, { roughness: 0.5 })), 0, 0.09, 0));
  cam.rotation.x = 0.25; cam.rotation.z = 0.2;
  // control enclosure on the top rails and the cable bundle down to the arm base
  const box = new THREE.Group(); place(box, -0.12, top + 0.025, -0.45); g.add(box);
  box.add(place(mesh(rbox(0.62, 0.28, 0.42, 0.01), stainless('satin')), 0, 0.14, 0));
  box.add(place(mesh(rbox(0.58, 0.012, 0.38, 0.004), stainless('brushed')), 0, 0.285, 0)); // sloped-top cap (flat here)
  for (const x of [-0.2, 0.2]) box.add(place(mesh(rbox(0.03, 0.05, 0.02, 0.004), stainless('dull')), x, 0.16, 0.215)); // hinges/latches
  const cab = [[0x1d1e1f, 0.011], [0x1d1e1f, 0.008], [0xa8322a, 0.006], [0x3d7a3e, 0.005]];
  cab.forEach(([c, r], i) => {
    const o = 0.018 * i, pts = [[-0.3 + o, top + 0.05, -0.35], [-0.42 + o, top - 0.02, -0.3], [-0.44 + o * 0.5, BASE.y + 0.12, -0.24], [BASE.x - 0.05 + o * 0.3, BASE.y + 0.07, BASE.z - 0.07], [BASE.x - 0.03, BASE.y - 0.05, BASE.z - 0.06]];
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8), colorMaterial(c, { roughness: 0.45 })));
  });
  // e-stop on the front right leg
  const es = new THREE.Group(); place(es, lx[0], 1.15, lz[0] + 0.04); g.add(es);
  es.add(mesh(rbox(0.07, 0.09, 0.06, 0.008), colorMaterial(0xd9b21f, { roughness: 0.45 })));
  es.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.023, 0.02, 24), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 })), 0, 0, 0.04, H, 0, 0));
  return g;
}

/** Pan rack along the far side of the belt (world): rails that hold pan flanges at belt height, legs, undershelf. */
function buildPanRack(x0, x1, slots) {
  const g = new THREE.Group(), ss = stainless('brushed'), top = PAN.y + 0.1 - 0.0025, zc = PAN.z;
  for (const s of [-1, 1]) g.add(place(mesh(rbox(x1 - x0, 0.03, 0.025, 0.003, 1), ss), (x0 + x1) / 2, top - 0.015, zc + s * 0.15));
  for (const x of slots) for (const s of [-1, 1]) g.add(place(mesh(rbox(0.025, 0.03, 0.3, 0.003, 1), ss), x + s * 0.27, top - 0.015, zc));
  for (let x = x0 + 0.03; x <= x1; x += (x1 - x0 - 0.06) / 3) for (const s of [-1, 1]) {
    g.add(place(mesh(new THREE.CylinderGeometry(0.019, 0.019, top - 0.05, 16), ss), x, (top - 0.03) / 2 + 0.02, zc + s * 0.15));
    g.add(place(mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.04, 16), ss), x, 0.02, zc + s * 0.15));
  }
  g.add(place(mesh(rbox(x1 - x0, 0.012, 0.32, 0.003, 1), stainless('dull')), (x0 + x1) / 2, 0.26, zc));
  return g;
}

/** Belt conveyor: stainless frame and legs, end drums; slats are separate (instanced, moving). */
function buildBeltFrame() {
  const g = new THREE.Group(), ss = stainless('brushed'), { x0, x1, z, width, top } = BELT, len = x1 - x0, cx = (x0 + x1) / 2;
  for (const s of [-1, 1]) {
    g.add(place(mesh(rbox(len, 0.13, 0.004, 0.0015, 1), ss), cx, top - 0.062, z + s * (width / 2 + 0.008)));
    g.add(place(mesh(rbox(len, 0.004, 0.03, 0.0015, 1), ss), cx, top - 0.003, z + s * (width / 2 + 0.022))); // top flange
    g.add(place(mesh(rbox(len - 0.1, 0.012, 0.02, 0.003, 1), colorMaterial(0xe8e6de, { roughness: 0.5 })), cx, top - 0.018, z + s * (width / 2 - 0.02))); // UHMW wear strip
  }
  for (let x = x0 + 0.35; x < x1 - 0.2; x += 1.2) {
    for (const s of [-1, 1]) {
      g.add(place(mesh(rbox(0.04, top - 0.14, 0.04, 0.004, 1), ss), x, (top - 0.14) / 2 + 0.03, z + s * 0.2));
      g.add(place(mesh(new THREE.CylinderGeometry(0.026, 0.02, 0.04, 16), ss), x, 0.02, z + s * 0.2));
    }
    g.add(place(mesh(rbox(0.03, 0.03, 0.4, 0.003, 1), ss), x, 0.25, z));
    g.add(place(mesh(rbox(0.03, 0.03, width, 0.003, 1), ss), x, top - 0.13, z));
  }
  // drive at the downstream end: stainless gear motor
  const mot = new THREE.Group(); place(mot, x1 - 0.12, top - 0.05, z + width / 2 + 0.1); g.add(mot);
  mot.add(place(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 28), stainless('satin')), 0, 0, 0.06, H, 0, 0));
  mot.add(place(mesh(rbox(0.13, 0.13, 0.1, 0.012), stainless('satin')), 0, 0, -0.06));
  // tray feeder over the upstream end: trays enter the belt inside it
  const fd = new THREE.Group(); place(fd, x0 + 0.33, top, z); g.add(fd);
  fd.add(place(mesh(rbox(0.6, 0.02, 0.56, 0.004), ss), 0, 0.34, 0));
  for (const s of [-1, 1]) fd.add(place(mesh(rbox(0.6, 0.34, 0.012, 0.004), ss), 0, 0.17, s * 0.27));
  fd.add(place(mesh(rbox(0.012, 0.3, 0.56, 0.004), ss), -0.29, 0.19, 0));
  const tr = mealTray();
  for (let k = 0; k < 22; k++) { const t = tr.clone(); place(t, 0.05, 0.35 + k * 0.009, 0); fd.add(t); }
  for (const s of [-1, 1]) for (const u of [-1, 1]) fd.add(place(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.26, 10), ss), 0.05 + u * 0.085, 0.48, s * 0.105));
  return g;
}

// ---------------------------------------------------------------- scene
export async function createPortionFood({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'food-plant', loop: LOOP,
    camera: { pos: [0.78, 1.82, 1.6], target: [-0.22, 1.22, -0.26], fov: 38, focus: [-0.05, 1.1, -0.15], drift: 0.6 },
    shadow: { centre: [-0.5, 0.9, -0.3], size: 2.8 },
  });
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // belt frame and moving slats
  statics.add(buildBeltFrame());
  const nSlat = Math.floor((BELT.x1 - BELT.x0 - 0.08) / PITCH), slatLen = nSlat * PITCH;
  const slatGeo = rbox(PITCH - 0.0012, 0.012, BELT.width, 0.0025, 1);
  const beltMat = new THREE.MeshPhysicalMaterial({ name: 'beltPP', color: 0x2f79bd, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.4 });
  const slatsTop = new THREE.InstancedMesh(slatGeo, beltMat, nSlat), slatsRet = new THREE.InstancedMesh(slatGeo, beltMat, nSlat);
  for (const im of [slatsTop, slatsRet]) { im.castShadow = im.receiveShadow = true; im.frustumCulled = false; stage.content.add(im); }
  const drums = [BELT.x0 + 0.04, BELT.x1 - 0.04].map((x) => {
    const d = new THREE.Group(); place(d, x, BELT.top - 0.006 - DRUM_R, BELT.z); stage.content.add(d);
    d.add(place(mesh(new THREE.CylinderGeometry(DRUM_R, DRUM_R, BELT.width - 0.01, 12), stainless('satin')), 0, 0, 0, H, 0, 0));
    d.add(place(mesh(rbox(0.012, 0.006, 0.004, 0.001), colorMaterial(0x2a2c2e)), 0, DRUM_R * 0.6, BELT.width / 2 - 0.004));
    d.add(place(mesh(new THREE.CylinderGeometry(0.012, 0.012, BELT.width + 0.06, 12), stainless('brushed')), 0, 0, 0, H, 0, 0));
    return d;
  });
  const M4 = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), P3 = new THREE.Vector3();
  function setBelt(t) {
    const d = beltD(wrap(t, LOOP));
    for (let i = 0; i < nSlat; i++) {
      const u = wrap(i * PITCH + d, slatLen);
      slatsTop.setMatrixAt(i, M4.compose(P3.set(BELT.x0 + 0.04 + u, BELT.top - 0.006, BELT.z), Q0, ONE));
      slatsRet.setMatrixAt(i, M4.compose(P3.set(BELT.x1 - 0.04 - u, BELT.top - 0.006 - 2 * DRUM_R - 0.006, BELT.z), Q0, ONE));
    }
    slatsTop.instanceMatrix.needsUpdate = slatsRet.instanceMatrix.needsUpdate = true;
    for (const dr of drums) dr.rotation.z = -d / DRUM_R;
  }

  // pans: rack along the far side; each station has its active pan and a spare
  statics.add(buildPanRack(STATIONS[1].X - 0.35, STATIONS[0].X + 0.86, [STATIONS[1].X, STATIONS[1].X + 0.56, STATIONS[0].X, STATIONS[0].X + 0.56]));
  const hollowsFor = (seed) => {
    const r = rng(seed), h = PICKS.map((p) => ({ x: p.x + 0.008, z: p.z - PAN.z + 0.004, len: 0.05, r: 0.047, depth: 0.019, yaw: 0 }));
    for (let i = 0; i < 6; i++) h.push({ x: r.range(-0.21, 0.21), z: r.range(-0.1, 0.1), len: r.range(0.03, 0.06), r: r.range(0.035, 0.05), depth: r.range(0.008, 0.016), yaw: r.range(-0.3, 0.3) });
    return h;
  };
  for (const st of STATIONS) {
    const active = filledPan({ recipe: st.recipe, level: st.recipe === 'rice' ? 0.068 : 0.066, hollows: hollowsFor(st.recipe === 'rice' ? 3 : 4), seed: st.recipe === 'rice' ? 11 : 21, rimGrains: 14 });
    place(active, st.X, PAN.y, PAN.z); stage.content.add(active);
    const spare = filledPan({ recipe: st.recipe, level: 0.074, hollows: [{ x: -0.15, z: 0.02, len: 0.05, r: 0.045, depth: 0.014 }], seed: st.recipe === 'rice' ? 31 : 41, rimGrains: 5, fill: 0.85 });
    place(spare, st.X + 0.56, PAN.y, PAN.z); stage.content.add(spare);
    const th = probeThermometer(); place(th, st.X + 0.56 + 0.12, PAN.y + 0.03, PAN.z - 0.05, 0.35, 0.4, -0.25); stage.content.add(th);
  }
  const lid = panLid(); place(lid, STATIONS[1].X - 0.12, 0.268, PAN.z, 0, 0.04, 0); statics.add(lid);
  for (let i = 0; i < 3; i++) { const p = hotelPan({ kind: 'dull' }); place(p, STATIONS[0].X + 0.3 + i * 0.003, 0.266 + i * 0.03, PAN.z, 0, i * 0.02, 0); statics.add(p); }

  // stations: frame, arm (inverted, covered), scoop, clump; a bare kinematic copy for IK
  const arms = {}, rigs = [];
  for (const st of STATIONS) {
    const frame = buildFrame(); frame.position.x = st.X; statics.add(frame);
    const arm = await createArm({ model: 'ur5e', tool: 'none', cable: false, assets });
    const holder = new THREE.Group(); holder.position.set(st.X + BASE.x, BASE.y, BASE.z); holder.rotation.set(H, 0, 0); holder.add(arm.root);
    arm.root.rotation.z = -H; stage.robotRoot.add(holder);
    const tcp = new THREE.Group(); tcp.position.z = TCPZ; tcp.rotation.z = Math.PI; arm.tool0.add(tcp); arm.tcp = tcp;
    addArmCover(arm);
    const scoop = buildScoop(); tcp.add(scoop.group);
    const solver = await createArm({ model: 'ur5e', tool: 'none', cable: false, assets });
    const sh = new THREE.Group(); sh.position.copy(holder.position); sh.rotation.copy(holder.rotation); sh.add(solver.root); solver.root.rotation.z = -H; sh.updateMatrixWorld(true);
    const stcp = new THREE.Group(); stcp.position.z = TCPZ; stcp.rotation.z = Math.PI; solver.tool0.add(stcp); solver.tcp = stcp;
    const c0 = 0; // stations 5 pitches apart deposit together while the belt is slow
    const { path, wps } = stationPath(st, c0);
    const jaw = cyclicMoves([0, 1].flatMap((i) => { const c = c0 + i * LOOP / 2; return [
      { t0: wrap(c + C.dip, LOOP), t1: wrap(c + C.dip, LOOP) + (C.close - C.dip), to: 0 },
      { t0: wrap(c + C.open0, LOOP), t1: wrap(c + C.open0, LOOP) + (C.open1 - C.open0), to: OPEN_DROP },
      { t0: wrap(c + 4.6, LOOP), t1: wrap(c + 4.6, LOOP) + 0.6, to: OPEN },
    ]; }), LOOP);
    const clump = scoopClump(st.recipe, st.id === 'main' ? 5 : 6); clump.matrixAutoUpdate = false; stage.content.add(clump);
    const falling = []; // grains or pieces that drop back into the pan during the lift
    const fr = rng(st.id === 'main' ? 71 : 72), Rc = RECIPES[st.recipe];
    for (let i = 0; i < 7; i++) {
      const pc = Rc.pieces[i % Rc.pieces.length], gm = pieceInstances([{ kind: pc.kind, matrix: new THREE.Matrix4() }], Rc); stage.content.add(gm);
      falling.push({ obj: gm, dt: fr.range(0.05, 0.55), off: [fr.pick([-1, 1]) * fr.range(0.035, 0.05), fr.range(-0.03, 0.03), fr.range(-0.01, 0.005)], spin: fr.range(-9, 9) });
    }
    rigs.push({ st, arm, solver, path, wps, jaw, scoop, clump, falling, c0 });
    arms[st.id === 'main' ? 'right' : 'left'] = arm;
  }

  // joint tracks: solve the Cartesian path at 120 Hz (warm-started), first sample from many seeds
  const HZ = 120, NS = Math.round(LOOP * HZ), qd = downPose(new THREE.Vector3(), H).q;
  for (const rg of rigs) {
    const p0 = new THREE.Vector3(...rg.path(0)), cands = [];
    for (const a0 of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4, 3.1]) for (const a1 of [-0.7, -1.4, -2.2]) for (const a2 of [1.4, -1.4]) for (const a3 of [-1.6, 1.6]) {
      const r = rg.solver.solveIK(p0, qd, [a0, a1, a2, a3, a3 > 0 ? H : -H, 0], { iterations: 90 });
      if (r.err < 1e-3) { rg.solver.root.updateMatrixWorld(true); const el = new THREE.Vector3().setFromMatrixPosition(rg.solver.joints[2].matrixWorld), wr = new THREE.Vector3().setFromMatrixPosition(rg.solver.joints[4].matrixWorld); cands.push({ q: r.q, score: el.y - 0.6 * Math.max(0, el.z - rg.st.X * 0 - 0.05) - 0.3 * Math.abs(r.q[4] - Math.round(r.q[4] / Math.PI) * Math.PI) - 0.2 * Math.max(0, wr.z), el }); }
    }
    cands.sort((a, b) => b.score - a.score);
    if (!cands.length) console.warn('IK portion-food: no start solution');
    let seed = cands[0].q.slice(); const Qs = new Array(NS); let worst = 0;
    for (let i = 0; i < NS; i++) {
      const r = rg.solver.solveIK(new THREE.Vector3(...rg.path(i / HZ)), qd, seed, { iterations: 40 });
      worst = Math.max(worst, r.err); Qs[i] = r.q.slice(); seed = r.q;
    }
    const end = rg.solver.solveIK(new THREE.Vector3(...rg.path(0)), qd, seed, { iterations: 40 }).q;
    const jump = Math.max(...end.map((v, j) => Math.abs(v - Qs[0][j] - Math.round((v - Qs[0][j]) / (2 * Math.PI)) * 2 * Math.PI)));
    rg.wrapK = end.map((v, j) => Math.round((v - Qs[0][j]) / (2 * Math.PI)) * 2 * Math.PI);
    if (worst > 2e-3 || jump > 1e-2) console.warn('IK portion-food', rg.st.id, 'worst', worst.toFixed(4), 'seam', jump.toFixed(4));
    rg.Qs = Qs; rg.ikWorst = worst; rg.start = cands[0];
  }
  const qtmp = [0, 0, 0, 0, 0, 0];
  const jointsAt = (rg, t, out = qtmp) => {
    const u = wrap(t, LOOP) * HZ, i = Math.floor(u) % NS, f = u - Math.floor(u), a = rg.Qs[i], b = i + 1 < NS ? rg.Qs[i + 1] : rg.Qs[0].map((v, j) => v + rg.wrapK[j]);
    for (let j = 0; j < 6; j++) out[j] = a[j] + (b[j] - a[j]) * f; return out;
  };

  // trays: tray, vegetables (near compartment), rice (far compartment); two variants alternate along the line
  const variants = [0, 1].map((vi) => {
    const fa = { ...COMP.a, rc: 0.012 }, fb = { ...COMP.b, rc: 0.01 };
    const rice = foodBed({ recipe: 'rice', footprint: fa, height: lumpyMound({ footprint: fa, peak: 0.04 + vi * 0.004, clumps: 9, seed: 100 + vi, edge: 0.003, soft: 0.9, size: [0.45, 0.75], floor: 0.0016, offset: [vi ? 0.006 : -0.005, 0.004] }), seed: 110 + vi, res: 0.004 });
    const veg = foodBed({ recipe: 'veg', footprint: fb, height: lumpyMound({ footprint: fb, peak: 0.032 + vi * 0.003, clumps: 7, seed: 120 + vi, edge: 0.006, floor: 0.0016 }), seed: 130 + vi, res: 0.004 });
    const sr = rng(140 + vi), spill = [];
    for (let i = 0; i < 3; i++) spill.push({ kind: 'grain', matrix: new THREE.Matrix4().compose(new THREE.Vector3(sr.range(-0.07, 0.07), TRAY.h + 0.0007, sr.pick([-1, 1]) * sr.range(0.093, 0.099)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sr() * 6, 0)), new THREE.Vector3(1, 0.8, 1)) });
    spill.push({ kind: 'grain', matrix: new THREE.Matrix4().compose(new THREE.Vector3(sr.range(0.08, 0.12), 0.0007, sr.range(-0.12, -0.08)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sr() * 6, 0)), new THREE.Vector3(1, 0.8, 1)) });
    rice.add(pieceInstances(spill, RECIPES.rice));
    return { rice, veg };
  });
  const trayBase = mealTray(), trays = [];
  for (let k = 0; k < NT; k++) {
    const g = new THREE.Group(); g.userData.dynamic = true; stage.content.add(g);
    const v = variants[k % 2], t = trayBase.clone(), rice = v.rice.clone(), veg = v.veg.clone();
    g.add(t, rice, veg); g.rotation.y = (k % 2 ? 1 : -1) * 0.012;
    trays.push({ k, g, rice, veg });
  }

  // ---- motion
  const tcpW = new THREE.Vector3(), mTmp = new THREE.Matrix4(), qTcp = new THREE.Quaternion().copy(qd);
  const pv = [0, 0, 0], pv2 = [0, 0, 0];
  stage.onTime((t) => {
    t = wrap(t, LOOP);
    setBelt(t);
    for (const tr of trays) {
      const x = trayX(tr.k, t); tr.g.position.set(x, BELT.top, BELT.z);
      tr.g.visible = x < BELT.x1 - 0.15;
      tr.veg.visible = x >= depositX(STATIONS[1]); tr.rice.visible = x >= depositX(STATIONS[0]);
      const sv = clamp((x - depositX(STATIONS[0])) / (VS * 0.25)); tr.rice.scale.set(1, 0.82 + 0.18 * sv, 1);
    }
    for (const rg of rigs) {
      rg.arm.setJoints(jointsAt(rg, t));
      const phi = rg.jaw(t); rg.scoop.setOpen(phi);
      rg.arm.root.updateMatrixWorld(true);
      // clump: shown from mid-close, carried, dropped while the jaws open, gone when it lands (mound shows)
      const c = wrap(t - rg.c0, LOOP / 2), land = C.drop + Math.sqrt((2 * DROP_H) / G);
      rg.clump.visible = c >= C.show && c < land;
      if (rg.clump.visible) {
        if (c < C.drop) rg.clump.matrix.copy(rg.arm.tcp.matrixWorld);
        else { const s = c - C.drop; rg.path(t - s, pv); mTmp.compose(tcpW.set(pv[0] + VS * s, pv[1] - 0.5 * G * s * s, pv[2]), qTcp, ONE); rg.clump.matrix.copy(mTmp); }
      }
      // pieces falling back into the pan during the lift
      for (const f of rg.falling) {
        const s = c - (C.hold + f.dt);
        rg.path(t - s, pv); rg.path(t - s + 0.01, pv2);
        const vy = (pv2[1] - pv[1]) / 0.01, vx = (pv2[0] - pv[0]) / 0.01, vz = (pv2[2] - pv[2]) / 0.01;
        const y = pv[1] - 0.02 + f.off[2] + vy * s - 0.5 * G * s * s;
        f.obj.visible = s > 0 && y > PAN.y + 0.06 && c < C.lift + 0.4;
        if (f.obj.visible) { f.obj.position.set(pv[0] + f.off[0] + vx * s, y, pv[2] + f.off[1] + vz * s); f.obj.rotation.set(f.spin * s, f.spin * 0.7 * s, 0); }
      }
    }
  });
  stage.setTime(0);
  bakeStatic(statics);

  const debug = {
    trayX, depositX, V, S, rigs,
    /** Tool point minus the tracked compartment centre (m) over the tracking window of each cycle. */
    trackError() {
      const out = [];
      for (const rg of rigs) for (let i = 0; i < 2; i++) {
        let worst = 0; const c = rg.c0 + i * LOOP / 2;
        for (let s = C.over; s <= C.trackEnd + 1e-9; s += 0.02) {
          const t = c + s; stage.setTime(t); const p = new THREE.Vector3().setFromMatrixPosition(rg.arm.tcp.matrixWorld);
          const xs = trays.map((tr) => trayX(tr.k, t)), x = xs.reduce((m, v) => (Math.abs(v - p.x) < Math.abs(m - p.x) ? v : m), 1e9);
          worst = Math.max(worst, Math.hypot(p.x - x, p.z - (BELT.z + COMP[rg.st.comp].cz)));
        }
        out.push({ station: rg.st.id, cycle: i, worstMm: +(worst * 1000).toFixed(2) });
      }
      return out;
    },
  };
  return Object.assign(stage, { LOOP, arms, debug, hardware: HARDWARE });
}
