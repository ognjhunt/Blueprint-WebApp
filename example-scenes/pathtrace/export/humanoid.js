// Pose the original humanoid at the conveyor (in place of the arms) and export it alone as GLB. Throwaway.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createHumanoid } from '../../src/humanoid/index.js';

window.__export = async (opt = {}) => {
  const scene = new THREE.Scene();
  const bot = createHumanoid();
  scene.add(bot.root);
  const o = { x: 0.02, z: -0.34, crouch: 0.32, lean: 0.22, grip: [-0.08, 1.079, 0.206], ...opt };
  bot.root.position.set(o.x, 0, o.z); bot.root.rotation.y = o.yaw ?? 0; bot.root.updateMatrixWorld(true);
  bot.restPose?.();
  const st = bot.setStance(o.crouch);
  bot.setTorso(0.05, o.lean);
  bot.root.updateMatrixWorld(true);
  const target = new THREE.Vector3(...o.grip);
  // hand: fingers down, palm toward the bottle from the robot's right
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (o.yaw ?? 0) + Math.PI / 2, 0));
  const H1 = o.hand || 'R', H2 = H1 === 'R' ? 'L' : 'R';
  const rR = bot.reachTo(H1, target, q);
  bot.setGrip(H1, 0.75, 'wrap');
  const rL = bot.reachTo(H2, new THREE.Vector3(...(o.left || [0.24, 0.93, 0.04])), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (o.yaw ?? 0) - Math.PI / 2, 0)));
  bot.setGrip(H2, 0.25, 'wrap');
  bot.lookAt(new THREE.Vector3(...(o.look || [-0.05, 0.95, 0.24])));
  bot.root.updateMatrixWorld(true);
  scene.traverse((m) => { if (m.isMesh && m.material && !Array.isArray(m.material) && !m.material.name) m.material.name = 'hum_' + (m.material.color ? m.material.color.getHexString() : m.material.type); });
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
  const bytes = new Uint8Array(glb); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const mats = [...new Set([])]; scene.traverse((m) => { if (m.isMesh) mats.push(m.material.name + ':' + (m.material.color ? m.material.color.getHexString() : m.material.type) + ':' + m.material.roughness + ':' + m.material.metalness); });
  return { b64: btoa(bin), stance: st, rR, rL, mats: [...new Set(mats)] };
};
window.__ready = true;
