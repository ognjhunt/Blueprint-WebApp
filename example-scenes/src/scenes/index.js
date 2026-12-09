/**
 * Scene registry: the page and the tools (shoot, record, check-motion, info) read this list.
 * To add a scene: write src/scenes/<id>.js exporting an async factory, then add one entry here.
 *
 *   id        url-safe id (tools: scene=<id>)
 *   title     the job, in plain words
 *   place     kind of place (shown on the card)
 *   robot     robot type, plain words (no capability claims)
 *   factory   async ({ canvas, backdrop: 'site'|'studio'|'photo', quality: 'panel'|'high', assets }) =>
 *             stage-like object: { LOOP, setTime(t), render(), setSize(w,h,dpr), setBackdrop(kind), setOrbit(yaw,pitch),
 *             compile(), renderer, camera, rig, hardware }   (createStage() returns all of these but LOOP/hardware)
 *   clip      recorded loop for browsers without WebGL (dist/clips/<id>.mp4)
 *   still     time (s) shown while paused or with reduced motion
 *   hardware  one sentence naming real hardware and where its meshes come from
 *   hidden    true: tools only, not shown on the page
 */
import { createPackOrders, HARDWARE as packHardware } from './pack-orders.js';
import { createRigsDemo } from './rigs-demo.js';

export const SCENES = [
  {
    id: 'pack-orders', aliases: ['arms'], title: 'Pack orders into cartons', place: 'Warehouse packing station',
    robot: 'Two fixed arms with parallel grippers', factory: createPackOrders, clip: 'clips/arms.mp4', still: 3.3, hardware: packHardware,
  },
  { id: 'portion-food', title: 'Portion food into meal trays', place: 'Food plant assembly room', robot: 'Fixed arm with a portioning scoop', factory: async (o) => (await import('./portion-food.js')).createPortionFood(o), clip: 'clips/portion-food.mp4', still: 3.3, hardware: 'Real hardware shown: Universal Robots UR5e arms (maker’s public ROS 2 meshes, BSD-3-Clause, simplified, marks removed). Covers, portioning scoop, frames, belt, trays, pans, food and room modelled in code; light from Poly Haven (CC0). Full list: LICENSES.md.' },
  { id: 'rigs-demo', hidden: true, title: 'Rig check', place: 'Studio', robot: 'Arm rigs and tools', factory: createRigsDemo, still: 0 },
];

export const findScene = (id) => SCENES.find((s) => s.id === id || s.aliases?.includes(id));
