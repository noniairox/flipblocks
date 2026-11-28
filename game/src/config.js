// Every tuning number of Flipblocks, in one place: the island's size, the block table, the player's
// body, and the rules of the flip. Lengths are in blocks; time is in seconds.

/** The voxel grid, in blocks. The island floats inside it. */
export const WORLD = { sx: 56, sy: 48, sz: 56 };
/** Mesh chunks are this many columns wide and deep, across the whole height. */
export const CHUNK = 16;
/** One simulation step. */
export const STEP = 1 / 60;
/** Default world seed; ?seed=N overrides it. */
export const SEED = 7;

/** Block ids. */
export const BLOCK = {
  AIR: 0,
  MOSS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAF: 5,
  GLOW: 6,
  CRYSTAL: 7,
  BEDROCK: 8,
  ORE: 9,
};

/**
 * Each block kind: its name, the atlas tile on its top, side and bottom faces, whether it is solid,
 * whether it emits light, and whether the player may place it from the hotbar.
 */
export const BLOCKS = [
  { name: 'Air', top: null, side: null, bottom: null, solid: false, glow: false, placeable: false },
  { name: 'Moss', top: 'moss_top', side: 'moss_side', bottom: 'moss_top', solid: true, glow: false, placeable: true },
  { name: 'Dirt', top: 'dirt', side: 'dirt', bottom: 'dirt', solid: true, glow: false, placeable: true },
  { name: 'Stone', top: 'stone', side: 'stone', bottom: 'stone', solid: true, glow: false, placeable: true },
  { name: 'Pine', top: 'wood_top', side: 'bark', bottom: 'wood_top', solid: true, glow: false, placeable: true },
  { name: 'Frond', top: 'leaf', side: 'leaf', bottom: 'leaf', solid: true, glow: false, placeable: true },
  { name: 'Lumen', top: 'glow', side: 'glow', bottom: 'glow', solid: true, glow: true, placeable: true },
  { name: 'Flip Crystal', top: 'crystal', side: 'crystal', bottom: 'crystal', solid: true, glow: true, placeable: false },
  { name: 'Anchor Stone', top: 'bedrock', side: 'bedrock', bottom: 'bedrock', solid: true, glow: false, placeable: false },
  { name: 'Ember Ore', top: 'ore', side: 'ore', bottom: 'ore', solid: true, glow: false, placeable: false },
];

/** The six blocks the hotbar offers, keys 1 to 6. */
export const HOTBAR = [BLOCK.MOSS, BLOCK.DIRT, BLOCK.STONE, BLOCK.WOOD, BLOCK.LEAF, BLOCK.GLOW];

/** How many flip-crystals the island hides, and how many lives a run starts with. */
export const CRYSTAL_COUNT = 6;
export const LIVES = 3;

/** The player's body (a box), its speeds, and how far it can reach with a pick. */
export const PLAYER = {
  halfWidth: 0.3,
  halfHeight: 0.9,
  eye: 0.62,
  speed: 5.6,
  sprint: 8.2,
  accel: 46,
  airAccel: 14,
  jump: 9.6,
  gravity: 26,
  reach: 6,
  terminal: 42,
  mouseSensitivity: 0.0022,
};

/** The void: falling past either edge of the grid costs a life. */
export const VOID = { low: -14, high: WORLD.sy + 16 };
