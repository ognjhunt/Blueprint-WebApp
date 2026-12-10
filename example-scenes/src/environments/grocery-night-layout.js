// Numbers shared by the place 'grocery-night' and the scene 'grocery-restock' (metres, world frame).
// The dairy case runs along x with its front at z = 0; the aisle is +z.
export const CASE = {
  x0: -4.25, modules: 6, width: 1.25, depth: 0.7,
  decks: [{ y: 0.32, depth: 0.62 }, { y: 0.66, depth: 0.58 }, { y: 0.98, depth: 0.54 }, { y: 1.3, depth: 0.5 }, { y: 1.62, depth: 0.46 }],
  blinds: [0], dead: [[2, 2], [4, 3]], dim: [[1, 3]],
};
// The two shelves being restocked, both in module 3: a low block on level 1 (deck top 0.66) and a high
// block on level 3 (deck top 1.30), six facings of the berry cup each. In each block the robot sets one
// cup down at k = 1 in column `spot`, pulls it to the front (k = 0) and lets go; column `spot` starts with
// a two-deep gap, so the front fills and the empty slot behind it stays hidden. Other gaps stay open.
const block = (level, deckY, front, x0, firstFilled, spot, depth) => ({
  module: 3, level, deckY, variant: 0, front,
  colX: (i) => x0 + 0.078 * i,          // facing centres, i = 0..5
  slotZ: (k) => front - 0.041 - 0.078 * k, // cup centres front to back
  cols: 6, depth, firstFilled, spot,
});
export const WORK_LOW = block(1, 0.66, -0.092, -0.28, [0, 0, 2, 1, 0, 0], 2, 7);
export const WORK_HIGH = block(3, 1.3, -0.172, 0.27, [0, 1, 2, 0, 0, 2], 2, 6);
export const WORK_BLOCKS = [WORK_LOW, WORK_HIGH];
export const WORK = WORK_LOW; // variant and the low block (older name)
// Crate dolly at the robot's right: three crates stacked, the top one partly emptied.
export const DOLLY = { x: 0.82, z: 0.4, crates: 3, top: 0.14 };
export const FREEZER = { x: -2.75, z: 1.62, yaw: 0 };
