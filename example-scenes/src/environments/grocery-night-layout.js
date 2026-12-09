// Numbers shared by the place 'grocery-night' and the scene 'grocery-restock' (metres, world frame).
// The dairy case runs along x with its front at z = 0; the aisle is +z.
export const CASE = {
  x0: -4.25, modules: 6, width: 1.25, depth: 0.7,
  decks: [{ y: 0.32, depth: 0.62 }, { y: 0.66, depth: 0.58 }, { y: 0.98, depth: 0.54 }, { y: 1.3, depth: 0.5 }, { y: 1.62, depth: 0.46 }],
  blinds: [0], dead: [[2, 2], [4, 3]], dim: [[1, 3]],
};
// The shelf being restocked: module 3, level 1 (deck top 0.66). Six facings of the berry cup.
export const WORK = {
  module: 3, level: 1, deckY: 0.66, variant: 0,
  front: -0.092,                         // usable front edge of the deck (behind the up-stand)
  colX: (i) => 0.001 + 0.078 * i,       // facing centres, i = 0..5
  slotZ: (k) => -0.133 - 0.078 * k,     // cup centres front to back, k = 0..6
  cols: 6, depth: 7,
  // first filled k per column: the robot puts one cup at k = 2 in columns 3 and 4 each loop (behind a
  // two-deep gap that stays visible); column 5 keeps a two-deep gap, column 2 a one-deep one
  firstFilled: [0, 0, 1, 3, 3, 2],
  fillSlot: 2,
};
// Crate dolly at the robot's right: four crates stacked, the top one partly emptied.
export const DOLLY = { x: 0.575, z: 0.37, crates: 3, top: 0.14 };
export const FREEZER = { x: -2.75, z: 1.62, yaw: 0 };
