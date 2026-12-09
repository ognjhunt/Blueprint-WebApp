// Converts the makers' visual DAE meshes into GLBs for the browser:
//   dist/assets/ur5e.glb, dist/assets/ur10e.glb, dist/assets/robotiq_2f85.glb
// Each URDF link becomes a node holding one mesh per material, already in the link frame
// (URDF visual origin applied, Z-up kept). Runs ColladaLoader + GLTFExporter in headless Chromium,
// then gltfpack (simplify ~50 %, quantise, meshopt).
//
// Usage: node tools/convert-meshes.mjs [--flatten-marks] [--out dist/assets]
//   --flatten-marks  levels the embossed maker marks (logo on the arm joint caps, wordmark on the
//                    gripper body) into the surrounding face. Off by default.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { start } from './serve.mjs';

const args = process.argv.slice(2);
const FLATTEN = args.includes('--flatten-marks');
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist/assets';
const ROOT = '/home/user';
const H = Math.PI / 2, P = Math.PI;

const urLinks = (m, o) => [
  ['base_link_inertia', 'base.dae', [0, 0, P], [0, 0, 0]],
  ['shoulder_link', 'shoulder.dae', [0, 0, P], [0, 0, 0]],
  ['upper_arm_link', 'upperarm.dae', [H, 0, -H], [0, 0, o.upper]],
  ['forearm_link', 'forearm.dae', [H, 0, -H], [0, 0, o.fore]],
  ['wrist_1_link', 'wrist1.dae', [H, 0, 0], [0, 0, o.w1]],
  ['wrist_2_link', 'wrist2.dae', [0, 0, 0], [0, 0, o.w2]],
  ['wrist_3_link', 'wrist3.dae', [H, 0, 0], [0, -0.0005, o.w3]],
].map(([name, f, rpy, xyz]) => ({ name, url: `/universalrobots/universal_robots_ros2_description/meshes/${m}/visual/${f}`, rpy, xyz, marks: 'URBlue' }));
const RQ = '/picknikrobotics/ros2_robotiq_gripper/robotiq_description/meshes/visual/2f_85/';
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

const html = `<!doctype html><script type="importmap">{"imports":{"three":"/spike-realistic-examples/node_modules/three/build/three.module.js","three/addons/":"/spike-realistic-examples/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Level shallow reliefs (engraved or embossed marks, < 1.6 mm) on large flat axis-aligned faces.
// For each of the 6 axis directions: find the dominant outer plane among faces pointing that way,
// then move vertices that sit within 1.6 mm of it (both sides), inside the plane's extent, onto it.
// Walls of the relief collapse to zero area and are dropped.
function flattenMarks(pos) {
  const n = pos.length / 9, tri = (i) => [0, 1, 2].map((k) => new THREE.Vector3(pos[i * 9 + k * 3], pos[i * 9 + k * 3 + 1], pos[i * 9 + k * 3 + 2]));
  let moved = 0;
  for (const axis of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map((a) => new THREE.Vector3(...a))) {
    const level = new Map();
    for (let i = 0; i < n; i++) {
      const [a, b, c] = tri(i), nn = b.clone().sub(a).cross(c.clone().sub(a)); const area = nn.length() / 2; if (area < 1e-12) continue;
      if (nn.normalize().dot(axis) < 0.999) continue;
      const s = Math.round(a.dot(axis) * 20000) / 20000; level.set(s, (level.get(s) || 0) + area);
    }
    let s0 = null, best = 0; for (const [s, ar] of level) if (ar > best) { best = ar; s0 = s; }
    if (s0 === null || best < 4e-4) continue; // at least 4 cm2 of flat face
    // extent of the plane (in-plane bounding box of the dominant faces)
    const lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = new THREE.Vector3(-1e9, -1e9, -1e9);
    for (let i = 0; i < n; i++) { const t = tri(i); if (t.every((v) => Math.abs(v.dot(axis) - s0) < 2e-5)) for (const v of t) { lo.min(v); hi.max(v); } }
    for (let i = 0; i < n * 3; i++) {
      const v = new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), s = v.dot(axis), d = s - s0;
      if (Math.abs(d) < 1e-6 || Math.abs(d) > 0.0016) continue;
      const inside = ['x','y','z'].every((k) => Math.abs(axis[k]) > 0.5 || (v[k] > lo[k] + 0.002 && v[k] < hi[k] - 0.002));
      if (!inside) continue;
      v.addScaledVector(axis, -d); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; moved++;
    }
  }
  // drop degenerate triangles
  const keep = [];
  for (let i = 0; i < n; i++) { const [a, b, c] = tri(i); if (b.clone().sub(a).cross(c.clone().sub(a)).length() > 1e-11) keep.push(i); }
  const out = new Float32Array(keep.length * 9); keep.forEach((i, j) => out.set(pos.subarray(i * 9, i * 9 + 9), j * 9));
  return { pos: out, moved };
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
    for (const [k, v] of Object.entries(byMat)) {
      let pos = new Float32Array(v.parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of v.parts) { pos.set(p, o); o += p.length; }
      let moved = 0;
      if (flatten && L.marks === k) ({ pos, moved } = flattenMarks(pos));
      let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.applyMatrix4(vis);
      geo = toCreasedNormals(mergeVertices(geo, 1e-6), (32 * Math.PI) / 180);
      geo = mergeVertices(geo, 1e-6);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: k, color: v.color }));
      mesh.name = L.name + ':' + k; node.add(mesh);
      stats.push([L.name, k, geo.index ? geo.index.count / 3 : 0, moved ? 'flattened ' + moved + ' verts' : '']);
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

const page_ = ROOT + '/spike-realistic-examples/tools/.convert.html';
fs.writeFileSync(page_, html);
const srv = await start(ROOT, 8799);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://127.0.0.1:8799/spike-realistic-examples/tools/.convert.html');
await page.waitForFunction('window.ready === true');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync('assets_src', { recursive: true });
for (const [name, links] of Object.entries(SETS)) {
  const { b64, stats } = await page.evaluate(([l, f]) => window.convert(l, f), [links, FLATTEN]);
  const raw = `assets_src/${name}${FLATTEN ? '_flat' : ''}_raw.glb`;
  fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
  execFileSync('npx', ['gltfpack', '-i', raw, '-o', `${OUT}/${name}.glb`, '-cc', '-kn', '-km', '-vp', '14', '-vn', '12', '-si', '0.5'], { stdio: 'ignore' });
  for (const s of stats) if (s[3]) console.log(name, s.join('\t'));
  console.log(name, '->', `${OUT}/${name}.glb`, fs.statSync(`${OUT}/${name}.glb`).size, 'bytes');
}
await browser.close(); srv.close(); fs.unlinkSync(page_);
