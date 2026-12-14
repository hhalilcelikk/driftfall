import * as THREE from 'three';
import { cloneRoot } from './assets.js';
import { styleInstance, setFlash, setTint } from './materials.js';
import { C, SHAPE, CURVE, DECAL } from './vfx.js';
import { PAL, explode } from './combat.js';
import { BossBrain } from './bosses.js';
import { FOE_TYPES, AI, POSES, ON_DEATH } from './foes.js';
import { findNode, damp, angleDamp, clamp, lerp, rand, randi, TAU, chance, pick } from './util.js';

export const TYPES = {
  mite:     { key: 'mite', cost: 1, root: 'Mite', hp: 36, speed: 4.8, hop: true, radius: 0.55, scale: 1.3, dmg: 8, tele: 0.75, fall: 0.36, shake: 0.05, landR: 1.1, mass: 1, shadowR: 0.9, cast: false, hitH: 0.9, xp: [0, 1], gold: 0.06 },
  ravager:  { key: 'ravager', cost: 3, root: 'Ravager', hp: 140, speed: 3.1, radius: 0.95, scale: 1.3, dmg: 12, tele: 0.95, fall: 0.42, shake: 0.16, landR: 2.2, mass: 2.6, shadowR: 1.5, cast: true, hitH: 2.2, lunge: true, xp: [1, 1], gold: 0.25 },
  wisp:     { key: 'wisp', cost: 2, root: 'Wisp', hp: 70, speed: 3.2, radius: 0.7, scale: 1.2, dmg: 10, tele: 0.85, fall: 0.4, shake: 0.06, landR: 1.4, mass: 1.2, shadowR: 1.0, cast: false, hitH: 2.4, ranged: true, float: true, xp: [0, 2], gold: 0.15 },
  spitter:  { key: 'spitter', cost: 2.6, root: 'Wisp', hp: 95, speed: 2.2, radius: 0.8, scale: 1.4, dmg: 9, tele: 0.85, fall: 0.4, shake: 0.08, landR: 1.5, mass: 1.6, shadowR: 1.1, cast: false, hitH: 2.6, ranged: true, radial: true, float: true, xp: [1, 1], gold: 0.2, tint: [0.25, 0.9, 0.7] },
  colossus: { key: 'colossus', cost: 8, root: 'Colossus', hp: 620, speed: 2.4, radius: 1.65, scale: 1.25, dmg: 18, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, mass: 8, shadowR: 2.6, cast: true, hitH: 3.6, slam: true, big: true, xp: [2, 2], gold: 1 },
};
Object.assign(TYPES, FOE_TYPES);
const PARTS = ['Body', 'Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR', 'LegFL', 'LegFR', 'LegBL', 'LegBR', 'Tentacles'];
const RIM = [0.66, 0.13, 0.52];
const RIM_ELITE = [1.1, 0.75, 0.2];
const FLASH = new THREE.Color(1.0, 0.86, 0.95);
const DEATH = new THREE.Color(1.1, 0.25, 0.75);
const ICE = new THREE.Color(0.5, 0.85, 1.3);
const POISON = new THREE.Color(0.55, 0.35, 0.8);
let NEXT_ID = 1;

const _nav = { x: 0, z: 0 };

export class Enemies {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.dying = [];
    this.pool = {};
    for (const k in TYPES) this.pool[k] = [];
    this.kills = 0;
    this.next = 1.5;
    this.cap = 95;
    this.enabled = false;
    this.events = [];
    this.bosses = [];
    this.hazards = [];
    this.brain = new BossBrain(this);
    for (const [k, n] of [['mite', 24], ['ravager', 8], ['wisp', 8], ['spitter', 6], ['colossus', 4]]) {
      for (let i = 0; i < n; i++) {
        const rig = this._make(TYPES[k]);
        rig.model.position.set(6000 + i * 5, 0, 6000);
        this.pool[k].push(rig);
      }
    }
  }
  hidePool() { for (const k in this.pool) for (const r of this.pool[k]) r.model.visible = false; }
  // build a few of a world's monsters ahead of time so the first wave doesn't hitch
  prewarm(keys, n = 6) {
    for (const k of keys) {
      const T = TYPES[k];
      if (!T || !this.G.assets.roots[T.root]) continue;
      for (let i = this.pool[k].length; i < (T.big ? 2 : n); i++) {
        const rig = this._make(T);
        rig.model.position.set(6000 + i * 5, 0, 6000);
        rig.model.visible = false;
        this.pool[k].push(rig);
      }
    }
  }

  _make(type) {
    const G = this.G;
    const m = cloneRoot(G.assets, type.root);
    m.scale.setScalar(type.scale);
    const mats = styleInstance(m, { rim: RIM, rimPow: 2.4, hit: true, cast: type.cast });
    // monster cores and eyes glow, but quieter than the hero's effects
    for (const mt of mats) if (mt.userData.uniforms.uGlow.value > 0) mt.userData.uniforms.uGlow.value *= 0.55;
    const P = n => findNode(m, n);
    const parts = {};
    for (const n of type.parts || PARTS) parts[n] = P(n);
    const base = {};
    for (const [k, v] of Object.entries(parts)) if (v) base[k] = v.position.clone();
    G.scene.add(m);
    return { model: m, mats, parts, base };
  }
  _rim(e, rgb) { for (const m of e.mats) if (m.userData.uniforms) m.userData.uniforms.uRim.value.setRGB(...rgb); }

  spawn(key, x, z, delay = 0, o = {}) {
    const G = this.G, type = TYPES[key];
    const rig = (this.pool[key] || (this.pool[key] = [])).pop() || this._make(type);
    const R = G.run || {};
    const scale = type.scale * (o.scale || 1);
    // bosses carry their own HP (scaled by section only); the rest scale with the island
    const hp = o.boss ? o.hp * (R.sectMul || 1) : (o.hp || type.hp * (o.elite ? (key === 'mite' ? 10 : 6) : 1)) * (R.hpMul || 1);
    const e = {
      id: NEXT_ID++, type, ...rig, scale,
      pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), knock: new THREE.Vector3(),
      hp, maxHp: hp, alive: true, landed: false, state: 'wait', t: -delay,
      flash: 0, freeze: 0, burn: null, stun: 0, slowK: 1, slowT: 0, blind: 0, lift: 0,
      radius: type.radius * scale, hitH: type.hitH * scale / type.scale,
      dmgMul: (R.dmgMul || 1) * (o.elite ? 1.1 : 1) * (o.boss ? 0.85 : 1), facing: rand(0, TAU), phase: rand(0, TAU), atkCd: rand(1.4, 2.8), spin: rand(0, TAU),
      decal: null, shadow: null, wob: rand(0, TAU), elite: !!o.elite, boss: o.boss || null, wander: rand(0, TAU),
      hopT: rand(0.1, 0.9), hopping: false, hopY: 0,
      mass: type.mass * (o.elite ? 2 : 1) * (o.boss ? 6 : 1),
    };
    e.model.visible = false;
    e.model.position.set(x, 0, z);
    e.model.scale.setScalar(scale);
    setFlash(e.mats, 0); setTint(e.mats, ICE, 0);
    this._rim(e, e.elite || e.boss ? RIM_ELITE : (type.tint || (R.biome && R.biome.enemyRim) || RIM));
    for (const m of e.mats) m.userData.uniforms.uGlowBoost.value = e.elite || e.boss ? 1.6 : 1;
    this.list.push(e);
    return e;
  }

  // a posed, harmless monster for the world map; it is not part of the fight
  puppet(key, x, z, { scale = 1, boss = false, world = null } = {}) {
    const T = TYPES[key];
    const rig = (this.pool[key] || (this.pool[key] = [])).pop() || this._make(T);
    const s = T.scale * scale;
    const e = {
      id: NEXT_ID++, type: T, ...rig, scale: s, pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), knock: new THREE.Vector3(),
      facing: 0, phase: rand(0, TAU), wob: rand(0, TAU), state: 'idle', t: 0, lift: 0, hopY: 0, flash: 0, castK: 0, freeze: 0,
      elite: false, boss: boss ? { rage: false } : null, landed: true, alive: true, radius: T.radius * s, hitH: T.hitH * s / T.scale,
    };
    e.model.visible = true;
    e.model.position.set(x, 0, z);
    e.model.scale.setScalar(s);
    setFlash(e.mats, 0); setTint(e.mats, ICE, 0);
    this._rim(e, boss ? RIM_ELITE : (T.tint || (world && world.enemyRim) || RIM));
    for (const m of e.mats) m.userData.uniforms.uGlowBoost.value = boss ? 1.5 : 1;
    return e;
  }
  unpuppet(e) {
    e.model.visible = false;
    e.model.position.set(6000, 0, 6000);
    (this.pool[e.type.key] || (this.pool[e.type.key] = [])).push({ model: e.model, mats: e.mats, parts: e.parts, base: e.base });
  }

  spawnBoss(cfg, x, z) {
    const e = this.spawn(cfg.model || 'colossus', x, z, 0.4, { scale: cfg.scale, hp: cfg.hp, boss: { pending: true } });
    this.brain.init(e, cfg);
    this.bosses.push(e);
    this.G.hud.boss(this.bosses);
    return e;
  }

  // ---------------------------------------------------------------- queries
  nearest(x, z, maxD, exclude = null) {
    let best = null, bd = maxD * maxD;
    for (const e of this.list) {
      if (!e.landed || (exclude && exclude.has(e.id))) continue;
      const d = (e.pos.x - x) ** 2 + (e.pos.z - z) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  nearestN(x, z, maxD, n) {
    const out = [];
    for (const e of this.list) {
      if (!e.landed) continue;
      const d = (e.pos.x - x) ** 2 + (e.pos.z - z) ** 2;
      if (d < maxD * maxD) out.push({ e, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, n).map(o => o.e);
  }
  queryRadius(x, z, r) {
    const out = [];
    for (const e of this.list) if (e.landed && Math.hypot(e.pos.x - x, e.pos.z - z) < r + e.radius) out.push(e);
    return out;
  }
  queryArc(p, yaw, arc, range) {
    const out = [];
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const e of this.list) {
      if (!e.landed) continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      if (arc >= TAU - 0.01 || d < 0.7) { out.push(e); continue; }
      const ang = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1));
      if (ang <= arc / 2 + Math.atan(e.radius / Math.max(d, 0.1))) out.push(e);
    }
    return out;
  }

  // ---------------------------------------------------------------- combat
  damage(e, amount, { knock = 0, dir = null, color = null, crit = false, small = false, stun = 0, noKnock = false, pal = PAL.steel, quiet = false } = {}) {
    if (!e.alive || !e.landed) return;
    const G = this.G;
    e.hp -= amount;
    e.flash = Math.max(e.flash, small ? 0.18 : e.type.big || e.boss ? 0.28 : 0.45);
    if (knock && dir && !noKnock) e.knock.addScaledVector(dir, knock / Math.sqrt(e.mass));
    if (stun) e.stun = Math.max(e.stun, stun * (e.type.big || e.boss ? 0.3 : e.elite ? 0.5 : 1));
    const h = e.hitH * 0.9 + e.lift;
    const show = crit ? 0.9 : quiet ? 0.12 : small ? 0.3 : 0.6;
    if (Math.random() < show) G.hud.number({ x: e.pos.x, y: h, z: e.pos.z }, amount, color || (crit ? '#ffd36b' : small ? '#b9c4ce' : '#eef1f5'), crit ? 0.95 : small ? 0.58 : 0.7);
    if (e.hp <= 0) this.kill(e);
  }
  burn(e, dps, dur, src = 'burn', kind = 'fire') {
    if (!e.alive) return;
    if (e.burn && e.burn.dps > dps) { e.burn.t = Math.max(e.burn.t, dur); return; }
    e.burn = { dps, t: dur, acc: 0, src, kind };
  }
  poison(e, dps, dur) {
    if (!e.alive) return;
    if (!e.poison) e.poison = { dps: 0, t: 0, acc: 0, n: 0 };
    const P = e.poison;
    if (P.n < 5) { P.dps += dps; P.n++; }
    P.t = Math.max(P.t, dur);
  }
  freeze(e, dur) { if (e.alive) e.freeze = Math.max(e.freeze, dur * (e.type.big || e.boss ? 0.4 : e.elite ? 0.6 : 1)); }
  slow(e, k, dur) { if (!e.alive) return; e.slowK = Math.min(e.slowT > 0 ? e.slowK : 1, k); e.slowT = Math.max(e.slowT, dur); }
  push(e, dir, force) { e.knock.addScaledVector(dir, force / Math.sqrt(e.mass)); }

  // a monster's own warnings on the ground (lanes, fuses) go with it when it dies or the island ends
  _dropTelegraphs(e) {
    const fx = this.G.fx;
    if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
    if (e.fuseDec) { fx.releaseDecal(e.fuseDec); e.fuseDec = null; }
    if (e.lanes) { for (const L of e.lanes) fx.releaseDecal(L.dec); e.lanes = null; }
    // the later worlds' monsters keep any other ground marks in e.decals, and may tidy up after themselves
    if (e.decals) { for (const d of e.decals) fx.releaseDecal(d); e.decals.length = 0; }
    if (e.type.onDrop) { try { e.type.onDrop(this, e); } catch (err) { console.error(err); } }
  }

  kill(e) {
    const G = this.G, fx = G.fx;
    e.alive = false; e.landed = false; e.state = 'dying'; e.t = 0;
    const i = this.list.indexOf(e);
    if (i >= 0) this.list.splice(i, 1);
    this.dying.push(e);
    this.kills++;
    if (G.run) G.run.kills = (G.run.kills || 0) + 1;
    const big = e.type.big || e.boss, k = big ? 2.2 * e.scale / e.type.scale : e.type.key === 'ravager' ? 1.4 : 1;
    const p = { x: e.pos.x, y: (e.type.float ? 1.5 : big ? 1.8 : 0.7 * k) + e.lift, z: e.pos.z };
    const pal = PAL[e.type.pal] || PAL.enemy;
    if (e.type.onDeath && ON_DEATH[e.type.onDeath]) ON_DEATH[e.type.onDeath](this, e);
    this._dropTelegraphs(e);
    // marked attacks it owns that have not landed yet are called off (bosses do this in _bossDown)
    if (!e.boss && G.hazards) G.hazards.dropOwner(e);
    fx.glow(p, 0.9 * k, pal.main, 0.18, 0.55);
    fx.spark(p, Math.round(7 * k), pal.main, { speed: 7 * Math.sqrt(k), up: 4, size: 0.05, life: 0.4 });
    fx.smoke(p, Math.round(2 + 1.5 * k), { size: 0.55 * k, spread: 0.3 * k, rise: 0.9, opacity: 0.55, life: 1.0, color: [0.05, 0.015, 0.05] });
    // (a monster type can choose its own stain and debris: splat rgba, bits / chunks debris kinds, or null for none)
    fx.splat(e.pos.x, e.pos.z, 0.55 * k + 0.35, e.type.splat || [0.11, 0.018, 0.1, 0.8], 7);
    if (e.type.bits !== null) fx.debris(e.type.bits || 'bit', p, Math.round(2 + 2 * k), { speed: 4, up: 5, scale: 0.14, life: 4 });
    if (e.type.chunks !== null && e.type.key !== 'mite' && (!e.type.float || e.type.chunks)) fx.debris(e.type.chunks || 'chitin', p, Math.round(3 * k), { speed: 4, up: 5, scale: 0.12 * Math.sqrt(k), life: 3 });
    if (big) {
      fx.debris('rock', e.pos, 16, { speed: 7, up: 9, scale: 0.22 });
      fx.shock(e.pos, 5 * k / 2, pal.main, { life: 0.45, thick: 0.08, color2: pal.core });
      G.shake(0.4); G.hitstop(0.07);
      G.world.grassWave(e.pos.x, e.pos.z, 1.2);
      fx.light(p.x, p.y + 0.6, p.z, pal.main, 8, 9, 0.3);
    } else if (k > 1 || e.elite) fx.light(p.x, p.y + 0.6, p.z, pal.main, 3, 5, 0.2);
    G.audio.play('death', k);
    G.pickups.dropFrom(e);
    if (e.boss) this._bossDown(e);
    if (G.runner) G.runner.onKill(e);
  }

  _bossDown(e) {
    const G = this.G;
    this.bosses = this.bosses.filter(b => b !== e);
    G.hud.boss(this.bosses);
    for (const hz of this.hazards) if (hz.owner === e) hz.dead = true;
    this.brain.dropOwned(e);
    if (G.runner) G.runner.onBossDown(e);
  }
  _spot(P, dist) {
    const poly = this.G.world.poly;
    for (let i = 0; i < 40; i++) {
      const a = rand(0, TAU);
      const x = P.x + Math.cos(a) * dist, z = P.z + Math.sin(a) * dist;
      if (poly.contains(x, z) && poly.nearest(x, z).d > 2.2 && !this.G.world.obstacleAt(x, z, 1.2)) return { x, z };
    }
    for (let i = 0; i < 40; i++) {
      const q = poly.randomPoint(Math.random, 2.5);
      if (Math.hypot(q.x - P.x, q.z - P.z) > 5 && !this.G.world.obstacleAt(q.x, q.z, 1.2)) return q;
    }
    return poly.randomPoint(Math.random, 2.5);
  }
  _near(c, r) {
    const poly = this.G.world.poly;
    for (let i = 0; i < 20; i++) {
      const a = rand(0, TAU), d = Math.sqrt(Math.random()) * r;
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (poly.contains(x, z) && poly.nearest(x, z).d > 1.2 && !this.G.world.obstacleAt(x, z, 1.0)) return { x, z };
    }
    return c;
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const G = this.G, fx = G.fx, H = G.hero;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      e.t += dt;
      switch (e.state) {
        case 'wait':
          if (e.t >= 0) {
            e.state = 'tele'; e.t = 0;
            const big = e.boss || e.type.big;
            e.decal = fx.decal(DECAL.telegraph, e.pos.x, e.pos.z, e.type.landR * e.scale / e.type.scale, {
              color: e.elite || e.boss ? [1.3, 0.75, 0.15] : [1.3, 0.14, 0.5], color2: e.elite || e.boss ? [1.6, 1.2, 0.5] : [1.6, 0.6, 1.1], manual: true, pull: 1.1, gain: 0.55,
            });
            if (big) G.audio.play('warn');
          }
          break;
        case 'tele': {
          const tele = e.type.tele * (e.boss ? 1.6 : 1);
          const k = e.t / tele;
          if (e.decal) e.decal.u.uAge.value = Math.min(1, k);
          const fall = e.type.fall * (e.boss ? 1.3 : 1);
          const fallStart = tele - fall;
          if (e.t >= fallStart) {
            const f = clamp((e.t - fallStart) / fall, 0, 1);
            const y = 30 * (1 - f * f);
            e.model.visible = true;
            e.model.position.set(e.pos.x, y + (e.type.float ? 0.5 : 0), e.pos.z);
            const st = 1 + 0.35 * f;
            e.model.scale.set(e.scale / Math.sqrt(st), e.scale * st, e.scale / Math.sqrt(st));
            e.model.rotation.set(0, e.facing, 0);
            this._pose(e, 0, 0);
            const cy = y + e.hitH * 0.5;
            fx.add.emit(e.pos.x, cy, e.pos.z, 0, -30, 0, 0.1, e.boss ? 2 : e.type.big ? 1.2 : 0.6, 0.25, [1.3, 0.2, 0.8, 0.8], null, SHAPE.glow, CURVE.out);
            fx.pm.emit(e.pos.x + rand(-0.3, 0.3), cy + 0.8, e.pos.z + rand(-0.3, 0.3), 0, 1.5, 0, 0.45, e.type.big ? 1.1 : 0.55, 1.2, [0.05, 0.02, 0.06, 0.5], null, SHAPE.puff, CURVE.out, 1, 0, 0, rand(-1, 1));
          }
          if (e.t >= tele) this._land(e);
          break;
        }
        case 'land': {
          const k = clamp(e.t / 0.35, 0, 1);
          const sq = k < 0.3 ? lerp(0.6, 1.18, k / 0.3) : lerp(1.18, 1.0, (k - 0.3) / 0.7);
          e.model.scale.set(e.scale * (2 - sq) ** 0.5, e.scale * sq, e.scale * (2 - sq) ** 0.5);
          if (k >= 1) { e.state = 'chase'; e.t = 0; e.model.scale.setScalar(e.scale); }
          this._move(e, dt, 0);
          this._place(e, dt, 0);
          break;
        }
        default:
          this._ai(e, dt);
      }
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const e = this.dying[i];
      e.t += dt;
      const dur = e.boss ? 0.6 : 0.2;
      const k = e.t / dur;
      setFlash(e.mats, Math.max(0, 0.6 - k * 0.6), DEATH);
      e.model.scale.setScalar(e.scale * Math.max(0.01, 1 - k * k));
      if (k >= 1) {
        e.model.visible = false;
        if (e.shadow) { fx.releaseDecal(e.shadow); e.shadow = null; }
        this.dying.splice(i, 1);
        (this.pool[e.type.key] || (this.pool[e.type.key] = [])).push({ model: e.model, mats: e.mats, parts: e.parts, base: e.base });
      }
    }
    this._hazards(dt);
    this.brain.updateHazards(dt);
  }

  _land(e) {
    const G = this.G, fx = G.fx, T = e.type, H = G.hero;
    e.state = 'land'; e.t = 0; e.landed = true;
    if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
    e.model.position.set(e.pos.x, 0, e.pos.z);
    if (!T.cast) e.shadow = fx.decal(DECAL.shadow, e.pos.x, e.pos.z, T.shadowR * e.scale / T.scale, { manual: true, follow: e.pos, y: 0.03, pull: 0.15, alpha: 0.8 });
    const k = (e.boss ? 3 : T.big ? 2.2 : T.key === 'ravager' ? 1.4 : 1) * (e.elite ? 1.2 : 1);
    const landR = T.landR * e.scale / T.scale;
    const pal = PAL.enemy;
    fx.shock(e.pos, landR * 1.25, pal.main, { life: 0.36, thick: 0.08, color2: pal.core });
    fx.dust(e.pos, Math.round(6 + 4 * k), 0.5 * k, { size: 0.5 * k, speed: 4.5 * k, opacity: 0.4, life: 0.7 });
    fx.spark({ x: e.pos.x, y: 0.3, z: e.pos.z }, Math.round(6 * k), pal.main, { speed: 7 * Math.sqrt(k), up: 3, size: 0.05, life: 0.35 });
    if (k > 1.3) {
      fx.debris('rock', e.pos, Math.round(5 * k), { speed: 4 * k, up: 6, scale: 0.12 * Math.sqrt(k) });
      fx.scorch(e.pos.x, e.pos.z, landR * 0.7, 8, [0.02, 0.008, 0.02, 0.6]);
      fx.light(e.pos.x, 1.2, e.pos.z, pal.main, 3 * k, 5 * k, 0.25);
    }
    if (e.boss) { fx.dome(e.pos.x, e.pos.z, { radius: landR * 1.2, life: 0.4, color: pal.main, core: pal.core }); fx.lava(e.pos.x, e.pos.z, landR, 3, [1.3, 0.25, 0.7], [0.2, 0.02, 0.12]); }
    G.world.grassWave(e.pos.x, e.pos.z, 0.5 * k);
    G.shake(T.shake * (e.boss ? 2 : 1) * (H.pos.distanceTo(e.pos) < 12 ? 1 : 0.4));
    G.audio.play('land', Math.min(2.5, k * 0.7));
    if (H.pos.distanceTo(e.pos) < landR + H.radius) H.hurt(Math.round(T.dmg * 1.2 * e.dmgMul), e.pos);
  }

  _move(e, dt, speed, keepVel = false) {
    const G = this.G, H = G.hero;
    const slow = (e.freeze > 0 ? 0.25 : 1) * (e.slowT > 0 ? e.slowK : 1);
    let dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    let tx = 0, tz = 0;
    // negative speed backs away from the hero: the later worlds' ranged monsters keep their
    // distance (Mossfall's stand their ground, as they always have)
    if (speed < 0 && !e.type.ai) speed = 0;
    if (speed !== 0 && e.stun <= 0) {
      let ux = dx / d, uz = dz / d;
      const W = G.world;
      // obstacles in the way, or no headway for a while: follow the flow field for our body size
      let pathing = false;
      if (W.colliders.length && !e.type.float && !(e.blind > 0) && speed > 0) {
        e.navT = (e.navT || 0) - dt;
        e.stuckT = (e.stuckT || 0) + dt;
        if (e.stuckT > 1.2) {
          // less than half a metre closer in 1.2 s while chasing: treat as stuck
          if (e.lastD !== undefined && e.lastD - d < 0.5 && d > 2.5) e.forceNav = 1.6;
          e.lastD = d; e.stuckT = 0;
        }
        e.forceNav = Math.max(0, (e.forceNav || 0) - dt);
        if (e.navT <= 0) { e.navT = rand(0.15, 0.3); e.detour = d > 1.5 && W.blocked(e.pos.x, e.pos.z, H.pos.x, H.pos.z, e.radius); }
        if ((e.detour || e.forceNav > 0) && W.navDir(e.pos.x, e.pos.z, e.radius, _nav)) { ux = _nav.x; uz = _nav.z; pathing = true; }
      }
      if (!pathing && e.steer) {
        const c = Math.cos(e.steer), sn = Math.sin(e.steer);
        const rx = ux * c - uz * sn, rz = ux * sn + uz * c;
        ux = rx; uz = rz;
      }
      e.pathing = pathing;
      if (!pathing) {
        if (e.blind > 0) { e.wander += rand(-3, 3) * dt; ux = Math.cos(e.wander); uz = Math.sin(e.wander); }
        else if (e.type.key === 'mite') {
          const w = Math.sin(G.time * 4 + e.wob) * 0.45;
          const lx = -uz, lz = ux;
          ux += lx * w; uz += lz * w;
          const L = Math.hypot(ux, uz); ux /= L; uz /= L;
        }
      }
      // steer around obstacles standing between us and the hero (the flow field already does)
      if (!pathing && speed > 0 && W.colliders.length) {
        const ahead = 2.8;
        let best = null, bt = 1e9;
        for (const c of W.colliders) {
          const rx = c.x - e.pos.x, rz = c.z - e.pos.z;
          const t = rx * ux + rz * uz;
          if (t < -c.r || t > ahead + c.r || t > d) continue;
          const px = rx - ux * t, pz = rz - uz * t, rr = c.r + e.radius + 0.25;
          if (px * px + pz * pz > rr * rr) continue;
          if (t < bt) { bt = t; best = { c, px, pz }; }
        }
        if (best) {
          let sx = -best.px, sz = -best.pz, L = Math.hypot(sx, sz);
          if (L < 0.05) { const sd = e.id % 2 ? 1 : -1; sx = -uz * sd; sz = ux * sd; L = 1; }
          const w = 1.6 * (1 - Math.min(1, Math.max(0, bt) / (ahead + best.c.r)) * 0.6);
          ux += sx / L * w; uz += sz / L * w;
          const L2 = Math.hypot(ux, uz) || 1; ux /= L2; uz /= L2;
        }
      }
      tx = ux * speed * slow; tz = uz * speed * slow;
    }
    if (!keepVel) {
      e.vel.x = damp(e.vel.x, tx, 6, dt);
      e.vel.z = damp(e.vel.z, tz, 6, dt);
    }
    e.knock.multiplyScalar(Math.exp(-7 * dt));
    e.pos.x += (e.vel.x + e.knock.x) * dt;
    e.pos.z += (e.vel.z + e.knock.z) * dt;
    for (const o of this.list) {
      if (o === e || !o.landed) continue;
      const sx = e.pos.x - o.pos.x, sz = e.pos.z - o.pos.z;
      const md = e.radius + o.radius;
      const ds = sx * sx + sz * sz;
      if (ds < md * md && ds > 1e-6) {
        const dd = Math.sqrt(ds), push = (md - dd) * 0.5;
        const wE = o.mass / (o.mass + e.mass);
        e.pos.x += sx / dd * push * wE * 1.6; e.pos.z += sz / dd * push * wE * 1.6;
      }
    }
    // ghosts drift through rocks and over pools; everything stays on the island
    if (e.type.ghost) { if (G.world.poly) G.world.poly.clampInside(e.pos, e.radius * 0.6); }
    else G.world.resolve(e.pos, e.radius);
    if (speed !== 0 && e.stun <= 0 && e.blind <= 0) {
      // face the way it walks when going round something, otherwise face the hero
      const vx = e.pathing ? e.vel.x : dx, vz = e.pathing ? e.vel.z : dz;
      e.facing = angleDamp(e.facing, Math.atan2(vx, vz), e.type.big ? 3 : 8, dt);
    }
    return d;
  }

  _status(e, dt) {
    const G = this.G, fx = G.fx;
    e.flash = Math.max(0, e.flash - dt * 7);
    e.stun = Math.max(0, e.stun - dt);
    e.blind = Math.max(0, e.blind - dt);
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowK = 1; }
    e.atkCd -= dt;
    if (e.freeze > 0) {
      e.freeze -= dt;
      setTint(e.mats, ICE, Math.min(0.8, e.freeze * 2));
      if (Math.random() < dt * 5) fx.motes({ x: e.pos.x, y: 0.4, z: e.pos.z }, 1, PAL.frost.main, { radius: e.radius, rise: 0.8, life: 0.7, size: 0.05 });
    } else if (e.blind > 0) setTint(e.mats, POISON, 0.45);
    else setTint(e.mats, ICE, 0);
    if (e.burn) {
      e.burn.t -= dt; e.burn.acc += dt;
      const bleed = e.burn.kind === 'bleed';
      if (bleed) { if (Math.random() < dt * 8) fx.spark({ x: e.pos.x, y: 0.4 + e.hitH * 0.5, z: e.pos.z }, 1, [1.2, 0.08, 0.15], { speed: 2, up: 1, size: 0.05, life: 0.4, grav: 14 }); }
      else if (Math.random() < dt * 9) fx.fire({ x: e.pos.x, y: 0.3 + e.lift, z: e.pos.z }, 1, { size: 0.45 * Math.min(2.5, e.scale), spread: e.radius * 0.5, rise: 2.2, life: 0.45, hot: [1.3, 0.45, 0.1], heat: 0.22, opacity: 0.45 });
      if (e.burn.acc >= 0.5) {
        e.burn.acc = 0;
        const d = Math.max(1, Math.round(e.burn.dps * 0.5 * G.hero.stats.might));
        G.run.damage[e.burn.src] = (G.run.damage[e.burn.src] || 0) + Math.min(d, Math.max(0, e.hp));
        this.damage(e, d, { color: bleed ? '#ff5a6e' : '#ff9d4d', small: true, quiet: true });
      }
      if (e.burn && e.burn.t <= 0) e.burn = null;
    }
    if (e.poison && e.alive) {
      const P = e.poison;
      P.t -= dt; P.acc += dt;
      if (Math.random() < dt * 6) fx.add.emit(e.pos.x + rand(-0.3, 0.3), 0.5 + e.lift + rand(0, e.hitH * 0.5), e.pos.z + rand(-0.3, 0.3), 0, 1.2, 0, 0.5, 0.12, 0.02, [0.35, 1.2, 0.3, 0.8], null, SHAPE.glow, CURVE.out);
      if (P.acc >= 0.5) {
        P.acc = 0;
        const d = Math.max(1, Math.round(P.dps * 0.5));
        G.run.damage.poison = (G.run.damage.poison || 0) + Math.min(d, Math.max(0, e.hp));
        this.damage(e, d, { color: '#9aff8a', small: true, quiet: true });
      }
      if (e.poison && e.poison.t <= 0) e.poison = null;
    }
    return e.alive;
  }

  _ai(e, dt) {
    const G = this.G, fx = G.fx, H = G.hero, T = e.type;
    if (!this._status(e, dt)) return;
    if (e.boss) { this.brain.update(e, dt); return; }
    const dP = e.pos.distanceTo(H.pos);
    if (T.ai && AI[T.ai]) { AI[T.ai](this, e, dt, dP); return; }
    let speed = T.speed * (e.elite ? 1.08 : 1);
    if (e.state === 'chase' && e.stun <= 0 && e.blind <= 0 && !H.dead) {
      if (T.lunge && e.atkCd <= 0 && dP < 7.5 && dP > 2) {
        e.state = 'windup'; e.t = 0;
        e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
        // the strip shows exactly the lane the body sweeps: stand outside it and the lunge misses
        e.lungeHit = e.radius + H.radius * 0.5;
        const L = 16 * 0.34 + e.lungeHit;
        const mid = e.pos.clone().addScaledVector(e.lungeDir, L / 2);
        e.decal = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: [1.3, 0.16, 0.5], color2: [1.6, 0.6, 1.1], manual: true, rot: Math.atan2(e.lungeDir.x, e.lungeDir.z) + Math.PI / 2, sx: L / 2, sz: e.lungeHit, pull: 1.0, gain: 0.55 });
      } else if (T.slam && e.atkCd <= 0 && dP < 4.6) {
        e.state = 'slamWind'; e.t = 0;
        e.decal = fx.telegraph(e.pos.x, e.pos.z, 4.4, 1, [1.3, 0.16, 0.5], [1.7, 0.7, 1.2], true);
        G.audio.play('warn');
      } else if (T.ranged && e.atkCd <= 0 && dP < 15) {
        e.state = 'charge'; e.t = 0;
      }
    }
    if (T.hop && e.state === 'chase') {
      // mites close in with short hops and rest in between: the window to stand and shoot
      e.hopT -= dt;
      if (e.hopping) {
        speed *= 1.35;
        e.hopY = Math.sin(Math.PI * clamp(1 - e.hopT / 0.34, 0, 1)) * 0.42;
        if (e.hopT <= 0) { e.hopping = false; e.hopT = rand(0.55, 0.85); e.hopY = 0; }
      } else {
        speed *= 0.1;
        if (e.hopT <= 0) { e.hopping = true; e.hopT = 0.34; }
      }
    } else e.hopY = 0;
    if (T.ranged) {
      // keep a mid range, strafe, shoot
      if (e.state === 'charge') {
        speed = 0;
        if (Math.random() < 0.5) fx.add.emit(e.pos.x + rand(-0.6, 0.6), 1.5 + rand(-0.4, 0.4), e.pos.z + rand(-0.6, 0.6), 0, 0, 0, 0.3, 0.06, 0.02, [...PAL.enemy.core, 1], null, SHAPE.glow, CURVE.inout);
        if (e.t > 0.55) {
          e.state = 'chase'; e.t = 0; e.atkCd = T.radial ? rand(2.8, 3.6) : rand(2.4, 3.2);
          if (T.radial) {
            const n = e.elite ? 10 : 6;
            e.spin += 0.35;
            for (let i = 0; i < n; i++) {
              const a = e.spin + (i / n) * TAU;
              G.proj.spawn({ kind: 'orb', team: 'enemy', pos: new THREE.Vector3(e.pos.x, 1.4, e.pos.z), vel: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(5.6), life: 3.6, radius: 0.35, dmg: Math.round(T.dmg * e.dmgMul), pal: PAL.enemy, y: 1.4 });
            }
          } else {
            const n = e.elite ? 3 : 1;
            for (let i = 0; i < n; i++) {
              const a = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z) + (i - (n - 1) / 2) * 0.32;
              G.proj.spawn({ kind: 'orb', team: 'enemy', pos: new THREE.Vector3(e.pos.x, 1.4, e.pos.z), vel: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(7.5), life: 3.2, radius: 0.35, dmg: Math.round(T.dmg * e.dmgMul), pal: PAL.enemy, y: 1.4 });
            }
          }
          fx.glow({ x: e.pos.x, y: 1.5, z: e.pos.z }, 1.3, PAL.enemy.main, 0.15, 0.6);
          G.audio.play('orb');
        }
      } else if (T.radial) speed = dP < 6 ? -T.speed * 0.6 : dP < 11 ? 0.1 * T.speed : T.speed;
      else if (dP < 5.5) speed = -T.speed * 0.8;
      else if (dP < 9) speed = 0.15 * T.speed;
    }
    if (e.state === 'windup') {
      speed = 0;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.7);
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (e.t >= 0.7) { e.state = 'lunge'; e.t = 0; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('dash'); }
    } else if (e.state === 'lunge') {
      speed = 0;
      e.vel.copy(e.lungeDir).multiplyScalar(16 * (e.freeze > 0 ? 0.3 : 1));
      if (Math.random() < 0.5) fx.dust(e.pos, 1, 0.2, { size: 0.45, speed: 1, opacity: 0.3, life: 0.5 });
      if (dP < (e.lungeHit || e.radius + H.radius)) H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.pos);
      if (e.t >= 0.34) { e.state = 'recover'; e.t = 0; e.atkCd = rand(2.2, 3.6); }
    } else if (e.state === 'recover') {
      speed = T.speed * 0.25;
      if (e.t >= 0.45) { e.state = 'chase'; e.t = 0; }
    } else if (e.state === 'slamWind') {
      speed = 0;
      if (e.decal) { e.decal.u.uAge.value = Math.min(1, e.t / 0.95); e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); }
      if (e.t >= 0.95) {
        e.state = 'slam'; e.t = 0;
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        this._slam(e, e.pos, 4.4, T.dmg * 1.4);
      }
    } else if (e.state === 'slam') {
      speed = 0;
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.5, 5); }
    }
    const d = this._move(e, dt, speed, e.state === 'lunge');
    if ((e.state === 'chase' || e.state === 'charge') && e.lift <= 0 && !(e.hopY > 0.12) && d < e.radius + H.radius + 0.05 && e.stun <= 0) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
    this._place(e, dt, Math.hypot(e.vel.x, e.vel.z) / T.speed);
  }

  _place(e, dt, run) {
    const T = e.type;
    setFlash(e.mats, e.flash, FLASH);
    const bob = T.float ? 0.35 + Math.sin(this.G.time * 2.2 + e.wob) * 0.18 : 0;
    e.model.position.set(e.pos.x, e.lift + bob + (e.hopY || 0), e.pos.z);
    e.model.rotation.set(0, e.facing, 0);
    e.phase += dt * (3 + Math.abs(run) * T.speed * (T.big ? 1.2 : 2.2) * 0.6) * (e.freeze > 0 ? 0.3 : 1);
    this._pose(e, Math.abs(run), dt);
  }

  _slam(e, p, R, dmg) {
    const G = this.G, H = G.hero, pal = PAL.enemy;
    explode(G, p, R, pal, { fire: false, lava: false, debris: 'rock', smoke: 0.8, light: 1, shake: 1.2, dome: true });
    G.audio.play('land', 2.2);
    if (H.pos.distanceTo(p) < R + H.radius) H.hurt(Math.round(dmg * e.dmgMul), p);
  }

  // ---------------------------------------------------------------- bosses (see bosses.js)
  bossOrbYaw(e, yaw, v, k) {
    this.G.proj.spawn({
      kind: 'orb', team: 'enemy', pos: new THREE.Vector3(e.pos.x + Math.sin(yaw) * e.radius * 0.6, 1.6, e.pos.z + Math.cos(yaw) * e.radius * 0.6),
      vel: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(v), life: 4.5, radius: 0.38,
      dmg: Math.round(e.type.dmg * k * e.dmgMul), pal: PAL[e.type.pal] || PAL.enemy, y: 1.6,
    });
  }
  bossOrb(e, a, v, k) { this.bossOrbYaw(e, a, v, k); }

  _hazards(dt) {
    const G = this.G, fx = G.fx, H = G.hero;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const z = this.hazards[i];
      if (z.kind === 'ring') {
        z.r += z.speed * dt;
        if (!z.ring) z.ring = fx.decal(DECAL.ring, z.x, z.z, 1, { color: PAL.enemy.main, color2: PAL.enemy.core, manual: true, p: [0.05, 0, 0, 0], pull: 0.6, gain: 0.7 });
        z.ring.mesh.scale.set(z.r, 1, z.r);
        z.ring.u.uAge.value = 0.35;
        z.ring.u.uAlpha.value = 1 - z.r / z.max;
        if (Math.random() < 0.8) { const a = rand(0, TAU); fx.dust({ x: z.x + Math.cos(a) * z.r, z: z.z + Math.sin(a) * z.r }, 1, 0.1, { size: 0.5, speed: 1, opacity: 0.3, life: 0.4 }); }
        const d = Math.hypot(H.pos.x - z.x, H.pos.z - z.z);
        if (!z.hit && Math.abs(d - z.r) < 0.65 && !H.dashing && !H.airborne) { if (H.hurt(z.dmg, { x: z.x, z: z.z })) z.hit = true; }
        if (z.r >= z.max || z.dead) { fx.releaseDecal(z.ring); this.hazards.splice(i, 1); }
      } else if (z.kind === 'meteor') {
        z.t += dt;
        const k = clamp(z.t / z.dur, 0, 1);
        const y = 18 * (1 - k);
        fx.glow({ x: z.p.x - 3 * (1 - k), y, z: z.p.z - 2 * (1 - k) }, 1.4, PAL.fire.main, 0.06, 0.6);
        fx.fire({ x: z.p.x - 3 * (1 - k), y, z: z.p.z - 2 * (1 - k) }, 1, { size: 0.7, rise: 0.5, life: 0.4, hot: [1.4, 0.45, 0.1], opacity: 0.5 });
        if (k >= 1) {
          if (z.d) fx.releaseDecal(z.d);
          explode(G, z.p, 2.3, PAL.fire, { fire: true, lava: true, debris: 'rock', shake: 0.6, light: 0.7 });
          G.audio.play('boom');
          if (Math.hypot(H.pos.x - z.p.x, H.pos.z - z.p.z) < 2.3 + H.radius) H.hurt(z.dmg, z.p);
          this.hazards.splice(i, 1);
        } else if (z.dead) { if (z.d) fx.releaseDecal(z.d); this.hazards.splice(i, 1); }
      }
    }
  }

  // ---------------------------------------------------------------- procedural poses
  _pose(e, run, dt) {
    const p = e.parts, ph = e.phase, T = e.type;
    run = clamp(run, 0, 1.3);
    if (T.pose && POSES[T.pose]) { POSES[T.pose](this, e, run, dt); return; }
    if (T.key === 'mite') {
      const a = Math.sin(ph * 1.6) * 0.55 * run, b = Math.abs(Math.cos(ph * 1.6)) * 0.35 * run;
      if (p.LegFL) p.LegFL.rotation.set(0, a, -b);
      if (p.LegBR) p.LegBR.rotation.set(0, a, b);
      if (p.LegFR) p.LegFR.rotation.set(0, -a, b);
      if (p.LegBL) p.LegBL.rotation.set(0, -a, -b);
      if (p.Body) { p.Body.position.y = e.base.Body.y + Math.abs(Math.sin(ph * 1.6)) * 0.05 * run; p.Body.rotation.set(-0.08 * run, 0, Math.sin(ph * 1.6) * 0.08 * run); }
      return;
    }
    if (T.root === 'Wisp') {
      const t = this.G.time + e.wob;
      const charge = e.state === 'charge' ? clamp(e.t / 0.55, 0, 1) : 0;
      if (p.Body) { p.Body.rotation.set(0.12 * Math.sin(t * 1.3) - charge * 0.3, t * 0.4, 0.1 * Math.cos(t * 1.1)); p.Body.scale.set(1 + charge * 0.12, 1 - charge * 0.1 + Math.sin(t * 3) * 0.03, 1 + charge * 0.12); }
      if (p.Tentacles) { p.Tentacles.rotation.set(Math.sin(t * 2.3) * 0.15, t * 0.4, Math.cos(t * 1.9) * 0.15); p.Tentacles.scale.set(1, 1 + Math.sin(t * 4) * 0.08, 1); }
      return;
    }
    if (T.key === 'ravager' || T.pose === 'ravager') {
      let torsoX = 0.15 * run, armX = Math.sin(ph) * 0.5 * run, armZ = 0, legs = Math.sin(ph) * 0.65 * run;
      if (e.state === 'windup') { const k = clamp(e.t / 0.7, 0, 1); torsoX = -0.45 * k; armX = -1.4 * k; armZ = 0.4 * k; legs = 0; }
      if (e.state === 'lunge') { torsoX = 0.7; armX = -1.7; armZ = 0.1; legs = Math.sin(ph * 2.5) * 0.9; }
      if (p.LegL) p.LegL.rotation.set(legs, 0, 0);
      if (p.LegR) p.LegR.rotation.set(-legs, 0, 0);
      if (p.Hips) p.Hips.position.y = e.base.Hips.y + Math.abs(Math.cos(ph)) * 0.06 * run;
      if (p.Torso) p.Torso.rotation.set(torsoX, Math.sin(ph) * 0.12 * run, Math.sin(ph) * 0.05);
      if (p.ArmL) p.ArmL.rotation.set(armX, 0, armZ);
      if (p.ArmR) p.ArmR.rotation.set(e.state === 'chase' ? -armX : armX, 0, -armZ);
      if (p.Head) p.Head.rotation.set(-torsoX * 0.5, 0, 0);
      return;
    }
    let bodyX = 0, armX = Math.sin(ph) * 0.3 * run, legs = Math.sin(ph) * 0.4 * run;
    if (e.state === 'slamWind') { const k = clamp(e.t / 0.95, 0, 1); bodyX = -0.3 * k; armX = -2.7 * k; legs = 0; }
    if (e.state === 'slam') { const k = clamp(e.t / 0.12, 0, 1), r = 1 - clamp((e.t - 0.3) / 0.3, 0, 1); bodyX = lerp(-0.3, 0.45, k) * r; armX = lerp(-2.7, 0.7, k) * r; legs = 0; }
    if (e.castK > 0) { const k = e.castK; bodyX = -0.35 * k; armX = -2.2 * k; legs *= 1 - k; }
    if (p.LegL) p.LegL.rotation.set(legs, 0, 0);
    if (p.LegR) p.LegR.rotation.set(-legs, 0, 0);
    if (p.Body) { p.Body.rotation.set(bodyX + 0.05 * run, 0, Math.sin(ph) * 0.07 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.08 * run; }
    if (p.ArmL) p.ArmL.rotation.set(armX, 0, 0);
    if (p.ArmR) p.ArmR.rotation.set(e.state === 'chase' ? -armX : armX, 0, 0);
    if (p.Head) p.Head.rotation.set(0, Math.sin(this.G.time * 0.8 + e.id) * 0.2, 0);
  }

  pushers(out) {
    const H = this.G.hero;
    out.length = 0;
    if (!H) return out;
    out.push({ x: H.pos.x, z: H.pos.z, r: 1.25, s: 1 });
    const cand = [];
    for (const e of this.list) if (e.landed) cand.push({ e, d: (e.pos.x - H.pos.x) ** 2 + (e.pos.z - H.pos.z) ** 2 });
    cand.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(7, cand.length); i++) { const e = cand[i].e; out.push({ x: e.pos.x, z: e.pos.z, r: e.radius * 1.9, s: 1 }); }
    return out;
  }

  clear() {
    const fx = this.G.fx;
    for (const e of [...this.list, ...this.dying]) {
      e.model.visible = false;
      this._dropTelegraphs(e);
      if (e.shadow) { fx.releaseDecal(e.shadow); e.shadow = null; }
      if (e.boss && e.boss.act) this.brain.cleanup(e);
      (this.pool[e.type.key] || (this.pool[e.type.key] = [])).push({ model: e.model, mats: e.mats, parts: e.parts, base: e.base });
    }
    for (const z of this.hazards) { if (z.ring) fx.releaseDecal(z.ring); if (z.d) fx.releaseDecal(z.d); }
    this.hazards.length = 0;
    this.brain.clear();
    this.list.length = 0; this.dying.length = 0; this.bosses.length = 0;
    this.kills = 0;
  }
}
