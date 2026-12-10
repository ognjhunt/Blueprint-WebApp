// Generic exporter for the path tracer: any registered scene, any time, GLB + camera sidecar. Throwaway spike.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { materials } from '../../src/stage/materials.js';
import { findScene } from '../../src/scenes/index.js';

const M = materials(); for (const [k, v] of Object.entries(M)) if (!v.name) v.name = k;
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
