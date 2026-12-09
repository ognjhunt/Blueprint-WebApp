/**
 * Places. A place is a module exporting `async create(ctx, options)` that returns an Environment:
 *
 *   {
 *     name, group,            // THREE.Group with everything static in the place
 *     lights,                 // array of lights; exactly one may have userData.key = true and
 *                             //   userData.dir (unit Vector3 toward the light): the core makes it cast shadows
 *     envMap, envIntensity, envRotation,   // PMREM texture for image-based light
 *     background, backgroundIntensity, exposure,
 *     floorY,                 // height of the floor (0)
 *     layout,                 // where things can go: { cell:{x:[a,b], z:[a,b]}, ...place-specific }
 *     update?(t),             // optional, pure function of t
 *   }
 *
 * ctx = { renderer, assets, quality, cache } (cache is shared by all places of one stage).
 * To add a place: write src/environments/<name>.js and add one line to PLACES below.
 */
import * as warehouse from './warehouse.js';
import * as studio from './studio.js';
import * as photo from './photo.js';
import * as plantEndOfLine from './plant-end-of-line.js';
import * as warehouseTransfer from './warehouse-transfer.js';
import * as pharmacy from './pharmacy.js';
import * as hospitalCorridor from './hospital-corridor.js';
import * as laundryRoom from './laundry-room.js';
import * as parcelInduction from './parcel-induction.js';
import * as cafeCounter from './cafe-counter.js';
import * as dataHall from './data-hall.js';
import * as glasshouse from './glasshouse.js';

export const PLACES = {
  warehouse: (ctx, o) => warehouse.create(ctx, o),
  studio: (ctx, o) => studio.create(ctx, o),
  'plant-end-of-line': (ctx, o) => plantEndOfLine.create(ctx, o),
  'warehouse-transfer': (ctx, o) => warehouseTransfer.create(ctx, o),
  pharmacy: (ctx, o) => pharmacy.create(ctx, o),
  'grocery-night': async (ctx, o) => (await import('./grocery-night.js')).create(ctx, o),
  'hospital-corridor': (ctx, o) => hospitalCorridor.create(ctx, o),
  'laundry-room': (ctx, o) => laundryRoom.create(ctx, o),
  'food-plant': async (ctx, o) => (await import('./food-plant.js')).create(ctx, o),
  'parcel-induction': (ctx, o) => parcelInduction.create(ctx, o),
  'cafe-counter': (ctx, o) => cafeCounter.create(ctx, o),
  'data-hall': (ctx, o) => dataHall.create(ctx, o),
  glasshouse: (ctx, o) => glasshouse.create(ctx, o),
  'photo-warehouse': (ctx, o) => photo.create(ctx, { hdri: 'empty_warehouse_01_1k.hdr', plate: 'empty_warehouse_01_6k.jpg', height: 1.7, radius: 40, rotation: 1.9, keyDir: [-0.55, 0.75, 0.35], plateGain: 1.45, ...o }),
};

export async function createEnvironment(name, ctx, options = {}) {
  const f = PLACES[name];
  if (!f) throw new Error(`unknown place "${name}" (known: ${Object.keys(PLACES).join(', ')})`);
  const env = await f(ctx, options);
  env.name = name;
  return env;
}
