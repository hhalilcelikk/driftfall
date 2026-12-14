import * as THREE from 'three';
import { PAL, explode } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp, pick, easeInOut } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, shoot, contact, spotNear } from '../foes.js';
import { predict, faceTo, laneLength, landSpot, bpal } from '../bosses.js';

// =====================================================================================
//  World 6, Sunscorch Dunes: desert ruins under a burning sky.
//  Mummies shamble and lash bandages down a lane, scorpions raise their tails and sting
//  down a lane, sandworms burrow and surface under your feet, dust devils wander in curves
//  leaving slowing sand. The Sphinx asks a riddle (one safe quarter of the island) and
//  stares with two sweeping beams; the Sand Wyrm calls gust lanes and a sinkhole.
// =====================================================================================

const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
const SAND = [0.5, 0.34, 0.16];
const SAFE = [0.2, 1.15, 0.95], SAFE2 = [0.7, 1.7, 1.4];

// ------------------------------------------------------------------ colours
export const PALS = {
  w6sun: { core: [1.6, 1.15, 0.45], main: [1.35, 0.72, 0.14], dark: [0.17, 0.08, 0.02], hex: '#ffd070' },
};

// ------------------------------------------------------------------ monsters and boss models
export const TYPES = {
  w6scorpion: { ...base, key: 'w6scorpion', cost: 2.4, root: 'W6_Scorpion', hp: 100, speed: 2.9, radius: 0.85, scale: 1.3, dmg: 11, hitH: 1.1, tele: 0.85, fall: 0.4, landR: 1.5, mass: 2,
    shadowR: 1.3, ai: 'w6stinger', pose: 'w6scorpion', pal: 'w6sun', xp: [1, 2], gold: 0.3, bits: 'chitin', chunks: 'chitin', splat: [0.2, 0.1, 0.02, 0.75],
    parts: ['Body', 'Tail', 'ClawL', 'ClawR', 'Leg1L', 'Leg2L', 'Leg3L', 'Leg1R', 'Leg2R', 'Leg3R'] },
  w6worm: { ...base, key: 'w6worm', cost: 2.6, root: 'W6_Worm', hp: 105, speed: 2.4, radius: 0.85, scale: 1.3, dmg: 11, hitH: 2.2, tele: 0.9, fall: 0.42, landR: 1.7, mass: 3, shadowR: 1.5,
    cast: true, ai: 'w6burrower', pose: 'w6worm', pal: 'w6sun', xp: [1, 2], gold: 0.3, bits: 'chitin', chunks: 'rock', splat: [0.22, 0.12, 0.03, 0.7], noBreath: true,
    parts: ['Body', 'Head'], onDrop(E, e) { e.zn = null; } },
  w6mummy: { ...base, key: 'w6mummy', cost: 1.7, root: 'W6_Mummy', hp: 62, speed: 1.75, radius: 0.7, scale: 1.3, dmg: 9, hitH: 2.0, tele: 0.8, fall: 0.38, landR: 1.4, mass: 2, shadowR: 1.1,
    ai: 'w6lash', pose: 'w6mummy', pal: 'w6sun', gold: 0.15, onDeath: 'w6curse', bits: 'bit', chunks: null, splat: [0.1, 0.07, 0.03, 0.7],
    parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR', 'Wrap'] },
  w6devil: { ...base, key: 'w6devil', cost: 1.6, root: 'W6_Devil', hp: 52, speed: 3.5, radius: 0.75, scale: 1.25, dmg: 8, hitH: 1.7, float: true, tele: 0.8, fall: 0.38, landR: 1.4, mass: 1,
    shadowR: 1.2, ai: 'w6whirl', pose: 'w6devil', pal: 'w6sun', xp: [0, 2], gold: 0.15, bits: 'bit', chunks: null, splat: [0.2, 0.12, 0.03, 0.5], noBreath: true,
    parts: ['Body', 'Face', 'Ring', 'Ring2'] },
  // bosses (real HP comes from WORLD.bosses)
  w6sphinx: { ...base, key: 'w6sphinx', root: 'W6_Sphinx', hp: 1, speed: 2.6, radius: 1.7, scale: 1.15, dmg: 18, hitH: 3.4, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, mass: 8, shadowR: 3.0,
    cast: true, big: true, pose: 'w6sphinx', pal: 'w6sun', parts: ['Body', 'Head', 'LegFL', 'LegFR', 'LegBL', 'LegBR', 'Tail'] },
  w6wyrm: { ...base, key: 'w6wyrm', root: 'W6_Wyrm', hp: 1, speed: 2.6, radius: 1.5, scale: 1.1, dmg: 18, hitH: 3.0, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, mass: 8, shadowR: 2.4,
    cast: true, big: true, pose: 'wyrm', pal: 'w6sun', parts: ['Head', 'Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'],
    // on the world map: lay its body out behind it in a lazy curve
    onPuppet(e, x, z) { e.trail = []; for (let i = 40; i >= 0; i--) e.trail.push({ x: x + Math.sin(i * 0.22) * 0.9, z: z - i * 0.2 }); } },
};

const sandPuff = (fx, p, n, r, o = {}) => fx.dust(p, n, r, Object.assign({ size: 0.9, speed: 2.5, color: SAND, opacity: 0.5, life: 0.7 }, o));

// =====================================================================================
//  Behaviours
// =====================================================================================
export const AI = {
  // keeps its distance; raises its tail, marks a lane (0.8 s), then fires a fast stinger down it (elites: three lanes)
  w6stinger(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    e.steer = 0;
    if (e.state === 'chase') {
      speed = dP > 9.5 ? T.speed : dP < 5 ? -T.speed * 0.8 : T.speed * 0.25;
      e.steer = dP < 9.5 && dP > 5 ? e.orbit * 1.2 : 0;
      if (e.atkCd <= 0 && dP < 13 && dP > 2.5 && !H.dead && e.stun <= 0) {
        e.state = 'aim'; e.t = 0;
        const n = e.elite ? 3 : 1, yaw0 = aimYaw(e, H), spread = 0.4;
        e.lanes = [];
        for (let i = 0; i < n; i++) {
          const yaw = yaw0 + (i - (n - 1) / 2) * spread;
          const mid = { x: e.pos.x + Math.sin(yaw) * 6.8, z: e.pos.z + Math.cos(yaw) * 6.8 };
          const dec = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: 6.8, sz: 0.6, pull: 1.0, gain: 0.55 });
          e.lanes.push({ yaw, dec });
        }
        G.audio.play('warn');
      }
    } else if (e.state === 'aim') {
      const L0 = e.lanes[(e.lanes.length - 1) >> 1];
      e.facing = angleDamp(e.facing, L0.yaw, 9, dt);
      for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.8);
      const f = e.scale * 0.3;
      if (Math.random() < 0.7) fx.add.emit(e.pos.x - Math.sin(e.facing) * f + rand(-0.1, 0.1), 1.9 * e.scale / 1.3 + rand(-0.1, 0.1), e.pos.z - Math.cos(e.facing) * f + rand(-0.1, 0.1), 0, 0, 0, 0.25, 0.1, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.8) {
        for (const L of e.lanes) {
          fx.releaseDecal(L.dec);
          G.hazards.beams.add(e.pos.x + Math.sin(L.yaw) * 0.8, e.pos.z + Math.cos(L.yaw) * 0.8, L.yaw, 13, 0.35, pal(e), 0.16, 1.5);
          shoot(E, e, L.yaw, 9, 1, 1.5, 0.32);
        }
        e.lanes = null;
        G.audio.play('bolt');
        e.state = 'recover'; e.t = 0;
      }
    } else if (e.state === 'recover') {
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; e.atkCd = e.elite ? rand(2.3, 3.0) : rand(2.8, 3.6); }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, speed / T.speed);
  },

  // burrows (cannot be hit), rushes under the sand, marks a circle under the hero (0.85 s), erupts with a bite and a ring of sand orbs, stays up to be shot
  w6burrower(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx, P = pal(e);
    let speed = 0, hide = false;
    if (e.state === 'chase') {
      // surfaced: slow, vulnerable
      speed = T.speed * 0.45;
      e.sink = e.t < 0.3 ? 1 - e.t / 0.3 : 0;
      if (e.t >= (e.first ? 2.5 : 2.0) && !H.dead && e.stun <= 0) { e.first = true; e.state = 'dive'; e.t = 0; G.audio.play('dash', 0.6); }
    } else if (e.state === 'dive') {
      e.sink = clamp(e.t / 0.45, 0, 1);
      if (Math.random() < 0.9) sandPuff(fx, e.pos, 2, e.radius, { speed: 3 });
      if (e.t >= 0.45) { e.state = 'under'; e.t = 0; e.landed = false; }
    } else if (e.state === 'under') {
      hide = true; e.sink = 1;
      const tx = H.pos.x - e.pos.x, tz = H.pos.z - e.pos.z, L = Math.hypot(tx, tz) || 1, v = Math.min(L, (e.elite ? 7.5 : 6.5) * dt);
      e.pos.x += tx / L * v; e.pos.z += tz / L * v;
      G.world.poly.clampInside(e.pos, e.radius * 0.7);
      e.facing = Math.atan2(tx, tz);
      if (Math.random() < 0.9) sandPuff(fx, e.pos, 2, 0.55, { speed: 2, size: 0.8, opacity: 0.55, life: 0.55 });
      if (e.t >= (e.elite ? 0.9 : 1.0) || L < 2.2) {
        const t = predict(H, 0.12), R = 1.8;
        const q = landSpot(G.world, t.x, t.z, e.radius);
        e.aimP = q; e.R = R;
        e.decal = fx.telegraph(q.x, q.z, R, 1, RED, RED2, true);
        e.zn = [q.x, q.z, R + 0.8];
        e.state = 'aim'; e.t = 0;
        G.audio.play('warn');
      }
    } else if (e.state === 'aim') {
      hide = true; e.sink = 1;
      const q = e.aimP, T0 = e.elite ? 0.8 : 0.85;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / T0);
      // the dust trail runs on to the marked spot
      const tx = q.x - e.pos.x, tz = q.z - e.pos.z, L = Math.hypot(tx, tz);
      if (L > 0.1) { const v = Math.min(L, 11 * dt); e.pos.x += tx / L * v; e.pos.z += tz / L * v; }
      if (Math.random() < 0.9) sandPuff(fx, e.pos, 2, 0.5, { speed: 2, size: 0.8, opacity: 0.55, life: 0.55 });
      if (Math.random() < 0.6) sandPuff(fx, q, 1, e.R * 0.7, { speed: 1.5, size: 0.7, opacity: 0.45, life: 0.5 });
      if (e.t >= T0) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        e.zn = null;
        e.pos.set(q.x, 0, q.z);
        e.landed = true; hide = false;
        e.facing = aimYaw(e, H);
        // the bite
        sandPuff(fx, e.pos, 14, e.R, { speed: 6, size: 1.1, opacity: 0.55, life: 0.8 });
        fx.shock(e.pos, e.R * 1.3, P.main, { life: 0.3, thick: 0.1, color2: P.core });
        fx.debris('rock', e.pos, 5, { speed: 4, up: 5, scale: 0.12 });
        G.shake(0.25); G.audio.play('land', 1.2);
        if (!H.dead && Math.hypot(H.pos.x - q.x, H.pos.z - q.z) < e.R + H.radius * 0.4) H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.pos);
        const n = e.elite ? 8 : 6, off = rand(0, TAU);
        for (let i = 0; i < n; i++) shoot(E, e, off + (i / n) * TAU, 5.5, 0.7, 0.9, 0.32);
        e.state = 'chase'; e.t = 0; e.first = true;
        e.sink = 1;
      }
    }
    if (e.state === 'chase' || e.state === 'dive') {
      const d = E._move(e, dt, speed);
      if (e.state === 'chase') contact(E, e, d);
    }
    E._place(e, dt, speed / T.speed);
    e.model.visible = !hide;
  },

  // shambles toward the hero; close in, it winds up and lashes a lane of bandage (a hit hurts and slows)
  w6lash(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      const lurch = 0.5 + 0.5 * Math.sin(G.time * 2.4 + e.wob);
      speed = T.speed * (0.3 + 0.95 * lurch) * (e.elite ? 1.1 : 1);
      if (e.atkCd <= 0 && dP < 5.2 && dP > 1.3 && !H.dead && e.stun <= 0) {
        e.state = 'aim'; e.t = 0;
        const n = e.elite ? 2 : 1, yaw0 = aimYaw(e, H);
        e.lanes = [];
        for (let i = 0; i < n; i++) {
          const yaw = yaw0 + (i - (n - 1) / 2) * 0.62;
          const mid = { x: e.pos.x + Math.sin(yaw) * 3.4, z: e.pos.z + Math.cos(yaw) * 3.4 };
          const dec = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: 3.4, sz: 0.62, pull: 1.0, gain: 0.55 });
          e.lanes.push({ yaw, dec });
        }
        G.audio.play('warn', 0.7);
      }
    } else if (e.state === 'aim') {
      const L0 = e.lanes[(e.lanes.length - 1) >> 1];
      e.facing = angleDamp(e.facing, L0.yaw, 8, dt);
      for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.7);
      if (e.t >= 0.7) {
        let hit = false;
        for (const L of e.lanes) {
          fx.releaseDecal(L.dec);
          G.hazards.beams.add(e.pos.x, e.pos.z, L.yaw, 6.8, 0.9, pal(e), 0.25, 1.1);
          if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, L.yaw, 6.8) < 0.6 + H.radius * 0.6) hit = hit || H.hurt(Math.round(T.dmg * 1.1 * e.dmgMul), e.pos);
        }
        if (hit) H.slow(0.55, 1.6, SAND);
        e.lanes = null;
        G.audio.play('slash', 0.8);
        e.state = 'recover'; e.t = 0;
      }
    } else if (e.state === 'recover') {
      if (e.t >= 0.7) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.6); }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, speed / T.speed);
  },

  // wanders in curved, surging paths; touching hurts and it leaves a patch of slowing sand
  w6whirl(E, e, dt, dP) {
    const G = E.G, T = e.type, fx = G.fx;
    const t = G.time + e.wob;
    e.steer = (Math.sin(t * 1.1) * 0.8 + Math.sin(t * 2.6 + 1) * 0.55) * (dP < 3 ? 0.4 : 1);
    const surge = 0.35 + 0.95 * Math.max(0, Math.sin(t * 1.5));
    const speed = T.speed * surge * (e.elite ? 1.15 : 1);
    e.dropT = (e.dropT ?? rand(0, 0.4)) - dt;
    if (e.dropT <= 0 && e.landed && speed > 1.2) {
      e.dropT = 0.6;
      const r = e.elite ? 1.2 : 0.9;
      G.hazards.burn(e.pos.x, e.pos.z, r, 2.0, 0, {
        decal: DECAL.cinder, color: [1.2, 0.8, 0.28], color2: [0.4, 0.22, 0.06], flames: false, slow: [0.6, 0.5], owner: e,
        puff: (g, b) => g.fx.dust({ x: b.x + rand(-b.r, b.r) * 0.6, y: 0.1, z: b.z + rand(-b.r, b.r) * 0.6 }, 1, 0.3, { size: 0.5, speed: 0.8, color: SAND, opacity: 0.4, life: 0.5 }),
      });
    }
    if (Math.random() < dt * 8) sandPuff(fx, { x: e.pos.x, y: 0.1, z: e.pos.z }, 1, 0.5, { size: 0.5, speed: 1.5, opacity: 0.4, life: 0.5 });
    const d = E._move(e, dt, speed);
    contact(E, e, d);
    E._place(e, dt, speed / T.speed);
  },
};

// cursed dust: a puff that slows the hero for a moment when it is standing right there
export const ON_DEATH = {
  w6curse(E, e) {
    const G = E.G, fx = G.fx, H = G.hero;
    fx.smoke({ x: e.pos.x, y: 1.0, z: e.pos.z }, 6, { size: 1.0, spread: 0.5, rise: 0.9, life: 1.0, opacity: 0.5, color: [0.2, 0.15, 0.08] });
    sandPuff(fx, e.pos, 10, 1.0, { speed: 4, size: 1.0, opacity: 0.55, life: 0.9 });
    fx.embers({ x: e.pos.x, y: 0.6, z: e.pos.z }, 8, [1.2, 0.7, 0.15], 0.8, 1.6);
    if (H && !H.dead && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < 2.4) H.slow(0.6, 1.0, SAND);
  },
};

// =====================================================================================
//  Poses
// =====================================================================================
export const POSES = {
  w6scorpion(E, e, run) {
    const p = e.parts, ph = e.phase * 1.8, t = E.G.time + e.wob;
    const A = Math.sin(ph) * 0.45 * Math.min(1.2, run + 0.2), B = Math.max(0, Math.cos(ph)) * 0.35 * run, B2 = Math.max(0, -Math.cos(ph)) * 0.35 * run;
    set(p.Leg1L, 0, A, -B); set(p.Leg3L, 0, A, -B); set(p.Leg2R, 0, A, B);
    set(p.Leg1R, 0, -A, B2); set(p.Leg3R, 0, -A, B2); set(p.Leg2L, 0, -A, -B2);
    // the tail trails low until it is raised to sting
    let tail = -0.55 + Math.sin(t * 1.6) * 0.05, claw = 0;
    if (e.state === 'aim') { const k = easeInOut(clamp(e.t / 0.8, 0, 1)); tail = lerp(-0.55, 0.2, k) + Math.sin(t * 22) * 0.015 * k; claw = k * 0.35; }
    else if (e.state === 'recover') { const k = clamp(e.t / 0.5, 0, 1); tail = lerp(-0.95, -0.55, k); }
    set(p.Tail, tail, 0, 0);
    set(p.ClawL, 0, claw + Math.sin(ph) * 0.12 * run, -claw * 0.4); set(p.ClawR, 0, -claw - Math.sin(ph) * 0.12 * run, claw * 0.4);
    if (p.Body) { p.Body.position.y = e.base.Body.y + Math.abs(Math.sin(ph)) * 0.03 * run; p.Body.rotation.set(-0.05 * run - (e.state === 'aim' ? 0.08 : 0), 0, Math.sin(ph) * 0.05 * run); }
  },
  w6worm(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const sink = e.sink || 0;
    const bite = e.state === 'chase' && e.t < 0.35 ? 1 - e.t / 0.35 : 0;
    if (p.Body) { p.Body.position.y = e.base.Body.y - sink * 2.8; p.Body.rotation.set(0, 0, Math.sin(t * 1.3) * 0.05); }
    if (p.Head) {
      p.Head.position.y = e.base.Head.y - sink * 2.8;
      p.Head.rotation.set(0.12 * Math.sin(t * 2) + bite * 0.55 + (e.state === 'dive' ? 0.5 * sink : 0), Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.3) * 0.06);
    }
  },
  w6mummy(E, e, run) {
    const p = e.parts, ph = e.phase * 0.9, t = E.G.time + e.wob;
    let arm = -0.25 + Math.sin(ph) * 0.12 * run, lean = 0.1 * run, legs = Math.sin(ph) * 0.45 * run;
    if (e.state === 'aim') { const k = clamp(e.t / 0.7, 0, 1); arm = -0.25 - 1.5 * k; lean = -0.12 * k; legs = 0; }
    else if (e.state === 'recover') { const k = clamp(e.t / 0.2, 0, 1), r = clamp((e.t - 0.2) / 0.5, 0, 1); arm = lerp(-1.75, 0.55, k) * (1 - r) + -0.25 * r; lean = 0.25 * (1 - r); legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, arm, 0, 0.06); set(p.ArmR, arm + (e.state === 'chase' ? Math.sin(ph + 1) * 0.12 : 0), 0, -0.06);
    if (p.Body) { p.Body.rotation.set(lean, Math.sin(ph) * 0.1 * run, Math.sin(ph) * 0.06 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.04 * run; }
    if (p.Head) p.Head.rotation.set(lean * 0.6 + Math.sin(t * 1.2) * 0.05, Math.sin(t * 0.7) * 0.2, Math.sin(ph) * 0.08 * run);
    set(p.Wrap, Math.sin(t * 2.2) * 0.2 + 0.1 * run, 0, Math.sin(t * 1.7) * 0.1);
  },
  w6devil(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    if (p.Body) { p.Body.rotation.set(Math.sin(t * 1.7) * 0.07, t * 6, Math.cos(t * 1.3) * 0.07); }
    if (p.Face) p.Face.rotation.set(Math.sin(t * 2.1) * 0.06, Math.sin(t * 1.3) * 0.18, 0);
    if (p.Ring) p.Ring.rotation.set(0.12 * Math.sin(t), t * 4.2, 0.1 * Math.cos(t * 1.2));
    if (p.Ring2) p.Ring2.rotation.set(0, -t * 5.5, 0);
  },
  w6sphinx(E, e, run) {
    const p = e.parts, ph = e.phase * 1.15, t = E.G.time + e.wob;
    let crouch = 0, rear = 0;
    if (e.state === 'slamWind') crouch = clamp(e.t / 0.95, 0, 1);
    if (e.state === 'slam') crouch = 1 - clamp(e.t / 0.4, 0, 1);
    if (e.castK > 0) rear = e.castK;
    const sw = Math.sin(ph) * 0.42 * Math.min(1, run + 0.1);
    const lift = (n, k) => k * crouch * 0.15;
    set(p.LegFL, sw - rear * 0.8 + lift(0, 1), 0, 0); set(p.LegBR, sw + crouch * 0.1, 0, 0);
    set(p.LegFR, -sw - rear * 0.8 + lift(0, 1), 0, 0); set(p.LegBL, -sw + crouch * 0.1, 0, 0);
    const dy = -crouch * 0.35 + Math.sin(t * 1.4) * 0.02;
    if (p.Body) { p.Body.position.y = e.base.Body.y + dy; p.Body.rotation.set(-rear * 0.3 + crouch * 0.1, 0, Math.sin(ph) * 0.02 * run); }
    if (p.Head) { p.Head.position.y = e.base.Head.y + dy + rear * 0.6; p.Head.position.z = e.base.Head.z - rear * 0.35; p.Head.rotation.set(-rear * 0.2 - crouch * 0.1, Math.sin(t * 0.8) * 0.12 * (1 - rear), 0); }
    set(p.Tail, Math.sin(t * 1.5) * 0.15 - rear * 0.3, Math.sin(t * 0.9) * 0.3, 0);
  },
};

// =====================================================================================
//  Boss moves
// =====================================================================================
const QH = Math.PI / 4;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const dropDecals = (fx, A) => { if (A.decals) { for (const d of A.decals) fx.releaseDecal(d); A.decals.length = 0; } };

export const MOVES = {
  // THE RIDDLE: the island is split in four; three quarters are marked and blast one after another, the fourth (teal) is safe
  w6riddle: {
    weight: () => 1.5,
    start(c) {
      const { G, e, H, A } = c, P = G.world.poly;
      A.cx = P.cx; A.cz = P.cz; A.base = rand(0, TAU); A.decals = [];
      A.rounds = c.rage ? 2 : 1; A.round = 1; A.R = 16;
      const near = Math.hypot(H.pos.x - A.cx, H.pos.z - A.cz) < 1.5;
      const qh = near ? Math.floor(rand(0, 4)) : (((Math.round((Math.atan2(H.pos.x - A.cx, H.pos.z - A.cz) - A.base) / (Math.PI / 2)) % 4) + 4) % 4);
      MOVES.w6riddle.round(c, c.rage ? 1.7 : 1.95, qh);
    },
    // sets up one round: A.safe is a quarter next to qh, the other three are marked and go off one by one
    round(c, wind, qh) {
      const { G, A } = c, fx = G.fx;
      dropDecals(fx, A);
      const safe = (qh + (Math.random() < 0.5 ? 1 : 3)) % 4;
      A.safe = safe; A.rt = 0; A.wind = wind; A.blasted = 0; A.gapT = c.rage ? 0.5 : 0.6;
      let order = [1, 2, 3].map(k => (safe + k) % 4);
      if (Math.random() < 0.5) order = order.reverse();
      A.order = order; A.marks = {};
      for (const k of order) {
        const d = fx.decal(DECAL.sector, A.cx, A.cz, A.R, { color: RED, color2: RED2, manual: true, rot: A.base + k * Math.PI / 2, p: [QH - 0.02, 0, 0, 0], pull: 0.9, gain: 0.45 });
        A.marks[k] = d; A.decals.push(d);
      }
      const th = A.base + safe * Math.PI / 2;
      const sd = fx.decal(DECAL.sector, A.cx, A.cz, A.R, { color: SAFE, color2: SAFE2, manual: true, rot: th, p: [QH - 0.02, 0, 0, 0], pull: 0.9, gain: 0.5 });
      sd.u.uAge.value = 1;
      const sg = fx.decal(DECAL.sigil, A.cx + Math.sin(th) * 7.5, A.cz + Math.cos(th) * 7.5, 3.2, { color: SAFE, color2: SAFE2, manual: true, pull: 0.6, gain: 0.6, alpha: 0.9 });
      A.decals.push(sd, sg);
      G.audio.play('warn');
    },
    blast(c, k) {
      const { G, e, H, A } = c, fx = G.fx;
      const th = A.base + k * Math.PI / 2;
      fx.releaseDecal(A.marks[k]); A.marks[k] = null;
      if (!H.dead && Math.abs(wrap(Math.atan2(H.pos.x - A.cx, H.pos.z - A.cz) - th)) < QH) H.hurt(Math.round(e.type.dmg * 1.3 * e.dmgMul), { x: A.cx, z: A.cz });
      for (let j = 0; j < 4; j++) {
        const ang = th + rand(-0.6, 0.6), d = rand(3, 13);
        explode(G, { x: A.cx + Math.sin(ang) * d, y: 0, z: A.cz + Math.cos(ang) * d }, 1.7, bpal(e), { fire: false, lava: false, debris: 'rock', scorch: false, shake: 0, light: 0.4, smoke: 0.4, sparks: 0.5 });
      }
      for (let j = 0; j < 6; j++) { const ang = th + rand(-0.7, 0.7), d = rand(2, 14); sandPuff(fx, { x: A.cx + Math.sin(ang) * d, y: 0, z: A.cz + Math.cos(ang) * d }, 3, 1.2, { size: 1.3, speed: 4, opacity: 0.5, life: 0.9 }); }
      G.shake(0.4); G.audio.play('boom');
    },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, H.pos.x, H.pos.z, 4, dt);
      A.rt += dt;
      for (const k of A.order) { const d = A.marks[k]; if (d) d.u.uAge.value = clamp(A.rt / (A.wind + A.order.indexOf(k) * A.gapT), 0, 1); }
      while (A.blasted < 3 && A.rt >= A.wind + A.blasted * A.gapT) { MOVES.w6riddle.blast(c, A.order[A.blasted]); A.blasted++; e.state = 'slam'; e.t = 0; }
      if (A.blasted >= 3 && A.rt >= A.wind + 2 * A.gapT + 0.5) {
        if (A.round < A.rounds) { A.round++; MOVES.w6riddle.round(c, 1.5, A.safe); return false; }
        return true;
      }
      return false;
    },
    zones(A, e, zones) {
      if (!A.marks) return;
      for (const k of A.order) {
        if (!A.marks[k]) continue;
        const th = A.base + k * Math.PI / 2;
        for (const d of [3.5, 7.5, 11.5]) for (const o of (d < 5 ? [0] : [-0.4, 0, 0.4])) zones.push([A.cx + Math.sin(th + o) * d, A.cz + Math.cos(th + o) * d, 3.4]);
      }
    },
  },

  // THE GAZE: two beams from the eyes sweep slowly across the marked fan; keep out of the lines or run with them
  w6gaze: {
    weight: () => 1.3,
    start(c) {
      const { G, e, H, A } = c, fx = G.fx;
      A.wind = c.rage ? 1.0 : 1.15; A.arc = c.rage ? 1.7 : 1.5; A.sep = 1.15; A.w = c.rage ? 0.7 : 0.6; A.len = 22;
      A.dir = Math.random() < 0.5 ? -1 : 1;
      const aim = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      A.yA0 = aim - A.dir * A.arc / 2; A.yB0 = A.yA0 - A.dir * A.sep;
      A.decals = [];
      const mid = aim - A.dir * A.sep / 2;
      A.decals.push(fx.decal(DECAL.sector, e.pos.x, e.pos.z, A.len, { color: RED, color2: RED2, manual: true, rot: mid, p: [(A.arc + A.sep) / 2, 0, 0, 0], pull: 0.7, gain: 0.35 }));
      for (const y of [A.yA0, A.yB0]) {
        const m = { x: e.pos.x + Math.sin(y) * A.len / 2, z: e.pos.z + Math.cos(y) * A.len / 2 };
        A.decals.push(fx.decal(DECAL.strip, m.x, m.z, 1, { color: RED, color2: RED2, manual: true, rot: y + Math.PI / 2, sx: A.len / 2, sz: 0.7, pull: 1.0, gain: 0.55 }));
      }
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      e.castK = 1;
      if (A.t < A.wind) {
        const k = A.t / A.wind;
        for (const d of A.decals) d.u.uAge.value = k;
        e.facing = angleDamp(e.facing, (A.yA0 + A.yB0) / 2, 5, dt);
        if (Math.random() < 0.8) fx.add.emit(e.pos.x + Math.sin(e.facing) * e.radius * 0.8 + rand(-0.4, 0.4), 4.4 * c.s / 1.5 + rand(-0.2, 0.2), e.pos.z + Math.cos(e.facing) * e.radius * 0.8 + rand(-0.4, 0.4), 0, 0, 0, 0.3, 0.14, 0.02, [...bpal(e).core, 1], null, SHAPE.glow, CURVE.inout);
        return false;
      }
      if (A.decals && A.decals.length) dropDecals(fx, A);
      const t = A.t - A.wind, tA = A.arc / A.w, tB = (A.arc + A.sep) / A.w;
      const yA = A.yA0 + A.dir * Math.min(t, tA) * A.w, yB = A.yB0 + A.dir * Math.min(t, tB) * A.w;
      e.facing = angleDamp(e.facing, (yA + yB) / 2, 6, dt);
      const P = bpal(e), ox = e.radius * 0.5;
      if (!A.beam && t < tA) { A.beam = G.hazards.beams.add(e.pos.x, e.pos.z, yA, A.len, 1.1, P, 99, 1.6); A.beam.hold = true; G.audio.play('beam'); }
      if (!A.beam2 && t < tB) { A.beam2 = G.hazards.beams.add(e.pos.x, e.pos.z, yB, A.len, 1.1, P, 99, 1.6); A.beam2.hold = true; }
      const place = (b, y) => { b.x = e.pos.x + Math.sin(y) * ox; b.z = e.pos.z + Math.cos(y) * ox; b.yaw = y; };
      A.yA = yA; A.yB = yB;
      if (A.beam) {
        place(A.beam, yA);
        if (t >= tA) { A.beam.hold = false; A.beam.life = A.beam.t + 0.25; A.beam = null; A.yA = null; }
        else if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, yA, A.len) < 0.6 + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), e.pos);
      }
      if (A.beam2) {
        place(A.beam2, yB);
        if (t >= tB) { A.beam2.hold = false; A.beam2.life = A.beam2.t + 0.25; A.beam2 = null; A.yB = null; }
        else if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, yB, A.len) < 0.6 + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), e.pos);
      }
      if (Math.random() < 0.7) for (const y of [yA, yB]) { const d = rand(2, A.len); fx.spark({ x: e.pos.x + Math.sin(y) * d, y: 0.3, z: e.pos.z + Math.cos(y) * d }, 2, P.main, { speed: 4, up: 3, size: 0.05, life: 0.3 }); }
      return t >= tB + 0.35;
    },
    cleanup(c) { const A = c.A; if (A.beam2) { A.beam2.hold = false; A.beam2.life = A.beam2.t + 0.2; A.beam2 = null; } },
    zones(A, e, zones, lanes) {
      if (A.t < A.wind) { for (const y of [A.yA0, A.yB0]) lanes.push([e.pos.x, e.pos.z, y, A.len, 1.8]); return; }
      for (const y of [A.yA, A.yB]) if (y != null) lanes.push([e.pos.x, e.pos.z, y, A.len, 1.9]);
    },
  },

  // SANDSTORM: waves of gust lanes cross the island, each wave turned a quarter from the last; stand in the gaps
  w6sandstorm: {
    weight: () => 1.4,
    start(c) {
      const { G, A } = c, P = G.world.poly;
      A.cx = P.cx; A.cz = P.cz; A.decals = []; A.live = [];
      A.waves = c.rage ? 4 : 3; A.made = 0; A.every = c.rage ? 1.45 : 1.65; A.fill = c.rage ? 0.85 : 0.95; A.th0 = rand(0, TAU);
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, H.pos.x, H.pos.z, 4, dt);
      while (A.made < A.waves && A.t >= 0.5 + A.made * A.every) {
        const th = A.th0 + [0, Math.PI / 2, Math.PI / 4, 3 * Math.PI / 4][A.made];
        const dir = { x: Math.sin(th), z: Math.cos(th) }, perp = { x: Math.cos(th), z: -Math.sin(th) };
        const shift = rand(-1.1, 1.1), len = 30, strips = [];
        for (let i = 0; i < 5; i++) {
          const o = (i - 2) * 4.6 + shift, cx = A.cx + perp.x * o, cz = A.cz + perp.z * o;
          const dec = fx.decal(DECAL.strip, cx, cz, 1, { color: RED, color2: RED2, manual: true, rot: th + Math.PI / 2, sx: len / 2, sz: 0.65, pull: 1.0, gain: 0.55 });
          A.decals.push(dec);
          strips.push({ x: cx - dir.x * len / 2, z: cz - dir.z * len / 2, yaw: th, len, dec });
        }
        A.live.push({ t: 0, strips, fired: false });
        A.made++;
        G.audio.play('wind', 0.8);
      }
      for (let i = A.live.length - 1; i >= 0; i--) {
        const W = A.live[i];
        W.t += dt;
        for (const S of W.strips) if (S.dec) S.dec.u.uAge.value = clamp(W.t / A.fill, 0, 1);
        if (!W.fired && W.t >= A.fill) {
          W.fired = true;
          for (const S of W.strips) {
            fx.releaseDecal(S.dec); S.dec = null;
            G.hazards.beams.add(S.x, S.z, S.yaw, S.len, 1.7, bpal(e), 0.4, 0.6);
            for (let k = 0; k < 5; k++) sandPuff(fx, { x: S.x + Math.sin(S.yaw) * (3 + k * 5.5), y: 0.2, z: S.z + Math.cos(S.yaw) * (3 + k * 5.5) }, 3, 0.8, { size: 1.2, speed: 5, opacity: 0.5, life: 0.7 });
            if (!H.dead && laneDist(H.pos.x, H.pos.z, S.x, S.z, S.yaw, S.len) < 0.65 + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), e.pos);
          }
          G.shake(0.2); G.audio.play('wind', 1.3);
        }
        if (W.fired && W.t >= A.fill + 0.4) A.live.splice(i, 1);
      }
      return A.made >= A.waves && A.live.length === 0 && A.t >= 0.5 + (A.waves - 1) * A.every + A.fill + 0.6;
    },
    zones(A, e, zones, lanes) {
      if (!A.live) return;
      for (const W of A.live) if (!W.fired) for (const S of W.strips) lanes.push([S.x, S.z, S.yaw, S.len, 1.9]);
    },
  },

  // QUICKSAND: a sinkhole opens (marked first); it drags the hero gently toward its centre while rings of orbs go out
  w6quicksand: {
    weight: d => (d < 12 ? 1.3 : 0.9),
    start(c) {
      const { G, e, H, A } = c, fx = G.fx;
      A.wind = c.rage ? 0.85 : 0.95; A.dur = c.rage ? 5.0 : 4.2; A.R = 4.4; A.decals = [];
      const t = predict(H, 0.2);
      G.world.poly.clampInside(t, A.R * 0.45);
      A.p = t;
      A.red = fx.telegraph(t.x, t.z, A.R, 1, RED, RED2, true);
      A.decals.push(A.red);
      A.ringT = 0; A.n = c.rage ? 10 : 8; A.off = rand(0, TAU);
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, p = A.p;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, p.x, p.z, 4, dt);
      if (A.t < A.wind) {
        A.red.u.uAge.value = A.t / A.wind;
        if (Math.random() < 0.8) sandPuff(fx, p, 1, A.R * 0.7, { speed: 1.5, size: 0.7, opacity: 0.45, life: 0.5 });
        return false;
      }
      if (!A.open) {
        A.open = true;
        fx.releaseDecal(A.red);
        A.sand = fx.decal(DECAL.sigil, p.x, p.z, A.R * 1.12, { color: [1.2, 0.7, 0.2], color2: [1.8, 1.25, 0.5], manual: true, pull: 0.7, gain: 0.6, alpha: 0.95 });
        A.hole = fx.decal(DECAL.lava, p.x, p.z, A.R * 0.9, { color: [0.7, 0.4, 0.1], color2: [0.12, 0.06, 0.02], manual: true, pull: 0.7, gain: 0.4, alpha: 0.9 });
        A.decals.push(A.sand, A.hole);
        G.audio.play('implode', 0.8); G.shake(0.3);
        sandPuff(fx, p, 14, A.R, { speed: 6, size: 1.2, opacity: 0.55, life: 0.9 });
      }
      const t = A.t - A.wind;
      if (t < A.dur) {
        // swirling sand, and a gentle drag toward the middle (walking away is easy)
        if (Math.random() < 0.9) { const a = rand(0, TAU), r = rand(1.2, A.R); sandPuff(fx, { x: p.x + Math.cos(a) * r, y: 0.15, z: p.z + Math.sin(a) * r }, 1, 0.4, { size: 0.6, speed: 1.2, opacity: 0.45, life: 0.5 }); }
        A.hole.mesh.rotation.y += dt * 0.8; A.sand.mesh.rotation.y -= dt * 0.5;
        const dx = p.x - H.pos.x, dz = p.z - H.pos.z, d = Math.hypot(dx, dz) || 0.01;
        if (!H.dead && d < A.R * 1.3) {
          const k = 27 * dt * (0.55 + 0.45 * (1 - d / (A.R * 1.3)));
          H.knock.x += dx / d * k; H.knock.z += dz / d * k;
          if (d < 1.1) H.hurt(Math.round(e.type.dmg * 0.6 * e.dmgMul), p);
        }
        A.ringT -= dt;
        if (A.ringT <= 0 && t < A.dur - 0.6) {
          A.ringT = 1.2; A.off += Math.PI / A.n;
          for (let i = 0; i < A.n; i++) {
            const y = A.off + (i / A.n) * TAU;
            G.proj.spawn({ kind: 'orb', team: 'enemy', pos: new THREE.Vector3(p.x + Math.sin(y) * 0.6, 0.9, p.z + Math.cos(y) * 0.6), vel: new THREE.Vector3(Math.sin(y), 0, Math.cos(y)).multiplyScalar(5.2),
              life: 3.2, radius: 0.34, dmg: Math.round(e.type.dmg * 0.5 * e.dmgMul), pal: bpal(e), y: 0.9 });
          }
          G.audio.play('orb', 0.6);
        }
        return false;
      }
      dropDecals(fx, A);
      return t >= A.dur + 0.3;
    },
    zones(A, e, zones) { if (A.p) zones.push([A.p.x, A.p.z, A.R + 1.0]); },
  },
};

// ------------------------------------------------------------------ the test bot's view of the worm's marked spot (it is underground, so it cannot report it itself)
let _G = null;
export const HAZARDS = [{
  update(G) { _G = G; },
  clear() {},
  dropOwner() {},
  zones(out) { if (_G) for (const e of _G.enemies.list) if (e.zn) out.push(e.zn); },
  lanes() {},
}];

// =====================================================================================
//  The world
// =====================================================================================
export const WORLD = {
  id: 'sunscorch', n: 6, ready: true, pack: 'w6', name: 'Sunscorch Dunes', tag: 'Desert ruins', color: '#ffc85a',
  blurb: 'Wind-carved dunes and half-buried temples under a burning sky. Scorpions sting from range, sandworms surface under your feet, mummies lash and dust devils drag the sand.',
  top: ['#8a6a3a', '#a8844a', '#c8a060', '#e0c088'],
  cliff: { a: '#8a6a4a', b: '#6a503a', moss: '#7a5a30', deep: '#2a1a10', vein: '#ffb040', lip: '#c8a880' },
  grass: [[0.42, 0.28, 0.12], [0.5, 0.34, 0.15], [0.38, 0.27, 0.12], [0.55, 0.38, 0.14], [0.34, 0.25, 0.12]],
  tip: [0.9, 0.62, 0.2], density: 0.14,
  obstacles: [['W6_Column', 1.2, 'tall', 1.0], ['W6_Obelisk', 0.9, 'tall', 1.0], ['W6_Wall', 1.0, 'block short', 1.0], ['W6_Blocks', 1.1, 'short block', 1.0],
    ['W6_RockA', 1.2, 'rock', 1.1], ['W6_RockB', 1.0, 'rock small', 1.0], ['W6_Cactus', 0.8, 'shroom', 1.0]],
  edge: [['W6_RockA', 0.12, 'rock'], ['W6_RockB', 0.1, 'rock'], ['W6_Shard', 0.14, 'rock'], ['W6_Shrub', 0.2], ['W6_Cactus', 0.1, 'tall'], ['W6_Bones', 0.08], ['W6_Column', 0.03, 'tall']],
  lowEdge: 'W6_Shrub',
  poolEdge: [['W6_Shrub', 0.3], ['W6_RockB', 0.25, 'rock'], ['W6_Cactus', 0.2, 'tall'], ['W6_Bones', 0.1], ['W6_Shard', 0.15, 'rock']],
  inner: [['W6_Shrub', 0.4], ['W6_Bones', 0.2], ['W6_Shard', 0.25, 'rock'], ['W6_Cactus', 0.15]],
  crystals: ['W6_Amber', 'W6_AmberTwin'], rocks: ['W6_RockA', 'W6_RockB', 'W6_Shard'], portalStone: 'W6_Column',
  braziers: 2, enemyRim: [1.0, 0.55, 0.12],
  cracks: { decal: 'sigil', color: [1.3, 0.8, 0.2], color2: [0.5, 0.25, 0.05], n: 2, alpha: 0.6, motes: [1.0, 0.7, 0.2] },
  pool: { kind: 'water', deep: [0.002, 0.02, 0.022], surf: [0.02, 0.15, 0.14], glow: [0.3, 1.1, 0.95], bank: '#3a2a18' },
  layouts: ['ruins', 'pillars', 'wall', 'gate', 'pond', 'ring', 'corridor', 'diamond', 'twinPools', 'puddles', 'scatter', 'center', 'lanes'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.09, 0.03, 0.008], mid: [0.3, 0.12, 0.03], n1: [0.9, 0.4, 0.09], n2: [0.8, 0.26, 0.1], n3: [1.0, 0.6, 0.2], glow: [1.3, 0.8, 0.3] },
  fog: 0x3a1c0a, env: { lo: [0.2, 0.1, 0.05], hi: [0.5, 0.3, 0.12], key: [1.1, 0.7, 0.3], fill: [0.5, 0.3, 0.25] },
  light: { hemi: [0xffd8a0, 0x6a3a1c, 2.4], moon: [0xffe2b0, 2.8], back: [0xff9a40, 0.9], lantern: 0xffb060 },
  clouds: [[[0.26, 0.12, 0.04], [0.16, 0.07, 0.04]], [[0.2, 0.1, 0.04], [0.12, 0.06, 0.03]], [[0.14, 0.07, 0.03], [0.09, 0.05, 0.025]]],
  weather: { a: [1.0, 0.85, 0.45], b: [1.0, 0.95, 0.8], rise: 0.05, sway: 1.6, size: 0.9 },
  roster: { w6mummy: [1, 3], w6scorpion: [2, 2.2], w6devil: [3, 2], w6worm: [4, 1.8] },
  elites: ['w6scorpion', 'w6worm', 'w6mummy'],
  bosses: [
    { name: 'THE SPHINX', model: 'w6sphinx', hp: 4600, scale: 1.55, summon: ['w6mummy', 'w6mummy', 'w6scorpion'],
      phases: [['leap', 'charge', 'fan', 'rings', 'w6riddle', 'w6gaze', 'summon'], ['leap', 'charge', 'fan', 'rings', 'spiral', 'w6riddle', 'w6gaze', 'summon']] },
    { name: 'THE SAND WYRM', model: 'w6wyrm', hp: 17500, scale: 2.1, final: true, summon: ['w6scorpion', 'w6devil', 'w6mummy'],
      phases: [['burrow', 'breath', 'meteorWalk', 'spiral', 'w6sandstorm', 'w6quicksand', 'summon'], ['burrow', 'breath', 'meteorWalk', 'spiral', 'rings', 'w6sandstorm', 'w6quicksand', 'summon']] },
  ],
  foes: ['Scorpions', 'Sandworms', 'Mummies', 'Dust Devils'],
  foeInfo: [['Scorpions', 'Raise the tail, mark a lane, then sting down it.'], ['Sandworms', 'Burrow, then surface under your feet. Shoot them while they are up.'],
    ['Mummies', 'Shamble close and lash bandages down a lane.'], ['Dust Devils', 'Wander in curves and leave slowing sand.']],
};
