/**
 * Scene "rigs-demo" (not on the page; for builders): the three arm rigs side by side on plinths, waving
 * slowly so the joints, cables and tools can be checked. UR10e + suction, UR5e + 2F-85, UR5e + bare flange.
 * Shoot it with: node tools/shoot.mjs rigs-demo shots/rigs 1460x900 0,2,4 studio high
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { rbox, mesh, place } from '../stage/geometry.js';
import { materials } from '../stage/materials.js';
import { createArm } from '../rigs/index.js';

export const LOOP = 8;

export async function createRigsDemo({ canvas, backdrop = 'studio', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({ canvas, backdrop, quality, assets, loop: LOOP, camera: { pos: [0, 1.9, 3.4], target: [0, 1.0, 0], fov: 34, focus: [0, 1, 0] }, shadow: { centre: [0, 0.8, 0], size: 2.6 } });
  const m = materials(), arms = [];
  const specs = [{ model: 'ur10e', tool: 'suction', x: -1.1 }, { model: 'ur5e', tool: '2f85', x: 0 }, { model: 'ur5e', tool: 'none', x: 1.0 }];
  for (const s of specs) {
    stage.content.add(place(mesh(rbox(0.3, 0.6, 0.3, 0.01), m.toteGrey), s.x, 0.3, 0));
    const arm = await createArm({ model: s.model, tool: s.tool, assets });
    const holder = new THREE.Group(); holder.position.set(s.x, 0.6, 0); holder.rotation.set(-Math.PI / 2, 0, 0); holder.add(arm.root);
    stage.robotRoot.add(holder); arms.push(arm);
  }
  const w = (2 * Math.PI) / LOOP;
  stage.onTime((t) => {
    arms.forEach((a, i) => {
      const p = i * 0.7;
      a.setJoints([Math.PI / 2 + 0.5 * Math.sin(w * t + p), -1.9 + 0.35 * Math.sin(w * t + p + 1), 1.7 + 0.3 * Math.sin(w * t + p), -1.4 + 0.3 * Math.sin(2 * w * t), -Math.PI / 2, 0.6 * Math.sin(w * t)]);
      if (a.setGrip) a.setGripWidth(0.04 + 0.04 * (0.5 + 0.5 * Math.sin(w * t)));
      if (a.setVacuum) a.setVacuum(0.5 + 0.5 * Math.sin(w * t));
    });
  });
  stage.setTime(0);
  return Object.assign(stage, { LOOP, arms, hardware: 'Rig check: Universal Robots UR10e and UR5e arms, Robotiq 2F-85 gripper, generic suction tool modelled in code.' });
}
