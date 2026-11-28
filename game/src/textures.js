// flipblocks' block art, drawn pixel by pixel into one 16-pixel-wide canvas atlas. Every tile is a
// 16x16 hand-rolled pattern (no image files, no network): moss, dirt, stone, bark and rings, fronds,
// a warm lumen lamp, a violet flip-crystal and dark anchor stone. The atlas is uploaded once and
// sampled with nearest filtering, so blocks keep crisp pixel edges up close.

const TILE = 16;

/** Tile names in atlas order (index 0 is drawn at the top of the canvas). */
export const TILE_NAMES = ['moss_top', 'moss_side', 'dirt', 'stone', 'bark', 'wood_top', 'leaf', 'glow', 'crystal', 'bedrock', 'ore'];

/** A small deterministic generator so the art is identical on every load. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

/** Fill the tile with `base`, scatter `specks` of `speck` and a few lighter grains. */
function grain(ctx, ox, oy, base, speck, light, rand, density = 0.26) {
  ctx.fillStyle = base;
  ctx.fillRect(ox, oy, TILE, TILE);
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const r = rand();
      if (r < density / 2) px(ctx, ox + x, oy + y, speck);
      else if (r < density) px(ctx, ox + x, oy + y, light);
    }
  }
}

function drawMossTop(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#5aa23f', '#3f7f2e', '#78bd55', rand, 0.4);
  for (let i = 0; i < 9; i += 1) px(ctx, ox + Math.floor(rand() * 16), oy + Math.floor(rand() * 16), '#8fd06a');
  for (let i = 0; i < 5; i += 1) px(ctx, ox + Math.floor(rand() * 16), oy + Math.floor(rand() * 16), '#2f6124');
}

function drawMossSide(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#8a5f3c', '#6d4a2e', '#a2744c', rand, 0.3);
  // A ragged moss lip spills over the top two or three rows.
  for (let x = 0; x < TILE; x += 1) {
    const depth = 2 + Math.floor(rand() * 3);
    for (let y = 0; y < depth; y += 1) px(ctx, ox + x, oy + y, y === depth - 1 ? '#4c8c35' : '#5aa23f');
  }
}

function drawStone(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#8b8f98', '#767a83', '#9da1aa', rand, 0.3);
  // Two lazy cracks.
  let cx = 3 + Math.floor(rand() * 4);
  for (let y = 0; y < TILE; y += 1) {
    px(ctx, ox + Math.min(15, Math.max(0, cx + Math.round(Math.sin(y / 5) * 1.6))), oy + y, '#64687a');
  }
}

function drawBark(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#6b4a2f', '#54371f', '#7d5a3a', rand, 0.22);
  for (let x = 1; x < TILE; x += 4) {
    for (let y = 0; y < TILE; y += 1) if (rand() < 0.72) px(ctx, ox + x, oy + y, '#4a301c');
  }
  for (let i = 0; i < 10; i += 1) px(ctx, ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), '#8d6a48');
}

function drawWoodTop(ctx, ox, oy, rand) {
  ctx.fillStyle = '#a97f53';
  ctx.fillRect(ox, oy, TILE, TILE);
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      const ring = Math.floor(d) % 3;
      if (ring === 0) px(ctx, ox + x, oy + y, '#8d6a44');
      else if (ring === 1 && rand() < 0.25) px(ctx, ox + x, oy + y, '#b98e60');
    }
  }
  px(ctx, ox + 7, oy + 7, '#6b4a2f');
  px(ctx, ox + 8, oy + 7, '#6b4a2f');
  px(ctx, ox + 7, oy + 8, '#6b4a2f');
}

function drawLeaf(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#3f8a3a', '#2c6a2c', '#58a94d', rand, 0.55);
  for (let i = 0; i < 14; i += 1) px(ctx, ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), '#1f5224');
  for (let i = 0; i < 8; i += 1) px(ctx, ox + Math.floor(rand() * TILE), oy + Math.floor(rand() * TILE), '#74c166');
}

function drawGlow(ctx, ox, oy) {
  ctx.fillStyle = '#4c3a22';
  ctx.fillRect(ox, oy, TILE, TILE);
  ctx.fillStyle = '#ffd873';
  ctx.fillRect(ox + 2, oy + 2, 12, 12);
  ctx.fillStyle = '#fff3bf';
  ctx.fillRect(ox + 4, oy + 4, 8, 8);
  ctx.fillStyle = '#ffe89a';
  ctx.fillRect(ox + 6, oy + 1, 4, 14);
  ctx.fillRect(ox + 1, oy + 6, 14, 4);
  ctx.fillStyle = '#ffb43f';
  ctx.fillRect(ox + 2, oy + 2, 12, 1);
  ctx.fillRect(ox + 2, oy + 13, 12, 1);
  ctx.fillRect(ox + 2, oy + 2, 1, 12);
  ctx.fillRect(ox + 13, oy + 2, 1, 12);
}

function drawCrystal(ctx, ox, oy) {
  // A dark socket, a bright rim, then a large faceted gem: readable from far away.
  ctx.fillStyle = '#221d45';
  ctx.fillRect(ox, oy, TILE, TILE);
  ctx.fillStyle = '#3b3370';
  ctx.fillRect(ox + 1, oy + 1, 14, 14);
  const rows = [
    '................',
    '..x...........x.',
    '..xx..xx....xxx.',
    '..xxxxXXX..xxx..',
    '...xXXYYYXXXx...',
    '...xXYYYYYYXx...',
    '..xXXYYYYYYXXx..',
    '..xXYYYYYYYXXx..',
    '..xXYYYYYYYXXx..',
    '..xXXYYYYYYXXx..',
    '...xXYYYYYYXx...',
    '...xXXYYYXXXx...',
    '..xxxxXXX..xxx..',
    '..xx..xx....xxx.',
    '..x...........x.',
    '................',
  ];
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const c = rows[y][x];
      if (c === 'x') px(ctx, ox + x, oy + y, '#79d8ff');
      else if (c === 'X') px(ctx, ox + x, oy + y, '#a98cff');
      else if (c === 'Y') px(ctx, ox + x, oy + y, '#eefaff');
    }
  }
  px(ctx, ox + 6, oy + 5, '#ffffff');
  px(ctx, ox + 7, oy + 5, '#ffffff');
  px(ctx, ox + 6, oy + 6, '#ffffff');
  px(ctx, ox + 9, oy + 9, '#ffffff');
}

function drawBedrock(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#43454f', '#33353d', '#54565f', rand, 0.5);
  for (let i = 0; i < 18; i += 1) {
    const x = Math.floor(rand() * 14);
    const y = Math.floor(rand() * 14);
    ctx.fillStyle = rand() < 0.5 ? '#2b2d34' : '#5d6069';
    ctx.fillRect(ox + x, oy + y, 2, 2);
  }
}

function drawOre(ctx, ox, oy, rand) {
  grain(ctx, ox, oy, '#7d818b', '#6b6f78', '#90949d', rand, 0.3);
  for (let i = 0; i < 7; i += 1) {
    const x = 1 + Math.floor(rand() * 12);
    const y = 1 + Math.floor(rand() * 12);
    ctx.fillStyle = '#d99a3c';
    ctx.fillRect(ox + x, oy + y, 2, 2);
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(ox + x, oy + y, 1, 1);
  }
}

const PAINTERS = {
  moss_top: drawMossTop,
  moss_side: drawMossSide,
  dirt: (ctx, x, y, rand) => grain(ctx, x, y, '#8a5f3c', '#6d4a2e', '#a2744c', rand, 0.34),
  stone: drawStone,
  bark: drawBark,
  wood_top: drawWoodTop,
  leaf: drawLeaf,
  glow: drawGlow,
  crystal: drawCrystal,
  bedrock: drawBedrock,
  ore: drawOre,
};

/**
 * Draw the atlas and return a canvas holding every tile stacked vertically (16 x 16 * tiles), in
 * TILE_NAMES order from the top.
 */
export function createAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE * TILE_NAMES.length;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  TILE_NAMES.forEach((name, i) => {
    const rand = rng(0x9e3779b9 ^ (i * 2654435761));
    PAINTERS[name](ctx, 0, i * TILE, rand);
  });
  return canvas;
}

/** The atlas, in tiles, for UV maths. */
export const ATLAS = { tile: TILE, count: TILE_NAMES.length };
export const TILE_INDEX = Object.fromEntries(TILE_NAMES.map((name, i) => [name, i]));
