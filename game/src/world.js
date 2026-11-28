// The island: a seeded, floating voxel world. It generates the main island (moss, dirt, stone, an
// anchor-stone floor, ores and pines), a smaller upside-down sky island above it, and the six flip
// crystals that win a run. It also answers the questions the rest of the game asks it -- solid at a
// cell, the first block a pick ray hits, and the triangle data for one mesh chunk.
import { BLOCK, BLOCKS, CHUNK, CRYSTAL_COUNT, WORLD } from './config.js';
import { ATLAS, TILE_INDEX } from './textures.js';

const SX = WORLD.sx;
const SY = WORLD.sy;
const SZ = WORLD.sz;
const AIR = BLOCK.AIR;

/** A fast deterministic PRNG (mulberry32): the same seed grows the same island. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise on a hashed lattice, sampled with bilinear interpolation. */
function createNoise(rand) {
  const N = 64;
  const lattice = new Float32Array(N * N);
  for (let i = 0; i < N * N; i += 1) lattice[i] = rand();
  const at = (i, j) => lattice[(j & (N - 1)) * N + (i & (N - 1))];
  return (x, z) => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const fx = x - xi;
    const fz = z - zi;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = at(xi, zi);
    const b = at(xi + 1, zi);
    const c = at(xi, zi + 1);
    const d = at(xi + 1, zi + 1);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sz;
  };
}

/** A few octaves of value noise, normalised to 0..1. */
function fbm(noise, x, z, octaves = 3) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o += 1) {
    sum += noise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.17;
  }
  return sum / norm;
}

const indexOf = (x, y, z) => (y * SZ + z) * SX + x;

/**
 * Grow the world for `seed`. Returned object:
 *   data      Uint8Array of block ids, indexed (y, z, x)
 *   spawn     where a fresh player is placed
 *   crystals  [{x,y,z}] every flip crystal, with its own halo anchor
 *   sky       {cx, cz, radius, bottom} the sky island's footprint and average underside
 *   set/get/solidAt, topAt, raycast
 */
export function createWorld(seed) {
  const rand = mulberry32(seed);
  const data = new Uint8Array(SX * SY * SZ);
  const crystals = [];
  const orbs = [];
  const noiseA = createNoise(rand);
  const noiseB = createNoise(rand);
  const noiseC = createNoise(rand);

  const get = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return AIR;
    return data[indexOf(x, y, z)];
  };
  const set = (x, y, z, id) => {
    if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return;
    data[indexOf(x, y, z)] = id;
  };
  const solidAt = (x, y, z) => {
    const b = get(Math.floor(x), Math.floor(y), Math.floor(z));
    return b !== AIR && BLOCKS[b] !== undefined;
  };
  const topAt = (x, z) => {
    for (let y = SY - 1; y >= 0; y -= 1) if (get(x, y, z) !== AIR) return y;
    return -1;
  };

  const cx = SX / 2 - 0.5;
  const cz = SZ / 2 - 0.5;

  // ---------------------------------------------------------------- the main island
  for (let z = 0; z < SZ; z += 1) {
    for (let x = 0; x < SX; x += 1) {
      const dx = (x + 0.5 - cx) / 27;
      const dz = (z + 0.5 - cz) / 27;
      const dist = Math.hypot(dx, dz);
      const wobble = (fbm(noiseA, x * 0.13, z * 0.13) - 0.5) * 0.34;
      const edge = dist + wobble;
      if (edge > 1) continue;
      const dome = Math.max(0, 1 - edge * edge);
      const hills = (fbm(noiseB, x * 0.085, z * 0.085) - 0.5) * 8;
      const surfaceY = Math.round(20 + dome * 4.5 + hills * Math.min(1, dome + 0.4));
      const thickness = 6 + Math.round(fbm(noiseC, x * 0.18, z * 0.18) * 5) + Math.round(dome * 3);
      const bottomY = Math.max(2, surfaceY - thickness);
      for (let y = bottomY; y <= surfaceY; y += 1) {
        let id = BLOCK.STONE;
        if (y === bottomY) id = BLOCK.BEDROCK;
        else if (y >= surfaceY - 3) id = BLOCK.DIRT;
        set(x, y, z, id);
      }
      set(x, surfaceY, z, BLOCK.MOSS);
    }
  }

  // ---------------------------------------------------------------- ore pockets in the stone
  for (let i = 0; i < 54; i += 1) {
    const x = Math.floor(rand() * SX);
    const z = Math.floor(rand() * SZ);
    const top = topAt(x, z);
    if (top < 8) continue;
    const y = Math.max(3, top - 2 - Math.floor(rand() * 6));
    if (get(x, y, z) === BLOCK.STONE) {
      set(x, y, z, BLOCK.ORE);
      if (rand() < 0.5 && get(x + 1, y, z) === BLOCK.STONE) set(x + 1, y, z, BLOCK.ORE);
      if (rand() < 0.4 && get(x, y + 1, z) === BLOCK.STONE) set(x, y + 1, z, BLOCK.ORE);
    }
  }

  // ---------------------------------------------------------------- pines
  const spawnX = Math.floor(cx);
  const spawnZ = Math.floor(cz);
  const treeSpots = [];
  for (let tries = 0; tries < 400 && treeSpots.length < 7; tries += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 6 + rand() * 15;
    const x = Math.round(cx + Math.cos(angle) * radius);
    const z = Math.round(cz + Math.sin(angle) * radius);
    const top = topAt(x, z);
    if (top < 10 || get(x, top, z) !== BLOCK.MOSS) continue;
    if (Math.hypot(x + 0.5 - (spawnX + 0.5), z + 0.5 - (spawnZ + 0.5)) < 8) continue;
    if (treeSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue;
    if (Math.abs(topAt(x + 1, z) - top) > 2 || Math.abs(topAt(x - 1, z) - top) > 2) continue;
    treeSpots.push({ x, z, top });
  }
  for (const spot of treeSpots) {
    const height = 4 + Math.floor(rand() * 3);
    for (let i = 1; i <= height; i += 1) set(spot.x, spot.top + i, spot.z, BLOCK.WOOD);
    const crown = spot.top + height;
    for (let dy = -2; dy <= 1; dy += 1) {
      const r = dy >= 0 ? 1 : 2;
      for (let dz = -r; dz <= r; dz += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.abs(dx) + Math.abs(dz) > r + 1) continue;
          if (dx === 0 && dz === 0 && dy < 1) continue;
          if (dy === 1 && Math.abs(dx) + Math.abs(dz) > 0) continue;
          if (get(spot.x + dx, crown + dy, spot.z + dz) === AIR) set(spot.x + dx, crown + dy, spot.z + dz, BLOCK.LEAF);
        }
      }
    }
    set(spot.x, crown + 1, spot.z, BLOCK.LEAF);
  }

  // ---------------------------------------------------------------- crystal pedestals on the main island
  const mainSpots = [
    { angle: 0.5, radius: 12 },
    { angle: 2.5, radius: 14 },
    { angle: 4.3, radius: 11 },
  ];
  for (const spot of mainSpots) {
    let x = Math.round(cx + Math.cos(spot.angle) * spot.radius);
    let z = Math.round(cz + Math.sin(spot.angle) * spot.radius);
    let top = topAt(x, z);
    if (top < 8) {
      // The noise moved the coast: step inward until there is ground.
      for (let r = 9; r > 2 && top < 8; r -= 1) {
        x = Math.round(cx + Math.cos(spot.angle) * r);
        z = Math.round(cz + Math.sin(spot.angle) * r);
        top = topAt(x, z);
      }
    }
    if (top < 8) continue;
    set(x, top + 1, z, BLOCK.CRYSTAL);
    crystals.push({ x, y: top + 1, z });
  }

  // One crystal set into a stone cairn: dig the cairn apart to reach the light inside.
  {
    const x = Math.round(cx + 9);
    const z = Math.round(cz - 5);
    const top = topAt(x, z);
    if (top > 8) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          set(x + dx, top + 1, z + dz, BLOCK.STONE);
          if (Math.abs(dx) + Math.abs(dz) < 2) set(x + dx, top + 2, z + dz, BLOCK.STONE);
        }
      }
      set(x, top + 2, z, BLOCK.AIR);
      set(x, top + 1, z, BLOCK.CRYSTAL);
      crystals.push({ x, y: top + 1, z });
      set(x, top + 3, z, BLOCK.GLOW);
    }
  }

  // ---------------------------------------------------------------- the sky island, upside down
  const sky = { cx: cx + 2.5, cz: cz - 1.5, radius: 10.5, bottom: 40 };
  let bottomSum = 0;
  let bottomCount = 0;
  for (let z = 0; z < SZ; z += 1) {
    for (let x = 0; x < SX; x += 1) {
      const dx = (x + 0.5 - sky.cx) / 11;
      const dz = (z + 0.5 - sky.cz) / 11;
      const dist = Math.hypot(dx, dz);
      const wobble = (fbm(noiseB, x * 0.28 + 31, z * 0.28 + 17) - 0.5) * 0.36;
      const edge = dist + wobble;
      if (edge > 1) continue;
      const dome = Math.max(0, 1 - edge * edge);
      const bottom = Math.round(40 - dome * 2 + (fbm(noiseC, x * 0.22 + 5, z * 0.22 + 13) - 0.5) * 2);
      const growth = 2 + Math.round(dome * 4 + (fbm(noiseA, x * 0.2 + 41, z * 0.2 + 3) - 0.5) * 2);
      const top = bottom + growth;
      for (let y = bottom; y <= top; y += 1) set(x, y, z, BLOCK.STONE);
      set(x, bottom, z, BLOCK.MOSS);
      set(x, top, z, BLOCK.MOSS);
      bottomSum += bottom;
      bottomCount += 1;
    }
  }
  if (bottomCount > 0) sky.bottom = Math.round(bottomSum / bottomCount);

  // Two crystals set flush into the sky island's underside: only a flipped walker can reach them.
  {
    const spots = [
      { angle: 1.1, radius: 8.4 },
      { angle: 4.0, radius: 8.0 },
    ];
    for (const spot of spots) {
      let placed = false;
      for (let r = spot.radius; r >= 1 && !placed; r -= 0.5) {
        const x = Math.round(sky.cx + Math.cos(spot.angle) * r);
        const z = Math.round(sky.cz + Math.sin(spot.angle) * r);
        for (let y = 38; y <= 46; y += 1) {
          if (get(x, y, z) === BLOCK.MOSS && get(x, y - 1, z) === AIR) {
            set(x, y, z, BLOCK.CRYSTAL);
            crystals.push({ x, y, z });
            placed = true;
            break;
          }
        }
      }
    }
  }

  // A few lumen lamps set into the sky island's underside, so the flipped ceiling glows.
  {
    const lamps = [
      { angle: 2.1, radius: 7.5 },
      { angle: 5.2, radius: 8.5 },
      { angle: 0.2, radius: 4.5 },
    ];
    for (const lamp of lamps) {
      const x = Math.round(sky.cx + Math.cos(lamp.angle) * lamp.radius);
      const z = Math.round(sky.cz + Math.sin(lamp.angle) * lamp.radius);
      for (let y = 46; y >= 34; y -= 1) {
        if (get(x, y, z) === BLOCK.MOSS && get(x, y - 1, z) === AIR) {
          set(x, y, z, BLOCK.GLOW);
          break;
        }
      }
    }
  }

  // A pine growing from the sky island's top face, for a silhouette from below.
  {
    const x = Math.round(sky.cx + 2);
    const z = Math.round(sky.cz - 2);
    const top = topAt(x, z);
    if (top > 36) {
      for (let i = 1; i <= 4; i += 1) set(x, top + i, z, BLOCK.WOOD);
      for (let dy = 2; dy <= 5; dy += 1) {
        const r = dy >= 4 ? 1 : 2;
        for (let dz = -r; dz <= r; dz += 1) {
          for (let dx = -r; dx <= r; dx += 1) {
            if (Math.abs(dx) + Math.abs(dz) > r) continue;
            if (get(x + dx, top + dy, z + dz) === AIR) set(x + dx, top + dy, z + dz, BLOCK.LEAF);
          }
        }
      }
      set(x, top + 6, z, BLOCK.LEAF);
    }
  }

  // The halo anchors: one glow sprite per crystal, kept beside the crystal's cell.
  for (const c of crystals) orbs.push({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 });

  // Spawn on the flat-ish middle of the main island, ignoring the sky island overhead.
  let spawnTop = 0;
  for (let y = 34; y >= 0; y -= 1) {
    if (get(spawnX, y, spawnZ) !== AIR) {
      spawnTop = y;
      break;
    }
  }
  const spawn = { x: spawnX + 0.5, y: spawnTop + 1 + 1.9, z: spawnZ + 0.5 };

  const world = {
    data,
    seed,
    spawn,
    crystals,
    orbs,
    sky,
    bounds: { sx: SX, sy: SY, sz: SZ },
    chunksX: Math.ceil(SX / CHUNK),
    chunksZ: Math.ceil(SZ / CHUNK),
    get,
    set,
    solidAt,
    topAt,
    isCrystal(id) {
      return id === BLOCK.CRYSTAL;
    },
  };
  return world;
}

/** The first solid block a ray meets, plus the empty cell just before it (where a block may go). */
export function raycast(world, origin, dir, maxDist) {
  const step = 0.02;
  let last = { x: Math.floor(origin.x), y: Math.floor(origin.y), z: Math.floor(origin.z) };
  for (let t = 0; t <= maxDist; t += step) {
    const x = Math.floor(origin.x + dir.x * t);
    const y = Math.floor(origin.y + dir.y * t);
    const z = Math.floor(origin.z + dir.z * t);
    if (x !== last.x || y !== last.y || z !== last.z) {
      const id = world.get(x, y, z);
      if (id !== AIR) return { x, y, z, id, previous: last };
      last = { x, y, z };
    }
  }
  return null;
}

/** Six faces of a cube: outward normal, four corners (counter-clockwise from outside) and UVs. */
const FACES = [
  { normal: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 1.0, face: 'top' },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.5, face: 'bottom' },
  { normal: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 0.82, face: 'side' },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.72, face: 'side' },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.9, face: 'side' },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.78, face: 'side' },
];

/** Ambient-occlusion brightness for a corner, from the three cells around it. */
function cornerLight(world, x, y, z, normal, axisA, axisB, signA, signB) {
  const nx = x + normal[0];
  const ny = y + normal[1];
  const nz = z + normal[2];
  const s1 = world.get(nx + axisA[0] * signA, ny + axisA[1] * signA, nz + axisA[2] * signA) !== AIR ? 1 : 0;
  const s2 = world.get(nx + axisB[0] * signB, ny + axisB[1] * signB, nz + axisB[2] * signB) !== AIR ? 1 : 0;
  const c = world.get(nx + axisA[0] * signA + axisB[0] * signB, ny + axisA[1] * signA + axisB[1] * signB, nz + axisA[2] * signA + axisB[2] * signB) !== AIR ? 1 : 0;
  const level = s1 && s2 ? 0 : 3 - (s1 + s2 + c);
  return [0.42, 0.6, 0.78, 1][level];
}

const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** The tile's vertical slice of the atlas, in UV space. */
const tileV = (name) => {
  const i = TILE_INDEX[name] ?? 0;
  const n = ATLAS.count;
  return [1 - (i + 1) / n, 1 - i / n];
};

/** Build the triangle arrays for one chunk, split into normal blocks and glowing blocks. */
export function buildChunkMesh(world, chunkX, chunkZ) {
  const solid = { position: [], normal: [], uv: [], color: [], index: [] };
  const glow = { position: [], normal: [], uv: [], color: [], index: [] };
  const x0 = chunkX * CHUNK;
  const z0 = chunkZ * CHUNK;
  const x1 = Math.min(SX, x0 + CHUNK);
  const z1 = Math.min(SZ, z0 + CHUNK);

  for (let y = 0; y < SY; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const info = BLOCKS[id];
        if (!info) continue;
        const target = info.glow ? glow : solid;
        for (const f of FACES) {
          const nb = world.get(x + f.normal[0], y + f.normal[1], z + f.normal[2]);
          if (nb !== AIR) continue;
          const base = target.position.length / 3;
          const tileName = info[f.face];
          const [v0, v1] = tileV(tileName);
          const nAxis = f.normal[0] !== 0 ? 0 : f.normal[1] !== 0 ? 1 : 2;
          const aAxis = (nAxis + 1) % 3;
          const bAxis = (nAxis + 2) % 3;
          for (let k = 0; k < 4; k += 1) {
            const c = f.corners[k];
            target.position.push(x + c[0], y + c[1], z + c[2]);
            target.normal.push(f.normal[0], f.normal[1], f.normal[2]);
            const u = f.uv[k][0];
            const v = f.uv[k][1];
            target.uv.push(u, v0 + (v1 - v0) * v);
            const signA = c[aAxis] === 1 ? 1 : -1;
            const signB = c[bAxis] === 1 ? 1 : -1;
            const ao = cornerLight(world, x, y, z, f.normal, AXES[aAxis], AXES[bAxis], signA, signB);
            const b = f.shade * ao;
            target.color.push(b, b, b);
          }
          target.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }
  return { solid, glow };
}

/** Which chunk columns changed when a block moves at (x, z). */
export function dirtyChunks(x, z) {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  const out = [{ cx, cz }];
  if (x % CHUNK === 0 && cx > 0) out.push({ cx: cx - 1, cz });
  if (x % CHUNK === CHUNK - 1 && cx < Math.ceil(SX / CHUNK) - 1) out.push({ cx: cx + 1, cz });
  if (z % CHUNK === 0 && cz > 0) out.push({ cx, cz: cz - 1 });
  if (z % CHUNK === CHUNK - 1 && cz < Math.ceil(SZ / CHUNK) - 1) out.push({ cx, cz: cz + 1 });
  return out;
}

export { CRYSTAL_COUNT };
