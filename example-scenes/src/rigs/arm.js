/**
 * Industrial arm rig: a URDF chain built from Groups, the makers' visual meshes (dist/assets/*.glb, marks
 * removed), a tool, IK and a cable run.
 *
 *   const arm = await createArm({ model: 'ur5e', tool: '2f85', assets });
 *   holder.add(arm.root)            // arm.root is the URDF base_link (Z-up); rotate -PI/2 about X for Y-up
 *   arm.setJoints([q0..q5])         // radians
 *   arm.solveIK(position, quaternion, seed, {rest}) -> { q, err }   (world frame)
 *   arm.setGripWidth(0.05) / arm.setGrip(angle) / arm.gripFor(width)   ('2f85')
 *   arm.setVacuum(0..1)                                                 ('suction')
 *   arm.tcp                         // Object3D at the tool point (+z along the tool)
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { solveIK as dls } from './ik.js';
import { suctionTool } from './suction.js';
import { cableRun } from './cables.js';
import { mesh, place, rbox } from '../stage/geometry.js';
import { colorMaterial } from '../props/wear.js';

const H = Math.PI / 2, PI = Math.PI;

/** URDF joint origins (config/<model>/default_kinematics.yaml of the UR description). */
export const MODELS = {
  ur5e: { file: 'ur5e.glb', reach: 0.85, chain: [[0, 0, 0.1625], [0, 0, 0], [-0.425, 0, 0], [-0.3922, 0, 0.1333], [0, -0.0997, 0], [0, 0.0996, 0]],
    // cable anchors per link: [link index (-1 = base), x, y, z] in the link frame, from base to wrist
    cable: [[-1, 0.0, -0.075, 0.03], [0, 0.0, 0.06, 0.07], [1, -0.08, 0, 0.195], [1, -0.21, 0, 0.195], [1, -0.34, 0, 0.195], [2, -0.03, 0, 0.065], [2, -0.14, 0, 0.065], [2, -0.27, 0, 0.065], [3, 0, 0.0, 0.05]] },
  ur10e: { file: 'ur10e.glb', reach: 1.3, chain: [[0, 0, 0.1807], [0, 0, 0], [-0.6127, 0, 0], [-0.57155, 0, 0.17415], [0, -0.11985, 0], [0, 0.11655, 0]],
    cable: [[-1, 0.0, -0.1, 0.04], [0, 0.0, 0.08, 0.08], [1, -0.1, 0, 0.245], [1, -0.3, 0, 0.245], [1, -0.5, 0, 0.245], [2, -0.04, 0, 0.09], [2, -0.2, 0, 0.09], [2, -0.4, 0, 0.09], [3, 0, 0.0, 0.06]] },
};
const RPY = [[0, 0, 0], [H, 0, 0], [0, 0, 0], [0, 0, 0], [H, 0, 0], [H, PI, PI]];
const LINKS = ['shoulder_link', 'upper_arm_link', 'forearm_link', 'wrist_1_link', 'wrist_2_link', 'wrist_3_link'];

let shared = null;
/** PBR stand-ins for the makers' flat colours (light grey-blue caps, grey links, black seals). */
export function armMaterials() {
  return (shared ||= {
    URBlue: new THREE.MeshPhysicalMaterial({ name: 'cap', color: 0x9cb8cc, roughness: 0.42, metalness: 0.0, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    JointGrey: new THREE.MeshPhysicalMaterial({ name: 'joint', color: 0x5a5e62, roughness: 0.38, metalness: 0.25, clearcoat: 0.2 }),
    LinkGrey: new THREE.MeshPhysicalMaterial({ name: 'link', color: 0xc9cdd0, roughness: 0.48, metalness: 0.55, clearcoat: 0.15 }),
    Black: new THREE.MeshStandardMaterial({ name: 'seal', color: 0x151617, roughness: 0.55 }),
    black: new THREE.MeshStandardMaterial({ name: 'gripperBody', color: 0x1b1c1d, roughness: 0.5 }),
    grey: new THREE.MeshPhysicalMaterial({ name: 'gripperMetal', color: 0xb8bcc0, roughness: 0.3, metalness: 0.85 }),
    Material_003: new THREE.MeshPhysicalMaterial({ name: 'm3', color: 0x9a9ea2, roughness: 0.35, metalness: 0.85 }),
    Material_004: new THREE.MeshStandardMaterial({ name: 'm4', color: 0x2a2b2c, roughness: 0.5 }),
  });
}

const glbCache = new Map();
function loadGLB(url) {
  if (!glbCache.has(url)) { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); glbCache.set(url, l.loadAsync(url).then((g) => g.scene)); }
  return glbCache.get(url);
}
function frame(xyz, rpy) { const g = new THREE.Group(); g.position.set(...xyz); g.quaternion.setFromEuler(new THREE.Euler(rpy[0], rpy[1], rpy[2], 'ZYX')); return g; }
function visualFrom(glb, mats) {
  const nodes = {}; glb.traverse((o) => { if (o.name && !nodes[o.name]) nodes[o.name] = o; });
  return (name) => {
    const v = nodes[name].clone(true);
    v.traverse((o) => { if (o.isMesh) { o.material = mats[o.material.name] || mats.JointGrey; o.castShadow = o.receiveShadow = true; } });
    return v;
  };
}

/** Wrist camera (generic stereo depth camera body), mounted on the gripper. */
export function wristCamera() {
  const g = new THREE.Group(), body = colorMaterial(0x2a2c2e, { roughness: 0.4, metalness: 0.3 });
  g.add(mesh(rbox(0.042, 0.023, 0.026, 0.004), body));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.05, clearcoat: 1 });
  for (const x of [-0.011, 0.011]) g.add(place(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 14), glass), x, 0, 0.0135, H, 0, 0));
  g.add(place(mesh(rbox(0.02, 0.03, 0.006, 0.002), colorMaterial(0x3a3d40, { roughness: 0.45, metalness: 0.6 })), 0, -0.02, -0.01));
  return g;
}

/**
 * @param {object} o
 * @param {'ur5e'|'ur10e'} [o.model]
 * @param {'2f85'|'suction'|'none'} [o.tool]
 * @param {string} [o.assets]  base URL of dist/assets/
 * @param {boolean} [o.cable]  add a cable run with clips along the arm (default true)
 * @param {boolean} [o.camera] add a wrist camera on the gripper (default true for '2f85')
 */
export async function createArm({ model = 'ur5e', tool = '2f85', assets = './assets/', cable = true, camera = tool === '2f85' } = {}) {
  const M = MODELS[model]; if (!M) throw new Error('unknown arm model ' + model);
  const mats = armMaterials();
  const visual = visualFrom(await loadGLB(assets + M.file), mats);
  const root = new THREE.Group(); root.name = model; // base_link, Z-up
  const inertia = frame([0, 0, 0], [0, 0, PI]); root.add(inertia); inertia.add(visual('base_link_inertia'));
  let parent = inertia; const joints = [], links = [];
  for (let i = 0; i < 6; i++) {
    const f = frame(M.chain[i], RPY[i]); parent.add(f);
    const j = new THREE.Group(); j.name = LINKS[i]; f.add(j); j.add(visual(LINKS[i])); joints.push(j); links.push(j); parent = j;
  }
  const flange = frame([0, 0, 0], [0, -H, -H]); parent.add(flange);
  const tool0 = frame([0, 0, 0], [H, 0, H]); flange.add(tool0); // +z out of the flange
  const arm = { model, tool, root, joints, links, base: inertia, tool0, tcp: null, q: [0, 0, 0, 0, 0, 0], reach: M.reach };
  const axisZ = new THREE.Vector3(0, 0, 1);
  arm.setJointsRaw = (q) => { for (let i = 0; i < 6; i++) joints[i].quaternion.setFromAxisAngle(axisZ, q[i]); arm.q = q.slice(); };
  arm.setJoints = (q) => { arm.setJointsRaw(q); if (arm.cable) arm.cable.update(); };
  arm.solveIK = (p, quat, seed = arm.q, opts = {}) => dls(arm, { p, q: quat }, seed, opts);

  if (tool === '2f85') {
    const gv = visualFrom(await loadGLB(assets + 'robotiq_2f85.glb'), mats);
    tool0.add(gv('ur_to_robotiq_link'));
    const gbase = frame([0, 0, 0.011], [0, 0, 0]); tool0.add(gbase); gbase.add(gv('robotiq_85_base_link'));
    const fingers = [];
    const rev = (par, xyz, link, mult) => { const f = frame(xyz, [0, 0, 0]); par.add(f); const j = new THREE.Group(); f.add(j); if (link) j.add(gv(link)); fingers.push([j, mult]); return j; };
    const lk = rev(gbase, [0.03060114, 0, 0.05490452], 'robotiq_85_left_knuckle_link', 1);
    const rk = rev(gbase, [-0.03060114, 0, 0.05490452], 'robotiq_85_right_knuckle_link', -1);
    const lf = frame([0.03152616, 0, -0.00376347], [0, 0, 0]); lk.add(lf); lf.add(gv('robotiq_85_left_finger_link'));
    const rf = frame([-0.03152616, 0, -0.00376347], [0, 0, 0]); rk.add(rf); rf.add(gv('robotiq_85_right_finger_link'));
    rev(gbase, [0.0127, 0, 0.06142], 'robotiq_85_left_inner_knuckle_link', 1);
    rev(gbase, [-0.0127, 0, 0.06142], 'robotiq_85_right_inner_knuckle_link', -1);
    const ltip = rev(lf, [0.00563134, 0, 0.04718515], 'robotiq_85_left_finger_tip_link', -1);
    const rtip = rev(rf, [-0.00563134, 0, 0.04718515], 'robotiq_85_right_finger_tip_link', 1);
    arm.tcp = frame([0, 0, 0.134], [0, 0, PI]); gbase.add(arm.tcp);
    arm.gbase = gbase; arm.grip = 0;
    const axisY = new THREE.Vector3(0, -1, 0);
    arm.setGrip = (a) => { arm.grip = a; for (const [j, m] of fingers) j.quaternion.setFromAxisAngle(axisY, a * m); };
    // pad gap as a function of the finger angle (measured on the linkage), inverted by bisection
    const a = new THREE.Vector3(), b = new THREE.Vector3(), inv = new THREE.Matrix4();
    const gap = (ang) => { arm.setGrip(ang); gbase.updateMatrixWorld(true); inv.copy(gbase.matrixWorld).invert(); a.setFromMatrixPosition(ltip.matrixWorld).applyMatrix4(inv); b.setFromMatrixPosition(rtip.matrixWorld).applyMatrix4(inv); return a.distanceTo(b); };
    const g0 = gap(0), padOff = g0 - 0.085; const memo = new Map();
    arm.gripFor = (width) => {
      if (memo.has(width)) return memo.get(width);
      const keep = arm.grip; let lo = 0, hi = 0.8;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (gap(mid) - padOff > width) lo = mid; else hi = mid; }
      arm.setGrip(keep); memo.set(width, (lo + hi) / 2); return (lo + hi) / 2;
    };
    arm.setGripWidth = (w) => arm.setGrip(arm.gripFor(w));
    arm.maxWidth = 0.085;
    if (camera) { const wc = wristCamera(); wc.position.set(0, -0.055, 0.035); wc.rotation.set(-0.35, 0, 0); gbase.add(wc); }
  } else if (tool === 'suction') {
    const s = suctionTool(); tool0.add(s.group);
    arm.tcp = frame([0, 0, s.tcpZ], [0, 0, PI]); tool0.add(arm.tcp);
    arm.setVacuum = s.setVacuum;
  } else {
    arm.tcp = frame([0, 0, 0], [0, 0, PI]); tool0.add(arm.tcp);
  }
  if (cable) {
    const end = tool === '2f85' ? [arm.gbase, [0, -0.042, 0.03]] : [tool0, [0, -0.04, -0.03]];
    arm.cable = cableRun(root, [...M.cable.map(([li, x, y, z]) => [li < 0 ? inertia : joints[li], [x, y, z]]), end], { clipsOn: [2, 3, 4, 5, 6, 7] });
  }
  arm.setJoints([0, -H, H, -H, -H, 0]);
  if (arm.setGrip) arm.setGrip(0);
  return arm;
}
