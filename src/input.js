import * as THREE from 'three';

// =====================================================================================
//  Input: keyboard, plus a floating thumb-stick for touch (and mouse drag on desktop).
//  Touch anywhere on the play field to place the stick; release it to stand still and shoot.
// =====================================================================================
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = new Set();
    this.stick = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0 };
    this.R = 56;             // stick radius in CSS px
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.enabled = false;    // only steer while playing
    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressed.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this._end(); });
    const el = canvas;
    el.addEventListener('pointerdown', e => {
      if (!this.enabled || this.stick.active) return;
      this.stick.active = true; this.stick.id = e.pointerId;
      this.stick.ox = this.stick.x = e.clientX; this.stick.oy = this.stick.y = e.clientY;
      this.stick.dx = this.stick.dy = this.stick.mag = 0;
      if (el.setPointerCapture) try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      e.preventDefault();
    });
    el.addEventListener('pointermove', e => {
      const S = this.stick;
      if (!S.active || e.pointerId !== S.id) return;
      S.x = e.clientX; S.y = e.clientY;
      let dx = S.x - S.ox, dy = S.y - S.oy;
      const L = Math.hypot(dx, dy);
      // the base follows the thumb when it drags past the rim
      if (L > this.R) { S.ox = S.x - dx / L * this.R; S.oy = S.y - dy / L * this.R; dx = S.x - S.ox; dy = S.y - S.oy; }
      const m = Math.min(1, Math.hypot(dx, dy) / this.R);
      S.mag = m; S.dx = dx / this.R; S.dy = dy / this.R;
      e.preventDefault();
    });
    const up = e => { if (this.stick.active && e.pointerId === this.stick.id) this._end(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  _end() { const S = this.stick; S.active = false; S.id = null; S.mag = 0; S.dx = S.dy = 0; }
  setEnabled(v) { this.enabled = v; if (!v) this._end(); }

  isDown(...codes) { return codes.some(c => this.down.has(c)); }
  wasPressed(...codes) { return codes.some(c => this.pressed.has(c)); }
  // movement direction on the ground plane (screen up = north = -z)
  moveVector(out) {
    let x = 0, z = 0;
    if (this.isDown('KeyW', 'ArrowUp')) z -= 1;
    if (this.isDown('KeyS', 'ArrowDown')) z += 1;
    if (this.isDown('KeyA', 'ArrowLeft')) x -= 1;
    if (this.isDown('KeyD', 'ArrowRight')) x += 1;
    const S = this.stick;
    if (S.active && S.mag > 0.18) { x += S.dx; z += S.dy; }
    const L = Math.hypot(x, z);
    out.set(L ? x / L : 0, 0, L ? z / L : 0);
    return out;
  }
  endFrame() { this.pressed.clear(); }
}
