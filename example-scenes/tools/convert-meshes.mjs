// Converts the makers' visual DAE meshes into GLBs for the browser:
//   dist/assets/ur5e.glb, dist/assets/ur10e.glb, dist/assets/robotiq_2f85.glb
// Each URDF link becomes a node holding one mesh per material, already in the link frame
// (URDF visual origin applied, Z-up kept). Runs ColladaLoader + GLTFExporter in headless Chromium,
// then gltfpack (simplify ~50 %, quantise, meshopt).
//
// Usage: node tools/convert-meshes.mjs [--keep-marks] [--out dist/assets] [--ur <dir>] [--robotiq <dir>]
//   --ur       checkout of github.com/UniversalRobots/Universal_Robots_ROS2_Description
//              (or env UR_DESCRIPTION; default ../universalrobots/universal_robots_ros2_description)
//   --robotiq  checkout of github.com/PickNikRobotics/ros2_robotiq_gripper
//              (or env ROBOTIQ_GRIPPER; default ../picknikrobotics/ros2_robotiq_gripper)
//   Commits used for dist/assets: see dist/LICENSES.md.
// By default the embossed maker marks (logo on the arm joint caps, wordmark on the gripper body)
// are levelled into the surrounding face, so no maker's mark ships. --keep-marks turns that off
// (writes *_marks_raw.glb in assets_src; do not ship its output).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './serve.mjs';

const args = process.argv.slice(2);
const FLATTEN = !args.includes('--keep-marks');
const OUT = path.resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist/assets');
const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const UR_DIR = path.resolve(arg('--ur') || process.env.UR_DESCRIPTION || path.join(PROJECT, '../universalrobots/universal_robots_ros2_description'));
const RQ_DIR = path.resolve(arg('--robotiq') || process.env.ROBOTIQ_GRIPPER || path.join(PROJECT, '../picknikrobotics/ros2_robotiq_gripper'));
for (const d of [UR_DIR, RQ_DIR]) if (!fs.existsSync(d)) { console.error('missing mesh checkout:', d); process.exit(1); }
process.chdir(PROJECT);
const H = Math.PI / 2, P = Math.PI;

const urLinks = (m, o) => [
  ['base_link_inertia', 'base.dae', [0, 0, P], [0, 0, 0]],
  ['shoulder_link', 'shoulder.dae', [0, 0, P], [0, 0, 0]],
  ['upper_arm_link', 'upperarm.dae', [H, 0, -H], [0, 0, o.upper]],
  ['forearm_link', 'forearm.dae', [H, 0, -H], [0, 0, o.fore]],
  ['wrist_1_link', 'wrist1.dae', [H, 0, 0], [0, 0, o.w1]],
  ['wrist_2_link', 'wrist2.dae', [0, 0, 0], [0, 0, o.w2]],
  ['wrist_3_link', 'wrist3.dae', [H, 0, 0], [0, -0.0005, o.w3]],
].map(([name, f, rpy, xyz]) => ({ name, url: `/_ur/meshes/${m}/visual/${f}`, rpy, xyz, marks: 'URBlue' }));
const RQ = '/_rq/robotiq_description/meshes/visual/2f_85/';
const SETS = {
  // visual offsets from config/<model>/visual_parameters.yaml
  ur5e: urLinks('ur5e', { upper: 0.138, fore: 0.007, w1: -0.127, w2: -0.0997, w3: -0.0989 }),
  ur10e: urLinks('ur10e', { upper: 0.1762, fore: 0.0393, w1: -0.135, w2: -0.12, w3: -0.1168 }),
  robotiq_2f85: [
    ['ur_to_robotiq_link', 'ur_to_robotiq_adapter.dae'], ['robotiq_85_base_link', 'robotiq_base.dae'],
    ['robotiq_85_left_knuckle_link', 'left_knuckle.dae'], ['robotiq_85_right_knuckle_link', 'right_knuckle.dae'],
    ['robotiq_85_left_finger_link', 'left_finger.dae'], ['robotiq_85_right_finger_link', 'right_finger.dae'],
    ['robotiq_85_left_inner_knuckle_link', 'left_inner_knuckle.dae'], ['robotiq_85_right_inner_knuckle_link', 'right_inner_knuckle.dae'],
    ['robotiq_85_left_finger_tip_link', 'left_finger_tip.dae'], ['robotiq_85_right_finger_tip_link', 'right_finger_tip.dae'],
  ].map(([name, f]) => ({ name, url: RQ + f, rpy: [0, 0, 0], xyz: [0, 0, 0], marks: name === 'robotiq_85_base_link' ? 'black' : null })),
};

const html = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Level shallow reliefs (embossed or engraved marks, up to BAND deep) on large flat faces.
// Planes are found from the faces themselves (any orientation: the UR10e caps are tilted ~5 deg):
// faces are binned by normal and offset, and up to 6 planes with >= 4 cm2 of face are kept.
// Vertices within BAND of a plane (either side) and inside its extent are moved onto it;
// the relief walls collapse to zero area and are dropped.
// Triangles of other materials (e.g. a wordmark inlaid in a second colour) that lie wholly within
// the same band of a plane are taken into the marks material first, so they level and recolour too.
const BAND = 0.0022; // reliefs up to 2.2 mm deep (or high) are levelled
function flattenMarks(pos, others = {}) {
  let n = pos.length / 9;
  const V = (j) => new THREE.Vector3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
  const tri = (i) => [V(i * 3), V(i * 3 + 1), V(i * 3 + 2)];
  const bins = new Map();
  for (let i = 0; i < n; i++) {
    const [a, b, c] = tri(i), nn = b.clone().sub(a).cross(c.clone().sub(a)), area = nn.length() / 2; if (area < 1e-12) continue;
    nn.normalize(); const key = [nn.x, nn.y, nn.z].map((v) => Math.round(v * 20)).join(',') + '@' + Math.round(a.dot(nn) * 4000);
    const e = bins.get(key) || { area: 0, n: new THREE.Vector3(), s: 0, tris: [] };
    e.area += area; e.n.addScaledVector(nn, area); e.s += a.dot(nn) * area; e.tris.push(i); bins.set(key, e);
  }
  const planes = [];
  for (const e of [...bins.values()].sort((x, y) => y.area - x.area)) {
    if (e.area < 4e-4 || planes.length >= 6) break;
    const nrm = e.n.clone().normalize(), s0 = e.s / e.area;
    if (planes.some((p) => p.n.dot(nrm) > 0.995 && Math.abs(p.s - s0) < 0.003)) continue;
    // the face: every triangle facing the same way (within ~3 deg) and lying within BAND of the plane
    const face = [];
    for (let i = 0; i < n; i++) {
      const t = tri(i), nn = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])); if (nn.lengthSq() < 1e-24) continue;
      if (nn.normalize().dot(nrm) > 0.9986 && t.every((v) => Math.abs(v.dot(nrm) - s0) < BAND)) face.push(i);
    }
    // extent: centroid and radius of the face, plus its in-plane box
    const u = new THREE.Vector3().crossVectors(nrm, Math.abs(nrm.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const w = new THREE.Vector3().crossVectors(nrm, u);
    let lu = 1e9, hu = -1e9, lw = 1e9, hw = -1e9;
    const cen = new THREE.Vector3(); let cnt = 0;
    for (const i of face) for (const v of tri(i)) { const a = v.dot(u), b = v.dot(w); lu = Math.min(lu, a); hu = Math.max(hu, a); lw = Math.min(lw, b); hw = Math.max(hw, b); cen.add(v); cnt++; }
    cen.divideScalar(cnt); let rmax = 0;
    for (const i of face) for (const v of tri(i)) rmax = Math.max(rmax, v.clone().sub(cen).addScaledVector(nrm, -v.clone().sub(cen).dot(nrm)).length());
    // keep clear of the rim and the cover screws: margin of 7 % of the face's smaller side
    const m = Math.max(0.002, 0.07 * Math.min(hu - lu, hw - lw));
    planes.push({ n: nrm, s: s0, u, w, lu, hu, lw, hw, cen, rmax, m });
  }
  const near = (p, v) => {
    const d = v.dot(p.n) - p.s; if (Math.abs(d) > BAND) return false;
    const a = v.dot(p.u), b = v.dot(p.w), m = p.m, r = v.clone().sub(p.cen);
    return !(a < p.lu + m || a > p.hu - m || b < p.lw + m || b > p.hw - m) && r.addScaledVector(p.n, -r.dot(p.n)).length() <= p.rmax - m;
  };
  let taken = 0;
  for (const k of Object.keys(others)) {
    const o = others[k], keepO = [], add = [];
    for (let i = 0; i < o.length / 9; i++) {
      const t = [0, 1, 2].map((j) => new THREE.Vector3(o[i * 9 + j * 3], o[i * 9 + j * 3 + 1], o[i * 9 + j * 3 + 2]));
      (planes.some((p) => t.every((v) => near(p, v))) ? add : keepO).push(i);
    }
    if (!add.length) continue;
    const pick = (ids) => { const a = new Float32Array(ids.length * 9); ids.forEach((i, j) => a.set(o.subarray(i * 9, i * 9 + 9), j * 9)); return a; };
    const np = new Float32Array(pos.length + add.length * 9); np.set(pos); np.set(pick(add), pos.length);
    pos = np; others[k] = pick(keepO); taken += add.length;
  }
  n = pos.length / 9;
  let moved = 0;
  for (const p of planes) for (let j = 0; j < n * 3; j++) {
    const v = V(j), d = v.dot(p.n) - p.s; if (Math.abs(d) < 1e-6 || Math.abs(d) > BAND) continue;
    const a = v.dot(p.u), b = v.dot(p.w), m = p.m, r = v.clone().sub(p.cen);
    if (a < p.lu + m || a > p.hu - m || b < p.lw + m || b > p.hw - m) continue;
    if (r.addScaledVector(p.n, -r.dot(p.n)).length() > p.rmax - m) continue;
    v.addScaledVector(p.n, -d); pos[j * 3] = v.x; pos[j * 3 + 1] = v.y; pos[j * 3 + 2] = v.z; moved++;
  }
  const keep = [];
  for (let i = 0; i < n; i++) { const [a, b, c] = tri(i); if (b.clone().sub(a).cross(c.clone().sub(a)).length() > 1e-11) keep.push(i); }
  const out = new Float32Array(keep.length * 9); keep.forEach((i, j) => out.set(pos.subarray(i * 9, i * 9 + 9), j * 9));
  return { pos: out, moved, taken, others };
}

window.convert = async (links, flatten) => {
  const out = new THREE.Group(); out.name = 'model';
  const stats = [];
  for (const L of links) {
    const c = await new ColladaLoader().loadAsync(L.url);
    c.scene.rotation.set(0, 0, 0); c.scene.updateMatrixWorld(true);
    const vis = new THREE.Matrix4().compose(new THREE.Vector3(...L.xyz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(L.rpy[0], L.rpy[1], L.rpy[2], 'ZYX')), new THREE.Vector3(1, 1, 1));
    const byMat = {};
    c.scene.traverse((m) => {
      if (!m.isMesh) return;
      const g0 = m.geometry.clone().applyMatrix4(m.matrixWorld); // DAE frame (axis-aligned faces)
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const groups = g0.groups.length ? g0.groups : [{ start: 0, count: (g0.index ? g0.index.count : g0.attributes.position.count), materialIndex: 0 }];
      const g = g0.index ? g0.toNonIndexed() : g0;
      for (const gr of groups) {
        const mat = mats[gr.materialIndex] || mats[0];
        const key = (mat.name || 'default').replace(/-material$/, '');
        (byMat[key] ||= { color: mat.color ? mat.color.getHex() : 0x888888, parts: [] }).parts.push(g.attributes.position.array.slice(gr.start * 3, (gr.start + gr.count) * 3));
      }
    });
    const node = new THREE.Group(); node.name = L.name;
    const flat = {};
    for (const [k, v] of Object.entries(byMat)) {
      const pos = new Float32Array(v.parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of v.parts) { pos.set(p, o); o += p.length; }
      flat[k] = pos;
    }
    const info = {};
    if (flatten && L.marks && flat[L.marks]) {
      const others = Object.fromEntries(Object.entries(flat).filter(([k]) => k !== L.marks));
      const r = flattenMarks(flat[L.marks], others);
      Object.assign(flat, r.others); flat[L.marks] = r.pos; info[L.marks] = 'flattened ' + r.moved + ' verts' + (r.taken ? ', took ' + r.taken + ' inlaid tris' : '');
    }
    for (const [k, v] of Object.entries(byMat)) {
      const pos = flat[k]; if (!pos.length) continue;
      let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.applyMatrix4(vis);
      geo = toCreasedNormals(mergeVertices(geo, 1e-6), (32 * Math.PI) / 180);
      geo = mergeVertices(geo, 1e-6);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: k, color: v.color }));
      mesh.name = L.name + ':' + k; node.add(mesh);
      stats.push([L.name, k, geo.index ? geo.index.count / 3 : 0, info[k] || '']);
    }
    out.add(node);
  }
  const buf = await new GLTFExporter().parseAsync(out, { binary: true });
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), stats };
};
window.ready = true;
</script>`;

const page_ = path.join(PROJECT, 'tools/.convert.html');
fs.writeFileSync(page_, html);
const srv = await start(PROJECT, 8799, { '/_ur/': UR_DIR, '/_rq/': RQ_DIR });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://127.0.0.1:8799/tools/.convert.html');
await page.waitForFunction('window.ready === true');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync('assets_src', { recursive: true });
for (const [name, links] of Object.entries(SETS)) {
  const { b64, stats } = await page.evaluate(([l, f]) => window.convert(l, f), [links, FLATTEN]);
  const raw = `assets_src/${name}${FLATTEN ? '' : '_marks'}_raw.glb`;
  fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
  execFileSync('npx', ['gltfpack', '-i', raw, '-o', `${OUT}/${name}.glb`, '-cc', '-kn', '-km', '-vp', '14', '-vn', '12', '-si', '0.5'], { stdio: 'ignore' });
  for (const s of stats) if (s[3]) console.log(name, s.join('\t'));
  console.log(name, '->', `${OUT}/${name}.glb`, fs.statSync(`${OUT}/${name}.glb`).size, 'bytes');
}
await browser.close(); srv.close(); fs.unlinkSync(page_);
