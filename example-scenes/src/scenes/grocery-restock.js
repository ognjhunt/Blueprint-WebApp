/**
 * Scene "grocery-restock": a wheeled humanoid restocks a dairy case at night in a closed store. It takes
 * yogurt cups one at a time from the top crate of a stack on a dolly and fills two gaps per 11 s loop:
 * one on a low shelf (it drives along to it and bends in) and one on a high shelf (it rises on its lift and
 * carries its upper body forward). Each cup is set down one slot deep, pulled to the front and let go.
 * Place: 'grocery-night'.
 * Everything is a pure function of t (see grocery-restock-motion.js).
 */
import * as THREE from 'three';
import { createStage } from '../stage/stage.js';
import { place, bakeStatic } from '../stage/geometry.js';
import { createHumanoid } from '../humanoid/index.js';
import { stockCrate, crateDolly, crateCups, dairyInstances, dairyItem, cardboardTray, CRATE } from '../props/grocery.js';
import { DOLLY, WORK } from '../environments/grocery-night-layout.js';
import { createMotion, PLAN, LOOP } from './grocery-restock-motion.js';

export { LOOP };
export const HARDWARE = 'Robot shown: a generic wheeled humanoid modelled in code, not a real product. Environment light from Poly Haven (Unfinished Office Night, CC0); floor texture from Poly Haven (CC0). The store, dairy case, freezers, crates, dolly and products are modelled in code. Full list: LICENSES.md.';

export async function createGroceryRestock({ canvas, backdrop = 'site', quality = 'panel', assets = './assets/' } = {}) {
  const stage = await createStage({
    canvas, backdrop, quality, assets, place: 'grocery-night', loop: LOOP,
    camera: { pos: [1.75, 1.42, 1.35], target: [-0.4, 0.8, 0.05], fov: 44, focus: [0.22, 0.76, -0.1], drift: 0.6 },
    shadow: { centre: [0.1, 0.8, 0.1], size: 2.4 },
  });
  const statics = new THREE.Group(); statics.name = 'statics'; stage.content.add(statics);

  // ---- crate stack on the dolly at the robot's right; the top crate partly emptied toward the robot
  const dolly = new THREE.Group(); place(dolly, DOLLY.x, 0, DOLLY.z, 0, 0.0, 0); statics.add(dolly);
  dolly.add(crateDolly());
  for (let s = 0; s < DOLLY.crates; s++) { const c = stockCrate({ worn: s % 2 === 1 }); place(c, (s % 2) * 0.003 - 0.0015, DOLLY.top + s * CRATE.stackPitch, (s % 3) * 0.002, 0, (s - 1.5) * 0.006, 0); dolly.add(c); }
  const topY = DOLLY.top + (DOLLY.crates - 1) * CRATE.stackPitch;
  const skip = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [0, 4], [2, 0], [3, 4], [4, 5], ...PLAN.items.map((it) => it.slot)];
  const content = crateCups(31, { variant: WORK.variant, skip });
  const topCrate = new THREE.Group(); place(topCrate, DOLLY.x, topY, DOLLY.z); topCrate.updateMatrix();
  const list = content.list.map((it) => ({ ...it, matrix: topCrate.matrix.clone().multiply(it.matrix) }));
  // a torn shrink tray on the floor by the dolly and a second crate (a few cups left in it) on the floor at the robot's left
  const tray = cardboardTray(); place(tray, 1.25, 0, 0.75, 0, -0.35, 0); statics.add(tray);
  const floorCrate = stockCrate({ worn: true }); place(floorCrate, -1.02, 0, 0.42, 0, 0.12, 0); statics.add(floorCrate);
  const fc = crateCups(7, { variant: WORK.variant, skip: [...Array(35).keys()].map((n) => [n % 5, Math.floor(n / 5)]).filter(([i, j]) => !(j > 4 && i > 1)) });
  const fcM = new THREE.Matrix4().compose(new THREE.Vector3(-1.02, 0, 0.42), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.12, 0)), new THREE.Vector3(1, 1, 1));
  list.push(...fc.list.map((it) => ({ ...it, matrix: fcM.clone().multiply(it.matrix) })));
  statics.add(dairyInstances(list, { name: 'crate_stock' }));
  bakeStatic(statics);

  // ---- robot
  const bot = createHumanoid({ base: 'wheels' });
  stage.robotRoot.add(bot.root);
  const motion = createMotion(bot);

  // ---- dynamic cups: the two crate slots picked this loop, the carried one, the two placed this loop
  const mk = () => { const c = dairyItem('cup', WORK.variant); c.userData.dynamic = true; c.matrixAutoUpdate = true; stage.content.add(c); return c; };
  const slotCups = PLAN.items.map((it) => { const c = mk(); place(c, it.pickBase.x, it.pickBase.y, it.pickBase.z, 0, PLAN.cupYaw0, 0); return c; });
  const carried = mk(), placed = [mk(), mk()];

  stage.onTime((t) => {
    const r = motion.pose(t);
    const s = motion.cups(t, r.hand);
    s.crate.forEach((v, i) => { slotCups[i].visible = v; });
    carried.visible = !!s.carried;
    if (s.carried) { carried.position.copy(s.carried.pos); carried.rotation.set(0, s.carried.yaw, 0); }
    s.placed.forEach((p, i) => { placed[i].visible = !!p; if (p) { placed[i].position.copy(p.pos); placed[i].rotation.set(0, p.yaw, 0); } });
    stage.robotRoot.updateMatrixWorld(true);
  });
  stage.setTime(0);

  const debug = {
    motion, bot,
    gripAt(t) { stage.setTime(t); return bot.joints.grip_R.getWorldPosition(new THREE.Vector3()).toArray(); },
  };
  return Object.assign(stage, { LOOP, debug, hardware: HARDWARE });
}
