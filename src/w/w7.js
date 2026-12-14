// =====================================================================================
//  World 7, Rotbloom Mire: a toxic swamp under a sick green and violet sky.
//  Monsters: Spore Toads (hop, then spit a spore glob that leaves a puddle), Snapping Plants
//  (rooted: a marked cone then a snap, or three seeds at range), Bog Zombies (slow shamble with a
//  marked lurch; leave a puddle), Swarm Flies (a buzzing zig-zag cluster).
//  Bosses: MOTHER BLOOM (pollen ring bombs, a chain of roots) and THE BOG HAG (cauldron volley,
//  a hex circle she blinks away from).
// =====================================================================================
import * as THREE from 'three';
import { PAL } from '../combat.js';
import { DECAL } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, easeInOut } from '../util.js';
import { RED, RED2, base, pal, aimYaw, shoot, contact } from '../foes.js';
import { predict, faceTo, landSpot } from '../bosses.js';

export const PALS = {
  w7rot: { core: [1.25, 1.55, 0.5], main: [0.5, 1.2, 0.18], dark: [0.05, 0.1, 0.02], hex: '#d6ff9a' },
  w7hex: { core: [1.5, 1.05, 1.7], main: [0.7, 0.3, 1.35], dark: [0.07, 0.03, 0.12], hex: '#e0c4ff' },
};

const TOXIC = [0.4, 1.15, 0.1], TOXIC2 = [0.05, 0.2, 0.02];
const clampIn = (G, x, z, r = 0.8) => { const v = new THREE.Vector3(x, 0, z); G.world.poly.clampInside(v, r); return v; };
// a toxic puddle: green, small damage, optionally slowing
const puddle = (slow = null) => ({
  pal: PAL.w7rot, decal: DECAL.lava, color: TOXIC, color2: TOXIC2, flames: false, slow,
  puff: (G, b) => G.fx.motes({ x: b.x + rand(-b.r, b.r) * 0.6, y: 0.12, z: b.z + rand(-b.r, b.r) * 0.6 }, 1, [0.5, 1.4, 0.3], { radius: 0.2, rise: 0.9, life: 0.9, size: 0.06 }),
});

// ------------------------------------------------------------------ monsters
export const TYPES = {
  w7toad: { ...base, key: 'w7toad', cost: 1.7, root: 'W7_Toad', hp: 46, speed: 3.4, radius: 0.6, scale: 2.0, dmg: 9, hitH: 1.0, ai: 'w7toad', pose: 'w7toad', pal: 'w7rot',
    shadowR: 1.1, parts: ['Body', 'Sac', 'LegL', 'LegR', 'ArmL', 'ArmR'], splat: [0.1, 0.3, 0.03, 0.8], chunks: null, bits: 'bit', tint: [0.3, 0.9, 0.15] },
  w7snapper: { ...base, key: 'w7snapper', cost: 3, root: 'W7_Snapper', hp: 90, speed: 0, radius: 0.4, scale: 1.5, dmg: 13, hitH: 2.7, tele: 0.9, fall: 0.42, shake: 0.15, landR: 2.0,
    mass: 99, shadowR: 1.6, cast: true, ai: 'w7snapper', pose: 'w7snapper', pal: 'w7rot', xp: [1, 1], gold: 0.3, parts: ['Body', 'Stalk', 'Head', 'Jaw'],
    splat: [0.1, 0.3, 0.03, 0.8], chunks: null, bits: 'bit', zones: (e, z, l) => snapperZones(e, z, l) },
  w7zombie: { ...base, key: 'w7zombie', cost: 2.4, root: 'W7_Zombie', hp: 100, speed: 1.8, radius: 0.6, scale: 1.2, dmg: 12, hitH: 1.9, tele: 0.9, fall: 0.42, shake: 0.12, landR: 1.8,
    mass: 3, shadowR: 1.3, cast: true, ai: 'w7zombie', pose: 'w7zombie', pal: 'w7rot', xp: [1, 1], gold: 0.25, parts: ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'],
    onDeath: 'w7bog', splat: [0.08, 0.2, 0.03, 0.8], chunks: null, bits: 'bit', zones: (e, z, l) => zombieZones(e, z, l) },
  w7flies: { ...base, key: 'w7flies', cost: 0.9, root: 'W7_Flies', hp: 24, speed: 4.4, radius: 0.55, scale: 1.3, dmg: 6, hitH: 2.0, float: true, ai: 'w7flies', pose: 'w7flies', pal: 'w7rot',
    shadowR: 0.8, parts: ['FlyA', 'FlyB', 'FlyC', 'FlyD', 'FlyE', 'FlyF'], splat: [0.1, 0.25, 0.03, 0.6], chunks: null, bits: 'bit' },
  // ---- bosses (real HP comes from WORLD.bosses)
  w7bloom: { ...base, key: 'w7bloom', root: 'W7_MotherBloom', hp: 1, speed: 1.1, radius: 1.3, scale: 0.9, dmg: 18, hitH: 2.2, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5,
    mass: 8, shadowR: 3.0, cast: true, big: true, pose: 'w7bloom', pal: 'w7rot',
    parts: ['Body', 'Head', 'PetalA', 'PetalB', 'PetalC', 'PetalD', 'PetalE', 'PetalF', 'VineL', 'VineR'] },
  w7hag: { ...base, key: 'w7hag', root: 'W7_BogHag', hp: 1, speed: 2.2, radius: 1.0, scale: 0.95, dmg: 18, hitH: 2.2, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5,
    mass: 8, shadowR: 2.6, cast: true, big: true, pose: 'w7hag', pal: 'w7hex', parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
};

// bot hints: where the next attack will land
function snapperZones(e, zones, lanes) {
  if (e.state === 'snapWind') zones.push([e.pos.x, e.pos.z, e.snapR + 0.8]);
  else if (e.state === 'spitWind') for (let i = 0; i < e.seeds; i++) lanes.push([e.pos.x, e.pos.z, e.aim + (i - (e.seeds - 1) / 2) * 0.36, 13, 0.9]);
}
function zombieZones(e, zones, lanes) {
  if (e.state === 'windup' && e.lungeDir) lanes.push([e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), e.lungeLen + 0.6, e.radius + 0.9]);
}

// ------------------------------------------------------------------ behaviours
export const AI = {
  // hops at the hero; every few hops it stops, swells its throat and lobs a spore glob that leaves a puddle
  w7toad(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type;
    if (e.hopT === undefined) { e.hopT = rand(0.1, 0.8); e.hops = 0; e.spitAt = 4 + Math.floor(Math.random() * 2); e.hopping = false; }
    let speed = 0;
    if (e.state === 'chase') {
      e.hopT -= dt;
      if (e.hopping) {
        speed = T.speed * 1.25;
        e.hopY = Math.sin(Math.PI * clamp(1 - e.hopT / 0.38, 0, 1)) * 0.6;
        if (e.hopT <= 0) { e.hopping = false; e.hopT = rand(0.5, 0.8); e.hopY = 0; e.hops++; }
      } else {
        e.hopY = 0;
        if (e.hopT <= 0) {
          if (e.hops >= e.spitAt && dP > 3.5 && !H.dead) { e.state = 'spit'; e.t = 0; e.facing = aimYaw(e, H); G.audio.play('warn', 0.7); }
          else { e.hopping = true; e.hopT = 0.38; }
        }
      }
    } else if (e.state === 'spit') {
      e.hopY = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 8, dt);
      if (Math.random() < 0.6) G.fx.add.emit(e.pos.x + rand(-0.4, 0.4), 1.1 + rand(-0.2, 0.2), e.pos.z + rand(-0.4, 0.4), 0, 0, 0, 0.3, 0.06, 0.02, [...pal(e).core, 1], null, 0, 0);
      if (e.t >= 0.65) {
        const n = e.elite ? 3 : 1, p = predict(H, 0.35);
        for (let i = 0; i < n; i++) {
          const a = rand(0, TAU), r = i ? rand(2.4, 3.4) : 0;
          const q = clampIn(G, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.6);
          G.hazards.lob({ x: e.pos.x, y: 1.4, z: e.pos.z }, q.x, q.z, { dur: 0.95, r: 1.5, dmg: Math.round(T.dmg * 0.8 * e.dmgMul), pal: pal(e), burn: 3.2, burnOpts: puddle() });
        }
        G.audio.play('throw');
        e.state = 'recover'; e.t = 0; e.hops = 0; e.spitAt = 4 + Math.floor(Math.random() * 2); e.hopT = rand(0.6, 0.9);
      }
    } else if (e.state === 'recover') {
      e.hopY = 0;
      if (e.t >= 0.5) { e.state = 'chase'; e.t = 0; }
    }
    const d = E._move(e, dt, speed);
    if (!(e.hopY > 0.2)) contact(E, e, d);
    E._place(e, dt, speed > 0 ? 1 : 0);
  },

  // rooted: a cone in front is marked and then snapped shut; at range it spits three seeds down a marked fan
  w7snapper(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    e.snapR = 4.6; e.seeds = e.elite ? 5 : 3;
    if (e.state === 'chase') {
      e.facing = angleDamp(e.facing, aimYaw(e, H), 2.5, dt);
      if (e.atkCd <= 0 && !H.dead) {
        e.aim = aimYaw(e, H);
        if (dP < 5.4) {
          e.state = 'snapWind'; e.t = 0;
          e.decal = fx.decal(DECAL.sector, e.pos.x, e.pos.z, e.snapR, { color: RED, color2: RED2, manual: true, rot: e.aim, p: [0.8, 0, 0, 0], pull: 0.9, gain: 0.5 });
          G.audio.play('warn');
        } else if (dP < 17) {
          e.state = 'spitWind'; e.t = 0;
          e.decal = fx.decal(DECAL.sector, e.pos.x, e.pos.z, 12, { color: RED, color2: RED2, manual: true, rot: e.aim, p: [(e.seeds - 1) / 2 * 0.36 + 0.12, 0, 0, 0], pull: 0.9, gain: 0.4 });
          G.audio.play('warn');
        }
      }
    } else if (e.state === 'snapWind') {
      e.facing = e.aim;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.8);
      if (e.t >= 0.8) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        const dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z, d = Math.hypot(dx, dz);
        const off = Math.abs(((Math.atan2(dx, dz) - e.aim + Math.PI) % TAU + TAU) % TAU - Math.PI);
        if (!H.dead && d < e.snapR + H.radius * 0.5 && (off < 0.8 || d < e.radius + 1.0)) H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.pos);
        for (let i = 0; i < 9; i++) { const a = e.aim + rand(-0.8, 0.8), r = rand(1.5, e.snapR); fx.dust({ x: e.pos.x + Math.sin(a) * r, y: 0.2, z: e.pos.z + Math.cos(a) * r }, 1, 0.3, { size: 0.5, speed: 2, opacity: 0.3, life: 0.5 }); }
        fx.burst({ x: e.pos.x + Math.sin(e.aim) * 2.5, y: 2.0, z: e.pos.z + Math.cos(e.aim) * 2.5 }, 10, pal(e).main, { speed: 4, life: 0.35, size: 0.1 });
        G.audio.play('slash', 1.2); G.shake(0.2);
        e.state = 'snap'; e.t = 0;
      }
    } else if (e.state === 'snap') {
      if (e.t >= 0.9) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.0, 2.8); }
    } else if (e.state === 'spitWind') {
      e.facing = e.aim;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.8);
      if (e.t >= 0.8) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        for (let i = 0; i < e.seeds; i++) shoot(E, e, e.aim + (i - (e.seeds - 1) / 2) * 0.36, 6.5, 0.8, 2.6, 0.32);
        fx.glow({ x: e.pos.x, y: 2.6, z: e.pos.z }, 1.2, pal(e).main, 0.15, 0.6);
        G.audio.play('orb');
        e.state = 'spit'; e.t = 0;
      }
    } else if (e.state === 'spit') {
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.2, 4.2); }
    }
    const d = E._move(e, dt, 0);
    if (e.state === 'chase') contact(E, e, d, 0.6);
    E._place(e, dt, 0);
  },

  // slow shamble; now and then it marks a lane and lurches down it
  w7zombie(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = T.speed * (e.elite ? 1.1 : 1);
    if (e.state === 'chase' && e.atkCd <= 0 && dP < 7 && dP > 2.2 && !H.dead) {
      e.state = 'windup'; e.t = 0;
      e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
      e.lungeLen = 4.8;
      const mid = e.pos.clone().addScaledVector(e.lungeDir, e.lungeLen / 2);
      e.decal = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: Math.atan2(e.lungeDir.x, e.lungeDir.z) + Math.PI / 2, sx: e.lungeLen / 2 + 0.4, sz: e.radius + 0.3, pull: 1.0, gain: 0.55 });
      G.audio.play('warn');
    }
    if (e.state === 'windup') {
      speed = 0;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.8);
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (e.t >= 0.8) { e.state = 'lunge'; e.t = 0; e.runD = 0; e.lungeHit = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('dash', 0.8); }
    } else if (e.state === 'lunge') {
      speed = 0;
      const v = 11;
      e.vel.copy(e.lungeDir).multiplyScalar(v);
      e.runD += v * dt;
      if (Math.random() < 0.5) fx.dust(e.pos, 1, 0.4, { size: 0.5, speed: 1.2, opacity: 0.3, life: 0.5 });
      if (!e.lungeHit && dP < e.radius + H.radius + 0.15 && H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.pos)) e.lungeHit = true;
      const ahead = { x: e.pos.x + e.lungeDir.x * (e.radius + 0.3), z: e.pos.z + e.lungeDir.z * (e.radius + 0.3) };
      if (G.world.obstacleAt(ahead.x, ahead.z, 0.1)) { e.vel.set(0, 0, 0); e.stun = 0.8; e.state = 'recover'; e.t = 0; e.atkCd = rand(3, 4); }
      else if (e.runD >= e.lungeLen) { e.state = 'recover'; e.t = 0; e.atkCd = rand(2.8, 3.8); }
    } else if (e.state === 'recover') {
      speed = T.speed * 0.15;
      if (e.t >= 0.7) { e.state = 'chase'; e.t = 0; }
    }
    const d = E._move(e, dt, speed, e.state === 'lunge');
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'lunge' ? 1.3 : Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },

  // a buzzing cluster: erratic zig-zags, quick pauses; touch damage only
  w7flies(E, e, dt, dP) {
    const T = e.type;
    e.zigT = (e.zigT ?? 0) - dt;
    e.pauseT = Math.max(0, (e.pauseT || 0) - dt);
    if (e.zigT <= 0) {
      e.zigT = rand(0.22, 0.45);
      e.zig = rand(-1.2, 1.2);
      e.burst = Math.random() < 0.35;
      if (Math.random() < 0.22) e.pauseT = rand(0.35, 0.6);
    }
    e.steer = dP > 2.4 ? e.zig : 0;
    const speed = e.pauseT > 0 ? T.speed * 0.2 : T.speed * (e.burst ? 1.3 : 0.85);
    const d = E._move(e, dt, speed);
    contact(E, e, d);
    E._place(e, dt, 1);
  },
};

export const ON_DEATH = {
  // a zombie collapses into a toxic puddle
  w7bog(E, e) { E.G.hazards.burn(e.pos.x, e.pos.z, 1.2, 2.5, Math.round(e.type.dmg * 0.3 * e.dmgMul), puddle([0.7, 0.8])); },
};

// ------------------------------------------------------------------ poses
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
export const POSES = {
  w7toad(E, e, run) {
    const p = e.parts, t = E.G.time + e.wob;
    let swell = 0, crouch = 0, air = 0;
    if (e.state === 'spit') swell = clamp(e.t / 0.6, 0, 1);
    else if (e.state === 'recover') swell = 1 - clamp(e.t / 0.3, 0, 1);
    if (e.hopping) air = Math.sin(Math.PI * clamp(1 - e.hopT / 0.38, 0, 1));
    else if (e.state === 'chase' && e.hopT < 0.15) crouch = 1 - e.hopT / 0.15;
    if (p.Sac) { const s = 1 + swell * 2.4 + Math.sin(t * 3) * 0.05; p.Sac.scale.set(s, s, s); }
    if (p.Body) {
      p.Body.rotation.set(-swell * 0.3 - air * 0.25 + crouch * 0.1, 0, 0);
      p.Body.scale.set(1 + swell * 0.1, 1 - crouch * 0.14 + swell * 0.1, 1 + swell * 0.1);
    }
    set(p.LegL, -air * 0.7 + crouch * 0.4, 0, -crouch * 0.15); set(p.LegR, -air * 0.7 + crouch * 0.4, 0, crouch * 0.15);
    set(p.ArmL, air * 0.6, 0, 0); set(p.ArmR, air * 0.6, 0, 0);
  },

  w7snapper(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    let stalk = Math.sin(t * 1.3) * 0.06, jaw = -0.25 + Math.sin(t * 2.1) * 0.08, puff = 1;
    if (e.state === 'snapWind') { const k = clamp(e.t / 0.8, 0, 1); stalk = -0.5 * easeInOut(k) + Math.sin(t * 20) * 0.01 * k; jaw = -1.0 * k; }
    else if (e.state === 'snap') {
      const k = clamp(e.t / 0.1, 0, 1), r = clamp((e.t - 0.3) / 0.6, 0, 1);
      stalk = lerp(lerp(-0.5, 0.8, k), 0, r); jaw = lerp(lerp(-1.0, 0.05, k), -0.25, r);
    } else if (e.state === 'spitWind') { const k = clamp(e.t / 0.8, 0, 1); stalk = -0.38 * k; jaw = -0.55 * k; puff = 1 + 0.25 * k; }
    else if (e.state === 'spit') { const r = clamp(e.t / 0.5, 0, 1); stalk = lerp(0.25, 0, r); jaw = lerp(0.0, -0.25, r); }
    set(p.Stalk, stalk, 0, Math.sin(t * 0.9) * 0.04);
    set(p.Jaw, jaw, 0, 0);
    if (p.Head) { p.Head.scale.setScalar(puff); p.Head.rotation.set(stalk * -0.3, 0, 0); }
  },

  w7zombie(E, e, run) {
    const p = e.parts, ph = e.phase * 0.7;
    let arms = -0.55 + Math.sin(ph) * 0.15, lean = 0.12 + Math.sin(ph * 2) * 0.03, legs = Math.sin(ph) * 0.5 * Math.min(1, run + 0.15), head = 0.15;
    if (e.state === 'windup') { const k = clamp(e.t / 0.8, 0, 1); arms = lerp(-0.55, 1.5, k); lean = lerp(0.12, -0.35, k); head = -0.2 * k; legs = 0; }
    else if (e.state === 'lunge') { arms = -1.5; lean = 0.55; legs = Math.sin(e.t * 18) * 0.6; head = 0.3; }
    else if (e.state === 'recover') { const k = clamp(e.t / 0.7, 0, 1); arms = lerp(-0.9, -0.3, k); lean = lerp(0.5, 0.12, k); legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, arms, 0, 0.1); set(p.ArmR, arms + Math.sin(ph + 1) * 0.1, 0, -0.1);
    set(p.Torso, lean, Math.sin(ph) * 0.08, 0);
    set(p.Head, head, Math.sin(E.G.time * 0.9 + e.wob) * 0.25, 0);
    if (p.Hips) p.Hips.position.y = e.base.Hips.y + Math.abs(Math.sin(ph)) * 0.04 * run;
  },

  w7flies(E, e) {
    const p = e.parts, t = E.G.time * 1.0 + e.wob;
    ['FlyA', 'FlyB', 'FlyC', 'FlyD', 'FlyE', 'FlyF'].forEach((n, i) => {
      const o = p[n]; if (!o) return;
      const b = e.base[n], f = 3.1 + i * 0.7;
      o.position.set(b.x + Math.sin(t * f + i * 1.7) * 0.2, b.y + Math.sin(t * (f + 1.3) + i) * 0.14, b.z + Math.cos(t * f * 0.9 + i * 2.1) * 0.2);
      o.rotation.set(Math.sin(t * 7 + i) * 0.35, t * 4 + i, Math.sin(t * 9 + i * 2) * 0.35);
    });
  },

  w7bloom(E, e, run) {
    const p = e.parts, t = E.G.time + e.wob, rage = e.boss && e.boss.rage ? 1 : 0;
    let rear = e.castK || 0, crouch = 0;
    if (e.state === 'slamWind') crouch = clamp(e.t / 0.95, 0, 1);
    if (e.state === 'slam') crouch = 1 - clamp(e.t / 0.4, 0, 1);
    if (p.Body) { p.Body.position.y = e.base.Body.y - crouch * 0.25; p.Body.scale.set(1 + crouch * 0.06, 1 - crouch * 0.1, 1 + crouch * 0.06); p.Body.rotation.set(Math.sin(t * 0.7) * 0.015, 0, Math.cos(t * 0.6) * 0.015); }
    if (p.Head) {
      p.Head.rotation.set(-rear * 0.5 + crouch * 0.3 + Math.sin(t * 0.9) * 0.04, Math.sin(t * 0.5) * 0.1, Math.cos(t * 0.7) * 0.03);
      p.Head.position.y = e.base.Head.y - crouch * 0.1 + rear * 0.1;
    }
    // petals open wide when it casts and breathe at rest
    const open = 0.1 + rear * 0.55 + Math.sin(t * 1.4) * 0.05 + rage * 0.08 - crouch * 0.25;
    ['PetalA', 'PetalB', 'PetalC', 'PetalD', 'PetalE', 'PetalF'].forEach((n, i) => {
      const o = p[n], b = e.base[n]; if (!o || !b) return;
      const L = Math.hypot(b.x, b.z) || 1, dx = b.x / L, dz = b.z / L;
      o.quaternion.setFromAxisAngle(new THREE.Vector3(dz, 0, -dx), -(open + Math.sin(t * 1.4 + i) * 0.04));
    });
    set(p.VineL, Math.sin(t * 1.1) * 0.12 - rear * 0.5, 0, Math.sin(t * 0.8) * 0.1 - rear * 0.3);
    set(p.VineR, Math.sin(t * 1.1 + 1.5) * 0.12 - rear * 0.5, 0, -Math.sin(t * 0.8) * 0.1 + rear * 0.3);
    void run;
  },

  w7hag(E, e, run) {
    const p = e.parts, t = E.G.time + e.wob, ph = e.phase * 0.8, cast = e.castK || 0;
    let crouch = 0;
    if (e.state === 'slamWind') crouch = clamp(e.t / 0.95, 0, 1);
    if (e.state === 'slam') crouch = 1 - clamp(e.t / 0.4, 0, 1);
    if (e.blinkK != null) e.model.scale.setScalar(e.scale * Math.max(0.02, e.blinkK));
    const stride = Math.sin(ph) * 0.3 * Math.min(1.2, run + 0.1);
    set(p.LegL, stride + crouch * 0.2, 0, -crouch * 0.12); set(p.LegR, -stride + crouch * 0.2, 0, crouch * 0.12);
    if (p.Body) { p.Body.position.y = e.base.Body.y - crouch * 0.35 + Math.abs(Math.cos(ph)) * 0.05 * run + Math.sin(t * 1.3) * 0.03; p.Body.rotation.set(0.04 * run - cast * 0.08, 0, Math.sin(ph) * 0.03 * run); }
    // she stirs the cauldron at rest, throws her arms up when casting
    const stir = Math.sin(t * 3) * 0.25;
    set(p.ArmL, -0.4 - cast * 1.7 + stir * (1 - cast) - crouch * 0.4, 0, 0.15 + cast * 0.3);
    set(p.ArmR, -0.4 - cast * 1.7 - stir * (1 - cast) - crouch * 0.4, 0, -0.15 - cast * 0.3);
    if (p.Head) p.Head.rotation.set(-cast * 0.3, Math.sin(t * 0.8) * 0.15, Math.sin(t * 0.6) * 0.05);
  },
};

// ------------------------------------------------------------------ custom hazard: erupting roots
const ROOTS = {
  pending: [], items: [], mesh: null, scene: null,
  ensure(G) {
    if (this.mesh && this.scene === G.scene) return;
    const geo = new THREE.CylinderGeometry(0.03, 0.3, 1, 6, 1).translate(0, 0.5, 0).toNonIndexed();
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const k = clamp(pos.getY(i), 0, 1); col[i * 3] = lerp(0.1, 0.45, k * k); col[i * 3 + 1] = lerp(0.07, 1.0, k * k); col[i * 3 + 2] = lerp(0.03, 0.15, k * k); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, emissive: new THREE.Color(0.05, 0.4, 0.03), emissiveIntensity: 0.8 });
    this.mesh = new THREE.InstancedMesh(geo, mat, 90);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    G.scene.add(this.mesh); this.scene = G.scene;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.eu = new THREE.Euler(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
  },
  // a root is marked on the ground, then bursts out
  add(G, x, z, { wind = 0.85, dmg = 12, r = 1.3, owner = null } = {}) {
    this.ensure(G);
    const dec = G.fx.telegraph(x, z, r, 1, RED, RED2, true);
    this.pending.push({ x, z, t: 0, at: wind, dec, dmg, r, owner });
  },
  update(G, dt) {
    if (!this.mesh) return;
    const H = G.hero;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t += dt;
      if (s.dec) s.dec.u.uAge.value = clamp(s.t / s.at, 0, 1);
      if (s.t < s.at) continue;
      G.fx.releaseDecal(s.dec);
      for (let k = 0; k < 4; k++) {
        if (this.items.length >= 88) this.items.shift();
        const a = rand(0, TAU), rr = k ? rand(0.2, 0.55) * s.r : 0;
        this.items.push({ x: s.x + Math.cos(a) * rr, z: s.z + Math.sin(a) * rr, ry: rand(0, TAU), tx: rand(-0.35, 0.35), tz: rand(-0.35, 0.35), sc: (k ? rand(0.7, 1.0) : 1.15) * s.r, t: 0 });
      }
      G.fx.dust({ x: s.x, y: 0, z: s.z }, 5, 0.5, { size: 0.6, speed: 2.5, opacity: 0.35, life: 0.5 });
      G.fx.spark({ x: s.x, y: 0.3, z: s.z }, 6, [0.5, 1.2, 0.2], { speed: 5, up: 5, size: 0.06, life: 0.5, grav: 14 });
      G.audio.play('land', 0.8);
      if (H && !H.dead && Math.hypot(H.pos.x - s.x, H.pos.z - s.z) < s.r + H.radius * 0.6) H.hurt(s.dmg, { x: s.x, z: s.z });
      this.pending.splice(i, 1);
    }
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.t > 1.2) { this.items.splice(i, 1); continue; }
      const grow = it.t < 0.12 ? 1 - Math.pow(1 - it.t / 0.12, 3) : 1;
      const sink = it.t > 0.8 ? (it.t - 0.8) / 0.4 : 0;
      const sc = it.sc * Math.max(0.001, grow * (1 - sink * 0.8));
      this.eu.set(it.tz, it.ry, -it.tx); this.q.setFromEuler(this.eu);
      this.p.set(it.x, -sink * 0.6 * it.sc, it.z); this.s.set(sc * 0.9, sc * 2.1, sc * 0.9);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  },
  dropOwner(G, o) {
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.pending[i].owner === o) { G.fx.releaseDecal(this.pending[i].dec); this.pending.splice(i, 1); }
  },
  clear(G) {
    for (const s of this.pending) G.fx.releaseDecal(s.dec);
    this.pending.length = 0; this.items.length = 0; if (this.mesh) this.mesh.count = 0;
  },
  zones(out) { for (const s of this.pending) out.push([s.x, s.z, s.r + 0.6]); },
};
export const HAZARDS = [ROOTS];

// ------------------------------------------------------------------ boss moves
export const MOVES = {
  // pollen bombs land in a ring around where the hero stands (gaps between them), leaving slowing puddles;
  // then one more bomb on the middle
  w7pollen: {
    weight: () => 1.3,
    start(c) {
      const { G, e, H, A } = c;
      A.wind = c.rage ? 0.9 : 1.05; A.n = c.rage ? 6 : 5; A.R = c.rage ? 4.3 : 3.9; A.dur = 1.15; A.off = rand(0, TAU);
      A.ctr = clampIn(G, predict(H, 0.15).x, predict(H, 0.15).z, 1.5);
      A.decals = [G.fx.decal(DECAL.ring, A.ctr.x, A.ctr.z, A.R, { color: RED, color2: RED2, manual: true, p: [0.03, 0, 0, 0], pull: 0.6, gain: 0.35, alpha: 0.7 })];
      A.decals[0].u.uAge.value = 0.4;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, H, A } = c, fx = G.fx;
      e.castK = Math.min(1, A.t / 0.45);
      faceTo(e, A.ctr.x, A.ctr.z, 6, dt);
      if (A.t < A.wind && Math.random() < 0.8) fx.add.emit(e.pos.x + rand(-1, 1), e.scale * 2.2 + rand(-0.4, 0.4), e.pos.z + rand(-1, 1), 0, 0, 0, 0.3, 0.14, 0.02, [...PAL.w7rot.core, 1], null, 0, 0);
      const from = { x: e.pos.x, y: e.scale * 2.4, z: e.pos.z };
      if (!A.fired && A.t >= A.wind) {
        A.fired = 1;
        for (const d of A.decals) fx.releaseDecal(d);
        A.decals.length = 0;
        for (let i = 0; i < A.n; i++) {
          const a = A.off + (i / A.n) * TAU, q = clampIn(G, A.ctr.x + Math.cos(a) * A.R, A.ctr.z + Math.sin(a) * A.R, 0.8);
          G.hazards.lob(from, q.x, q.z, { dur: A.dur, r: 1.5, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), pal: PAL.w7rot, burn: 5, burnOpts: puddle([0.55, 0.9]) });
        }
        G.audio.play('throw');
      }
      if (A.fired === 1 && A.t >= A.wind + 0.65) {
        A.fired = 2;
        const p = predict(H, 0.25), q = clampIn(G, p.x, p.z, 0.8);
        G.hazards.lob(from, q.x, q.z, { dur: 1.05, r: 1.7, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), pal: PAL.w7rot, burn: 4, burnOpts: puddle([0.55, 0.9]) });
        G.audio.play('throw');
      }
      return A.t >= A.wind + 0.65 + 1.05 + 0.4;
    },
  },

  // a chain of roots erupts toward the hero, each one marked first; keep moving and it trails behind
  w7roots: {
    weight: d => (d < 14 ? 1.2 : 0.8),
    start(c) {
      const { e, A } = c;
      A.n = c.rage ? 9 : 7; A.wind = 0.8; A.step = c.rage ? 0.38 : 0.44;
      A.head = { x: e.pos.x, z: e.pos.z };
      c.G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      while (A.fired < A.n && A.t >= A.wind + A.fired * A.step) {
        const p = predict(H, 0.3);
        let dx = p.x - A.head.x, dz = p.z - A.head.z, L = Math.hypot(dx, dz);
        if (L < 0.01) { dx = Math.sin(e.facing); dz = Math.cos(e.facing); L = 1; }
        const reach = A.fired === 0 ? e.radius + 1.0 : 2.4;
        const q = clampIn(G, A.head.x + dx / L * reach, A.head.z + dz / L * reach, 0.8);
        A.head.x = q.x; A.head.z = q.z;
        ROOTS.add(G, q.x, q.z, { wind: 0.85, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), r: 1.3, owner: e });
        A.fired++;
      }
      return A.t >= A.wind + A.n * A.step + 0.85 + 0.2;
    },
    zones(A, e, zones) { void A; void e; void zones; },
  },

  // the cauldron boils over: a volley of toxic blobs lands where the hero is heading
  w7cauldron: {
    weight: d => (d > 3 ? 1.3 : 0.8),
    start(c) { const { A } = c; A.wind = c.rage ? 0.8 : 0.95; A.n = c.rage ? 7 : 5; A.gap = c.rage ? 0.3 : 0.36; c.G.audio.play('warn'); },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      e.castK = Math.min(1, A.t / 0.5);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      if (A.t < A.wind && Math.random() < 0.9) fx.add.emit(e.pos.x + rand(-1, 1), e.scale * 2.4 + rand(-0.3, 0.3), e.pos.z + rand(-1, 1), 0, 1.5, 0, 0.4, 0.16, 0.02, [...PAL.w7rot.core, 1], null, 0, 0);
      while (A.fired < A.n && A.t >= A.wind + A.fired * A.gap) {
        const p = predict(H, 0.5), a = rand(0, TAU), r = A.fired ? rand(0.8, 2.8) : 0;
        const q = clampIn(G, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.8);
        G.hazards.lob({ x: e.pos.x, y: e.scale * 2.3, z: e.pos.z }, q.x, q.z, { dur: 1.2, r: 1.6, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), pal: PAL.w7rot, burn: 5, burnOpts: puddle([0.7, 0.8]) });
        fx.burst({ x: e.pos.x, y: e.scale * 2.3, z: e.pos.z }, 6, PAL.w7rot.main, { speed: 4, life: 0.35, size: 0.1 });
        G.audio.play('throw', 0.8);
        A.fired++;
      }
      return A.t >= A.wind + A.n * A.gap + 0.6;
    },
  },

  // she curses the ground at her feet, blinks away and curses the ground where the hero is; each circle bursts after a delay
  w7hex: {
    weight: d => (d < 14 ? 1.3 : 1.0),
    noMove: () => true,
    start(c) { const { A } = c; A.phase = 'mark'; A.pt = 0; A.rounds = c.rage ? 2 : 1; A.round = 0; c.G.audio.play('warn'); },
    curse(c, x, z, r, wind) {
      const { G, e } = c;
      G.hazards.blast(x, z, r, wind, Math.round(e.type.dmg * 1.1 * e.dmgMul), PAL.w7hex, { fire: false, lava: false, debris: 'bit', owner: e });
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      A.pt += dt;
      if (A.phase === 'mark') {
        e.castK = Math.min(1, A.pt / 0.5);
        faceTo(e, H.pos.x, H.pos.z, 6, dt);
        if (A.pt >= 0.65) { MOVES.w7hex.curse(c, e.pos.x, e.pos.z, e.radius + 1.9, c.rage ? 1.9 : 2.2); A.phase = 'out'; A.pt = 0; G.audio.play('dash', 0.8); fx.smoke({ x: e.pos.x, y: 2, z: e.pos.z }, 8, { size: 1.4, spread: 0.8, rise: 1.5, life: 0.9, opacity: 0.6, color: [0.05, 0.02, 0.08] }); }
        return false;
      }
      if (A.phase === 'out') {
        e.blinkK = 1 - clamp(A.pt / 0.4, 0, 1);
        if (A.pt >= 0.4) {
          e.landed = false; A.phase = 'gone'; A.pt = 0;
          // somewhere across the arena, off the circle she left
          let best = null;
          for (let i = 0; i < 24; i++) {
            const q = G.world.poly.randomPoint(Math.random, 2.5), d = Math.hypot(q.x - H.pos.x, q.z - H.pos.z), d2 = Math.hypot(q.x - e.pos.x, q.z - e.pos.z);
            if (d > 6 && d < 12 && d2 > e.radius + 4.5 && !G.world.obstacleAt(q.x, q.z, 1.5)) { best = q; break; }
          }
          A.to = landSpot(G.world, best ? best.x : -H.pos.x * 0.6, best ? best.z : -H.pos.z * 0.6, e.radius);
        }
        return false;
      }
      if (A.phase === 'gone') {
        e.blinkK = 0;
        if (A.pt >= 0.35) { e.pos.copy(A.to); e.vel.set(0, 0, 0); A.phase = 'in'; A.pt = 0; fx.burst({ x: e.pos.x, y: 2, z: e.pos.z }, 14, PAL.w7hex.main, { speed: 5, life: 0.5, size: 0.12 }); G.audio.play('dash', 0.8); }
        return false;
      }
      if (A.phase === 'in') {
        e.blinkK = clamp(A.pt / 0.4, 0, 1);
        faceTo(e, H.pos.x, H.pos.z, 10, dt);
        if (A.pt >= 0.4) {
          e.blinkK = null; e.landed = true;
          const p = predict(H, 0.3), q = clampIn(G, p.x, p.z, 0.8);
          MOVES.w7hex.curse(c, q.x, q.z, 2.9, c.rage ? 1.9 : 2.2);
          e.castK = 1; A.phase = 'cast'; A.pt = 0; A.round++;
        }
        return false;
      }
      // cast: she points, then another round (enraged) or done
      e.castK = Math.sin(Math.PI * clamp(A.pt / 0.7, 0, 1));
      if (A.pt >= 0.7) { if (A.round < A.rounds) { A.phase = 'mark'; A.pt = 0; } else return true; }
      return false;
    },
    cleanup(c) { const { e } = c; e.blinkK = null; e.castK = 0; if (e.alive) e.landed = true; },
  },
};

// ------------------------------------------------------------------ the world
export const WORLD = {
  id: 'rotbloom', n: 7, ready: true, pack: 'w7', name: 'Rotbloom Mire', tag: 'Toxic swamp', color: '#9aff6a',
  blurb: 'A rotting swamp of giant flowers and bubbling bog. Toads spit spores, snapping plants wait in the reeds, and the dead do not stay down.',
  top: ['#24301a', '#364424', '#4a5a2c', '#6a7a4a'],
  cliff: { a: '#3e4434', b: '#2e3428', moss: '#4a5a24', deep: '#141a10', vein: '#9aff4a', lip: '#5e6a4a' },
  grass: [[0.03, 0.09, 0.02], [0.045, 0.12, 0.025], [0.06, 0.13, 0.03], [0.04, 0.1, 0.06], [0.08, 0.13, 0.03]],
  tip: [0.55, 1.0, 0.18], density: 0.9,
  obstacles: [['W7_RotFlower', 1.2, 'tall', 0.85], ['W7_SwampTree', 1.2, 'tall', 0.95], ['W7_Toadstools', 1.1, 'shroom short', 0.95], ['W7_Stump', 1.0, 'block short', 0.9],
    ['W7_BogRock', 1.2, 'rock small crystal']],
  edge: [['W7_Reeds', 0.22], ['W7_Fungi', 0.16], ['W7_Sprout', 0.16], ['W7_BogRock', 0.1, 'rock'], ['W7_Toadstools', 0.07, 'tall'], ['W7_Thorn', 0.06]],
  lowEdge: 'W7_Reeds',
  poolEdge: [['W7_Reeds', 0.4], ['W7_Fungi', 0.25], ['W7_BogRock', 0.2], ['W7_Sprout', 0.15]],
  inner: [['W7_Fungi', 0.35], ['W7_Sprout', 0.35], ['W7_Reeds', 0.3]],
  crystals: ['W7_SporePod', 'W7_SporePod'], rocks: ['W7_BogRock'], portalStone: 'W7_Totem', braziers: 0,
  enemyRim: [0.3, 0.85, 0.2],
  cracks: { decal: 'lava', color: [0.3, 1.0, 0.1], color2: [0.04, 0.18, 0.02], n: 3, motes: [0.5, 1.3, 0.3], embers: false, alpha: 0.6 },
  pool: { kind: 'lava', deep: [0.008, 0.025, 0.005], surf: [0.22, 0.95, 0.08], glow: [0.5, 1.6, 0.25], bank: '#18220f' },
  layouts: ['pond', 'puddles', 'grove', 'twinPools', 'ruins', 'scatter', 'river', 'pillars', 'diamond', 'ring', 'lanes', 'center'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.004, 0.01, 0.004], mid: [0.016, 0.034, 0.012], n1: [0.12, 0.34, 0.06], n2: [0.28, 0.08, 0.34], n3: [0.3, 0.36, 0.05], glow: [0.45, 0.8, 0.2] },
  fog: 0x081204, env: { lo: [0.04, 0.06, 0.03], hi: [0.12, 0.22, 0.1], key: [0.5, 0.9, 0.4], fill: [0.45, 0.25, 0.6] },
  light: { hemi: [0x9cc07a, 0x2a2036, 2.2], moon: [0xd8f0b8, 2.3], back: [0xb060ff, 0.8], lantern: 0xc8ff90 },
  clouds: [[[0.05, 0.1, 0.02], [0.08, 0.03, 0.1]], [[0.04, 0.07, 0.02], [0.05, 0.02, 0.07]], [[0.03, 0.05, 0.015], [0.04, 0.015, 0.05]]],
  weather: { a: [0.5, 1.2, 0.25], b: [1.2, 1.1, 0.5], rise: 0.3, sway: 0.8, size: 0.8 },
  roster: { w7toad: [1, 3], w7snapper: [2, 2], w7zombie: [3, 2.2], w7flies: [4, 1.8] },
  elites: ['w7zombie', 'w7snapper', 'w7toad'],
  bosses: [
    { name: 'MOTHER BLOOM', model: 'w7bloom', hp: 4200, scale: 1.6, summon: ['w7toad', 'w7toad', 'w7flies'],
      phases: [['spiral', 'spikes', 'summon', 'fan', 'w7pollen', 'w7roots'], ['spiral', 'spikes', 'summon', 'fan', 'w7pollen', 'w7roots', 'w7pollen', 'w7roots']] },
    { name: 'THE BOG HAG', model: 'w7hag', hp: 16000, scale: 2.1, final: true, summon: ['w7zombie', 'w7toad', 'w7flies'],
      phases: [['leap', 'fan', 'rings', 'summon', 'w7cauldron', 'w7hex'], ['leap', 'fan', 'rings', 'summon', 'w7cauldron', 'w7hex', 'w7cauldron', 'spiral']] },
  ],
  foes: ['Spore Toads', 'Snapping Plants', 'Bog Zombies', 'Swarm Flies'],
  foeInfo: [['Spore Toads', 'Hop in, then spit a glob that leaves a toxic puddle.'], ['Snapping Plants', 'Rooted. Mark a cone and snap it, or spit three seeds.'],
    ['Bog Zombies', 'Shamble, then lurch down a marked lane. Leave a puddle.'], ['Swarm Flies', 'A fast, erratic cluster. Touch damage only.']],
};
