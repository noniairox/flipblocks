// The player: a box with a camera on it, and the one rule that makes this island different -- gravity
// is a direction, not a constant. `gravity` is -1 for normal (pulls down) and +1 for flipped (pulls
// up); the body's up is always the opposite, so when you flip you really are walking on the ceiling.
import { PLAYER } from './config.js';

export function createPlayer(spawn) {
  return {
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: Math.PI * 0.15,
    pitch: -0.08,
    gravity: -1,
    grounded: false,
    bob: 0,
  };
}

/** Put the body back on its feet at a spawn point, with normal gravity. */
export function respawn(player, spawn) {
  player.pos.x = spawn.x;
  player.pos.y = spawn.y;
  player.pos.z = spawn.z;
  player.vel.x = 0;
  player.vel.y = 0;
  player.vel.z = 0;
  player.gravity = -1;
  player.grounded = false;
  player.pitch = -0.08;
}

/** The body's up, as a world-y sign (+1 normal, -1 flipped). */
export function playerUp(player) {
  return -player.gravity;
}

/** The point the camera sits at. */
export function eyePosition(player, out) {
  out.x = player.pos.x;
  out.y = player.pos.y + playerUp(player) * PLAYER.eye;
  out.z = player.pos.z;
  return out;
}

/**
 * The direction the player looks, as a unit vector. The camera stays world-upright even when
 * gravity is flipped -- only the body hangs from the ceiling -- so pitch is plain world pitch.
 */
export function lookDirection(player, out) {
  const cp = Math.cos(player.pitch);
  out.x = Math.sin(player.yaw) * cp;
  out.y = Math.sin(player.pitch);
  out.z = Math.cos(player.yaw) * cp;
  const len = Math.hypot(out.x, out.y, out.z) || 1;
  out.x /= len;
  out.y /= len;
  out.z /= len;
  return out;
}

function boundsOf(p) {
  return {
    x0: Math.floor(p.x - PLAYER.halfWidth + 0.0001),
    x1: Math.floor(p.x + PLAYER.halfWidth - 0.0001),
    y0: Math.floor(p.y - PLAYER.halfHeight + 0.0001),
    y1: Math.floor(p.y + PLAYER.halfHeight - 0.0001),
    z0: Math.floor(p.z - PLAYER.halfWidth + 0.0001),
    z1: Math.floor(p.z + PLAYER.halfWidth - 0.0001),
  };
}

/** Move the body along one axis and push it out of every solid block it overlaps. */
function sweep(player, world, axis, amount) {
  if (amount === 0) return false;
  const half = axis === 'y' ? PLAYER.halfHeight : PLAYER.halfWidth;
  const p = player.pos;
  p[axis] += amount;
  let touched = false;
  for (let pass = 0; pass < 3; pass += 1) {
    const b = boundsOf(p);
    let adjusted = false;
    for (let y = b.y0; y <= b.y1; y += 1) {
      for (let z = b.z0; z <= b.z1; z += 1) {
        for (let x = b.x0; x <= b.x1; x += 1) {
          if (world.get(x, y, z) === 0) continue;
          const lo = axis === 'x' ? x : axis === 'y' ? y : z;
          const hi = lo + 1;
          if (p[axis] + half <= lo || p[axis] - half >= hi) continue;
          if (amount > 0) p[axis] = Math.min(p[axis], lo - half - 0.0003);
          else p[axis] = Math.max(p[axis], hi + half + 0.0003);
          adjusted = true;
          touched = true;
        }
      }
    }
    if (!adjusted) break;
  }
  return touched;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Advance the body one step. `controls` has forward (-1..1), strafe (-1..1), jump and sprint.
 * Returns 'void' when the body has left the world's vertical bounds.
 */
export function updatePlayer(player, world, dt, controls) {
  const up = playerUp(player);
  const forward = { x: Math.sin(player.yaw), z: Math.cos(player.yaw) };
  // Strafing follows the camera, which stays world-upright whatever gravity is doing.
  const right = { x: -forward.z, z: forward.x };

  let wishX = forward.x * controls.forward + right.x * controls.strafe;
  let wishZ = forward.z * controls.forward + right.z * controls.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const speed = controls.sprint ? PLAYER.sprint : PLAYER.speed;
  const accel = player.grounded ? PLAYER.accel : PLAYER.airAccel;
  player.vel.x += clamp(wishX * speed - player.vel.x, -accel * dt, accel * dt);
  player.vel.z += clamp(wishZ * speed - player.vel.z, -accel * dt, accel * dt);

  if (controls.jump && player.grounded) {
    player.vel.y = up * PLAYER.jump;
    player.grounded = false;
  }

  player.vel.y += player.gravity * PLAYER.gravity * dt;
  player.vel.y = clamp(player.vel.y, -PLAYER.terminal, PLAYER.terminal);

  // Substeps keep a fast fall from tunnelling through a one-block floor.
  const stepLen = Math.max(Math.abs(player.vel.x), Math.abs(player.vel.y), Math.abs(player.vel.z)) * dt;
  const steps = Math.max(1, Math.ceil(stepLen / 0.22));
  const sub = dt / steps;
  let landed = false;
  for (let i = 0; i < steps; i += 1) {
    sweep(player, world, 'x', player.vel.x * sub);
    sweep(player, world, 'z', player.vel.z * sub);
    const vy = player.vel.y * sub;
    const hitY = sweep(player, world, 'y', vy);
    if (hitY) {
      if (vy * player.gravity > 0) landed = true; // moving with gravity into a floor/ceiling
      player.vel.y = 0;
    }
  }
  player.grounded = landed;

  if (player.grounded) {
    player.bob += Math.hypot(player.vel.x, player.vel.z) * dt * 2.4;
  }

  if (player.pos.y < -14 || player.pos.y > world.bounds.sy + 16) return 'void';
  return null;
}

/** Does the body's box overlap this block cell? Used to refuse placing a block inside yourself. */
export function bodyOverlapsCell(player, x, y, z) {
  const p = player.pos;
  return (
    p.x + PLAYER.halfWidth > x &&
    p.x - PLAYER.halfWidth < x + 1 &&
    p.y + PLAYER.halfHeight > y &&
    p.y - PLAYER.halfHeight < y + 1 &&
    p.z + PLAYER.halfWidth > z &&
    p.z - PLAYER.halfWidth < z + 1
  );
}
