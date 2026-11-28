// Keyboard, mouse and pointer lock, read as a small state machine rather than a pile of listeners in
// the render loop: held keys become a movement wish, mouse motion accumulates into a look delta, and
// one-shot presses (dig, place, flip, slot, restart) wait in counters until the frame takes them.
export function createInput(canvas, onLockChange) {
  const held = new Set();
  const look = { dx: 0, dy: 0 };
  let dig = 0;
  let place = 0;
  let flip = 0;
  let restart = 0;
  let slotPress = -1;
  let wheel = 0;
  let locked = false;

  const isTyping = (e) => e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');

  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (e.code === 'Space') e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyG') flip += 1;
    if (e.code === 'KeyR') restart += 1;
    if (e.code === 'KeyE' || e.code === 'Escape') {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    const digit = /^Digit([1-6])$/.exec(e.code);
    if (digit) slotPress = Number(digit[1]) - 1;
  });

  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('mousedown', (e) => {
    if (!locked) return;
    if (e.button === 0) dig += 1;
    if (e.button === 2) place += 1;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!locked) return;
      e.preventDefault();
      wheel += Math.sign(e.deltaY);
    },
    { passive: false },
  );

  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    look.dx += e.movementX;
    look.dy += e.movementY;
  });

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (onLockChange) onLockChange(locked);
  });

  return {
    isLocked: () => locked,
    lock() {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
    },
    move() {
      const forward = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      return {
        forward,
        strafe,
        jump: held.has('Space'),
        sprint: held.has('ShiftLeft') || held.has('ShiftRight'),
      };
    },
    takeLook() {
      const out = { dx: look.dx, dy: look.dy };
      look.dx = 0;
      look.dy = 0;
      return out;
    },
    takeClicks() {
      const out = { dig: dig > 0, place: place > 0 };
      dig = 0;
      place = 0;
      return out;
    },
    takeActions() {
      const out = { flip: flip, restart: restart, slot: slotPress, wheel };
      flip = 0;
      restart = 0;
      slotPress = -1;
      wheel = 0;
      return out;
    },
    clear() {
      held.clear();
      dig = 0;
      place = 0;
      flip = 0;
      restart = 0;
      slotPress = -1;
      wheel = 0;
      look.dx = 0;
      look.dy = 0;
    },
  };
}
