// The three staged frames behind ?shot=start|play|end. Each one rebuilds the world from the seed and
// then puts the camera and the state exactly where that frame needs them, so the same seed always
// yields the same picture. No input, no clock drift: only real world state.
import { BLOCK } from './config.js';

/** Find the underside of the sky island at a column: the lowest solid block with air beneath it. */
function undersideAt(world, x, z) {
  for (let y = 46; y >= 30; y -= 1) {
    if (world.get(x, y, z) !== BLOCK.AIR && world.get(x, y - 1, z) === BLOCK.AIR) return y;
  }
  return -1;
}

/** Mine the first `count` crystals the player would have reached and keep the counters honest. */
function collect(game, count) {
  for (let i = 0; i < count && i < game.world.crystals.length; i += 1) {
    const c = game.world.crystals[i];
    game.setBlock(c.x, c.y, c.z, BLOCK.AIR);
  }
  game.run.crystals = count;
}

/**
 * Stage a shot by name (start, play or end). Anything else falls back to the title frame.
 */
export function stageShot(name, game) {
  game.resetRun();

  if (name === 'start') {
    game.setMode('title');
    Object.assign(game.cine, { angle: 0.92, radius: 66, height: 30, targetX: 28, targetY: 29, targetZ: 28, lookX: -11, lookZ: 8 });
    return;
  }

  if (name === 'play') {
    const world = game.world;
    const sky = world.sky;
    const player = game.player;

    // The two crystals on the sky island's underside; stand just inside one of them at the rim.
    const skyCrystals = world.crystals.slice(-2);
    const aim = skyCrystals[0];
    const col = undersideAt(world, aim.x, aim.z);
    const bottom = col > 0 ? col : sky.bottom - 1;

    player.gravity = 1;
    player.grounded = true;
    player.pos.x = aim.x + 0.5;
    player.pos.y = bottom - 0.9 - 0.02;
    player.pos.z = aim.z + 0.5 + 5.5;
    player.vel.x = 0;
    player.vel.y = 0;
    player.vel.z = 0;
    player.yaw = Math.atan2(aim.x + 0.5 - player.pos.x, aim.z + 0.5 - player.pos.z);
    player.pitch = -0.02;

    collect(game, 2);
    game.run.placed = 3;
    game.run.score = game.run.crystals + game.run.placed;
    game.setMode('play');
    return;
  }

  // end: the win screen over a sunlit orbit of the island.
  for (const c of game.world.crystals) game.setBlock(c.x, c.y, c.z, BLOCK.AIR);
  game.run.crystals = 6;
  game.run.lives = 2;
  game.run.placed = 17;
  game.run.score = game.run.crystals + game.run.placed;
  Object.assign(game.cine, { angle: 0.86, radius: 58, height: 29, targetX: 28, targetY: 25, targetZ: 28, lookX: 0, lookZ: 0 });
  game.setMode('won');
}
