/**
 * Scene: stationary two-arm packing station (two UR5e arms with Robotiq 2F-85 grippers) packing orders.
 * Left arm picks a bottle, right arm picks a jar, both go into the open carton, the carton leaves on
 * the conveyor while an empty one arrives. Everything is a pure function of t; the loop is LOOP seconds.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createStage } from '../stage/stage.js';
import { ITEM, makeItem } from '../stage/props.js';
import { rbox, mesh, place, beam, bakeStatic } from '../stage/geometry.js';
import { cyclicTrack, cyclicMoves, wrap, clamp, minJerk } from '../stage/timeline.js';

export const LOOP = 11;
const H = Math.PI / 2, PI = Math.PI;

export const HARDWARE = 'Two Universal Robots UR5e arms with Robotiq 2F-85 grippers (meshes from the makers’ public ROS 2 description repositories, BSD-3-Clause), on a modelled aluminium-extrusion station.';

// ---------------------------------------------------------------- kinematics (URDF)
const URDF_ARM = [
  // name, parent link, xyz, rpy, child link
  ['shoulder_pan_joint', [0, 0, 0.1625], [0, 0, 0], 'shoulder_link'],
  ['shoulder_lift_joint', [0, 0, 0], [H, 0, 0], 'upper_arm_link'],
  ['elbow_joint', [-0.425, 0, 0], [0, 0, 0], 'forearm_link'],
  ['wrist_1_joint', [-0.3922, 0, 0.1333], [0, 0, 0], 'wrist_1_link'],
  ['wrist_2_joint', [0, -0.0997, 0], [H, 0, 0], 'wrist_2_link'],
  ['wrist_3_joint', [0, 0.0996, 0], [H, PI, PI], 'wrist_3_link'],
];
function frame(xyz, rpy) {
  const g = new THREE.Group(); g.position.set(...xyz); g.quaternion.setFromEuler(new THREE.Euler(rpy[0], rpy[1], rpy[2], 'ZYX')); return g;
}

function buildArm(glb, materialsFor) {
  const nodes = {};
  glb.traverse((o) => { if (o.name && !nodes[o.name]) nodes[o.name] = o; });
  const visual = (name) => {
    const v = nodes[name].clone(true);
    v.traverse((o) => { if (o.isMesh) { o.material = materialsFor(o.material.name); o.castShadow = o.receiveShadow = true; } });
    return v;
  };
  const root = new THREE.Group(); // base_link (Z-up)
  const inertia = frame([0, 0, 0], [0, 0, PI]); root.add(inertia); inertia.add(visual('base_link_inertia'));
  let parent = inertia; const joints = [];
  for (const [, xyz, rpy, child] of URDF_ARM) {
    const f = frame(xyz, rpy); parent.add(f);
    const j = new THREE.Group(); f.add(j); j.add(visual(child)); joints.push(j); parent = j;
  }
  const flange = frame([0, 0, 0], [0, -H, -H]); parent.add(flange);
  const tool0 = frame([0, 0, 0], [H, 0, H]); flange.add(tool0);
  tool0.add(visual('ur_to_robotiq_link'));
  const gbase = frame([0, 0, 0.011], [0, 0, 0]); tool0.add(gbase); gbase.add(visual('robotiq_85_base_link'));
  // gripper linkage (mimic joints)
  const fingers = [];
  const rev = (par, xyz, link, mult) => { const f = frame(xyz, [0, 0, 0]); par.add(f); const j = new THREE.Group(); f.add(j); if (link) j.add(visual(link)); fingers.push([j, mult]); return j; };
  const lk = rev(gbase, [0.03060114, 0, 0.05490452], 'robotiq_85_left_knuckle_link', 1);
  const rk = rev(gbase, [-0.03060114, 0, 0.05490452], 'robotiq_85_right_knuckle_link', -1);
  const lf = frame([0.03152616, 0, -0.00376347], [0, 0, 0]); lk.add(lf); lf.add(visual('robotiq_85_left_finger_link'));
  const rf = frame([-0.03152616, 0, -0.00376347], [0, 0, 0]); rk.add(rf); rf.add(visual('robotiq_85_right_finger_link'));
  rev(gbase, [0.0127, 0, 0.06142], 'robotiq_85_left_inner_knuckle_link', 1);
  rev(gbase, [-0.0127, 0, 0.06142], 'robotiq_85_right_inner_knuckle_link', -1);
  const ltip = rev(lf, [0.00563134, 0, 0.04718515], 'robotiq_85_left_finger_tip_link', -1);
  const rtip = rev(rf, [-0.00563134, 0, 0.04718515], 'robotiq_85_right_finger_tip_link', 1);
  const tcp = frame([0, 0, 0.134], [0, 0, PI]); gbase.add(tcp);
  const axisY = new THREE.Vector3(0, -1, 0), axisZ = new THREE.Vector3(0, 0, 1);
  const arm = {
    root, joints, tool0, gbase, tcp, ltip, rtip, q: [0, 0, 0, 0, 0, 0], grip: 0,
    setQ(q) { for (let i = 0; i < 6; i++) joints[i].quaternion.setFromAxisAngle(axisZ, q[i]); arm.q = q.slice(); },
    setGrip(g) { arm.grip = g; for (const [j, m] of fingers) j.quaternion.setFromAxisAngle(axisY, g * m); },
  };
  return arm;
}

// ---------------------------------------------------------------- numerical IK (damped least squares)
function solve6(A, b) { // Gaussian elimination, A 6x6
  const n = 6, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function poseError(arm, target) {
  arm.root.updateMatrixWorld(true);
  const m = arm.tcp.matrixWorld, p = new THREE.Vector3().setFromMatrixPosition(m), q = new THREE.Quaternion().setFromRotationMatrix(m);
  const dp = target.p.clone().sub(p);
  const dq = target.q.clone().multiply(q.clone().invert()); if (dq.w < 0) { dq.x *= -1; dq.y *= -1; dq.z *= -1; dq.w *= -1; }
  const s = Math.sqrt(1 - Math.min(1, dq.w * dq.w)), ang = 2 * Math.acos(Math.min(1, dq.w));
  const r = s < 1e-9 ? [0, 0, 0] : [dq.x / s * ang, dq.y / s * ang, dq.z / s * ang];
  return [dp.x, dp.y, dp.z, ...r];
}
function ik(arm, target, seed, rest) {
  let q = seed.slice();
  for (let it = 0; it < 300; it++) {
    arm.setQ(q); const e = poseError(arm, target);
    const err = Math.hypot(e[0], e[1], e[2]) + 0.1 * Math.hypot(e[3], e[4], e[5]);
    if (err < 1e-6) break;
    const J = [];
    for (let i = 0; i < 6; i++) {
      const qq = q.slice(); qq[i] += 1e-5; arm.setQ(qq); const e2 = poseError(arm, target);
      J.push(e.map((v, k) => (v - e2[k]) / 1e-5)); // column i
    }
    // JJt + λ²I
    const lam = 0.02, A = [...Array(6)].map((_, r) => [...Array(6)].map((_, c) => J.reduce((s, col) => s + col[r] * col[c], 0) + (r === c ? lam * lam : 0)));
    const y = solve6(A, e);
    const dq = J.map((col) => col.reduce((s, v, k) => s + v * y[k], 0));
    // gentle pull toward the rest posture in the null space (keeps elbow-up, wrist sensible)
    for (let i = 0; i < 6; i++) q[i] += clamp(dq[i], -0.2, 0.2) + (rest && it < 150 ? 0.002 * (rest[i] - q[i]) : 0);
  }
  arm.setQ(q);
  const e = poseError(arm, target);
  return { q, err: Math.hypot(e[0], e[1], e[2]) };
}
function downPose(p, yaw) { // tool z pointing straight down, finger axis at yaw (about world Y)
  const z = new THREE.Vector3(0, -1, 0), x = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return { p: p.clone(), q: new THREE.Quaternion().setFromRotationMatrix(m) };
}

// ---------------------------------------------------------------- station hardware (modelled)
function buildStation(stage) {
  const m = stage.materials, g = new THREE.Group(), S = stage.layout.station;
  const [x0, x1] = S.x, [z0, z1] = S.z, top = S.top, legIn = 0.02;
  const lx = [x0 + legIn, x1 - legIn], lz = [z0 + legIn, z1 - legIn], castH = 0.125;
  for (const x of lx) for (const z of lz) {
    g.add(beam(m.alu, [x, castH + 0.01, z], [x, top - 0.025, z]));
    // locking caster: plate, swivel housing, fork, rubber wheel, brake pedal
    const c = new THREE.Group(); place(c, x, 0, z, 0, (x * 7 + z * 3) % 1, 0);
    c.add(place(mesh(rbox(0.08, 0.008, 0.08, 0.002), m.steelPaint), 0, castH + 0.004, 0));
    c.add(place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.018, 20), m.steelPaint), 0, castH - 0.01, 0));
    for (const s of [-1, 1]) c.add(place(mesh(rbox(0.006, 0.075, 0.04, 0.002), m.steelPaint), s * 0.024, castH - 0.055, -0.012));
    const wheel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.032, 28), m.rubber); wheel.rotation.z = H; wheel.position.set(0, 0.05, -0.02); c.add(wheel);
    const hub = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.036, 20), m.toteGrey); hub.rotation.z = H; hub.position.set(0, 0.05, -0.02); c.add(hub);
    c.add(place(mesh(rbox(0.03, 0.01, 0.045, 0.003), m.capWhite ? stage.materials.lidGreen : m.steelPaint), 0, 0.095, 0.035, -0.3, 0, 0));
    g.add(c);
  }
  for (const y of [0.24, top - 0.045]) {
    for (const z of lz) g.add(beam(m.alu, [x0 + legIn + 0.02, y, z], [x1 - legIn - 0.02, y, z]));
    for (const x of lx) g.add(beam(m.alu, [x, y, z0 + legIn + 0.02], [x, y, z1 - legIn - 0.02]));
  }
  // worktop (phenolic plate) and lower shelf
  g.add(place(mesh(rbox(x1 - x0 + 0.02, 0.02, z1 - z0 + 0.02, 0.004), m.worktop), (x0 + x1) / 2, top - 0.01, (z0 + z1) / 2));
  g.add(place(mesh(rbox(x1 - x0 - 0.06, 0.012, z1 - z0 - 0.06, 0.003), m.worktop), (x0 + x1) / 2, 0.266, (z0 + z1) / 2));
  // two plain controller cabinets on the lower shelf
  for (const s of [-1, 1]) {
    const cab = new THREE.Group(); place(cab, s * 0.27, 0.272, (z0 + z1) / 2);
    cab.add(place(mesh(rbox(0.46, 0.34, 0.44, 0.012), m.toteGrey), 0, 0.17, 0));
    cab.add(place(mesh(rbox(0.36, 0.2, 0.004, 0.002), m.steelPaint), 0, 0.2, 0.222));
    cab.add(place(mesh(rbox(0.04, 0.012, 0.012, 0.004), m.blackPlastic), 0.13, 0.2, 0.226));
    g.add(cab);
  }
  // overhead camera gantry: two uprights at the back, a cross beam, a cantilever to above the carton
  const gy = 1.98, bz = z0 + legIn;
  for (const x of lx) g.add(beam(m.alu, [x, top, bz], [x, gy, bz]));
  g.add(beam(m.alu, [lx[0] - 0.02, gy + 0.04, bz], [lx[1] + 0.02, gy + 0.04, bz]));
  const cz = stage.layout.conveyor.z;
  g.add(beam(m.alu, [0, gy + 0.04, bz + 0.02], [0, gy + 0.04, cz + 0.05]));
  for (const x of lx) { const br = beam(m.alu, [x, gy - 0.3, bz], [x + (x < 0 ? 0.3 : -0.3), gy + 0.02, bz], 0.03); g.add(br); }
  const cam = new THREE.Group(); place(cam, 0, gy - 0.02, cz, 0, 0, 0);
  cam.add(place(mesh(rbox(0.12, 0.032, 0.03, 0.008), m.camBody), 0, 0, 0));
  for (const x of [-0.035, 0.035]) cam.add(place(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 16), m.camGlass), x, -0.017, 0));
  cam.add(place(mesh(rbox(0.04, 0.03, 0.04, 0.004), m.aluDark), 0, 0.03, 0));
  g.add(cam);
  // emergency stop box on the front-right corner
  const es = new THREE.Group(); place(es, x1 - 0.07, top, z1 - 0.06);
  es.add(place(mesh(rbox(0.07, 0.06, 0.07, 0.008), new THREE.MeshStandardMaterial({ color: 0xd9b21f, roughness: 0.5 })), 0, 0.03, 0));
  es.add(place(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.018, 24), new THREE.MeshPhysicalMaterial({ color: 0xa11f17, roughness: 0.35, clearcoat: 0.6 })), 0, 0.07, 0));
  g.add(es);
  // light stack (tower lamp) on the back-left gantry upright, unlit amber/green segments
  const tw = new THREE.Group(); place(tw, lx[0] + 0.03, gy + 0.06, bz);
  tw.add(place(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 10), m.alu), 0, 0.03, 0));
  [[0x3f7a52, 0.4], [0xc9a43a, 0.0], [0x9c9c98, 0]].forEach(([c, e], i) => tw.add(place(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, transmission: 0.0, emissive: c, emissiveIntensity: e })), 0, 0.08 + i * 0.041, 0)));
  g.add(tw);
  return g;
}

function wristCamera(m) {
  const g = new THREE.Group();
  g.add(place(mesh(rbox(0.042, 0.023, 0.026, 0.004), m.camBody), 0, 0, 0));
  for (const x of [-0.011, 0.011]) g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 14), m.camGlass), x, 0, 0.0135, H, 0, 0));
  g.add(place(mesh(rbox(0.02, 0.03, 0.006, 0.002), m.aluDark), 0, -0.02, -0.01));
  return g;
}

// ---------------------------------------------------------------- scene
export async function createArmsScene({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({ canvas, backdrop, quality, assets, pickKinds: { left: 'bottle', right: 'jar' } });
  stage.setLoop(LOOP);
  const m = stage.materials, L = stage.layout;

  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const glb = (await loader.loadAsync(assets + 'ur5e_2f85.glb')).scene;
  const pbr = {
    URBlue: new THREE.MeshPhysicalMaterial({ color: 0x9cb8cc, roughness: 0.42, metalness: 0.0, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    JointGrey: new THREE.MeshPhysicalMaterial({ color: 0x5a5e62, roughness: 0.38, metalness: 0.25, clearcoat: 0.2 }),
    LinkGrey: new THREE.MeshPhysicalMaterial({ color: 0xc9cdd0, roughness: 0.48, metalness: 0.55, clearcoat: 0.15 }),
    Black: new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.55 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.5 }),
    grey: new THREE.MeshPhysicalMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.85 }),
    Material_003: new THREE.MeshPhysicalMaterial({ color: 0x9a9ea2, roughness: 0.35, metalness: 0.85 }),
    Material_004: new THREE.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.5 }),
  };
  const matFor = (n) => pbr[n] || pbr.JointGrey;

  const station = buildStation(stage); stage.robotRoot.add(station);
  const top = L.station.top, mountZ = -0.36, mountX = 0.29;
  const arms = {};
  for (const [name, s] of [['left', -1], ['right', 1]]) {
    const plate = mesh(rbox(0.2, 0.015, 0.2, 0.003), m.aluDark); place(plate, s * mountX, top + 0.0075, mountZ); station.add(plate);
    const arm = buildArm(glb, matFor);
    const holder = new THREE.Group(); holder.position.set(s * mountX, top + 0.015, mountZ);
    holder.rotation.set(-H, 0, 0); // URDF Z-up -> world Y-up
    holder.add(arm.root); arm.root.rotation.z = s < 0 ? -H : H; // cable exit toward the back
    stage.robotRoot.add(holder);
    const wc = wristCamera(m); wc.position.set(0, -0.055, 0.035); wc.rotation.set(-0.35, 0, 0); arm.gbase.add(wc);
    arms[name] = arm;
  }
  bakeStatic(station);
  stage.robotRoot.updateMatrixWorld(true);

  // gripper opening: solve finger angle for a given pad gap
  const tipGap = (arm, g) => { arm.setGrip(g); arm.root.updateMatrixWorld(true); const a = new THREE.Vector3().setFromMatrixPosition(arm.ltip.matrixWorld), b = new THREE.Vector3().setFromMatrixPosition(arm.rtip.matrixWorld); return a.distanceTo(b); };
  const gap0 = tipGap(arms.left, 0), padOff = gap0 - 0.085;
  const gripFor = (width) => { let lo = 0, hi = 0.8; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (tipGap(arms.left, mid) - padOff > width) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  const G = { open: gripFor(0.072), bottle: gripFor(0.0325), bottlePre: gripFor(0.055), jar: gripFor(0.0675), jarPre: gripFor(0.082) };

  // ---- key poses (world), solved to joint space
  const C = L.conveyor, B = L.carton, floorY = C.top + 0.0045, drop = 0.008;
  const boxCentre = new THREE.Vector3(0, floorY, C.z);
  const plan = {
    left: { kind: 'bottle', pick: stage.racks.left.pick, place: new THREE.Vector3(-0.08, 0, -0.035), yawPick: 0.0, yawPlace: 0.0, side: -1, pre: G.bottlePre, close: G.bottle },
    right: { kind: 'jar', pick: stage.racks.right.pick, place: new THREE.Vector3(0.085, 0, 0.03), yawPick: 0.0, yawPlace: 0.0, side: 1, pre: G.jarPre, close: G.jar },
  };
  // timing (seconds, relative to each arm's own start; see the schedule below)
  const T = { aboveBin: 1.35, hover: 0.18, grasp: 0.5, close: 0.3, settleLift: 0.06, lift: 0.42, transfer: 1.7, hover2: 0.14, descend: 0.5, open: 0.25, retreat: 0.42, home: 1.6 };
  const start = { left: 8.6, right: 10.8 };
  const tracks = {}, events = {};
  for (const name of ['left', 'right']) {
    const P = plan[name], arm = arms[name], s = P.side, it = ITEM[P.kind];
    const pickBase = P.pick.position.clone();
    const graspP = pickBase.clone().add(new THREE.Vector3(0, it.grip, 0));
    const placeBase = boxCentre.clone().add(P.place).add(new THREE.Vector3(0, drop, 0));
    const placeP = placeBase.clone().add(new THREE.Vector3(0, it.grip, 0));
    const homeP = new THREE.Vector3(s * 0.30, 1.30, -0.12);
    const rest = [s < 0 ? 0.6 : -0.6, -1.9, 1.9, -1.6, -1.57, 0];
    const poses = {
      home: downPose(homeP, 0),
      aboveBin: downPose(graspP.clone().add(new THREE.Vector3(0, 0.13, 0)), P.yawPick),
      grasp: downPose(graspP, P.yawPick),
      lifted: downPose(graspP.clone().add(new THREE.Vector3(0, 0.12, 0)), P.yawPick),
      aboveBox: downPose(placeP.clone().add(new THREE.Vector3(0, 0.15, 0)), P.yawPlace),
      place: downPose(placeP, P.yawPlace),
      retreat: downPose(placeP.clone().add(new THREE.Vector3(0, 0.17, 0)), P.yawPlace),
    };
    // solve in sequence for continuity, seeded from a rest posture
    let seed = rest.slice(); const Q = {};
    // find a good home seed by trying a few pan angles
    let best = null;
    for (let k = -4; k <= 4; k++) {
      const sd = rest.slice(); sd[0] += k * 0.4;
      const r = ik(arm, poses.home, sd, rest); if (!best || r.err < best.err) best = r;
    }
    Q.home = best.q; seed = best.q;
    for (const k of ['aboveBin', 'grasp', 'lifted', 'aboveBox', 'place', 'retreat']) {
      const r = ik(arm, poses[k], k === 'aboveBox' ? Q.lifted : seed, rest); Q[k] = r.q; seed = r.q;
      if (r.err > 2e-3) console.warn('IK', name, k, r.err.toFixed(4));
    }
    // unwrap so joint-space moves take the short way
    const keyOrder = ['home', 'aboveBin', 'grasp', 'lifted', 'aboveBox', 'place', 'retreat'];
    for (let i = 1; i < keyOrder.length; i++) Q[keyOrder[i]] = Q[keyOrder[i]].map((v, j) => { const p = Q[keyOrder[i - 1]][j]; return v + Math.round((p - v) / (2 * PI)) * 2 * PI; });
    Q.home = Q.home.map((v, j) => v + Math.round((Q.retreat[j] - v) / (2 * PI)) * 2 * PI); // retreat -> home also short
    // timeline keys
    let t = start[name]; const K = [];
    const key = (dt, q, stop) => { t += dt; K.push({ t, q, stop }); return t; };
    const ev = {};
    K.push({ t, q: Q.home, stop: true }); ev.leave = t;
    key(T.aboveBin, Q.aboveBin, true); ev.hover = t;
    key(T.hover, Q.aboveBin, true);
    ev.graspAt = key(T.grasp, Q.grasp, true);
    ev.closeStart = t; key(T.close + T.settleLift, Q.grasp, true); ev.closeEnd = ev.closeStart + T.close;
    key(T.lift, Q.lifted, false);
    key(T.transfer, Q.aboveBox, true);
    key(T.hover2, Q.aboveBox, true);
    ev.release = key(T.descend, Q.place, true);
    key(T.open + 0.04, Q.place, true); ev.openEnd = ev.release + T.open;
    key(T.retreat, Q.retreat, false);
    ev.home = key(T.home, Q.home, true);
    tracks[name] = cyclicTrack(K, LOOP);
    events[name] = ev;
    // gripper schedule
    arm.gripTrack = cyclicMoves([
      { t0: ev.leave + 0.3, t1: ev.leave + 1.0, to: P.pre },
      { t0: ev.closeStart, t1: ev.closeEnd, to: P.close },
      { t0: ev.release + 0.02, t1: ev.openEnd, to: P.pre },
      { t0: ev.home - 0.8, t1: ev.home - 0.1, to: G.open * 0.6 + P.pre * 0.4 },
    ].map((e) => ({ ...e, t0: e.t0, t1: e.t1 })).map((e) => ({ t0: wrap(e.t0, LOOP), t1: wrap(e.t0, LOOP) + (e.t1 - e.t0), to: e.to })), LOOP);
    // carried item: rigid offset from the TCP, taken at the grasp pose
    arm.setQ(Q.grasp); stage.robotRoot.updateMatrixWorld(true);
    const itemAtPick = P.pick.matrix.clone();
    arm.carryOffset = new THREE.Matrix4().copy(arm.tcp.matrixWorld).invert().multiply(itemAtPick);
    arm.setQ(Q.place); stage.robotRoot.updateMatrixWorld(true);
    const atRelease = new THREE.Matrix4().multiplyMatrices(arm.tcp.matrixWorld, arm.carryOffset);
    // pose relative to the carton (carton k=0 sits at x=0 during the packing)
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    atRelease.decompose(pos, quat, scl);
    const yaw = new THREE.Euler().setFromQuaternion(quat, 'YXZ').y;
    arm.releaseLocal = { pos: pos.clone().sub(new THREE.Vector3(0, C.top, C.z)), yaw };
    arm.restLocal = { pos: new THREE.Vector3(arm.releaseLocal.pos.x, floorY - C.top, arm.releaseLocal.pos.z), yaw };
    arm.Q = Q; arm.poses = poses;
  }

  // ---- conveyor index: the filled carton leaves, the next empty one arrives
  const idx = { t0: 7.35, t1: 9.55 };
  const travel = (t) => { t = wrap(t, LOOP); return t < idx.t0 ? 0 : t > idx.t1 ? B.spacing : B.spacing * minJerk((t - idx.t0) / (idx.t1 - idx.t0)); };

  // ---- items
  const carried = {}, inCarton = {};
  for (const name of ['left', 'right']) {
    const P = plan[name];
    carried[name] = makeItem(P.kind, P.pick.variant); carried[name].matrixAutoUpdate = false; stage.props.add(carried[name]);
    inCarton[name] = [];
    for (const c of stage.cartons) {
      if (c.k < 0) continue;
      const it = makeItem(P.kind, P.pick.variant); c.group.add(it); inCarton[name].push({ k: c.k, item: it });
    }
  }
  // which carton is being filled: k = 0 (at x = 0 until the index move)
  const tmpM = new THREE.Matrix4(), qY = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  function updateItems(t) {
    for (const name of ['left', 'right']) {
      const arm = arms[name], ev = events[name];
      const sinceGrasp = wrap(t - ev.closeEnd, LOOP), carryLen = wrap(ev.release - ev.closeEnd, LOOP);
      const carrying = sinceGrasp < carryLen + 0.02;
      carried[name].visible = carrying;
      // the pick slot is empty from the grasp until the tote is restocked (a slow fade while the eye is on the carton)
      const slot = stage.racks[name].pickSlot, sinceClose = wrap(t - ev.closeEnd, LOOP), back = wrap(ev.release + 0.4 - ev.closeEnd, LOOP);
      slot.setOpacity(sinceClose < back ? 0 : clamp((sinceClose - back) / 1.4));
      if (carrying) { carried[name].matrix.multiplyMatrices(arm.tcp.matrixWorld, arm.carryOffset); }
      // in the carton being filled: from release until the index; settles in 0.3 s
      const sinceRel = wrap(t - ev.release - 0.02, LOOP), placedWindow = wrap(idx.t1 + 0.01 - ev.release - 0.02, LOOP);
      for (const { k, item } of inCarton[name]) {
        if (k === 0) {
          const placed = !carrying && sinceRel < LOOP - 0.05 && wrap(t, LOOP) >= 0 && inFill(t, ev);
          item.visible = placed;
          if (placed) {
            const s = clamp(sinceRel / 0.3), a = arm.releaseLocal, b = arm.restLocal;
            const y = a.pos.y + (b.pos.y - a.pos.y) * (s * s);
            const wob = 0.035 * Math.exp(-sinceRel * 12) * Math.sin(sinceRel * 40) * (sinceRel > 0.12 ? 1 : 0);
            item.position.set(a.pos.x, y, a.pos.z);
            item.quaternion.setFromEuler(new THREE.Euler(wob, a.yaw, wob * 0.6, 'YXZ'));
          }
        } else {
          item.visible = true; item.position.copy(arm.restLocal.pos); item.quaternion.setFromAxisAngle(up, arm.restLocal.yaw);
        }
      }
    }
  }
  // the carton at k = 0 holds the item from its release until the end of the cycle
  function inFill(t, ev) { return wrap(t, LOOP) >= wrap(ev.release + 0.02, LOOP) || wrap(ev.release + 0.02, LOOP) > LOOP - 0.01; }

  const qtmp = [0, 0, 0, 0, 0, 0];
  stage.onTime((t) => {
    for (const name of ['left', 'right']) { const a = arms[name]; a.setQ(tracks[name](t, qtmp)); a.setGrip(a.gripTrack(t)); }
    stage.robotRoot.updateMatrixWorld(true);
    stage.setConveyorTravel(travel(t));
    updateItems(t);
  });
  stage.setTime(0);

  // debug/inspection data for tools
  const debug = {
    events, idx, G,
    tcpAt(name, t) { stage.setTime(t); return new THREE.Vector3().setFromMatrixPosition(arms[name].tcp.matrixWorld).toArray(); },
    jointPoints(name) { const a = arms[name]; return [...a.joints, a.tcp].map((j) => new THREE.Vector3().setFromMatrixPosition(j.matrixWorld).toArray()); },
  };
  return { ...stage, LOOP, arms, debug, hardware: HARDWARE, stage };
}
