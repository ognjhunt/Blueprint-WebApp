// Export the arms scene at time T as GLB (with camera) for Blender. Throwaway.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { materials } from '../../src/stage/materials.js';
import { createArmsScene } from '../../src/scenes/arms.js';

const params = new URLSearchParams(location.search);
const T = Number(params.get('t') || 2.7);
const W = 1460, H = 900;
const M = materials(); for (const [k, v] of Object.entries(M)) v.name = k;
const armColors = { '9cb8cc': 'URBlue', '5a5e62': 'JointGrey', 'c9cdd0': 'LinkGrey', '151617': 'Black', '1b1c1d': 'black', 'b8bcc0': 'grey', '9a9ea2': 'Material_003', '2a2b2c': 'Material_004' };

let S = null;
window.__export = async (tt) => {
  if (!S) { const canvas = document.createElement('canvas'); document.body.append(canvas);
    S = await createArmsScene({ canvas, backdrop: 'site', quality: 'panel', assets: '/dist/assets/' }); S.setSize(W, H, 1); }
  const s = S;
  s.setTime(tt ?? T);
  const scene = s.scene;
  // names for Blender
  const tag = (root, name) => { root.name = name; };
  for (const c of scene.children) {
    if (c.isGroup && !c.name) {
      if (c.children.some((o) => o.name === 'floor')) c.name = 'site_misc';
    }
  }
  scene.children.forEach((c, i) => { if (!c.name) c.name = `top_${i}_${c.type}`; });
  let n = 0;
  scene.traverse((o) => {
    if (o.isMesh && o.material && !Array.isArray(o.material)) {
      const mt = o.material;
      if (!mt.name) mt.name = armColors[mt.color?.getHexString()] || ('mat_' + (mt.color ? mt.color.getHexString() : 'x'));
      if (!o.name) o.name = `m${n++}_${mt.name}`;
    }
  });
  // remove scene.background/env to keep exporter simple
  scene.background = null; scene.environment = null;
  const cam = s.camera; cam.name = 'shotcam';
  cam.updateMatrixWorld(true);
  const camInfo = { position: cam.position.toArray(), quaternion: cam.quaternion.toArray(), fov: cam.fov, aspect: cam.aspect, near: cam.near, far: cam.far,
    focus: s.post.bokeh.uniforms.focus.value, focusPoint: s.rig.focusPoint.toArray() };
  scene.add(cam);
  window.__restore = () => { scene.remove(cam); };
  // list top-level structure for the Blender side
  const outline = scene.children.map((c) => ({ name: c.name, type: c.type, visible: c.visible, kids: c.children.length }));
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(glb);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  scene.remove(cam);
  return { b64: btoa(bin), camInfo, outline };
};
window.__ready = true;
