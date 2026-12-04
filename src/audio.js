// Small procedural sound kit (Web Audio). No music on purpose: SFX only.
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.last = {};
  }
  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    // noise buffer
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // soft wind bed
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = this.ctx.createGain(); g.gain.value = 0.035;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lg = this.ctx.createGain(); lg.gain.value = 0.02;
    lfo.connect(lg).connect(g.gain);
    src.connect(lp).connect(g).connect(this.master);
    src.start(); lfo.start();
  }
  toggle() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
  _ok(name, gap = 0.03) {
    if (!this.ctx || this.muted) return false;
    const t = this.ctx.currentTime;
    if (this.last[name] && t - this.last[name] < gap) return false;
    this.last[name] = t;
    return true;
  }
  _noise(t0, dur, { type = 'bandpass', f0 = 1000, f1 = 1000, q = 1, gain = 0.3, attack = 0.005 } = {}) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }
  _tone(t0, dur, { type = 'sine', f0 = 220, f1 = 220, gain = 0.2, attack = 0.005 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  play(name, k = 1) {
    const GAP = { hit: 0.035, gem: 0.045, coin: 0.06, bow: 0.06, throw: 0.06, bolt: 0.06, death: 0.035, slash: 0.05, orb: 0.12, land: 0.05, pop: 0.06 };
    if (!this._ok(name, GAP[name] || 0.025)) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'slash': this._noise(t, 0.16, { f0: 3200, f1: 900, q: 1.4, gain: 0.22 * k }); break;
      case 'spin': this._noise(t, 0.3, { f0: 600, f1: 3600, q: 1.2, gain: 0.25 }); this._noise(t + 0.12, 0.2, { f0: 3000, f1: 700, q: 1.5, gain: 0.2 }); break;
      case 'hit': this._noise(t, 0.07, { type: 'highpass', f0: 2400, f1: 1200, gain: 0.18 * k }); this._tone(t, 0.09, { f0: 160, f1: 70, gain: 0.25 * k }); break;
      case 'dash': this._noise(t, 0.22, { f0: 500, f1: 2600, q: 0.8, gain: 0.2 }); break;
      case 'land': this._tone(t, 0.35 * k, { f0: 95, f1: 38, gain: 0.35 * Math.min(1.5, k) }); this._noise(t, 0.25 * k, { type: 'lowpass', f0: 900, f1: 120, gain: 0.25 * Math.min(1.5, k) }); break;
      case 'fire': this._noise(t, 0.6, { type: 'lowpass', f0: 2200, f1: 300, q: 0.7, gain: 0.3, attack: 0.03 }); this._tone(t, 0.4, { type: 'sawtooth', f0: 120, f1: 60, gain: 0.05 }); break;
      case 'void': this._tone(t, 0.9, { type: 'triangle', f0: 300, f1: 70, gain: 0.18, attack: 0.05 }); this._tone(t, 0.9, { f0: 310, f1: 74, gain: 0.12, attack: 0.05 }); break;
      case 'implode': this._tone(t, 0.6, { f0: 70, f1: 30, gain: 0.45 }); this._noise(t, 0.5, { type: 'lowpass', f0: 3000, f1: 100, gain: 0.35 }); break;
      case 'zap': this._noise(t, 0.12, { type: 'highpass', f0: 5000, f1: 2500, gain: 0.3 }); this._noise(t + 0.02, 0.4, { type: 'lowpass', f0: 600, f1: 80, gain: 0.25 }); break;
      case 'frost': this._tone(t, 0.5, { type: 'triangle', f0: 1800, f1: 2600, gain: 0.08 }); this._tone(t, 0.6, { type: 'triangle', f0: 2400, f1: 3400, gain: 0.06 }); this._noise(t, 0.3, { type: 'highpass', f0: 4000, f1: 6000, gain: 0.12 }); break;
      case 'meteorIn': this._noise(t, 0.8, { f0: 300, f1: 1800, q: 0.6, gain: 0.18, attack: 0.5 }); break;
      case 'boom': this._tone(t, 0.9, { f0: 80, f1: 26, gain: 0.6 }); this._noise(t, 0.9, { type: 'lowpass', f0: 2500, f1: 60, gain: 0.55 }); break;
      case 'wind': this._noise(t, 2.6, { f0: 400, f1: 1400, q: 2.5, gain: 0.16, attack: 0.3 }); break;
      case 'beam': this._tone(t, 0.25, { type: 'square', f0: 1400, f1: 220, gain: 0.07 }); this._noise(t + 0.05, 0.35, { type: 'lowpass', f0: 1800, f1: 120, gain: 0.3 }); break;
      case 'aura': this._tone(t, 0.25, { f0: 520, f1: 480, gain: 0.04 }); break;
      case 'gem': this._tone(t, 0.12, { type: 'triangle', f0: 900 + k * 40, f1: 1500 + k * 60, gain: 0.07 }); break;
      case 'hurt': this._tone(t, 0.25, { type: 'sawtooth', f0: 220, f1: 90, gain: 0.12 }); this._noise(t, 0.15, { f0: 1500, f1: 500, gain: 0.2 }); break;
      case 'level': [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.07, 0.35, { type: 'triangle', f0: f, f1: f, gain: 0.09 })); break;
      case 'death': this._noise(t, 0.25, { f0: 1800, f1: 300, q: 2, gain: 0.12 * k }); this._tone(t, 0.2, { type: 'triangle', f0: 600, f1: 200, gain: 0.05 * k }); break;
      case 'warn': this._tone(t, 0.18, { type: 'sine', f0: 260, f1: 300, gain: 0.05 }); break;
      case 'bolt': this._tone(t, 0.18, { type: 'triangle', f0: 900, f1: 320, gain: 0.045 }); this._noise(t, 0.1, { type: 'highpass', f0: 3200, f1: 1600, gain: 0.05 }); break;
      case 'bow': this._noise(t, 0.09, { f0: 2400, f1: 900, q: 3, gain: 0.1 }); this._tone(t, 0.12, { type: 'triangle', f0: 340, f1: 170, gain: 0.05 }); break;
      case 'throw': this._noise(t, 0.12, { f0: 1600, f1: 4200, q: 2, gain: 0.09 }); break;
      case 'pop': this._tone(t, 0.3, { f0: 150, f1: 50, gain: 0.25 }); this._noise(t, 0.3, { type: 'lowpass', f0: 1800, f1: 100, gain: 0.22 }); break;
      case 'charge': this._tone(t, 0.3, { type: 'triangle', f0: 300, f1: 900, gain: 0.06, attack: 0.25 }); this._noise(t, 0.3, { f0: 600, f1: 3000, q: 1.5, gain: 0.08, attack: 0.25 }); break;
      case 'coin': this._tone(t, 0.08, { type: 'square', f0: 1320, f1: 1320, gain: 0.02 }); this._tone(t + 0.06, 0.14, { type: 'square', f0: 1760, f1: 1760, gain: 0.02 }); break;
      case 'heal': [660, 880, 1100].forEach((f, i) => this._tone(t + i * 0.05, 0.28, { type: 'sine', f0: f, f1: f * 1.02, gain: 0.06 })); break;
      case 'chest': [392, 523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.06, 0.45, { type: 'triangle', f0: f, f1: f, gain: 0.07 })); this._noise(t, 0.8, { type: 'highpass', f0: 5000, f1: 8000, gain: 0.05, attack: 0.2 }); break;
      case 'bossIn': this._tone(t, 2.2, { type: 'sawtooth', f0: 55, f1: 38, gain: 0.1, attack: 0.4 }); this._noise(t, 1.8, { type: 'lowpass', f0: 420, f1: 70, gain: 0.28, attack: 0.5 }); break;
      case 'roar': this._tone(t, 0.8, { type: 'sawtooth', f0: 92, f1: 58, gain: 0.12, attack: 0.1 }); this._noise(t, 0.8, { f0: 520, f1: 200, q: 1.5, gain: 0.22, attack: 0.1 }); break;
      case 'orb': this._tone(t, 0.3, { type: 'sine', f0: 520, f1: 220, gain: 0.045 }); break;
      case 'click': this._tone(t, 0.05, { type: 'triangle', f0: 1200, f1: 900, gain: 0.04 }); break;
      case 'select': this._tone(t, 0.14, { type: 'triangle', f0: 660, f1: 990, gain: 0.05 }); this._noise(t, 0.12, { f0: 2000, f1: 5000, q: 2, gain: 0.04 }); break;
      case 'victory': [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(t + i * 0.12, 0.9, { type: 'triangle', f0: f, f1: f, gain: 0.08 })); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this._tone(t + i * 0.18, 0.8, { type: 'triangle', f0: f, f1: f * 0.98, gain: 0.07 })); break;
    }
  }
}
