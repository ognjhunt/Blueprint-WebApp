/**
 * Prop library. Every builder returns a THREE.Object3D (or {group, ...}) with its origin at the floor
 * or base centre, metres, +Y up, front toward +z. Builders take one options object; `seed` makes any
 * variation repeatable and `wear` (0..1) adds scuffs and dust through the roughness map.
 *
 *   containers: tote, stackBin, binContents, plastic, PLASTIC, TOTE_SIZES
 *   cartons:    openCarton, closedCarton, flatPack, cardboardScrap
 *   products:   ITEM, makeItem, itemInstances, fillTote, productBox
 *   shelving:   wireShelf, palletRack, wireFinish
 *   conveyors:  rollerConveyor, beltConveyor           (setTravel(d) is a pure function of d)
 *   equipment:  pallet, palletLoad, wireCart, labelPrinter, tapeRoll, tapeGun
 *   wear:       colorMaterial, worn, wearMap, scatter  (seeded placement)
 */
export * from './containers.js';
export * from './cartons.js';
export * from './products.js';
export * from './shelving.js';
export * from './conveyors.js';
export * from './equipment.js';
export * from './wear.js';
export * from './palletizing.js';
// palletizing.js, transfer.js and food-plant.js each export a photoEye or a clipboard; the index names the
// palletize scene's (the only scene that takes them from the index); move-totes and food-plant import their own.
export { photoEye, clipboard } from './palletizing.js';
export * from './transfer.js';
export * from './pharmacy.js';
export * from './grocery.js';
export * from './hospital.js';
export * from './laundry.js';
export * from './food-plant.js';
export * from './parcels.js'; export * from './induction.js';  // parcel induction (sort-parcels)
export * from './cafe.js';
export * from './datacentre.js';
export * from './greenhouse.js';
