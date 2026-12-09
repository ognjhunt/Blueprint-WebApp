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
import { createDatacentreCables, HARDWARE as dcHardware } from './datacentre-cables.js';

export const SCENES = [
  {
    id: 'pack-orders', aliases: ['arms'], title: 'Pack orders into cartons', place: 'Warehouse packing station',
    robot: 'Two fixed arms with parallel grippers', factory: createPackOrders, clip: 'clips/arms.mp4', still: 3.3, hardware: packHardware,
  },
  {
    id: 'datacentre-cables', title: 'Move a fibre patch cord to another port', place: 'Data hall cold aisle',
    robot: 'Wheeled humanoid', factory: createDatacentreCables, clip: 'clips/datacentre-cables.mp4', still: 2.7, hardware: dcHardware, hdri: 'unfinished_office_1k.hdr',
  },
  { id: 'rigs-demo', hidden: true, title: 'Rig check', place: 'Studio', robot: 'Arm rigs and tools', factory: createRigsDemo, still: 0 },
];

export const findScene = (id) => SCENES.find((s) => s.id === id || s.aliases?.includes(id));
