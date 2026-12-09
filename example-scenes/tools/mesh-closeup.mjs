// Close-up of one node of a GLB under raking light, to inspect surface detail (e.g. maker marks).
// Usage: node tools/mesh-closeup.mjs <file.glb> <nodeName> <out.png> [dx,dy,dz] [size=900] [zoom=1] [tx,ty,tz]
//   zoom > 1 frames a smaller region around tx,ty,tz (node frame, metres; default the node's centre).
//   dx,dy,dz: view direction in the node's frame (from the camera toward the node), default 0,0,-1.
//   Several directions separated by ';' give one image per direction, side by side.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './serve.mjs';

const [file, node, out, dirArg = '0,0,-1', size = '900', zoom = '1', target = ''] = process.argv.slice(2);
if (!out) { console.log('usage: node tools/mesh-closeup.mjs <file.glb> <node> <out.png> [dx,dy,dz] [size]'); process.exit(1); }
const root = path.resolve('.');
const html = `<!doctype html><body style="margin:0"><canvas id=c width=${size} height=${size}></canvas>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdedcd6);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/${path.relative(root, path.resolve(file))}');
const n = gltf.scene.getObjectByName(${JSON.stringify(node)});
n.parent.remove(n); n.position.set(0, 0, 0); n.quaternion.identity(); scene.add(n); n.updateMatrixWorld(true);
n.traverse((m) => { if (m.isMesh) { m.material.metalness = 0.1; m.material.roughness = 0.45; } });
const box = new THREE.Box3().setFromObject(n), c = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2 / ${+zoom};
${target ? `c.set(${target});` : ''}
scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 0.6));
window.view = (dx, dy, dz) => {
const d = new THREE.Vector3(dx, dy, dz).normalize();
const cam = new THREE.PerspectiveCamera(30, 1, rad / 50, rad * 50);
cam.position.copy(c).addScaledVector(d, -rad * 2.6); cam.up.set(0, 0, 1); if (Math.abs(d.z) > 0.9) cam.up.set(0, 1, 0); cam.lookAt(c);
const key = new THREE.DirectionalLight(0xffffff, 2.6); // raking light: nearly parallel to the viewed face
const side = new THREE.Vector3().crossVectors(d, cam.up).normalize();
key.position.copy(c).addScaledVector(side, rad * 4).addScaledVector(d, -rad * 0.8); key.target.position.copy(c); scene.add(key, key.target);
r.render(scene, cam); scene.remove(key, key.target); };
window.done = true;
</script>`;
fs.writeFileSync('tools/.closeup.html', html);
const srv = await start(root, 8797);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +size, height: +size } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://127.0.0.1:8797/tools/.closeup.html');
await page.waitForFunction('window.done === true', null, { timeout: 300000 });
const dirs = dirArg.split(';'), parts = [];
for (const [i, d] of dirs.entries()) {
  await page.evaluate((v) => window.view(...v), d.split(',').map(Number));
  const p = dirs.length > 1 ? out.replace(/\.png$/, `_${i}.png`) : out; await page.locator('canvas').screenshot({ path: p }); parts.push(p);
}
if (dirs.length > 1) {
  const { execFileSync } = await import('node:child_process');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...parts.flatMap((p) => ['-i', p]), '-filter_complex', `hstack=inputs=${parts.length}`, out]);
  for (const p of parts) fs.unlinkSync(p);
}
await browser.close(); srv.close(); fs.unlinkSync('tools/.closeup.html');
console.log(out);
