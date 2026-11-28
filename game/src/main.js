// Flipblocks: the boot, the scene and the one loop. It owns the renderer, the lights and sky, the
// chunk meshes, the HUD and the screens, and it wires the player's pick and the gravity flip to the
// world. Everything simulation-shaped lives in world.js, player.js, input.js and audio.js.
import * as THREE from 'three';
import { BLOCK, BLOCKS, CRYSTAL_COUNT, HOTBAR, LIVES, PLAYER, SEED, STEP } from './config.js';
import { createAtlasCanvas, TILE_INDEX } from './textures.js';
import { buildChunkMesh, createWorld, dirtyChunks, raycast } from './world.js';
import { bodyOverlapsCell, createPlayer, eyePosition, lookDirection, respawn, updatePlayer } from './player.js';
import { createInput } from './input.js';
import { initAudio, sfx } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : SEED;

const canvas = document.getElementById('game');
const hudEl = document.getElementById('hud');
const screenEl = document.getElementById('screen');
const cardEl = document.getElementById('screen-card');
const pipsEl = document.getElementById('crystal-pips');
const crystalCountEl = document.getElementById('crystal-count');
const livesEl = document.getElementById('lives');
const scoreEl = document.getElementById('score');
const hotbarEl = document.getElementById('hotbar');
const badgeEl = document.getElementById('flip-badge');
const toastEl = document.getElementById('toast');

// ---------------------------------------------------------------- renderer, scene, sky
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = !params.has('noshadow');
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x9db4cf, 95, 260);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 500);
camera.up.set(0, 1, 0);

const skyGeo = new THREE.SphereGeometry(320, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    top: { value: new THREE.Color('#0d1a3e') },
    mid: { value: new THREE.Color('#4a6da6') },
    bottom: { value: new THREE.Color('#f3b28e') },
  },
  vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
  fragmentShader:
    'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vWorld;' +
    'void main(){ float h = normalize(vWorld).y; vec3 c = mix(bottom, mid, smoothstep(-0.28, 0.16, h)); c = mix(c, top, smoothstep(0.08, 0.7, h)); gl_FragColor = vec4(c, 1.0); }',
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
const sky = new THREE.Mesh(skyGeo, skyMat);
sky.frustumCulled = false;
scene.add(sky);

// A low sun and its haze, both far outside the island.
const sunDir = new THREE.Vector3(0.62, 0.36, 0.7).normalize();
const sun = new THREE.Mesh(new THREE.SphereGeometry(11, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d2, fog: false }));
sun.position.copy(sunDir).multiplyScalar(250);
scene.add(sun);

function discTexture(stops) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
  map: discTexture([[0, 'rgba(255,238,190,0.85)'], [0.25, 'rgba(255,206,150,0.28)'], [1, 'rgba(255,190,140,0)']]),
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  fog: false,
}));
sunHalo.scale.setScalar(120);
sunHalo.position.copy(sun.position);
scene.add(sunHalo);

scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x6b5b46, 1.2));
const sunLight = new THREE.DirectionalLight(0xffe3ba, 2.3);
sunLight.position.set(28 + 34, 72, 28 + 24);
sunLight.target.position.set(28, 22, 28);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -42;
sunLight.shadow.camera.right = 42;
sunLight.shadow.camera.top = 42;
sunLight.shadow.camera.bottom = -42;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 180;
sunLight.shadow.bias = -0.0009;
sunLight.shadow.normalBias = 0.06;
scene.add(sunLight, sunLight.target);
const rimLight = new THREE.DirectionalLight(0x9fc4ff, 0.5);
rimLight.position.set(-40, 20, -30);
scene.add(rimLight);
// A cool bounce aimed up from the void, so the sky island's underside (the flipped ceiling) reads.
const bounceLight = new THREE.DirectionalLight(0xa9c4f0, 1.9);
bounceLight.position.set(18, -30, 64);
bounceLight.target.position.set(28, 30, 28);
scene.add(bounceLight, bounceLight.target);

// ---------------------------------------------------------------- block materials
const atlasCanvas = createAtlasCanvas();
const atlas = new THREE.CanvasTexture(atlasCanvas);
atlas.magFilter = THREE.NearestFilter;
atlas.minFilter = THREE.NearestFilter;
atlas.generateMipmaps = false;
atlas.colorSpace = THREE.SRGBColorSpace;
atlas.needsUpdate = true;

const solidMaterial = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
const glowMaterial = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });

const haloTexture = discTexture([[0, 'rgba(220,250,255,0.95)'], [0.22, 'rgba(150,220,255,0.55)'], [0.55, 'rgba(150,150,255,0.14)'], [1, 'rgba(120,120,255,0)']]);

// ---------------------------------------------------------------- the game state
const game = {
  seed,
  run: { mode: 'title', crystals: 0, lives: LIVES, placed: 0, score: 0 },
  slot: 0,
  world: null,
  player: null,
  cine: { angle: 0.92, radius: 64, height: 30, targetX: 28, targetY: 28, targetZ: 28, lookX: -9, lookZ: 7, speed: 0.03 },
  haloGroup: new THREE.Group(),
  chunkGroup: new THREE.Group(),
};
scene.add(game.chunkGroup, game.haloGroup);

const chunkMeshes = new Map();
const halos = new Map();
const eyeTmp = { x: 0, y: 0, z: 0 };
const dirTmp = { x: 0, y: 0, z: 0 };

const chunkKey = (cx, cz) => `${cx},${cz}`;

function geometryFrom(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
  geometry.setIndex(data.index);
  geometry.computeBoundingSphere();
  return geometry;
}

function rebuildChunk(cx, cz) {
  const key = chunkKey(cx, cz);
  const existing = chunkMeshes.get(key) ?? null;
  const meshes = existing ?? {
    solid: new THREE.Mesh(new THREE.BufferGeometry(), solidMaterial),
    glow: new THREE.Mesh(new THREE.BufferGeometry(), glowMaterial),
  };
  const { solid, glow } = buildChunkMesh(game.world, cx, cz);
  if (existing) {
    existing.solid.geometry.dispose();
    existing.glow.geometry.dispose();
  }
  meshes.solid.geometry = geometryFrom(solid);
  meshes.glow.geometry = geometryFrom(glow);
  if (!existing) {
    for (const mesh of [meshes.solid, meshes.glow]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      game.chunkGroup.add(mesh);
    }
    chunkMeshes.set(key, meshes);
  }
  meshes.solid.visible = solid.index.length > 0;
  meshes.glow.visible = glow.index.length > 0;
  meshes.solid.updateMatrix();
  meshes.glow.updateMatrix();
}

function rebuildAround(x, z) {
  for (const c of dirtyChunks(x, z)) rebuildChunk(c.cx, c.cz);
}

function clearHalo(key) {
  const sprite = halos.get(key);
  if (!sprite) return;
  game.haloGroup.remove(sprite);
  sprite.material.dispose();
  halos.delete(key);
}

function buildHalos() {
  for (const key of [...halos.keys()]) clearHalo(key);
  for (const orb of game.world.orbs) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTexture,
      color: 0x9fe8ff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.8,
    }));
    sprite.position.set(orb.x, orb.y, orb.z);
    sprite.scale.setScalar(1.9);
    game.haloGroup.add(sprite);
    halos.set(`${Math.floor(orb.x)},${Math.floor(orb.y)},${Math.floor(orb.z)}`, sprite);
  }
}

function disposeWorldMeshes() {
  for (const [key, meshes] of chunkMeshes) {
    game.chunkGroup.remove(meshes.solid, meshes.glow);
    meshes.solid.geometry.dispose();
    meshes.glow.geometry.dispose();
    chunkMeshes.delete(key);
  }
  for (const key of [...halos.keys()]) clearHalo(key);
}

/** Rebuild the world from the seed and drop the player on its spawn point. */
game.resetRun = function resetRun() {
  disposeWorldMeshes();
  game.world = createWorld(game.seed);
  game.player = createPlayer(game.world.spawn);
  game.run.crystals = 0;
  game.run.lives = LIVES;
  game.run.placed = 0;
  game.run.score = 0;
  game.slot = 0;
  for (let cz = 0; cz < game.world.chunksZ; cz += 1) {
    for (let cx = 0; cx < game.world.chunksX; cx += 1) rebuildChunk(cx, cz);
  }
  buildHalos();
  game.syncHud();
};

/** Place or remove a block and refresh the chunk meshes it touches. */
game.setBlock = function setBlock(x, y, z, id) {
  game.world.set(x, y, z, id);
  rebuildAround(x, z);
  if (id !== BLOCK.CRYSTAL) {
    clearHalo(`${x},${y},${z}`);
  }
};

// ---------------------------------------------------------------- HUD
function buildHotbar() {
  hotbarEl.innerHTML = '';
  for (let i = 0; i < HOTBAR.length; i += 1) {
    const id = HOTBAR[i];
    const info = BLOCKS[id];
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.dataset.index = String(i);
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(i + 1);
    const swatch = document.createElement('canvas');
    swatch.width = 16;
    swatch.height = 16;
    swatch.className = 'swatch';
    const ctx = swatch.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(atlasCanvas, 0, TILE_INDEX[info.top] * 16, 16, 16, 0, 0, 16, 16);
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = info.name;
    slot.append(key, swatch, name);
    hotbarEl.append(slot);
  }
}

game.syncHud = function syncHud() {
  const { run } = game;
  if (pipsEl.children.length !== CRYSTAL_COUNT) {
    pipsEl.innerHTML = '';
    for (let i = 0; i < CRYSTAL_COUNT; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      pipsEl.append(pip);
    }
  }
  [...pipsEl.children].forEach((pip, i) => pip.classList.toggle('full', i < run.crystals));
  crystalCountEl.textContent = `${run.crystals}/${CRYSTAL_COUNT}`;
  scoreEl.textContent = String(run.score);
  livesEl.innerHTML = '';
  for (let i = 0; i < LIVES; i += 1) {
    const life = document.createElement('span');
    life.className = i < run.lives ? 'life' : 'life gone';
    livesEl.append(life);
  }
  [...hotbarEl.children].forEach((slot, i) => slot.classList.toggle('sel', i === game.slot));
  const flipped = game.player && game.player.gravity > 0;
  badgeEl.textContent = flipped ? 'GRAVITY · UP' : 'GRAVITY · DOWN';
  badgeEl.classList.toggle('up', Boolean(flipped));
};

let toastTimer = 0;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
}

function statBlock(items) {
  return `<div class="stats">${items
    .map(([n, t]) => `<div class="stat"><div class="n">${n}</div><div class="t">${t}</div></div>`)
    .join('')}</div>`;
}

function screenTitle() {
  return `
    <div class="card">
      <div class="eyebrow">A FLOATING VOXEL SANDBOX</div>
      <h1 class="title">FLIPBLOCKS</h1>
      <p class="tagline">Build up. <b>Fall up.</b> Flip the island.</p>
      <p class="goal">Six <b>flip crystals</b> are hidden across a floating island and its upside-down twin overhead. Mine, build and plant your own blocks — then press <b>G</b> to reverse gravity, because some crystals can only be reached walking on the ceiling.</p>
      <div class="controls">
        <div class="ctrl"><div class="k">W A S D</div><div class="v">MOVE</div></div>
        <div class="ctrl"><div class="k">MOUSE</div><div class="v">LOOK</div></div>
        <div class="ctrl"><div class="k">LMB / RMB</div><div class="v">MINE / PLACE</div></div>
        <div class="ctrl"><div class="k">G</div><div class="v">FLIP GRAVITY</div></div>
      </div>
      <div class="cta" data-action="start">CLICK TO PLAY</div>
      <div class="foot">3 LIVES · 6 CRYSTALS · SEED ${game.seed}</div>
    </div>`;
}

function screenPaused() {
  return `
    <div class="card paused">
      <div class="eyebrow">CATCH YOUR BREATH</div>
      <h1 class="title" style="font-size:clamp(44px,7vw,84px);">PAUSED</h1>
      <p class="tagline">The island will wait.</p>
      ${statBlock([[`${game.run.crystals}/${CRYSTAL_COUNT}`, 'Crystals'], [game.run.score, 'Score'], [game.run.lives, 'Lives']])}
      <div class="cta" data-action="resume">CLICK TO RESUME</div>
      <div class="foot">R RESTARTS THE RUN</div>
    </div>`;
}

function screenWon() {
  return `
    <div class="card win">
      <div class="eyebrow">ALL SIX CRYSTALS RECOVERED</div>
      <h1 class="title">ISLAND<br>CLEARED</h1>
      <p class="tagline">You walked the ceiling and the sky.</p>
      ${statBlock([
        [`${game.run.crystals}/${CRYSTAL_COUNT}`, 'Crystals'],
        [game.run.placed, 'Blocks placed'],
        [game.run.score, 'Score'],
        [game.run.lives, 'Lives left'],
      ])}
      <div class="cta" data-action="restart">PLAY AGAIN · R</div>
      <div class="foot">SEED ${game.seed} · A NEW ISLAND IS ONE PRESS AWAY</div>
    </div>`;
}

function screenOver() {
  return `
    <div class="card lose">
      <div class="eyebrow">THE VOID KEEPS WHAT IT TAKES</div>
      <h1 class="title">LOST TO<br>THE VOID</h1>
      <p class="tagline">Three falls. No more footing.</p>
      ${statBlock([
        [`${game.run.crystals}/${CRYSTAL_COUNT}`, 'Crystals'],
        [game.run.placed, 'Blocks placed'],
        [game.run.score, 'Score'],
      ])}
      <div class="cta" data-action="restart">TRY AGAIN · R</div>
      <div class="foot">THE FLIP IS PATIENT · SEED ${game.seed}</div>
    </div>`;
}

const SCREENS = { title: screenTitle, paused: screenPaused, won: screenWon, over: screenOver };

function showScreen(kind) {
  cardEl.innerHTML = SCREENS[kind]();
  cardEl.className = `card ${kind}`;
  screenEl.className = `on ${kind}`;
  hudEl.classList.toggle('on', kind === 'paused');
  document.body.dataset.mode = kind;
}

function hideScreen() {
  screenEl.classList.remove('on');
  hudEl.classList.add('on');
}

function setMode(kind) {
  game.run.mode = kind;
  if (kind === 'play') hideScreen();
  else showScreen(kind);
}

// ---------------------------------------------------------------- interactions
function targetBlock() {
  const eye = eyePosition(game.player, eyeTmp);
  const dir = lookDirection(game.player, dirTmp);
  return raycast(game.world, eye, dir, PLAYER.reach);
}

function mine() {
  const hit = targetBlock();
  if (!hit) return;
  if (hit.id === BLOCK.BEDROCK) {
    sfx.dig();
    toast('ANCHOR STONE HOLDS THE ISLAND');
    return;
  }
  const wasCrystal = hit.id === BLOCK.CRYSTAL;
  game.world.set(hit.x, hit.y, hit.z, BLOCK.AIR);
  rebuildAround(hit.x, hit.z);
  if (wasCrystal) {
    clearHalo(`${hit.x},${hit.y},${hit.z}`);
    game.run.crystals += 1;
    sfx.pickup();
    if (game.run.crystals >= CRYSTAL_COUNT) {
      winRun();
      return;
    }
    toast(`FLIP CRYSTAL ${game.run.crystals} / ${CRYSTAL_COUNT}`);
  } else {
    sfx.dig();
  }
  game.run.score = game.run.crystals + game.run.placed;
  game.syncHud();
}

function place() {
  const id = HOTBAR[game.slot];
  const hit = targetBlock();
  if (!hit) return;
  const { x, y, z } = hit.previous;
  if (x < 0 || y < 0 || z < 0 || x >= game.world.bounds.sx || y >= game.world.bounds.sy || z >= game.world.bounds.sz) return;
  if (game.world.get(x, y, z) !== BLOCK.AIR) return;
  if (bodyOverlapsCell(game.player, x, y, z)) return;
  game.world.set(x, y, z, id);
  rebuildAround(x, z);
  game.run.placed += 1;
  game.run.score = game.run.crystals + game.run.placed;
  sfx.place();
  game.syncHud();
}

function flipGravity() {
  if (game.run.mode !== 'play') return;
  const player = game.player;
  player.gravity *= -1;
  player.grounded = false;
  player.vel.y = player.gravity * 3.4;
  sfx.flip();
  toast(player.gravity > 0 ? 'GRAVITY FLIPPED · WALK THE CEILING' : 'GRAVITY RESTORED');
  game.syncHud();
}

function winRun() {
  game.run.score = game.run.crystals + game.run.placed;
  game.syncHud();
  setMode('won');
  sfx.win();
  if (input && input.isLocked()) document.exitPointerLock();
}

function loseLife() {
  game.run.lives -= 1;
  sfx.hurt();
  if (game.run.lives <= 0) {
    game.run.lives = 0;
    game.syncHud();
    setMode('over');
    if (input && input.isLocked()) document.exitPointerLock();
    return;
  }
  respawn(game.player, game.world.spawn);
  game.syncHud();
  toast(`THE VOID TOOK YOU · ${game.run.lives} ${game.run.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`);
}

function startRun() {
  initAudio();
  game.resetRun();
  game.player.gravity = -1;
  setMode('play');
  if (input) input.lock();
  toast('SIX CRYSTALS · PRESS G TO FLIP');
}

function resumeRun() {
  initAudio();
  setMode('play');
  if (input) input.lock();
}

game.startRun = startRun;
game.setMode = setMode;
// The same verbs the mouse and G key call, exposed so the game's own checks can drive them.
game.mine = mine;
game.place = place;
game.flip = flipGravity;
game.aim = targetBlock;

screenEl.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]');
  if (!action) return;
  const verb = action.dataset.action;
  if (verb === 'start' || verb === 'restart') startRun();
  else if (verb === 'resume') resumeRun();
});

canvas.addEventListener('click', () => {
  initAudio();
  if (game.run.mode === 'play' && input && !input.isLocked()) input.lock();
});

// ---------------------------------------------------------------- aim highlight
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0xdffbff, transparent: true, opacity: 0.8, depthTest: true }),
);
highlight.visible = false;
scene.add(highlight);

// ---------------------------------------------------------------- input and loop
let input = null;
if (!shotName) {
  input = createInput(canvas, (locked) => {
    canvas.classList.toggle('unlocked', !locked);
    if (!locked && game.run.mode === 'play') setMode('paused');
  });
  document.getElementById('hint').classList.remove('hidden');
}

const clock = new THREE.Clock();
let accumulator = 0;

function applyLook(dx, dy) {
  if (!game.player) return;
  game.player.yaw -= dx * PLAYER.mouseSensitivity;
  game.player.pitch -= dy * PLAYER.mouseSensitivity;
  game.player.pitch = Math.max(-1.45, Math.min(1.45, game.player.pitch));
}

function stepSim(dt) {
  const { run } = game;
  const look = input.takeLook();
  if (run.mode === 'play') applyLook(look.dx, look.dy);

  const actions = input.takeActions();
  if (actions.restart) {
    startRun();
    input.clear();
    return;
  }
  if (run.mode !== 'play') return;

  if (actions.slot >= 0) game.slot = actions.slot;
  if (actions.wheel) game.slot = (game.slot + actions.wheel + HOTBAR.length) % HOTBAR.length;
  if (actions.flip) flipGravity();

  const clicks = input.takeClicks();
  if (clicks.dig) mine();
  if (clicks.place) place();

  const result = updatePlayer(game.player, game.world, dt, input.move());
  if (result === 'void') loseLife();
}

function updateCamera(dt, cinematic) {
  const targetFov = cinematic ? 56 : 74;
  if (camera.fov !== targetFov) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }
  if (cinematic) {
    if (!shotName) game.cine.angle += dt * game.cine.speed;
    const c = game.cine;
    camera.up.set(0, 1, 0);
    camera.position.set(
      c.targetX + Math.cos(c.angle) * c.radius,
      c.height,
      c.targetZ + Math.sin(c.angle) * c.radius,
    );
    camera.lookAt(c.targetX + (c.lookX ?? 0), c.targetY, c.targetZ + (c.lookZ ?? 0));
  } else {
    eyePosition(game.player, eyeTmp);
    lookDirection(game.player, dirTmp);
    camera.up.set(0, 1, 0);
    camera.position.set(eyeTmp.x, eyeTmp.y, eyeTmp.z);
    camera.lookAt(eyeTmp.x + dirTmp.x, eyeTmp.y + dirTmp.y, eyeTmp.z + dirTmp.z);
  }
}

function render(dt) {
  const mode = game.run.mode;
  const cinematic = mode === 'title' || mode === 'won' || mode === 'over';
  updateCamera(dt, cinematic);
  sky.position.copy(camera.position);

  if (mode === 'play' || mode === 'paused') {
    const hit = targetBlock();
    highlight.visible = Boolean(hit);
    if (hit) highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  } else {
    highlight.visible = false;
  }

  const pulse = 0.62 + Math.sin(performance.now() * 0.0021) * 0.22;
  for (const sprite of halos.values()) sprite.material.opacity = pulse;
  glowMaterial.color.setScalar(0.96 + Math.sin(performance.now() * 0.0016) * 0.04);

  renderer.render(scene, camera);
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.2);
  // On the title, pause, win and game-over screens the simulation is frozen, but R must still restart.
  if (input && game.run.mode !== 'play') {
    const actions = input.takeActions();
    input.takeClicks();
    input.takeLook();
    if (actions.restart) {
      startRun();
      render(dt);
      return;
    }
  }
  accumulator += dt;
  if (game.run.mode === 'play') {
    const steps = Math.min(6, Math.floor(accumulator / STEP));
    for (let i = 0; i < steps; i += 1) {
      accumulator -= STEP;
      stepSim(STEP);
      if (game.run.mode !== 'play') break;
    }
    if (steps === 0) input.takeLook();
  } else {
    accumulator = 0;
  }
  render(dt);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// ---------------------------------------------------------------- boot
buildHotbar();
game.resetRun();
game.syncHud();

if (shotName) {
  stageShot(shotName, game);
  game.syncHud();
  let painted = 0;
  function paintShot() {
    render(0);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paintShot);
} else {
  setMode('title');
  requestAnimationFrame(frame);
}

window.__flipblocks = game;
