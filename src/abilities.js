import * as THREE from 'three';
import { cloneRoot } from './assets.js';
import { styleShared } from './materials.js';
import { DECAL, Trail } from './vfx.js';
import { PAL, explode } from './combat.js';
import { ABILITIES, AUTO_LEVEL, HEROES } from './data.js';
import { rand, TAU, clamp } from './util.js';

const _v = new THREE.Vector3();
const dirTo = (from, to) => _v.set(to.x - from.x, 0, to.z - from.z).normalize().clone();

// =====================================================================================
//  The basic shot: fires on its own whenever the hero stands still (stop to shoot)
// =====================================================================================
const SHOTS = {
  arrow: { kind: 'arrow', speed: 32, life: 0.72, radius: 0.42, pal: PAL.nature, anim: 'shoot', rel: 0.34, dur: 0.3, delay: 0.08, sound: 'bow', y: 1.15 },
  bolt: { kind: 'bolt', speed: 17, life: 1.25, radius: 0.5, pal: PAL.arcane, anim: 'cast', dur: 0.3, delay: 0.07, sound: 'bolt', homing: 3.2, splash: 1.7, y: 1.1 },
  shuriken: { kind: 'shuriken', speed: 24, life: 0.85, radius: 0.46, pal: PAL.blood, anim: 'throw', dur: 0.22, delay: 0.05, sound: 'throw', ricochet: 1, spin: 24, scale: 1.1, y: 1.1 },
  lash: { kind: 'lash', speed: 17, life: 0.62, radius: 1.0, pal: PAL.steel, anim: 'swing', dur: 0.3, delay: 0.07, sound: 'slash', pierce: -1, waveR: 1.5, arc: 1.9, y: 0.85 },
};

class BasicAttack {
  constructor(G, heroId) {
    this.G = G;
    this.cfg = SHOTS[HEROES[heroId].shot];
    this.cd = 0.15;
    this.n = 0;
  }
  target() {
    const G = this.G, H = G.hero, W = G.world;
    let best = null, bd = Infinity, clear = null, cd = Infinity;
    for (const e of G.enemies.list) {
      if (!e.landed) continue;
      const d = (e.pos.x - H.pos.x) ** 2 + (e.pos.z - H.pos.z) ** 2;
      if (d < bd) { bd = d; best = e; }
      if (d < cd && !W.blocked(H.pos.x, H.pos.z, e.pos.x, e.pos.z, 0.1, true)) { cd = d; clear = e; }
    }
    // prefer a target the shot can reach, unless the blocked one is much closer
    return clear && (cd < bd * 4 || !best) ? clear : best;
  }
  // aim a little ahead of a moving target so shots meet monsters that strafe or circle
  aim(tgt) {
    const H = this.G.hero, cfg = this.cfg;
    let x = tgt.pos.x, z = tgt.pos.z;
    const v = tgt.vel;
    if (v && !cfg.homing) {
      const vs = Math.hypot(v.x, v.z);
      if (vs > 0.3 && vs < 14) {
        const t = Math.min(0.6, Math.hypot(x - H.pos.x, z - H.pos.z) / (cfg.speed || 20)) * 0.85;
        x += v.x * t; z += v.z * t;
      }
    }
    return Math.atan2(x - H.pos.x, z - H.pos.z);
  }
  update(dt) {
    const G = this.G, H = G.hero, B = G.build;
    this.cd -= dt;
    if (H.dead || !H.controls || H.moving || H.still < 0.04 || this.cd > 0) return;
    const tgt = this.target();
    if (!tgt) return;
    const cfg = this.cfg;
    this.cd = 1 / H.stats.rate;
    const yaw = this.aim(tgt);
    H.aimYaw = yaw;
    H.play(cfg.anim, yaw, Math.min(cfg.dur, this.cd * 0.95), { rel: cfg.rel, flip: (this.n++ % 2) === 0 });
    G.fx.after(cfg.delay, () => this.volley(tgt, yaw, 1));
    const ms = B.lv('multishot');
    for (let k = 1; k <= ms; k++) G.fx.after(cfg.delay + 0.13 * k, () => this.volley(tgt, yaw, 0.9));
  }
  volley(tgt, yaw, mul) {
    const G = this.G, H = G.hero, B = G.build, cfg = this.cfg;
    if (H.dead || H.moving) return;
    // re-aim at release: the target moved during the wind-up (or died, then take the next one)
    if (!tgt || !tgt.alive || !tgt.landed) tgt = this.target();
    if (tgt) { yaw = this.aim(tgt); H.aimYaw = yaw; }
    const S = H.stats;
    const front = 1 + B.lv('frontShot');
    const lanes = front === 1 ? [0] : front === 2 ? [-0.32, 0.32] : [-0.48, 0, 0.48];
    const dirs = [];
    for (const off of lanes) dirs.push({ a: 0, off, main: true });
    const dg = B.lv('diagonal');
    if (dg >= 1) dirs.push({ a: -0.6 }, { a: 0.6 });
    if (dg >= 2) dirs.push({ a: -0.32 }, { a: 0.32 });
    if (B.lv('sideShots')) dirs.push({ a: -Math.PI / 2 }, { a: Math.PI / 2 });
    if (B.lv('rearShot')) dirs.push({ a: Math.PI });
    const m = H.muzzle().clone(); m.y = cfg.y;
    const dmg = S.atk * mul;
    const pierce = cfg.pierce ?? (B.lv('piercing') ? -1 : 0);
    const ric = (cfg.ricochet || 0) + 2 * B.lv('ricochet');
    for (const d of dirs) {
      const a = yaw + (d.a || 0);
      const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const p = m.clone();
      if (d.off) { p.x += Math.cos(a) * d.off; p.z -= Math.sin(a) * d.off; }
      G.proj.spawn({
        kind: cfg.kind, pos: p, vel: dir.multiplyScalar(cfg.speed), life: cfg.life, radius: cfg.radius, dmg, pal: cfg.pal,
        src: 'basic', y: cfg.y, scale: cfg.scale || 1, spin: cfg.spin || 0, homing: cfg.homing || 0,
        pierce, falloff: pierce < 0 && cfg.kind !== 'lash' ? 0.75 : 1, ricochet: ric, bounces: B.lv('bouncy') ? 2 : 0, phase: !!B.lv('phase'),
        waveR: cfg.waveR, arc: cfg.arc, knock: cfg.kind === 'lash' ? 4 : 2.5, basic: true, splash: cfg.splash || 0,
        onHit: (pp, e) => B.onShotHit(pp, e), sweep0: new THREE.Vector3(H.pos.x, cfg.y, H.pos.z),
      });
    }
    G.fx.glow(m, 0.6, cfg.pal.main, 0.1, 0.6);
    G.audio.play(cfg.sound);
  }
}

// =====================================================================================
//  Auto abilities. Damage scales with S.power (the same for every hero, raised by Attack Boost
//  and the Damage upgrade). The effect level runs 1-5; cards I/II/III map to 1/3/5.
// =====================================================================================
class Auto {
  constructor(G, id) { this.G = G; this.id = id; this.level = 1; this.cd = 0.8; if (this.init) this.init(); }
  get S() { return this.G.hero.stats; }
  get H() { return this.G.hero; }
  get P() { return this.G.hero.stats.power; }
  lv(n) { return this.level >= n; }
  update() {}
  dispose() {}
}

class Sigil extends Auto {
  init() {
    const H = this.H;
    this.tick = 0.4; this.wave = -1;
    this.decal = this.G.fx.decal(DECAL.sigil, H.pos.x, H.pos.z, this.radius, { color: PAL.sigil.main, color2: PAL.sigil.core, manual: true, follow: H.pos, alpha: 1, pull: 0.5, gain: 0.3, persistent: true });
    this.decal.u.uP.value.set(0, 0.55, 0, 0);
  }
  get radius() { return 2.4 + (this.lv(2) ? 0.25 : 0) + (this.lv(4) ? 0.6 : 0); }
  get dmg() { return this.P * 0.28 * (1 + (this.lv(2) ? 0.25 : 0) + (this.lv(3) ? 0.25 : 0)); }
  update(dt) {
    const G = this.G, H = this.H, R = this.radius;
    this.decal.mesh.scale.set(R, 1, R);
    this.decal.mesh.visible = !H.dead;
    if (this.wave >= 0) { this.wave += dt / 0.35; this.decal.u.uP.value.x = Math.min(1, this.wave); if (this.wave >= 1) { this.wave = -1; this.decal.u.uP.value.x = 0; } }
    this.tick -= dt;
    if (this.tick > 0 || H.dead) return;
    this.tick = this.lv(3) ? 0.45 : 0.6;
    const hits = G.enemies.queryRadius(H.pos.x, H.pos.z, R);
    if (!hits.length) return;
    this.wave = 0;
    for (const e of hits) {
      G.dealDamage(e, this.dmg, 'sigil', { knock: 1.2, dir: dirTo(H.pos, e.pos), small: true, pal: PAL.sigil, quiet: true });
      if (this.lv(5) && e.alive) G.enemies.slow(e, 0.6, 0.5);
    }
  }
  dispose() { this.G.fx.releaseDecal(this.decal); }
}

class Blades extends Auto {
  init() { this.blades = []; this.angle = 0; this.hitT = new Map(); }
  get count() { return 2 + (this.lv(2) ? 1 : 0) + (this.lv(3) ? 1 : 0) + (this.lv(5) ? 2 : 0); }
  get radius() { return 2.2 * (this.lv(5) ? 1.2 : 1); }
  get dmg() { return this.P * 0.45 * (this.lv(3) ? 1.3 : 1); }
  _sync() {
    const G = this.G;
    while (this.blades.length < this.count) {
      const m = cloneRoot(G.assets, 'OrbitBlade');
      styleShared(m, { cast: false, receive: false });
      G.scene.add(m);
      const trail = new Trail(G.fx, { max: 14, life: 0.16, width: 0.18, color: [0.12, 0.5, 0.65], core: [0.55, 1.0, 1.1], coreW: 16, alpha: 0.8 });
      this.blades.push({ m, trail, p: new THREE.Vector3() });
    }
  }
  update(dt) {
    const G = this.G, H = this.H;
    this._sync();
    const n = this.count, R = this.radius;
    this.angle += dt * 3.0 * (this.lv(3) ? 1.3 : 1);
    const vis = !H.dead && H.controls;
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const a = this.angle + (i / n) * TAU;
      b.p.set(H.pos.x + Math.cos(a) * R, 1.0 + Math.sin(this.angle * 2 + i) * 0.12, H.pos.z + Math.sin(a) * R);
      b.m.position.copy(b.p);
      b.m.rotation.set(0, -a, 0);
      b.m.visible = vis;
      b.trail.push(vis ? b.p : null, dt);
    }
    if (!vis) return;
    const now = G.time;
    for (const e of G.enemies.list) {
      if (!e.landed) continue;
      const dx = e.pos.x - H.pos.x, dz = e.pos.z - H.pos.z;
      if (dx * dx + dz * dz > (R + 1.5 + e.radius) ** 2) continue;
      if ((this.hitT.get(e.id) || 0) > now) continue;
      for (const b of this.blades) {
        const ex = e.pos.x - b.p.x, ez = e.pos.z - b.p.z, r = 0.65 + e.radius;
        if (ex * ex + ez * ez < r * r) {
          this.hitT.set(e.id, now + 0.45);
          G.dealDamage(e, this.dmg, 'blades', { knock: 3, dir: dirTo(H.pos, e.pos), small: true, pal: PAL.steel });
          break;
        }
      }
    }
    if (this.hitT.size > 300) this.hitT.clear();
  }
  dispose() { for (const b of this.blades) { this.G.scene.remove(b.m); b.trail.dispose(); } }
}

class Orbital extends Auto {
  init() { this.cd = 1.5; }
  get count() { return 1 + (this.lv(2) ? 1 : 0) + (this.lv(3) ? 1 : 0) + (this.lv(5) ? 2 : 0); }
  get dmg() { return this.P * 1.2 * (this.lv(3) ? 1.4 : 1); }
  get radius() { return 1.7 * (this.lv(5) ? 1.35 : 1); }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const pool = G.enemies.queryRadius(H.pos.x, H.pos.z, 16);
    if (!pool.length) return;
    this.cd = this.lv(4) ? 3.6 : 4.4;
    for (let i = 0; i < this.count; i++) {
      const e = pool.length ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0] : null;
      if (!e) break;
      const p = e.pos.clone();
      G.fx.after(i * 0.14, () => this.strike(p));
    }
  }
  strike(p) {
    const G = this.G, R = this.radius, pal = PAL.storm;
    G.fx.decal(DECAL.reticle, p.x, p.z, R * 1.1, { color: pal.main, color2: pal.core, life: 0.5, pull: 0.6, gain: 0.5 });
    G.fx.after(0.5, () => {
      G.fx.beam(p.x, p.z, { radius: 0.55 * R / 1.7, height: 36, life: 0.38, color: pal.main, core: pal.core });
      explode(G, p, R, pal, { fire: false, debris: 'rock', smoke: 0.6, light: 0.9, shake: 0.5, sparks: 0.8 });
      for (const e of G.enemies.queryRadius(p.x, p.z, R)) G.dealDamage(e, this.dmg, 'orbital', { knock: 6, dir: dirTo(p, e.pos), stun: 0.3, pal });
      G.audio.play('beam');
    });
  }
}

class Chain extends Auto {
  init() { this.cd = 1; }
  get jumps() { return 2 + (this.lv(2) ? 1 : 0) + (this.lv(4) ? 2 : 0); }
  get dmg() { return this.P * 0.55 * (this.lv(3) ? 1.35 : 1); }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const first = G.enemies.nearestN(H.pos.x, H.pos.z, 9, this.lv(5) ? 2 : 1);
    if (!first.length) return;
    this.cd = 2.2 * (this.lv(4) ? 0.8 : 1);
    for (const f of first) this.fire(f);
    G.audio.play('zap');
  }
  fire(first) {
    const G = this.G, H = this.H, pal = PAL.storm;
    const hit = new Set();
    let from = new THREE.Vector3(H.pos.x, 1.3, H.pos.z), cur = first;
    for (let j = 0; j <= this.jumps && cur; j++) {
      hit.add(cur.id);
      const to = new THREE.Vector3(cur.pos.x, 1.0, cur.pos.z);
      G.fx.bolt(from, to, { width: 0.14, life: 0.18, color: pal.main, core: pal.core, branches: j === 0 ? 1 : 0, segs: 10, jag: 0.8 });
      G.fx.glow(to, 0.9, pal.main, 0.12, 0.6);
      G.dealDamage(cur, this.dmg, 'chain', { small: true, stun: 0.1, pal });
      from = to;
      cur = G.enemies.nearest(cur.pos.x, cur.pos.z, 6, hit);
    }
  }
}

class Wisps extends Auto {
  init() { this.cd = 1.2; }
  get count() { return 2 + (this.lv(2) ? 1 : 0) + (this.lv(5) ? 2 : 0); }
  get dmg() { return this.P * 0.55 * (this.lv(3) ? 1.3 : 1); }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const targets = G.enemies.nearestN(H.pos.x, H.pos.z, 16, 12);
    if (!targets.length) return;
    this.cd = this.lv(4) ? 1.3 : 1.7;
    const n = this.count, pal = PAL.sigil;
    for (let i = 0; i < n; i++) {
      G.fx.after(i * 0.06, () => {
        if (H.dead) return;
        const t = targets[Math.floor(Math.random() * targets.length)];
        const a = (i / n) * TAU + rand(-0.3, 0.3);
        const p = new THREE.Vector3(H.pos.x + Math.cos(a) * 0.6, 1.6, H.pos.z + Math.sin(a) * 0.6);
        G.proj.spawn({ kind: 'bolt', pos: p, vel: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(9), homing: 7, target: t.alive ? t : null,
          life: 1.8, radius: 0.4, dmg: this.dmg, pal, src: 'wisps', knock: 1.5, y: 1.4, scale: 0.85, phase: true });
        G.fx.glow(p, 0.7, pal.main, 0.12, 0.6);
      });
    }
    G.audio.play('orb');
  }
}

class Glaive extends Auto {
  init() { this.cd = 0.8; }
  get count() { return 1 + (this.lv(3) ? 1 : 0) + (this.lv(5) ? 1 : 0); }
  get dmg() { return this.P * 0.6 * (this.lv(2) ? 1.3 : 1); }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const tgt = G.enemies.nearest(H.pos.x, H.pos.z, 12);
    if (!tgt) return;
    this.cd = 2.3;
    const yaw = Math.atan2(tgt.pos.x - H.pos.x, tgt.pos.z - H.pos.z);
    const n = this.count, big = this.lv(4);
    for (let i = 0; i < n; i++) {
      const a = yaw + (i / n) * TAU;
      G.proj.spawn({ kind: 'glaive', pos: new THREE.Vector3(H.pos.x, 1.1, H.pos.z), vel: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(big ? 19 : 16),
        life: 3, range: big ? 9 : 7.5, radius: big ? 0.95 : 0.75, pierce: -1, dmg: this.dmg, spin: 18, knock: 3, pal: PAL.steel, src: 'glaive', y: 1.1, scale: big ? 2.6 : 2.1, phase: true });
    }
    G.audio.play('throw');
  }
}

class Totem extends Auto {
  init() { this.cd = 0.5; this.totems = []; this.pool = []; }
  get dur() { return 5 + (this.lv(2) ? 2 : 0); }
  get dmg() { return this.P * 0.5 * (this.lv(3) ? 1.35 : 1); }
  update(dt) {
    const G = this.G, H = this.H, pal = PAL.storm;
    this.cd -= dt;
    const maxT = this.lv(5) ? 2 : 1;
    if (this.cd <= 0 && !H.dead && H.controls && this.totems.length < maxT && G.enemies.nearest(H.pos.x, H.pos.z, 12)) {
      this.cd = 3;
      let m = this.pool.pop();
      if (!m) { m = cloneRoot(G.assets, 'Crystal_Teal'); styleShared(m, { cast: true, receive: false }); G.scene.add(m); }
      m.visible = true;
      // plant it a step behind the hero so it never sits under their feet
      const p = new THREE.Vector3(H.pos.x - Math.sin(H.yaw) * 1.6, 0, H.pos.z - Math.cos(H.yaw) * 1.6);
      G.world.resolve(p, 0.6);
      const ring = G.fx.decal(DECAL.sigil, p.x, p.z, 1.3, { color: pal.main, color2: pal.core, manual: true, alpha: 0.8, pull: 0.4, gain: 0.35 });
      this.totems.push({ m, p, t: 0, zap: 0.3, ring });
      G.fx.shock(p, 2.2, pal.main, { life: 0.35, thick: 0.07, color2: pal.core });
    }
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const T = this.totems[i];
      T.t += dt;
      const grow = Math.min(1, T.t / 0.18);
      const fade = T.t > this.dur - 0.3 ? Math.max(0, (this.dur - T.t) / 0.3) : 1;
      T.m.position.set(T.p.x, (grow - 1) * 1.5, T.p.z);
      T.m.scale.setScalar(0.95 * grow * fade + 0.001);
      T.m.rotation.y += dt * 0.8;
      if (Math.random() < dt * 6) G.fx.motes({ x: T.p.x, y: 1.2, z: T.p.z }, 1, pal.main, { radius: 0.3, rise: 1, life: 0.6, size: 0.04 });
      T.zap -= dt;
      if (T.zap <= 0 && T.t < this.dur - 0.2) {
        const targets = G.enemies.nearestN(T.p.x, T.p.z, 7, this.lv(4) ? 2 : 1);
        if (targets.length) {
          T.zap = 0.55;
          const top = new THREE.Vector3(T.p.x, 1.9, T.p.z);
          for (const e of targets) {
            G.fx.bolt(top, new THREE.Vector3(e.pos.x, 0.9, e.pos.z), { width: 0.12, life: 0.15, color: pal.main, core: pal.core, branches: 1, segs: 9, jag: 0.9 });
            G.dealDamage(e, this.dmg, 'totem', { small: true, stun: 0.12, pal });
          }
          G.fx.glow(top, 0.9, pal.main, 0.12, 0.7);
          G.audio.play('zap');
        }
      }
      if (T.t >= this.dur) {
        T.m.visible = false; this.pool.push(T.m);
        G.fx.releaseDecal(T.ring);
        this.totems.splice(i, 1);
      }
    }
  }
  clear() { for (const T of this.totems) { T.m.visible = false; this.pool.push(T.m); this.G.fx.releaseDecal(T.ring); } this.totems.length = 0; }
  dispose() { this.clear(); for (const m of this.pool) this.G.scene.remove(m); }
}

class EmberTrail extends Auto {
  init() { this.patches = []; this.last = null; }
  get radius() { return 1.1 + (this.lv(2) ? 0.3 : 0) + (this.lv(5) ? 0.3 : 0); }
  get dmg() { return this.P * 0.3 * (this.lv(3) ? 1.35 : 1) * (this.lv(5) ? 1.25 : 1); }
  get life() { return 2.4 + (this.lv(4) ? 1.4 : 0); }
  update(dt) {
    const G = this.G, H = this.H, fx = G.fx;
    if (!H.dead && H.controls && (!this.last || Math.hypot(H.pos.x - this.last.x, H.pos.z - this.last.z) > this.radius * 0.9)) {
      this.last = { x: H.pos.x, z: H.pos.z };
      const R = this.radius;
      fx.lava(H.pos.x, H.pos.z, R, this.life, [1.3, 0.42, 0.08], [0.3, 0.05, 0.01]);
      this.patches.push({ x: H.pos.x, z: H.pos.z, r: R, t: 0, tick: 0.2 });
    }
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const P = this.patches[i];
      P.t += dt; P.tick -= dt;
      if (Math.random() < dt * 3) fx.fire({ x: P.x + rand(-0.5, 0.5) * P.r, y: 0.1, z: P.z + rand(-0.5, 0.5) * P.r }, 1, { size: 0.45, rise: 1.3, life: 0.5, hot: [1.3, 0.42, 0.08], heat: 0.2, opacity: 0.35 });
      if (P.tick <= 0) {
        P.tick = 0.25;
        const now = G.time;
        for (const e of G.enemies.queryRadius(P.x, P.z, P.r)) {
          if (e._trail > now) continue;
          e._trail = now + 0.5;
          G.dealDamage(e, this.dmg, 'trail', { small: true, noKnock: true, pal: PAL.fire, quiet: true });
          if (e.alive) G.enemies.burn(e, this.P * (this.lv(5) ? 0.25 : 0.18), 1.5, 'trail');
        }
      }
      if (P.t >= this.life) this.patches.splice(i, 1);
    }
  }
  clear() { this.patches.length = 0; this.last = null; }
}

// ---- the old aimed skills, now firing on their own
class Nova extends Auto {
  init() { this.cd = 2; }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const R = 4.3 * (this.lv(3) ? 1.15 : 1);
    if (!G.enemies.nearest(H.pos.x, H.pos.z, R)) return;
    this.cd = this.lv(3) ? 5 : 6;
    const dmg = this.P * (this.lv(3) ? 1.3 : 1.0);
    G.fx.implode({ x: H.pos.x, y: 1.6, z: H.pos.z }, 14, PAL.frost.main, 2.2, 0.22);
    G.fx.after(0.22, () => { if (!H.dead) { G.skills.nova(H.pos.clone(), R, PAL.frost, dmg, 'nova', true); G.audio.play('frost'); } });
    if (this.lv(5)) G.fx.after(0.75, () => { if (!H.dead) { G.skills.nova(H.pos.clone(), R * 1.3, PAL.frost, dmg * 0.7, 'nova', true); G.audio.play('frost'); } });
  }
}

// the densest spot among the enemies (for area attacks)
function densest(G, from, maxD, r = 3) {
  let best = null, bn = 0;
  for (const e of G.enemies.list) {
    if (!e.landed) continue;
    if ((e.pos.x - from.x) ** 2 + (e.pos.z - from.z) ** 2 > maxD * maxD) continue;
    let n = 0;
    for (const o of G.enemies.list) if (o.landed && (o.pos.x - e.pos.x) ** 2 + (o.pos.z - e.pos.z) ** 2 < r * r) n += o.type.big || o.boss ? 3 : 1;
    if (n > bn) { bn = n; best = e; }
  }
  return best;
}

class Meteor extends Auto {
  init() { this.cd = 2.5; }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const e = densest(G, H.pos, 18);
    if (!e) return;
    this.cd = 7;
    const n = this.lv(5) ? 3 : this.lv(3) ? 2 : 1;
    const dmg = this.P * 2.2 * (this.lv(3) ? 1.2 : 1);
    G.audio.play('meteorIn');
    for (let i = 0; i < n; i++) {
      const q = e.pos.clone();
      if (i) { const a = rand(0, TAU); q.x += Math.cos(a) * 2.6; q.z += Math.sin(a) * 2.6; }
      G.world.resolve(q, 0.5);
      G.skills.dropMeteor(q, i * 0.22, { R: 3.0, dmg, lavaLife: this.lv(5) ? 3.5 : 0, lavaR: 0.8, src: 'meteor', scale: 0.85 });
    }
  }
}

class Rain extends Auto {
  init() { this.cd = 3; }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const e = densest(G, H.pos, 18);
    if (!e) return;
    this.cd = this.lv(5) ? 6 : this.lv(3) ? 7 : 8;
    const n = this.lv(5) ? 26 : this.lv(3) ? 20 : 14, R = this.lv(3) ? 3.5 : 3;
    const c = e.pos.clone();
    G.fx.decal(DECAL.reticle, c.x, c.z, R, { color: PAL.nature.main, color2: PAL.nature.core, life: 1.4, pull: 0.8, gain: 0.4 });
    G.audio.play('bow');
    G.fx.after(0.2, () => G.skills.arrowRain(c, n, R, this.P * 0.45, 1.0, 'rain', this.lv(5)));
  }
}

class Starfall extends Auto {
  init() { this.cd = 4; }
  update(dt) {
    const G = this.G, H = this.H;
    this.cd -= dt;
    if (this.cd > 0 || H.dead || !H.controls) return;
    const pool = G.enemies.queryRadius(H.pos.x, H.pos.z, 22);
    if (!pool.length) return;
    this.cd = 12;
    G.audio.play('meteorIn');
    for (let i = 0; i < Math.min(8, pool.length + 2); i++) {
      const e = pool[i % pool.length];
      const q = new THREE.Vector3(e.pos.x + rand(-1, 1), 0, e.pos.z + rand(-1, 1));
      G.world.resolve(q, 0.5);
      G.skills.dropMeteor(q, 0.1 + i * 0.18, { R: 2.8, dmg: this.P * 1.5, lavaLife: 2, lavaR: 0.8, src: 'starfall', scale: 0.7 });
    }
  }
}

const AUTOS = { sigil: Sigil, blades: Blades, orbital: Orbital, chain: Chain, wisps: Wisps, glaive: Glaive, totem: Totem, trail: EmberTrail, nova: Nova, meteor: Meteor, rain: Rain, starfall: Starfall };

// =====================================================================================
//  Build: everything the hero has picked up this section
// =====================================================================================
export class Build {
  constructor(G, heroId) {
    this.G = G;
    this.hero = heroId;
    this.levels = {};
    this.order = [];
    this.autos = [];
    this.basic = new BasicAttack(G, heroId);
    this.hpCut = 0;
  }
  lv(id) { return this.levels[id] || 0; }

  card(id, src = 'level') {
    const d = ABILITIES[id], lv = this.lv(id) + 1;
    const desc = Array.isArray(d.desc) ? d.desc[Math.min(lv, d.desc.length) - 1] : d.desc;
    return { id, kind: d.kind, level: lv, isNew: this.lv(id) === 0, name: d.name, icon: d.icon, color: d.color, desc, max: d.max, src };
  }
  // weighted random cards. src: level | chest | angel | devil
  choices(n = 3, src = 'level') {
    const H = this.G.hero, pool = [];
    for (const [id, d] of Object.entries(ABILITIES)) {
      if (d.devil && src !== 'devil') continue;
      if (d.not && d.not.includes(this.hero)) continue;
      if (this.lv(id) >= d.max) continue;
      if (id === 'heal' && (src === 'devil' || src === 'glory' || !H || H.hp > H.stats.maxHp * 0.75)) continue;
      let w = d.w;
      if (src === 'chest') w *= d.kind === 'auto' || d.kind === 'mod' ? 1.6 : d.kind === 'stat' ? 0.6 : 1;
      if (src === 'devil') w = d.devil ? 2 : ['multishot', 'frontShot', 'ricochet', 'diagonal'].includes(id) ? 1.2 : 0;
      if (w > 0) pool.push({ id, w });
    }
    const out = [];
    while (out.length < n && pool.length) {
      let s = Math.random() * pool.reduce((a, b) => a + b.w, 0), i = 0;
      for (; i < pool.length - 1; i++) { s -= pool[i].w; if (s <= 0) break; }
      out.push(this.card(pool.splice(i, 1)[0].id, src));
    }
    if (!out.length) out.push({ id: 'gold', kind: 'gold', amount: 30, name: 'Gold Pouch', icon: 'coin', color: '#ffd36b', desc: '+30 gold.', isNew: false, level: 0, src });
    return out;
  }
  apply(c) {
    const G = this.G, H = G.hero;
    if (c.kind === 'gold') { G.addGold(c.amount); return; }
    if (c.id === 'angelHeal' || c.id === 'heal') { H.heal(H.stats.maxHp * (c.id === 'angelHeal' ? 0.5 : 0.4)); if (c.id === 'heal') this.levels.heal = (this.levels.heal || 0) + 1; return; }
    const d = ABILITIES[c.id];
    if (!d) return;
    const lv = this.lv(c.id) + 1;
    this.levels[c.id] = lv;
    if (lv === 1) this.order.push(c.id);
    if (d.kind === 'auto') {
      const a = this.autos.find(x => x.id === c.id);
      if (a) a.level = AUTO_LEVEL[Math.min(3, lv)];
      else this.autos.push(new AUTOS[c.id](G, c.id));
    }
    if (c.id === 'extraLife') { H.revives++; H.reviveHp = 0.6; }
    if (c.src === 'devil') { this.hpCut += 0.2; }
    H.recalc();
    if (c.id === 'hpBoost') H.heal(H.stats.maxHp * 0.2, false);
  }
  // the basic shot's extra effects
  onShotHit(p, e) {
    const G = this.G, H = G.hero, S = H.stats, fx = G.fx;
    if (p.splash && e) {
      const R = p.splash;
      G.fx.glow({ x: e.pos.x, y: 0.9, z: e.pos.z }, R, PAL.arcane.main, 0.18, 0.5);
      G.fx.shock(e.pos, R, PAL.arcane.main, { life: 0.25, thick: 0.08, color2: PAL.arcane.core });
      for (const o of G.enemies.queryRadius(e.pos.x, e.pos.z, R)) if (o !== e) G.dealDamage(o, p.dmg * 0.4, 'basic', { knock: 2, dir: dirTo(e.pos, o.pos), small: true, pal: PAL.arcane, quiet: true });
    }
    if (!e.alive) return;
    const bl = this.lv('blaze'), fr = this.lv('frost'), bo = this.lv('bolt'), po = this.lv('poison');
    if (bl) G.enemies.burn(e, S.power * 0.22 * bl, 2.5, 'blaze');
    if (fr) {
      G.enemies.slow(e, 0.55, 1.2);
      if (Math.random() < 0.12 + 0.1 * fr) G.enemies.freeze(e, 0.8 + 0.4 * fr);
    }
    if (po) G.enemies.poison(e, S.power * 0.1 * po, 3);
    if (bo && Math.random() < 0.8) {
      const hit = new Set([e.id]);
      let cur = e;
      for (let j = 0; j < 2 * bo; j++) {
        const nx = G.enemies.nearest(cur.pos.x, cur.pos.z, 5, hit);
        if (!nx) break;
        hit.add(nx.id);
        fx.bolt(new THREE.Vector3(cur.pos.x, 1.0, cur.pos.z), new THREE.Vector3(nx.pos.x, 1.0, nx.pos.z), { width: 0.1, life: 0.14, color: PAL.storm.main, core: PAL.storm.core, branches: 0, segs: 8 });
        G.dealDamage(nx, S.power * 0.3, 'bolt', { small: true, quiet: true, pal: PAL.storm });
        cur = nx;
      }
    }
  }
  update(dt) {
    const H = this.G.hero;
    if (this.lv('rage')) H.stats.might = 1 + 0.7 * clamp(1 - H.hp / H.stats.maxHp, 0, 1);
    this.basic.update(dt);
    for (const a of this.autos) a.update(dt);
  }
  // between islands: drop lingering zones and totems
  clearIsland() { for (const a of this.autos) if (a.clear) a.clear(); }
  dispose() { for (const a of this.autos) a.dispose(); this.autos.length = 0; }
}
