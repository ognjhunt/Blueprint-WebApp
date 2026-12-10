// Generic exporter for the path tracer: any registered scene, any time, GLB + camera sidecar. Throwaway spike.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { materials } from '../../src/stage/materials.js';
import { findScene } from '../../src/scenes/index.js';
import { createMaterials as humanoidMaterials } from '../../src/humanoid/materials.js';

const M = materials(); for (const [k, v] of Object.entries(M)) if (!v.name) v.name = k;
// the humanoid's alu, aluDark and rubber are not the station's: prefix its materials (cached, shared by every scene)
for (const [k, v] of Object.entries(humanoidMaterials())) v.name = 'hum_' + k;
let S = null, sceneId = null;
const HDRS = new Set();
const _fetch = window.fetch; window.fetch = (u, ...r) => { const s = String(u?.url || u); if (/\.(hdr|exr)(\?|$)/i.test(s)) HDRS.add(s.split('/').pop()); return _fetch(u, ...r); };

function nameMaterial(mt) {
  if (mt.name) return;
  const c = mt.color ? mt.color.getHexString() : 'x';
  mt.name = `auto_${mt.type.replace('Material', '')}_${c}_r${Math.round((mt.roughness ?? 0.5) * 100)}_m${Math.round((mt.metalness ?? 0) * 100)}`;
}

async function ensure(id, backdrop, w = 1460, h = 900) {
  if (!S || sceneId !== id) {
    const canvas = document.createElement('canvas'); document.body.append(canvas);
    S = await findScene(id).factory({ canvas, backdrop, quality: 'panel', assets: '/dist/assets/' });
    S.setSize(w, h, 1); sceneId = id;
  }
  return S;
}
window.__loop = async ({ scene: id = 'pack-orders', backdrop = 'site' } = {}) => (await ensure(id, backdrop)).LOOP;
window.__export = async ({ scene: id = 'pack-orders', t = 0, backdrop = 'site', w = 1460, h = 900 } = {}) => {
  await ensure(id, backdrop, w, h);
  const s = S; s.setTime(t);
  const scene = s.scene;
  scene.updateMatrixWorld(true);
  // tag the three top-level parts so the path tracer can drop the code-built building
  for (const c of scene.children) {
    if (c.isLight) continue;
    if (!c.name) c.name = (c.isGroup && c !== s.robotRoot) ? 'environment' : `top_${c.type}`;
  }
  const skipped = { lines: 0, points: 0, sprites: 0, shader: 0 };
  let n = 0;
  scene.traverse((o) => {
    if (o.isLine) skipped.lines++; if (o.isPoints) skipped.points++; if (o.isSprite) skipped.sprites++;
    if (o.isMesh) {
      for (const mt of Array.isArray(o.material) ? o.material : [o.material]) { if (mt.isShaderMaterial) skipped.shader++; nameMaterial(mt); }
      if (!o.name) o.name = `m${n++}`;
    }
  });
  const bg = scene.background, envm = scene.environment;
  scene.background = null; scene.environment = null;
  const cam = s.camera; cam.name = 'shotcam'; cam.updateMatrixWorld(true);
  const camInfo = { position: cam.position.toArray(), quaternion: cam.quaternion.toArray(), fov: cam.fov, aspect: cam.aspect,
    focusPoint: s.rig.focusPoint.toArray(), focus: s.post?.bokeh?.uniforms?.focus?.value ?? null, t, scene: id,
    pathtrace: s.pathtrace || null, hdris: [...HDRS] };
  scene.add(cam);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  scene.remove(cam); scene.background = bg; scene.environment = envm;
  const bytes = new Uint8Array(glb); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), camInfo, skipped, top: scene.children.map((c) => `${c.name}:${c.type}:${c.visible}`) };
};
window.__ready = true;

// ---------------------------------------------------------------- static-once mode
// One GLB of the whole scene (every node carries userData.ptid), then per frame: world matrices of the nodes that
// move, the ids of nodes hidden at that frame, and a small GLB of meshes whose vertices or instances change
// (userData.deforms, or an InstancedMesh whose instance matrices change). See export2_run.mjs static:<fps>.
let NODES = null, DYN = null, VISVAR = null, GEOM = null;
const b64 = (buf) => { const bytes = new Uint8Array(buf); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const effVisible = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
function prepare(s) {
  const scene = s.scene, cam = s.camera;
  for (const c of scene.children) { if (c.isLight) continue; if (!c.name) c.name = (c.isGroup && c !== s.robotRoot) ? 'environment' : `top_${c.type}`; }
  cam.name = 'shotcam'; if (cam.parent !== scene) scene.add(cam);
  NODES = []; let n = 0;
  scene.traverse((o) => {
    if (o === scene) return;
    o.userData.ptid = NODES.length; NODES.push(o);
    if (o.isMesh) { for (const mt of Array.isArray(o.material) ? o.material : [o.material]) nameMaterial(mt); if (!o.name) o.name = `m${n++}`; }
  });
}
window.__scan = async ({ scene: id, times, backdrop = 'site' }) => {
  const s = await ensure(id, backdrop); s.setTime(times[0]); prepare(s);
  const sc = s.scene; sc.updateMatrixWorld(true);
  const W0 = NODES.map((o) => o.matrixWorld.clone()), V0 = NODES.map(effVisible);
  const I0 = NODES.map((o) => (o.isInstancedMesh ? o.instanceMatrix.array.slice() : null));
  // a mesh whose geometry is rebuilt or rewritten (cables, cords) changes geometry even without userData.deforms
  const gsig = (o) => (o.geometry ? `${o.geometry.uuid}:${o.geometry.attributes.position?.version ?? 0}:${o.geometry.attributes.position?.count ?? 0}` : null);
  const G0 = NODES.map(gsig);
  DYN = new Set(); VISVAR = new Set(); GEOM = new Set();
  NODES.forEach((o, i) => { if (o.userData.deforms) GEOM.add(i); });
  for (const t of times.slice(1)) {
    s.setTime(t); sc.updateMatrixWorld(true);
    NODES.forEach((o, i) => {
      if (!o.matrixWorld.equals(W0[i])) DYN.add(i);
      if (effVisible(o) !== V0[i]) VISVAR.add(i);
      if (G0[i] !== gsig(o)) GEOM.add(i);
      if (I0[i]) { const a = o.instanceMatrix.array, b = I0[i]; for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) { GEOM.add(i); break; } }
    });
  }
  const hiddenAlways = NODES.map((o, i) => i).filter((i) => !V0[i] && !VISVAR.has(i));
  return { nodes: NODES.length, dyn: DYN.size, visvar: VISVAR.size, geom: [...GEOM], hiddenAlways,
    geomNames: [...GEOM].map((i) => NODES[i].name) };
};
window.__static = async ({ times }) => {
  const s = S; s.setTime(times[0]); const sc = s.scene; sc.updateMatrixWorld(true);
  const bg = sc.background, env = sc.environment; sc.background = null; sc.environment = null;
  // geometry-changing meshes leave the static file (they come per frame); keep the node as an empty placeholder
  const swapped = [];
  for (const i of GEOM) { const o = NODES[i]; o.userData.ptgeom = true; }
  const glb = await new GLTFExporter().parseAsync(sc, { binary: true, onlyVisible: false, maxTextureSize: 2048 });
  sc.background = bg; sc.environment = env;
  return { b64: b64(glb), camInfo: { fov: s.camera.fov, aspect: s.camera.aspect, focusPoint: s.rig.focusPoint.toArray(), scene: S && sceneId, pathtrace: s.pathtrace || null, hdris: [...HDRS] } };
};
window.__frameData = async ({ t }) => {
  const s = S; s.setTime(t); const sc = s.scene; sc.updateMatrixWorld(true);
  const dyn = {}; for (const i of DYN) dyn[i] = Array.from(NODES[i].matrixWorld.elements);
  const hidden = [...VISVAR].filter((i) => !effVisible(NODES[i]));
  let geomB64 = null;
  if (GEOM.size) {
    const g = new THREE.Scene();
    for (const i of GEOM) {
      const o = NODES[i]; if (!effVisible(o)) continue;
      let c;
      if (o.isInstancedMesh) { c = new THREE.InstancedMesh(o.geometry, o.material, o.count); c.instanceMatrix.array.set(o.instanceMatrix.array); }
      else c = new THREE.Mesh(o.geometry, o.material);
      o.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.name = o.name; c.userData = { ptid: i };
      g.add(c);
    }
    geomB64 = b64(await new GLTFExporter().parseAsync(g, { binary: true, onlyVisible: true, maxTextureSize: 1024 }));
  }
  return { t, dyn, hidden, geomB64 };
};
