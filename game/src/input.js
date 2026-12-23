// input.js — keyboard and mouse/touch for DRIFTLINE GP. Arrows or WASD drive,
// Shift/Space drifts, E or a click spends the item, P pauses, M mutes, Esc
// backs out. On-screen pedals appear for mouse and touch players: hold the
// left/right thirds to steer, bottom corners for gas, brake, drift and item.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pointer = { down: false, x: 0, y: 0, clicked: false };
    this.pressed = new Set();
    canvas.addEventListener('keydown', () => {});
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    const setPointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.x = (e.clientX - rect.left) / rect.width;
      this.pointer.y = (e.clientY - rect.top) / rect.height;
    };
    canvas.addEventListener('pointerdown', (e) => {
      setPointer(e);
      this.pointer.down = true;
      this.pointer.clicked = true;
    });
    canvas.addEventListener('pointermove', setPointer);
    window.addEventListener('pointerup', () => { this.pointer.down = false; });
  }

  wasPressed(key) {
    return this.pressed.has(key);
  }

  endFrame() {
    this.pressed.clear();
    this.pointer.clicked = false;
  }

  // Driving input for the player kart this frame.
  drive() {
    const k = this.keys;
    let throttle = 0;
    let steer = 0;
    if (k.has('arrowup') || k.has('w')) throttle += 1;
    if (k.has('arrowdown') || k.has('s')) throttle -= 1;
    if (k.has('arrowleft') || k.has('a')) steer -= 1;
    if (k.has('arrowright') || k.has('d')) steer += 1;
    let drift = k.has('shift') || k.has(' ');
    let useItem = this.wasPressed('e') || this.wasPressed('enter');
    // Mouse/touch pedals: bottom strip zones while held.
    if (this.pointer.down && this.pointer.y > 0.72) {
      const x = this.pointer.x;
      if (x < 0.16) steer = -1;
      else if (x < 0.32) steer = 1;
      else if (x < 0.48) drift = true;
      else if (x < 0.62) useItem = true;
      else if (x < 0.8) throttle = -1;
      else throttle = 1;
    }
    return { throttle, steer, drift, useItem };
  }
}

export const CONTROLS_TEXT = [
  '↑ / W — accelerate      ↓ / S — brake & reverse',
  '← → / A D — steer       Shift / Space — hold to drift, release to boost',
  'E — use item (in the pit box: hit the wheel nuts in the green)',
  '1/2/3 — tyre compound      F — photo mode      P — pause      M — mute',
  'Drifting cooks tyres: pit by the start line, or nurse them home.',
  'Beat your marked rival while the rivalry boils for a statement boost.',
];
