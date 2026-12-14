import * as THREE from 'three';
import { PAL } from './combat.js';
import { DECAL, SHAPE, CURVE } from './vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp } from './util.js';
import { laneDist } from './hazards.js';

// =====================================================================================
//  Monsters of the later worlds: their stats (merged into TYPES), behaviours and poses.
//  World 2, Amethyst Hollow: crawlers dart in zig-zags, geode bats circle and swoop,
//  shard golems lob crystals, prism turrets fire laser lanes.
//  World 3, Cinder Shelf: slugs leave burning trails, imps blink in and throw fire,
//  cinder bombs roll in and blow up, obsidian brutes charge down long lanes.
// =====================================================================================

export const RED = [1.3, 0.16, 0.5], RED2 = [1.7, 0.7, 1.2];
export const base = { tele: 0.8, fall: 0.38, shake: 0.06, landR: 1.2, mass: 1, shadowR: 0.9, cast: false, xp: [0, 1], gold: 0.08 };

export const FOE_TYPES = {
  // ---------------------------------------------------------------- Amethyst Hollow
  crawler: { ...base, key: 'crawler', cost: 1, root: 'Crawler', hp: 34, speed: 5.2, radius: 0.55, scale: 1.3, dmg: 8, hitH: 0.9, ai: 'skitter', pose: 'crawler',
    parts: ['Body', 'Leg1L', 'Leg2L', 'Leg3L', 'Leg1R', 'Leg2R', 'Leg3R'] },
  geodeBat: { ...base, key: 'geodeBat', cost: 2, root: 'GeodeBat', hp: 66, speed: 3.6, radius: 0.7, scale: 1.25, dmg: 10, hitH: 2.6, float: true, ai: 'swoop', pose: 'bat',
    shadowR: 1.0, xp: [0, 2], gold: 0.15, parts: ['Body', 'WingL', 'WingR'] },
  shardGolem: { ...base, key: 'shardGolem', cost: 4, root: 'ShardGolem', hp: 240, speed: 1.9, radius: 1.1, scale: 1.25, dmg: 14, hitH: 3.0, tele: 1.0, fall: 0.45, shake: 0.25,
    landR: 2.4, mass: 5, shadowR: 1.9, cast: true, ai: 'lobber', pose: 'golem', xp: [1, 2], gold: 0.5, parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
  prism: { ...base, key: 'prism', cost: 3, root: 'Prism', hp: 150, speed: 0, radius: 0.75, scale: 1.25, dmg: 14, hitH: 3.2, tele: 0.9, landR: 1.6, mass: 99, shadowR: 1.1,
    cast: true, ai: 'turret', pose: 'prism', xp: [1, 1], gold: 0.3, parts: ['Body', 'Head'] },
  // ---------------------------------------------------------------- Cinder Shelf
  slug: { ...base, key: 'slug', cost: 1.4, root: 'Slug', hp: 72, speed: 1.9, radius: 0.75, scale: 1.3, dmg: 9, hitH: 0.9, ai: 'trail', pose: 'slug', pal: 'fire',
    shadowR: 1.1, parts: ['Body', 'Eyes'], onDeath: 'burn' },
  imp: { ...base, key: 'imp', cost: 2, root: 'Imp', hp: 56, speed: 3.0, radius: 0.6, scale: 1.3, dmg: 10, hitH: 2.2, float: true, ai: 'blink', pose: 'imp', pal: 'fire',
    xp: [0, 2], gold: 0.15, parts: ['Body', 'Head', 'ArmL', 'ArmR', 'Tail'] },
  bomb: { ...base, key: 'bomb', cost: 1.5, root: 'Bomb', hp: 40, speed: 4.6, radius: 0.62, scale: 1.25, dmg: 18, hitH: 1.3, ai: 'bomb', pose: 'bomb', pal: 'fire',
    parts: ['Body', 'Fuse'], onDeath: 'blast' },
  brute: { ...base, key: 'brute', cost: 6, root: 'Brute', hp: 430, speed: 2.4, radius: 1.25, scale: 1.3, dmg: 16, hitH: 3.2, tele: 1.1, fall: 0.48, shake: 0.4, landR: 3.0,
    mass: 7, shadowR: 2.2, cast: true, big: true, ai: 'brute', pose: 'ravager', pal: 'fire', xp: [2, 2], gold: 0.9, parts: ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
  // ---------------------------------------------------------------- bosses (stats come from the world's boss entry)
  matriarch: { ...base, key: 'matriarch', root: 'Matriarch', hp: 1, speed: 2.6, radius: 1.7, scale: 1.18, dmg: 18, hitH: 2.6, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5,
    mass: 8, shadowR: 3.0, cast: true, big: true, pose: 'spider', parts: ['Body', 'Head', 'Leg1L', 'Leg2L', 'Leg3L', 'Leg4L', 'Leg1R', 'Leg2R', 'Leg3R', 'Leg4R'] },
  prismHeart: { ...base, key: 'prismHeart', root: 'PrismHeart', hp: 1, speed: 1.8, radius: 1.9, scale: 1.14, dmg: 18, hitH: 5.0, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5,
    mass: 8, shadowR: 2.6, cast: false, big: true, float: true, pose: 'heart', parts: ['Core', 'Shards', 'Ring'] },
  wyrm: { ...base, key: 'wyrm', root: 'Wyrm', hp: 1, speed: 2.6, radius: 1.5, scale: 1.1, dmg: 18, hitH: 3.0, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'fire',
    mass: 8, shadowR: 2.4, cast: true, big: true, pose: 'wyrm', parts: ['Head', 'Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'] },
  ashKing: { ...base, key: 'ashKing', root: 'AshKing', hp: 1, speed: 2.4, radius: 1.65, scale: 1.19, dmg: 18, hitH: 3.8, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'fire',
    mass: 8, shadowR: 2.6, cast: true, big: true, parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
};

export const pal = e => PAL[e.type.pal] || PAL.enemy;
export const aimYaw = (e, H) => Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
export function shoot(E, e, yaw, v, k = 1, y = 1.4, r = 0.35) {
  E.G.proj.spawn({
    kind: 'orb', team: 'enemy', pos: new THREE.Vector3(e.pos.x + Math.sin(yaw) * e.radius * 0.6, y, e.pos.z + Math.cos(yaw) * e.radius * 0.6),
    vel: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(v), life: 3.4, radius: r, dmg: Math.round(e.type.dmg * k * e.dmgMul), pal: pal(e), y,
  });
}
// touching the hero hurts (when on the ground and not stunned)
export function contact(E, e, d, k = 1) {
  const H = E.G.hero;
  if (e.lift <= 0.2 && e.stun <= 0 && d < e.radius + H.radius + 0.05) H.hurt(Math.round(e.type.dmg * k * e.dmgMul), e.pos);
}
// free spot near the hero for blinks: on the island, off obstacles and pools
export function spotNear(E, r0, r1) {
  const G = E.G, H = G.hero, W = G.world;
  for (let i = 0; i < 30; i++) {
    const a = rand(0, TAU), r = rand(r0, r1);
    const x = H.pos.x + Math.cos(a) * r, z = H.pos.z + Math.sin(a) * r;
    if (W.poly.contains(x, z) && W.poly.nearest(x, z).d > 1.2 && !W.obstacleAt(x, z, 0.9)) return { x, z };
  }
  return null;
}

// =====================================================================================
//  Behaviours: ai(E, e, dt, dP) moves the monster, attacks, and places it
// =====================================================================================
export const AI = {
  // quick darts in a zig-zag with short rests
  skitter(E, e, dt, dP) {
    const T = e.type;
    e.dartT = (e.dartT ?? rand(0, 0.5)) - dt;
    let speed;
    if (e.darting) {
      speed = T.speed * 1.35 * (e.elite ? 1.1 : 1);
      if (e.dartT <= 0) { e.darting = false; e.dartT = rand(0.45, 0.7); }
    } else {
      // the pause between darts is the window to shoot
      speed = 0;
      if (e.dartT <= 0) { e.darting = true; e.dartT = 0.3; e.zig = -(e.zig || 1); }
    }
    e.steer = e.darting && dP > 2.2 ? e.zig * 0.62 : 0;
    const d = E._move(e, dt, speed);
    contact(E, e, d);
    E._place(e, dt, speed / T.speed);
  },

  // circles at range, then either spits a spread or swoops through the hero's spot
  swoop(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    if (e.state === 'chase') {
      speed = dP > 9 ? T.speed : dP < 5 ? -T.speed * 0.8 : T.speed * 0.9;
      e.steer = dP < 9 && dP > 5 ? e.orbit * 1.35 : 0;
      if (e.atkCd <= 0 && !H.dead) {
        e.swoops = (e.swoops || 0) + 1;
        if (e.swoops % 2 === 0 && dP < 10) {
          // swoop: a short lane, then a fast dive along it
          e.state = 'windup'; e.t = 0;
          e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
          e.lungeLen = Math.min(dP + 3, 11);
          const mid = e.pos.clone().addScaledVector(e.lungeDir, e.lungeLen / 2);
          e.decal = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: Math.atan2(e.lungeDir.x, e.lungeDir.z) + Math.PI / 2, sx: e.lungeLen / 2, sz: e.radius + 0.3, pull: 1.0, gain: 0.55 });
        } else { e.state = 'charge'; e.t = 0; }
      }
    } else if (e.state === 'charge') {
      e.steer = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 8, dt);
      if (Math.random() < 0.5) fx.add.emit(e.pos.x + rand(-0.5, 0.5), 2.2 + rand(-0.4, 0.4), e.pos.z + rand(-0.5, 0.5), 0, 0, 0, 0.3, 0.06, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t > 0.5) {
        const n = e.elite ? 5 : 3, y = aimYaw(e, H);
        for (let i = 0; i < n; i++) shoot(E, e, y + (i - (n - 1) / 2) * 0.3, 7.0, 1, 2.0);
        fx.glow({ x: e.pos.x, y: 2.0, z: e.pos.z }, 1.3, pal(e).main, 0.15, 0.6);
        G.audio.play('orb');
        e.state = 'chase'; e.t = 0; e.atkCd = rand(2.4, 3.2);
      }
    } else if (e.state === 'windup') {
      e.steer = 0;
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.7);
      if (e.t >= 0.7) { e.state = 'lunge'; e.t = 0; e.swoopHit = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('dash'); }
    } else if (e.state === 'lunge') {
      e.vel.copy(e.lungeDir).multiplyScalar(12);
      e.lift = -0.25 * Math.sin(Math.PI * clamp(e.t / 0.9, 0, 1));
      if (!e.swoopHit && dP < e.radius + H.radius + 0.1 && H.hurt(Math.round(T.dmg * 1.2 * e.dmgMul), e.pos)) e.swoopHit = true;
      if (e.t >= e.lungeLen / 12) { e.state = 'chase'; e.t = 0; e.lift = 0; e.atkCd = rand(1.6, 2.4); }
    }
    const d = E._move(e, dt, speed, e.state === 'lunge');
    void d;
    E._place(e, dt, 1);
  },

  // a slow walker that keeps its distance and lobs crystals at the hero's spot
  lobber(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type;
    let speed = dP > 9 ? T.speed : dP < 4.5 ? -T.speed * 0.6 : 0.15 * T.speed;
    if (e.state === 'chase' && e.atkCd <= 0 && dP < 15 && !H.dead) {
      e.state = 'throwWind'; e.t = 0;
      const n = e.elite ? 3 : 1;
      e.targets = [];
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), r = i ? rand(2.2, 3.4) : 0;
        const q = new THREE.Vector3(H.pos.x + H.vel.x * 0.4 + Math.cos(a) * r, 0, H.pos.z + H.vel.z * 0.4 + Math.sin(a) * r);
        G.world.poly.clampInside(q, 0.5);
        e.targets.push(q);
      }
    }
    if (e.state === 'throwWind') {
      speed = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 8, dt);
      if (e.t >= 0.6) {
        for (const q of e.targets) G.hazards.lob({ x: e.pos.x, y: 3.2, z: e.pos.z }, q.x, q.z, { dur: 0.95, r: 1.7, dmg: Math.round(T.dmg * e.dmgMul), pal: pal(e) });
        G.audio.play('throw');
        e.state = 'throw'; e.t = 0;
      }
    } else if (e.state === 'throw') {
      speed = 0;
      if (e.t >= 0.45) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.8, 3.8); }
    }
    const d = E._move(e, dt, speed);
    contact(E, e, d);
    E._place(e, dt, Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },

  // rooted: turns its prism, marks a lane, then fires a beam down it
  turret(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    if (e.state === 'chase') {
      e.aim = angleDamp(e.aim ?? e.facing, aimYaw(e, H), 2.5, dt);
      if (e.atkCd <= 0 && dP < 20 && !H.dead) {
        e.state = 'aim'; e.t = 0;
        const n = e.elite ? 3 : 1;
        e.lanes = [];
        for (let i = 0; i < n; i++) {
          const yaw = aimYaw(e, H) + (i - (n - 1) / 2) * 0.35;
          const mid = { x: e.pos.x + Math.sin(yaw) * 9, z: e.pos.z + Math.cos(yaw) * 9 };
          const dec = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: 9, sz: 0.55, pull: 1.0, gain: 0.55 });
          e.lanes.push({ yaw, dec });
        }
        G.audio.play('warn');
      }
    } else if (e.state === 'aim') {
      e.aim = angleDamp(e.aim, e.lanes[(e.lanes.length - 1) >> 1].yaw, 12, dt);
      for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.9);
      if (Math.random() < 0.6) fx.add.emit(e.pos.x + rand(-0.3, 0.3), 2.8 + rand(-0.3, 0.3), e.pos.z + rand(-0.3, 0.3), 0, 0, 0, 0.25, 0.08, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.9) {
        for (const L of e.lanes) {
          fx.releaseDecal(L.dec);
          G.hazards.beams.add(e.pos.x + Math.sin(L.yaw) * 0.6, e.pos.z + Math.cos(L.yaw) * 0.6, L.yaw, 18, 0.7, pal(e), 0.3, 2.8);
          if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, L.yaw, 18) < 0.55 + H.radius * 0.6) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
        }
        e.lanes = null;
        G.audio.play('beam');
        G.shake(0.12);
        e.state = 'fire'; e.t = 0;
      }
    } else if (e.state === 'fire') {
      if (e.t >= 0.35) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.4); }
    }
    E._move(e, dt, 0);
    E._place(e, dt, 0);
  },

  // crawls after the hero, leaving burning ground behind it
  trail(E, e, dt) {
    const G = E.G, T = e.type;
    e.dropT = (e.dropT ?? rand(0, 0.4)) - dt;
    if (e.dropT <= 0 && e.landed) {
      e.dropT = 0.55;
      G.hazards.burn(e.pos.x, e.pos.z, 0.85, 2.8, Math.round(T.dmg * 0.6 * e.dmgMul));
    }
    const d = E._move(e, dt, T.speed * (e.elite ? 1.15 : 1));
    contact(E, e, d);
    E._place(e, dt, 1);
  },

  // vanishes in smoke, appears near the hero, throws two fireballs
  blink(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      speed = dP > 7 ? T.speed : dP < 4 ? -T.speed * 0.7 : 0.2 * T.speed;
      if (e.atkCd <= 0 && !H.dead) { e.state = 'out'; e.t = 0; G.audio.play('dash', 0.6); fx.smoke({ x: e.pos.x, y: 1.2, z: e.pos.z }, 6, { size: 0.9, spread: 0.4, rise: 1.5, life: 0.8, opacity: 0.6, color: [0.05, 0.02, 0.02] }); }
    } else if (e.state === 'out') {
      e.blinkK = 1 - clamp(e.t / 0.28, 0, 1);
      if (e.t >= 0.28) {
        const q = spotNear(E, 4.5, 7);
        if (q) { e.pos.x = q.x; e.pos.z = q.z; }
        fx.burst({ x: e.pos.x, y: 1.4, z: e.pos.z }, 12, pal(e).main, { speed: 4, life: 0.4, size: 0.1 });
        e.state = 'in'; e.t = 0;
      }
    } else if (e.state === 'in') {
      e.blinkK = clamp(e.t / 0.3, 0, 1);
      e.facing = aimYaw(e, H);
      if (e.t >= 0.3) { e.state = 'charge'; e.t = 0; e.shots = 0; }
    } else if (e.state === 'charge') {
      e.facing = angleDamp(e.facing, aimYaw(e, H), 10, dt);
      const n = e.elite ? 3 : 2;
      while (e.shots < n && e.t >= 0.4 + e.shots * 0.18) {
        shoot(E, e, aimYaw(e, H) + rand(-0.06, 0.06), 8.5, 1, 1.5, 0.4);
        G.audio.play('orb');
        e.shots++;
      }
      if (e.t >= 0.4 + n * 0.18 + 0.2) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.4); }
    }
    if (e.state !== 'out' && e.state !== 'in') e.blinkK = 1;
    E._move(e, dt, speed);
    E._place(e, dt, 0.5);
  },

  // rolls at the hero; close in, it lights up and goes off
  bomb(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type;
    let speed = T.speed;
    e.life = (e.life || 0) + dt;
    if (e.state === 'chase' && (dP < 2.6 || e.life > 7) && !H.dead) {
      e.state = 'fuse'; e.t = 0;
      e.fuseDec = G.fx.telegraph(e.pos.x, e.pos.z, 2.4, 1, RED, RED2, true);
      G.audio.play('warn');
    }
    if (e.state === 'fuse') {
      speed = 0;
      e.fuseDec.u.uAge.value = Math.min(1, e.t / 0.85);
      e.fuseDec.mesh.position.set(e.pos.x, 0.04, e.pos.z);
      e.flash = Math.sin(e.t * 30) > 0 ? 0.6 : 0;
      if (e.t >= 0.85) {
        G.fx.releaseDecal(e.fuseDec); e.fuseDec = null;
        e.exploded = true;
        G.hazards.blast(e.pos.x, e.pos.z, 2.4, 0.0, Math.round(T.dmg * e.dmgMul));
        E.kill(e);
        return;
      }
    }
    const d = E._move(e, dt, speed);
    if (e.state !== 'fuse') contact(E, e, d, 0.5);
    E._place(e, dt, speed > 0 ? 1 : 0);
  },

  // a heavy charger: long lane, fast run, stunned if it hits a rock
  brute(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = T.speed;
    if (e.state === 'chase' && e.atkCd <= 0 && dP < 10 && dP > 2.5 && !H.dead) {
      e.state = 'windup'; e.t = 0;
      e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
      e.lungeLen = 10;
      const mid = e.pos.clone().addScaledVector(e.lungeDir, e.lungeLen / 2);
      e.decal = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: Math.atan2(e.lungeDir.x, e.lungeDir.z) + Math.PI / 2, sx: e.lungeLen / 2 + 0.5, sz: e.radius + 0.25, pull: 1.0, gain: 0.55 });
      G.audio.play('warn');
    }
    if (e.state === 'windup') {
      speed = 0;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.85);
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (e.t >= 0.85) { e.state = 'lunge'; e.t = 0; e.runD = 0; e.hitH2 = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('roar'); }
    } else if (e.state === 'lunge') {
      speed = 0;
      const v = 15;
      e.vel.copy(e.lungeDir).multiplyScalar(v);
      e.runD += v * dt;
      if (Math.random() < 0.6) fx.dust(e.pos, 1, 0.4, { size: 0.7, speed: 1.5, opacity: 0.35, life: 0.6 });
      if (!e.hitH2 && dP < e.radius + H.radius + 0.1 && H.hurt(Math.round(T.dmg * 1.4 * e.dmgMul), e.pos)) e.hitH2 = true;
      // into a rock: stagger
      const ahead = { x: e.pos.x + e.lungeDir.x * (e.radius + 0.3), z: e.pos.z + e.lungeDir.z * (e.radius + 0.3) };
      if (G.world.obstacleAt(ahead.x, ahead.z, 0.1)) {
        e.vel.set(0, 0, 0); e.stun = 1.1; e.state = 'recover'; e.t = 0; e.atkCd = rand(3, 4);
        fx.shock(e.pos, 2.4, pal(e).main, { life: 0.3, thick: 0.1, color2: pal(e).core }); G.shake(0.3); G.audio.play('land', 1.4);
      } else if (e.runD >= e.lungeLen) { e.state = 'recover'; e.t = 0; e.atkCd = rand(3, 4.2); }
    } else if (e.state === 'recover') {
      speed = T.speed * 0.2;
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; }
    }
    const d = E._move(e, dt, speed, e.state === 'lunge');
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'lunge' ? 1.3 : Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },
};

// when one of these dies
export const ON_DEATH = {
  burn(E, e) { E.G.hazards.burn(e.pos.x, e.pos.z, 1.5, 4, Math.round(e.type.dmg * 0.6 * e.dmgMul)); },
  blast(E, e) {
    if (e.exploded) return;
    if (e.fuseDec) { E.G.fx.releaseDecal(e.fuseDec); e.fuseDec = null; }
    // shot down before it went off: a smaller blast after a short warning
    E.G.hazards.blast(e.pos.x, e.pos.z, 1.8, 0.4, Math.round(e.type.dmg * 0.7 * e.dmgMul));
  },
};

// =====================================================================================
//  Poses
// =====================================================================================
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
export const POSES = {
  crawler(E, e, run) {
    const p = e.parts, ph = e.phase * 1.8;
    // alternating tripods: 1L 3L 2R together, then 1R 3R 2L
    const A = Math.sin(ph) * 0.45 * Math.min(1.2, run + 0.2), B = Math.max(0, Math.cos(ph)) * 0.35 * run;
    set(p.Leg1L, 0, A, -B); set(p.Leg3L, 0, A, -B); set(p.Leg2R, 0, A, B);
    set(p.Leg1R, 0, -A, Math.max(0, -Math.cos(ph)) * 0.35 * run); set(p.Leg3R, 0, -A, Math.max(0, -Math.cos(ph)) * 0.35 * run); set(p.Leg2L, 0, -A, -Math.max(0, -Math.cos(ph)) * 0.35 * run);
    if (p.Body) { p.Body.position.y = e.base.Body.y + Math.abs(Math.sin(ph)) * 0.04 * run; p.Body.rotation.set(-0.06 * run, 0, Math.sin(ph) * 0.06 * run); }
  },
  bat(E, e) {
    const p = e.parts, t = E.G.time * (e.state === 'lunge' ? 4 : 9) + e.wob;
    const flap = e.state === 'lunge' ? 0.9 : Math.sin(t) * 0.55;
    set(p.WingL, 0, 0, flap - 0.1); set(p.WingR, 0, 0, -flap + 0.1);
    if (p.Body) p.Body.rotation.set(e.state === 'lunge' ? 0.5 : e.state === 'charge' ? -0.25 : 0.05 * Math.sin(t * 0.5), 0, 0);
  },
  golem(E, e, run) {
    const p = e.parts, ph = e.phase;
    let bodyX = 0, armL = Math.sin(ph) * 0.3 * run, armR = -armL, legs = Math.sin(ph) * 0.4 * run;
    if (e.state === 'throwWind') { const k = clamp(e.t / 0.6, 0, 1); armR = -2.6 * k; bodyX = -0.2 * k; legs = 0; }
    if (e.state === 'throw') { const k = clamp(e.t / 0.12, 0, 1), r = 1 - clamp((e.t - 0.2) / 0.25, 0, 1); armR = lerp(-2.6, 0.6, k) * r; bodyX = lerp(-0.2, 0.3, k) * r; legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, armL, 0, 0); set(p.ArmR, armR, 0, 0);
    if (p.Body) { p.Body.rotation.set(bodyX + 0.05 * run, 0, Math.sin(ph) * 0.06 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.06 * run; }
    if (p.Head) p.Head.rotation.set(0, Math.sin(E.G.time * 0.8 + e.id) * 0.2, 0);
  },
  prism(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    if (p.Head) {
      // the head turns on its own toward its aim (the body stays put)
      p.Head.rotation.set(0, (e.aim ?? e.facing) - e.facing, 0);
      p.Head.position.y = e.base.Head.y + Math.sin(t * 2) * 0.08 + (e.state === 'aim' ? 0.12 : 0);
    }
    e.facing = 0;
  },
  slug(E, e, run) {
    const p = e.parts, t = E.G.time * 4 + e.wob;
    if (p.Body) { const s = 1 + Math.sin(t) * 0.06 * run; p.Body.scale.set(1 / Math.sqrt(s), 1 - (s - 1) * 0.6, s); }
    if (p.Eyes) p.Eyes.rotation.set(Math.sin(t * 0.7) * 0.15, Math.sin(t * 0.5) * 0.2, 0);
  },
  imp(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const k = e.blinkK ?? 1;
    e.model.scale.setScalar(e.scale * Math.max(0.02, k));
    let armR = Math.sin(t * 3) * 0.2;
    if (e.state === 'charge') { const c = e.t < 0.4 ? clamp(e.t / 0.3, 0, 1) : 1 - clamp((e.t - 0.4) / 0.2, 0, 1); armR = -2.4 * c; }
    set(p.ArmR, armR, 0, -0.2); set(p.ArmL, Math.sin(t * 3 + 1) * 0.2, 0, 0.2);
    set(p.Tail, Math.sin(t * 4) * 0.25, Math.sin(t * 2.5) * 0.4, 0);
    if (p.Head) p.Head.rotation.set(Math.sin(t * 1.3) * 0.1, Math.sin(t * 0.9) * 0.25, 0);
    if (p.Body) p.Body.rotation.set(0.1, 0, Math.sin(t * 2) * 0.08);
  },
  bomb(E, e, run, dt) {
    const p = e.parts;
    e.roll = (e.roll || 0) + Math.hypot(e.vel.x, e.vel.z) * dt / 0.6;
    if (p.Body) p.Body.rotation.set(e.roll, 0, 0);
    if (p.Fuse) { const f = 1 + Math.sin(E.G.time * 30 + e.wob) * 0.15 + (e.state === 'fuse' ? 0.6 : 0); p.Fuse.scale.set(f, f * 1.2, f); }
  },
  spider(E, e, run) {
    const p = e.parts, ph = e.phase * 1.3;
    let crouch = 0, rear = 0;
    if (e.state === 'slamWind') crouch = clamp(e.t / 0.95, 0, 1);
    if (e.state === 'slam') crouch = 1 - clamp(e.t / 0.4, 0, 1);
    if (e.castK > 0) rear = e.castK;
    const legs = ['Leg1L', 'Leg2L', 'Leg3L', 'Leg4L', 'Leg1R', 'Leg2R', 'Leg3R', 'Leg4R'];
    legs.forEach((n, i) => {
      const side = i < 4 ? 1 : -1, k = i % 4;
      const ph2 = ph + (k % 2 ? Math.PI : 0) + (side > 0 ? 0 : Math.PI);
      const swing = Math.sin(ph2) * 0.35 * Math.min(1, run + 0.1);
      const lift = Math.max(0, Math.cos(ph2)) * 0.3 * run;
      const front = k === 0 ? rear * -1.0 : 0;
      set(p[n], front, swing, side * (-lift - crouch * 0.25));
    });
    if (p.Body) { p.Body.position.y = e.base.Body.y - crouch * 0.3 + rear * 0.1; p.Body.rotation.set(-rear * 0.35 + crouch * 0.1, 0, Math.sin(ph) * 0.03 * run); }
    if (p.Head) p.Head.rotation.set(-rear * 0.25, Math.sin(E.G.time * 0.9 + e.id) * 0.15, 0);
  },
  heart(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const fast = 1 + (e.castK || 0) * 2.5 + (e.boss && e.boss.rage ? 0.8 : 0);
    e.spinA = (e.spinA || 0) + 0.016 * 0.8 * fast;
    if (p.Core) { p.Core.rotation.set(0, t * 0.4, 0); p.Core.position.y = e.base.Core.y + Math.sin(t * 1.6) * 0.15; }
    if (p.Shards) p.Shards.rotation.set(0, e.spinA, 0);
    if (p.Ring) p.Ring.rotation.set(Math.sin(t * 0.7) * 0.25, -e.spinA * 0.7, Math.cos(t * 0.5) * 0.2);
  },
  // the wyrm's body follows the path the head took, arching out of and back into the ground
  wyrm(E, e) {
    const p = e.parts;
    const tr = e.trail || (e.trail = []);
    const last = tr[tr.length - 1];
    if (!last || Math.hypot(last.x - e.pos.x, last.z - e.pos.z) > 0.2) { tr.push({ x: e.pos.x, z: e.pos.z }); if (tr.length > 80) tr.shift(); }
    const S = e.scale, cy = Math.cos(e.facing), sy = Math.sin(e.facing);
    const sink = e.sink || 0;
    const head = 2.2 - sink * 4;
    if (p.Head) p.Head.position.set(0, head / S, 0.4 / S);
    const segs = ['Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'];
    // walk back along the trail
    let need = 1.1, idx = tr.length - 1, px = e.pos.x, pz = e.pos.z;
    for (let i = 0; i < segs.length; i++) {
      let gx = px - Math.sin(e.facing) * 1.1, gz = pz - Math.cos(e.facing) * 1.1;
      let left = need;
      while (idx > 0) {
        const a = tr[idx], b = tr[idx - 1], L = Math.hypot(a.x - b.x, a.z - b.z);
        const ax = idx === tr.length - 1 ? px : a.x;
        void ax;
        if (L >= left) { const k = left / L; gx = a.x + (b.x - a.x) * k; gz = a.z + (b.z - a.z) * k; break; }
        left -= L; idx--;
      }
      px = gx; pz = gz;
      const f = (i + 1) / segs.length;
      const y = Math.max(-1.5, (head * 0.9) * Math.cos(f * Math.PI * 0.62) - f * 0.6 - sink * 3);
      const dx = gx - e.pos.x, dz = gz - e.pos.z;
      // world offset into the model's local frame (rotated by -facing, unscaled)
      const lx = (dx * cy - dz * sy) / S, lz = (dx * sy + dz * cy) / S;
      const o = p[segs[i]];
      if (o) { o.position.set(lx, y / S, lz); o.visible = y > -1.4; }
    }
  },
};
