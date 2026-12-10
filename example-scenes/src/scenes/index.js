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
import { createPalletize, HARDWARE as palletizeHardware } from './palletize.js';
import { createMoveTotes, HARDWARE as moveTotesHardware } from './move-totes.js';
import { createPharmacy, HARDWARE as pharmacyHardware } from './pharmacy.js';
import { createHospitalCarts, HARDWARE as hospitalCartsHardware } from './hospital-carts.js';
import { createFoldTowels, HARDWARE as foldHardware } from './fold-towels.js';
import { createSortParcels, HARDWARE as sortHardware } from './sort-parcels.js';
import { createCafeCups, HARDWARE as cafeCupsHardware } from './cafe-cups.js';
import { createDatacentreCables, HARDWARE as dcHardware } from './datacentre-cables.js';
import { createGreenhouseTomatoes, HARDWARE as greenhouseHardware } from './greenhouse-tomatoes.js';

export const SCENES = [
  {
    id: 'pack-orders', aliases: ['arms'], title: 'Pack orders into cartons', place: 'Warehouse packing station',
    robot: 'Two fixed arms with parallel grippers', factory: createPackOrders, clip: 'clips/arms.mp4', still: 3.3, hardware: packHardware,
  },
  { id: 'palletize', title: 'Stack cases on a pallet at the end of a packaging line', place: 'Plant end of line', robot: 'Arm with a suction tool on a mobile base', factory: createPalletize, clip: 'clips/palletize.mp4', still: 3.3, hardware: palletizeHardware },
  { id: 'move-totes', title: 'Move totes from a cart lane onto a conveyor', place: 'Warehouse tote transfer point', robot: 'Legged humanoid', factory: createMoveTotes, clip: 'clips/move-totes.mp4', still: 1.6, hardware: moveTotesHardware },
  { id: 'pharmacy', title: 'Pick a medicine box for a pickup order', place: 'Pharmacy back room', robot: 'Wheeled humanoid with two arms and a lift', factory: createPharmacy, clip: 'clips/pharmacy.mp4', still: 3.8, hardware: pharmacyHardware },
  { id: 'grocery-restock', title: 'Restock the dairy shelves overnight', place: 'Grocery store at night', robot: 'Wheeled humanoid with two hands', factory: async (o) => (await import('./grocery-restock.js')).createGroceryRestock(o), clip: 'clips/grocery-restock.mp4', still: 7.9, hardware: 'Robot shown: a generic wheeled humanoid modelled in code, not a real product. Environment light and floor texture from Poly Haven (CC0). The store, dairy case, freezers, crates, dolly and products are modelled in code. Full list: LICENSES.md.' },
  { id: 'hospital-carts', title: 'Move a supply cart into its bay', place: 'Hospital service corridor', robot: 'Wheeled humanoid', factory: createHospitalCarts, clip: 'clips/hospital-carts.mp4', still: 0.6, hardware: hospitalCartsHardware },
  { id: 'fold-towels', title: 'Fold towels and linens', place: 'Hotel laundry room', robot: 'Two fixed arms with parallel grippers on floor pedestals', factory: createFoldTowels, clip: 'clips/fold-towels.mp4', still: 1.3, hardware: foldHardware },
  { id: 'portion-food', title: 'Portion food into meal trays', place: 'Food plant assembly room', robot: 'Fixed arm with a portioning scoop', factory: async (o) => (await import('./portion-food.js')).createPortionFood(o), clip: 'clips/portion-food.mp4', still: 3.3, hardware: 'Real hardware shown: Universal Robots UR5e arms (maker’s public ROS 2 meshes, BSD-3-Clause, simplified, marks removed). Covers, portioning scoop, frames, belt, trays, pans, food and room modelled in code; light from Poly Haven (CC0). Full list: LICENSES.md.' },
  { id: 'sort-parcels', title: 'Feed parcels onto a sorting belt, label up', place: 'Parcel sorter induction', robot: 'Humanoid on two legs', factory: createSortParcels, clip: 'clips/sort-parcels.mp4', still: 1.9, hardware: sortHardware },
  { id: 'cafe-cups', title: 'Fill cups from a tap dispenser', place: 'Café counter', robot: 'Wheeled humanoid with two hands', factory: createCafeCups, clip: 'clips/cafe-cups.mp4', still: 6.2, hardware: cafeCupsHardware },
  {
    id: 'datacentre-cables', title: 'Move a fibre patch cord to another port', place: 'Data hall cold aisle',
    robot: 'Wheeled humanoid', factory: createDatacentreCables, clip: 'clips/datacentre-cables.mp4', still: 2.7, hardware: dcHardware, hdri: 'unfinished_office_1k.hdr',
  },
  { id: 'greenhouse-tomatoes', title: 'Pick ripe tomato trusses', place: 'Tomato glasshouse', robot: 'Arm on a pipe-rail trolley', factory: createGreenhouseTomatoes, clip: 'clips/greenhouse-tomatoes.mp4', still: 3.0, hardware: greenhouseHardware },
  { id: 'rigs-demo', hidden: true, title: 'Rig check', place: 'Studio', robot: 'Arm rigs and tools', factory: createRigsDemo, still: 0 },
];

export const findScene = (id) => SCENES.find((s) => s.id === id || s.aliases?.includes(id));
