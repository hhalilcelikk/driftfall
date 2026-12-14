// =====================================================================================
//  World 8: Brass Foundry. Gears, pipes and steam.
//  Monsters: drones (strafe, flash, two-bolt burst), rolling cogs (lane, roll, pause),
//  turrets (deploy, mortar shells), steam golems (steam cone, every other attack a charge).
//  Bosses: THE ENGINE (w8pistons checkerboard, w8steam rotating jets),
//          THE CLOCKWORK TITAN (w8clock rotating hands, w8saws bouncing blades).
// =====================================================================================
import * as THREE from 'three';
import { PAL } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp, pick, easeInOut } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, contact } from '../foes.js';
import { predict, faceTo, laneLength, landSpot, bpal } from '../bosses.js';

const FORGE = 'w8forge';
const WHITE = [1.7, 1.55, 1.3];

export const PALS = {
  w8forge: { core: [1.8, 1.45, 0.8], main: [1.6, 0.55, 0.08], dark: [0.2, 0.07, 0.01], hex: '#ffb36b' },
};

// ------------------------------------------------------------------ monsters and boss models
export const TYPES = {
  w8drone: { ...base, key: 'w8drone', cost: 1.5, root: 'W8_Drone', hp: 36, speed: 3.4, radius: 0.6, scale: 1.25, dmg: 8, hitH: 2.2, float: true, ai: 'w8drone', pose: 'w8drone',
    pal: FORGE, tele: 0.8, fall: 0.4, shake: 0.05, landR: 1.3, shadowR: 0.9, xp: [0, 1], gold: 0.1, parts: ['Body', 'Eye', 'RotorL', 'RotorR'],
    splat: [0.06, 0.03, 0.012, 0.8], bits: 'bit', chunks: 'rock', tint: [1.3, 0.5, 0.1],
    zones(e, zones, lanes) { if (e.state === 'flash') lanes.push([e.pos.x, e.pos.z, e.aim, 12, 1.1]); } },
  w8cog: { ...base, key: 'w8cog', cost: 2.4, root: 'W8_RollCog', hp: 64, speed: 3.0, radius: 0.78, scale: 1.25, dmg: 11, hitH: 1.7, ai: 'w8cog', pose: 'w8cog',
    pal: FORGE, tele: 0.85, fall: 0.4, shake: 0.1, landR: 1.7, mass: 3, shadowR: 1.1, xp: [1, 1], gold: 0.25, parts: ['Body'],
    splat: [0.06, 0.03, 0.012, 0.8], bits: 'bit', chunks: 'rock', tint: [1.3, 0.5, 0.1],
    zones(e, zones, lanes) {
      if (e.state === 'aim' && e.lungeDir) lanes.push([e.pos.x, e.pos.z, e.lungeYaw, e.lungeLen + 1, e.radius + 0.9]);
      else if (e.state === 'roll') lanes.push([e.pos.x, e.pos.z, e.lungeYaw, Math.max(1, e.lungeLen - e.runD) + 1.5, e.radius + 0.9]);
    } },
  w8turret: { ...base, key: 'w8turret', cost: 3, root: 'W8_Turret', hp: 90, speed: 0, radius: 0.8, scale: 1.25, dmg: 12, hitH: 2.8, ai: 'w8turret', pose: 'w8turret',
    pal: FORGE, tele: 0.9, fall: 0.42, shake: 0.1, landR: 1.7, mass: 99, shadowR: 1.3, cast: true, xp: [1, 1], gold: 0.3, parts: ['Body', 'Head', 'Barrel'],
    splat: [0.06, 0.03, 0.012, 0.8], bits: 'bit', chunks: 'rock', tint: [1.3, 0.5, 0.1], onDrop(E, e) { e.shells = null; },
    onPuppet(e) { e.deployed = true; } },
  w8golem: { ...base, key: 'w8golem', cost: 5, root: 'W8_Golem', hp: 250, speed: 2.0, radius: 1.2, scale: 1.3, dmg: 15, hitH: 3.4, ai: 'w8golem', pose: 'w8golem',
    pal: FORGE, tele: 1.0, fall: 0.45, shake: 0.3, landR: 2.6, mass: 6, shadowR: 2.0, cast: true, big: true, xp: [2, 2], gold: 0.8,
    parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'], splat: [0.06, 0.03, 0.012, 0.8], bits: 'bit', chunks: 'rock', tint: [1.3, 0.5, 0.1],
    zones(e, zones, lanes) {
      if (e.state === 'vent' || e.state === 'jet') zones.push([e.pos.x + Math.sin(e.ventYaw) * 3.2, e.pos.z + Math.cos(e.ventYaw) * 3.2, 4.2]);
      if (e.state === 'windup') lanes.push([e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), e.lungeLen + 1, e.radius + 0.9]);
      if (e.state === 'lunge') lanes.push([e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), Math.max(1, e.lungeLen - e.runD) + 1.5, e.radius + 0.9]);
    } },
  // bosses (hp comes from the world's boss entry)
  w8engine: { ...base, key: 'w8engine', root: 'W8_Engine', hp: 1, speed: 2.4, radius: 1.6, scale: 1.1, dmg: 18, hitH: 3.6, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: FORGE,
    mass: 8, shadowR: 3.0, cast: true, big: true, pose: 'w8engine', parts: ['Body', 'Stack', 'PistonL', 'PistonR', 'LegL', 'LegR', 'GearL', 'GearR'], splat: [0.06, 0.03, 0.012, 0.8] },
  w8titan: { ...base, key: 'w8titan', root: 'W8_Titan', hp: 1, speed: 2.2, radius: 1.6, scale: 1.1, dmg: 18, hitH: 4.8, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: FORGE,
    mass: 8, shadowR: 3.0, cast: true, big: true, pose: 'w8titan', parts: ['Body', 'Gear', 'HandA', 'HandB', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'], splat: [0.06, 0.03, 0.012, 0.8] },
};

// ------------------------------------------------------------------ small helpers
const strip = (fx, x, z, yaw, len, half, o = {}) => fx.decal(DECAL.strip, x + Math.sin(yaw) * len / 2, z + Math.cos(yaw) * len / 2, 1,
  { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: len / 2, sz: half, pull: 1.0, gain: 0.55, ...o });
const placeStrip = (d, x, z, yaw, len) => { d.mesh.position.set(x + Math.sin(yaw) * len / 2, 0.04, z + Math.cos(yaw) * len / 2); d.mesh.rotation.y = yaw + Math.PI / 2; };
const steam = (fx, x, y, z, n = 1, size = 0.7, op = 0.4, rise = 1.2) => fx.smoke({ x, y, z }, n, { size, spread: 0.2, rise, life: 1.0, color: [0.95, 0.92, 0.86], opacity: op });

// =====================================================================================
//  Behaviours
// =====================================================================================
export const AI = {
  // strafes round the hero at mid range; the eye swells (the warning), then two bolts down a marked line
  w8drone(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    let speed = 0;
    if (e.state === 'chase') {
      e.flipT = (e.flipT ?? rand(2, 3.5)) - dt;
      if (e.flipT <= 0) { e.orbit = -e.orbit; e.flipT = rand(2.5, 4); }
      speed = dP > 9.5 ? T.speed : dP < 5.5 ? -T.speed * 0.9 : T.speed * 0.75;
      e.steer = dP < 10 && dP > 5.5 ? e.orbit * 1.25 : 0;
      if (e.atkCd <= 0 && dP < 14 && dP > 3 && !H.dead) {
        e.state = 'flash'; e.t = 0; e.shots = 0; e.aim = aimYaw(e, H);
        e.decal = strip(fx, e.pos.x, e.pos.z, e.aim, 11, 0.28, { gain: 0.5 });
        G.audio.play('warn', 0.6);
      }
    } else if (e.state === 'flash') {
      e.steer = 0;
      const WIND = 0.65, n = e.elite ? 3 : 2;
      // the line follows the hero for the first half of the warning, then it is fixed
      if (e.t < 0.3) e.aim = angleDamp(e.aim, aimYaw(e, H), 10, dt);
      e.facing = angleDamp(e.facing, e.aim, 12, dt);
      if (e.decal) { placeStrip(e.decal, e.pos.x, e.pos.z, e.aim, 11); e.decal.u.uAge.value = Math.min(1, e.t / WIND); }
      if (Math.random() < 0.7) fx.add.emit(e.pos.x + Math.sin(e.aim) * 0.5, 1.8, e.pos.z + Math.cos(e.aim) * 0.5, 0, 0, 0, 0.25, 0.1 + 0.15 * e.t, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      while (e.shots < n && e.t >= WIND + e.shots * 0.2) {
        const o = e.shots === 0 ? 0 : 0;
        G.proj.spawn({
          kind: 'orb', team: 'enemy', pos: new THREE.Vector3(e.pos.x + Math.sin(e.aim) * 0.6, 1.7, e.pos.z + Math.cos(e.aim) * 0.6),
          vel: new THREE.Vector3(Math.sin(e.aim + o), 0, Math.cos(e.aim + o)).multiplyScalar(8), life: 2.4, radius: 0.3, dmg: Math.round(T.dmg * e.dmgMul), pal: pal(e), y: 1.7,
        });
        fx.glow({ x: e.pos.x, y: 1.7, z: e.pos.z }, 1.0, pal(e).main, 0.12, 0.6);
        G.audio.play('orb', 0.8);
        e.shots++;
      }
      if (e.shots >= n && e.t >= WIND + (n - 1) * 0.2 + 0.2) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        e.state = 'chase'; e.t = 0; e.atkCd = rand(3.0, 4.2);
      }
    }
    const d = E._move(e, dt, speed);
    contact(E, e, d, 0.8);
    E._place(e, dt, Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },

  // marks a straight lane at the hero, rolls down it until a rock or the rim, pauses, aims again
  w8cog(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx, W = G.world;
    let speed = 0;
    const WIND = 0.9, V = 9.5;
    if (e.state === 'chase') {
      speed = dP > 3.5 ? T.speed * 0.6 : 0;
      if (e.atkCd <= 0 && !H.dead && dP > 1.5) {
        e.state = 'aim'; e.t = 0;
        const base0 = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
        let best = null;
        // a lane at the hero; when a rock is right in front, turn to the best nearby lane
        for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
          const yaw = base0 + off, dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
          const L = laneLength(W, e.pos, dir, e.radius, 16);
          if (!best || L > best.L + 0.01) best = { L, yaw, dir };
          if (L >= 6) { best = { L, yaw, dir }; break; }
        }
        e.lungeDir = best.dir; e.lungeYaw = best.yaw; e.lungeLen = Math.max(3, best.L);
        e.decal = strip(fx, e.pos.x, e.pos.z, e.lungeYaw, e.lungeLen + e.radius * 0.6, e.radius + 0.1);
        G.audio.play('warn', 0.8);
      }
    } else if (e.state === 'aim') {
      e.facing = angleDamp(e.facing, e.lungeYaw, 12, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / WIND);
      if (e.t >= WIND) {
        e.state = 'roll'; e.t = 0; e.runD = 0; e.hitC = false;
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        G.audio.play('dash', 0.9);
      }
    } else if (e.state === 'roll') {
      e.vel.copy(e.lungeDir).multiplyScalar(V * (e.elite ? 1.1 : 1));
      e.runD += V * dt;
      if (Math.random() < 0.8) fx.spark({ x: e.pos.x, y: 0.15, z: e.pos.z }, 1, pal(e).main, { speed: 3, up: 2, size: 0.05, life: 0.3 });
      if (Math.random() < 0.4) fx.dust(e.pos, 1, 0.5, { size: 0.6, speed: 1.5, opacity: 0.3, life: 0.5 });
      const ahead = { x: e.pos.x + e.lungeDir.x * (e.radius + 0.3), z: e.pos.z + e.lungeDir.z * (e.radius + 0.3) };
      if (W.obstacleAt(ahead.x, ahead.z, 0.1)) {
        e.vel.set(0, 0, 0); e.state = 'pause'; e.t = 0; e.hard = true;
        fx.shock(e.pos, 2.2, pal(e).main, { life: 0.3, thick: 0.1, color2: pal(e).core }); fx.spark({ x: e.pos.x, y: 0.6, z: e.pos.z }, 8, pal(e).main, { speed: 5, up: 4, size: 0.05, life: 0.4 });
        G.shake(0.2); G.audio.play('land', 1.0);
      } else if (e.runD >= e.lungeLen) { e.vel.multiplyScalar(0.2); e.state = 'pause'; e.t = 0; e.hard = false; }
    } else if (e.state === 'pause') {
      // spun out: a window to shoot it
      speed = 0;
      if (e.t >= (e.hard ? 2.4 : 1.8)) { e.state = 'aim'; e.t = 0; e.hard = false; MOVE_AIM(E, e); }
    }
    const rolling = e.state === 'roll';
    const d = E._move(e, dt, speed, rolling);
    if (rolling && !e.hitC && d < e.radius + H.radius * 0.8 && H.hurt(Math.round(T.dmg * 1.0 * e.dmgMul), e.pos)) e.hitC = true;
    if (e.state === 'chase') contact(E, e, d, 0.6);
    E._place(e, dt, rolling ? 1.3 : 0);
  },

  // rooted: unfolds, then lobs mortar shells at the hero's spot, each one marked on the ground
  w8turret(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    if (e.state === 'chase' && !e.deployed) { e.deployed = true; e.state = 'deploy'; e.t = 0; G.audio.play('land', 0.8); }
    if (e.state === 'deploy') {
      if (e.t >= 1.0) { e.state = 'chase'; e.t = 0; e.atkCd = rand(0.5, 1.2); }
    } else if (e.state === 'chase') {
      e.aim = angleDamp(e.aim ?? e.facing, aimYaw(e, H), 2.5, dt);
      if (e.atkCd <= 0 && dP < 20 && !H.dead) { e.state = 'wind'; e.t = 0; e.fired = 0; e.tgts = []; G.audio.play('warn', 0.7); }
    } else if (e.state === 'wind') {
      e.aim = angleDamp(e.aim, aimYaw(e, H), e.t < 0.4 ? 6 : 1.5, dt);
      const n = e.elite ? 4 : 2, gap = e.elite ? 0.28 : 0.34;
      if (Math.random() < 0.6) fx.add.emit(e.pos.x + Math.sin(e.aim) * 0.5, 3.0, e.pos.z + Math.cos(e.aim) * 0.5, 0, 0, 0, 0.25, 0.14, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      while (e.fired < n && e.t >= 0.6 + e.fired * gap) {
        // the first shell goes where the hero is heading; the others land around it
        const q = new THREE.Vector3();
        if (e.fired === 0) q.set(H.pos.x + H.vel.x * 0.5, 0, H.pos.z + H.vel.z * 0.5);
        else {
          for (let i = 0; i < 8; i++) {
            const a = rand(0, TAU), r = rand(2.4, 4.2);
            q.set(H.pos.x + Math.cos(a) * r, 0, H.pos.z + Math.sin(a) * r);
            if (e.tgts.every(o => Math.hypot(o.x - q.x, o.z - q.z) > 2.6)) break;
          }
        }
        G.world.poly.clampInside(q, 0.6);
        e.tgts.push(q);
        const b = G.hazards.blast(q.x, q.z, 1.7, 1.0, Math.round(T.dmg * e.dmgMul), PAL[FORGE], { fire: true, lava: false, debris: 'rock', owner: e });
        (e.shells || (e.shells = [])).push({ b, x0: e.pos.x + Math.sin(e.aim) * 0.6, z0: e.pos.z + Math.cos(e.aim) * 0.6, x: q.x, z: q.z });
        e.recoil = 1;
        steam(fx, e.pos.x + Math.sin(e.aim) * 0.5, 3.0, e.pos.z + Math.cos(e.aim) * 0.5, 3, 0.6, 0.5, 1.5);
        fx.glow({ x: e.pos.x, y: 3.0, z: e.pos.z }, 1.2, pal(e).main, 0.14, 0.7);
        G.audio.play('throw', 1.0);
        e.fired++;
      }
      if (e.fired >= n && e.t >= 0.6 + (n - 1) * gap + 0.45) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.6, 4.8); }
    }
    // the shells in the air (the marked blast on the ground is the real attack)
    if (e.shells) {
      for (let i = e.shells.length - 1; i >= 0; i--) {
        const s = e.shells[i];
        const k = clamp(s.b.t / s.b.wind, 0, 1);
        if (!G.hazards.blasts.includes(s.b)) { e.shells.splice(i, 1); continue; }
        const x = lerp(s.x0, s.x, k), z = lerp(s.z0, s.z, k), y = lerp(3.0, 0.2, k * k) + Math.sin(Math.PI * k) * 5.5;
        fx.glow({ x, y, z }, 0.9, pal(e).main, 0.06, 0.8);
        if (Math.random() < 0.7) fx.add.emit(x, y, z, 0, 0, 0, 0.35, 0.2, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.out);
      }
    }
    E._move(e, dt, 0);
    E._place(e, dt, 0);
  },

  // walks; vents a steam cone; every other attack a short charge down a lane
  w8golem(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = T.speed;
    e.nAtk = e.nAtk || 0;
    const sx = e.pos.x, sz = e.pos.z;
    if (Math.random() < dt * 1.6) steam(fx, sx + rand(-0.8, 0.8), 3.9 * e.scale / 1.3 + e.lift, sz + rand(-0.8, 0.8), 1, 0.6, 0.3, 1.5);
    if (e.state === 'chase' && e.atkCd <= 0 && !H.dead) {
      if (e.nAtk % 2 === 0 || dP < 2.6) {
        if (dP < 8.5) {
          e.state = 'vent'; e.t = 0; e.ventYaw = aimYaw(e, H); e.hitV = false;
          e.decal = fx.decal(DECAL.sector, e.pos.x, e.pos.z, 7, { color: RED, color2: RED2, manual: true, rot: e.ventYaw, p: [0.52, 0, 0, 0], pull: 0.9, gain: 0.45 });
          G.audio.play('warn');
        }
      } else if (dP < 11) {
        e.state = 'windup'; e.t = 0;
        e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
        e.lungeLen = Math.max(3, Math.min(9, laneLength(G.world, e.pos, e.lungeDir, e.radius, 9)));
        const yaw = Math.atan2(e.lungeDir.x, e.lungeDir.z);
        e.decal = strip(fx, e.pos.x, e.pos.z, yaw, e.lungeLen + e.radius * 0.5, e.radius + 0.2);
        G.audio.play('warn');
      }
    }
    if (e.state === 'vent') {
      speed = 0;
      const WIND = 0.85;
      if (e.t < 0.45) e.ventYaw = angleDamp(e.ventYaw, aimYaw(e, H), 2.5, dt);
      e.facing = angleDamp(e.facing, e.ventYaw, 8, dt);
      if (e.decal) { e.decal.mesh.rotation.y = e.ventYaw; e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); e.decal.u.uAge.value = Math.min(1, e.t / WIND); }
      if (Math.random() < 0.8) steam(fx, sx + rand(-0.9, 0.9), 3.2 * e.scale / 1.3, sz + rand(-0.9, 0.9), 1, 0.7, 0.45, 2);
      if (e.t >= WIND) { e.state = 'jet'; e.t = 0; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('roar', 0.8); }
    } else if (e.state === 'jet') {
      speed = 0;
      const yaw = e.ventYaw, len = 7;
      for (let i = 0; i < 4; i++) {
        const a = yaw + rand(-0.4, 0.4), sp = rand(8, 11);
        fx.add.emit(e.pos.x + Math.sin(yaw) * e.radius, 2.0 * e.scale / 1.3, e.pos.z + Math.cos(yaw) * e.radius, Math.sin(a) * sp, rand(-0.3, 0.6), Math.cos(a) * sp, len / sp, 0.5, 1.7, [1.3, 1.2, 1.05, 0.9], [0.9, 0.6, 0.4, 0.4], SHAPE.puff, CURVE.out);
      }
      const dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z, d = Math.hypot(dx, dz);
      const off = Math.abs(((Math.atan2(dx, dz) - yaw + Math.PI) % TAU + TAU) % TAU - Math.PI);
      if (!e.hitV && !H.dead && d < len + H.radius && (off < 0.52 || d < e.radius + 0.8) && H.hurt(Math.round(T.dmg * 1.0 * e.dmgMul), e.pos)) e.hitV = true;
      if (e.t >= 0.7) { e.state = 'rest'; e.t = 0; }
    } else if (e.state === 'rest') {
      speed = 0;
      if (e.t >= 0.55) { e.state = 'chase'; e.t = 0; e.atkCd = rand(1.8, 2.6); e.nAtk++; }
    } else if (e.state === 'windup') {
      speed = 0;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.9);
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (Math.random() < 0.5) steam(fx, sx + rand(-0.9, 0.9), 2.2, sz + rand(-0.9, 0.9), 1, 0.6, 0.4, 1);
      if (e.t >= 0.9) { e.state = 'lunge'; e.t = 0; e.runD = 0; e.hitL = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('roar'); }
    } else if (e.state === 'lunge') {
      speed = 0;
      const v = 13;
      e.vel.copy(e.lungeDir).multiplyScalar(v);
      e.runD += v * dt;
      if (Math.random() < 0.6) fx.dust(e.pos, 1, 0.4, { size: 0.7, speed: 1.5, opacity: 0.35, life: 0.6 });
      if (!e.hitL && dP < e.radius + H.radius + 0.1 && H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.pos)) e.hitL = true;
      const ahead = { x: e.pos.x + e.lungeDir.x * (e.radius + 0.3), z: e.pos.z + e.lungeDir.z * (e.radius + 0.3) };
      if (G.world.obstacleAt(ahead.x, ahead.z, 0.1)) {
        e.vel.set(0, 0, 0); e.stun = 1.0; e.state = 'recover'; e.t = 0; e.atkCd = rand(2.4, 3.2); e.nAtk++;
        fx.shock(e.pos, 2.4, pal(e).main, { life: 0.3, thick: 0.1, color2: pal(e).core }); G.shake(0.3); G.audio.play('land', 1.4);
      } else if (e.runD >= e.lungeLen) { e.state = 'recover'; e.t = 0; e.atkCd = rand(2.4, 3.2); e.nAtk++; }
    } else if (e.state === 'recover') {
      speed = T.speed * 0.2;
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; }
    }
    const d = E._move(e, dt, speed, e.state === 'lunge');
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'lunge' ? 1.3 : Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },
};
// re-aim after a pause: choose a new lane at the hero (shared with the first aim)
function MOVE_AIM(E, e) {
  const G = E.G, H = G.hero, W = G.world, fx = G.fx;
  const base0 = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
  let best = null;
  for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
    const yaw = base0 + off, dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const L = laneLength(W, e.pos, dir, e.radius, 16);
    if (!best || L > best.L + 0.01) best = { L, yaw, dir };
    if (L >= 6) { best = { L, yaw, dir }; break; }
  }
  e.lungeDir = best.dir; e.lungeYaw = best.yaw; e.lungeLen = Math.max(3, best.L);
  if (e.decal) fx.releaseDecal(e.decal);
  e.decal = strip(fx, e.pos.x, e.pos.z, e.lungeYaw, e.lungeLen + e.radius * 0.6, e.radius + 0.1);
  G.audio.play('warn', 0.8);
}

// =====================================================================================
//  Poses
// =====================================================================================
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
export const POSES = {
  w8drone(E, e, run, dt) {
    const p = e.parts, t = E.G.time + e.wob;
    const fl = e.state === 'flash' ? clamp(e.t / 0.65, 0, 1) : 0;
    if (p.Body) p.Body.rotation.set(0.12 * Math.min(1, run) + Math.sin(t * 2.1) * 0.04, 0, Math.sin(t * 1.7) * 0.07);
    if (p.Eye) p.Eye.scale.setScalar(1 + 0.9 * fl + (fl > 0 ? 0.15 * Math.sin(t * 45) : 0));
    const spin = t * 34;
    set(p.RotorL, 0, spin, 0); set(p.RotorR, 0, -spin, 0);
  },
  w8cog(E, e, run, dt) {
    const p = e.parts;
    let w = 1.5;
    if (e.state === 'aim') { const k = clamp(e.t / 0.8, 0, 1); w = 2 + 24 * k * k; }
    else if (e.state === 'roll') w = 10.5;
    else if (e.state === 'pause') w = Math.max(0, 8 * (1 - e.t * 1.5));
    e.spinA = (e.spinA || 0) + w * dt;
    if (p.Body) {
      p.Body.rotation.set(e.spinA, 0, 0);
      const shake = e.state === 'aim' ? 0.035 : 0;
      p.Body.position.set(e.base.Body.x + (shake ? Math.sin(E.G.time * 70) * shake : 0), e.base.Body.y + (e.state === 'pause' ? -0.02 : 0), e.base.Body.z);
    }
  },
  w8turret(E, e, run, dt) {
    const p = e.parts, t = E.G.time + e.wob;
    const dep = !e.deployed ? 0 : e.state === 'deploy' ? easeInOut(clamp(e.t / 0.9, 0, 1)) : 1;
    e.recoil = Math.max(0, (e.recoil || 0) - dt * 4);
    if (p.Head) {
      p.Head.rotation.set(0, (e.aim ?? e.facing) - e.facing, 0);
      p.Head.position.y = e.base.Head.y - (1 - dep) * 0.6 + Math.sin(t * 2) * 0.03 * dep;
    }
    if (p.Barrel) {
      const wind = e.state === 'wind' ? clamp(e.t / 0.5, 0, 1) : 0;
      p.Barrel.rotation.set(-1.4 * (1 - dep) + 0.35 - 0.3 * wind + (e.state === 'wind' ? Math.sin(E.G.time * 40) * 0.02 : 0), 0, 0);
      p.Barrel.position.y = e.base.Barrel.y - 0.18 * e.recoil;
    }
    e.facing = 0;
  },
  w8golem(E, e, run, dt) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob;
    let bodyX = 0, armL = Math.sin(ph) * 0.3 * run, armR = -armL, legs = Math.sin(ph) * 0.4 * run, armZ = 0, headX = 0, shake = 0;
    if (e.state === 'vent') { const k = easeInOut(clamp(e.t / 0.85, 0, 1)); bodyX = -0.28 * k; armZ = 0.9 * k; armL = armR = -0.2 * k; headX = -0.3 * k; legs = 0; shake = 0.02 * k; }
    else if (e.state === 'jet') { const k = clamp(e.t / 0.2, 0, 1); bodyX = lerp(-0.28, 0.22, k); armZ = 0.7; armL = armR = -0.5; headX = 0.2; legs = 0; shake = 0.03; }
    else if (e.state === 'rest') { bodyX = 0.15; armZ = 0.3; legs = 0; }
    else if (e.state === 'windup') { const k = clamp(e.t / 0.9, 0, 1); bodyX = 0.35 * k; armL = armR = 0.9 * k; legs = 0; shake = 0.02 * k; }
    else if (e.state === 'lunge') { bodyX = 0.4; armL = armR = 0.9; legs = Math.sin(ph * 1.6) * 0.7; }
    else if (e.state === 'recover') { bodyX = 0.3; armL = armR = 0.2; legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, armL, 0, armZ); set(p.ArmR, armR, 0, -armZ);
    if (p.Body) {
      p.Body.rotation.set(bodyX + 0.05 * run, 0, Math.sin(ph) * 0.06 * run);
      p.Body.position.set(e.base.Body.x + Math.sin(t * 60) * shake, e.base.Body.y + Math.abs(Math.cos(ph)) * 0.06 * run, e.base.Body.z);
    }
    if (p.Head) p.Head.rotation.set(headX, Math.sin(t * 0.8) * 0.2, 0);
  },
  // the engine: legs stomp, pistons pump (and rear up in the wind-up of a slam), gears turn, the stack smokes
  w8engine(E, e, run, dt) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob, rage = e.boss && e.boss.rage;
    const S = e.scale, B = e.base;
    let lift = Math.sin(t * 3.2) * 0.06;
    if (e.state === 'slamWind') lift = 0.95 * easeInOut(clamp(e.t / 0.95, 0, 1)) + Math.sin(t * 40) * 0.02;
    else if (e.state === 'slam') lift = 0.95 * (1 - clamp(e.t / 0.16, 0, 1));
    if (p.PistonL) p.PistonL.position.y = B.PistonL.y + lift + (e.state === 'chase' ? Math.sin(ph * 1.2) * 0.12 : 0);
    if (p.PistonR) p.PistonR.position.y = B.PistonR.y + lift + (e.state === 'chase' ? -Math.sin(ph * 1.2) * 0.12 : 0);
    const leg = Math.sin(ph) * 0.35 * Math.min(1.3, run);
    set(p.LegL, leg, 0, 0); set(p.LegR, -leg, 0, 0);
    if (p.Body) { p.Body.rotation.set(Math.sin(ph * 2) * 0.015 * run + (e.castK || 0) * -0.06, 0, Math.sin(ph) * 0.02 * run); p.Body.position.y = B.Body.y + Math.abs(Math.cos(ph)) * 0.08 * run; }
    const spin = (0.9 + run * 2 + (e.castK || 0) * 3 + (rage ? 0.8 : 0)) * dt;
    e.gearA = (e.gearA || 0) + spin;
    set(p.GearL, e.gearA, 0, 0); set(p.GearR, -e.gearA, 0, 0);
    if (Math.random() < dt * (3 + (rage ? 5 : 0) + (e.castK || 0) * 6)) {
      const fx = E.G.fx;
      steam(fx, e.pos.x + Math.sin(e.facing) * 0.5 * S, 4.9 * S + e.lift, e.pos.z + Math.cos(e.facing) * 0.5 * S, 1, 1.0 * S, 0.45, 2.4);
    }
  },
  // the titan: a clockwork knight; the dial on its chest and the great gear on its back keep time
  w8titan(E, e, run, dt) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob, rage = e.boss && e.boss.rage;
    const act = e.boss && e.boss.act;
    let armL = Math.sin(ph) * 0.3 * run, armR = -armL, armZ = 0, bodyX = 0, legs = Math.sin(ph) * 0.4 * Math.min(1.3, run);
    const ck = e.castK || 0;
    if (e.state === 'slamWind') { const k = easeInOut(clamp(e.t / 0.95, 0, 1)); armL = armR = -2.5 * k; bodyX = -0.18 * k; legs = 0; }
    else if (e.state === 'slam') { const k = 1 - clamp(e.t / 0.25, 0, 1); armL = armR = 0.7 * k - 0.4 * (1 - k) * 0; bodyX = 0.18 * k; legs = 0; }
    if (ck > 0) { armZ = 1.15 * ck; armL = armR = -0.35 * ck; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, armL, 0, armZ); set(p.ArmR, armR, 0, -armZ);
    if (p.Body) { p.Body.rotation.set(bodyX, 0, Math.sin(ph) * 0.03 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.06 * run; }
    if (p.Head) p.Head.rotation.set(0, Math.sin(t * 0.7) * 0.15, 0);
    e.gearA = (e.gearA || 0) + (0.5 + ck * 2.5 + (rage ? 0.6 : 0)) * dt;
    set(p.Gear, 0, 0, e.gearA);
    if (act && act.kind === 'w8clock' && act.ym !== undefined) { set(p.HandA, 0, 0, act.ym - e.facing); set(p.HandB, 0, 0, act.yh - e.facing); }
    else { e.dialA = (e.dialA || 0) + dt * (ck ? 6 : 0.5); set(p.HandA, 0, 0, -e.dialA); set(p.HandB, 0, 0, -e.dialA / 12); }
  },
};

export const ON_DEATH = {};

// =====================================================================================
//  Boss moves
// =====================================================================================
const CELL = 2.8;
export const MOVES = {
  // THE ENGINE: pistons slam a checkerboard in two alternating waves. Squares fire first, then
  // circles (or the other way round): step onto the squares that have just fired.
  w8pistons: {
    weight: d => (d < 13 ? 1.5 : 0.9),
    start(c) {
      const { G, e, A } = c, W = G.world;
      A.par = Math.random() < 0.5 ? 0 : 1;
      A.waves = c.rage ? 4 : 3;
      A.cells = [];
      A.decals = [];
      const R = 10.5;
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        const x = e.pos.x + i * CELL, z = e.pos.z + j * CELL, d = Math.hypot(i * CELL, j * CELL);
        if (d < e.radius * 0.75 + 1.2 || d > R) continue;
        if (!W.poly.contains(x, z) || W.poly.nearest(x, z).d < 0.5) continue;
        A.cells.push({ x, z, par: (((i + j) % 2) + 2) % 2 });
      }
      A.w = 0; A.st = 0; A.stage = 'mark'; A.markT = c.rage ? 0.95 : 1.1;
      MOVES.w8pistons.mark(c);
      G.audio.play('warn');
    },
    mark(c) {
      const { G, A } = c, fx = G.fx;
      A.live = [];
      for (const q of A.cells) {
        if (q.par !== A.par) continue;
        const d = q.par === 0
          ? fx.decal(DECAL.strip, q.x, q.z, 1, { color: RED, color2: RED2, manual: true, sx: CELL * 0.47, sz: CELL * 0.47, pull: 1.0, gain: 0.5 })
          : fx.decal(DECAL.telegraph, q.x, q.z, CELL * 0.52, { color: RED, color2: RED2, manual: true, pull: 1.1, gain: 0.55 });
        q.d = d; A.live.push(q); A.decals.push(d);
      }
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      A.st += dt;
      if (A.stage === 'mark') {
        for (const q of A.live) if (q.d) q.d.u.uAge.value = Math.min(1, A.st / A.markT);
        e.state = 'slamWind'; e.t = 0.95 * Math.min(1, A.st / A.markT);
        faceTo(e, H.pos.x, H.pos.z, 4, dt);
        if (A.st >= A.markT) {
          const dmg = Math.round(e.type.dmg * 0.9 * e.dmgMul);
          for (const q of A.live) {
            if (q.d) { fx.releaseDecal(q.d); q.d = null; }
            fx.dust({ x: q.x, y: 0.2, z: q.z }, 3, 0.7, { size: 0.9, speed: 3, opacity: 0.4, life: 0.6 });
            fx.spark({ x: q.x, y: 0.3, z: q.z }, 5, bpal(e).main, { speed: 5, up: 7, size: 0.05, life: 0.4 });
            if (Math.random() < 0.5) fx.glow({ x: q.x, y: 0.5, z: q.z }, 1.8, bpal(e).main, 0.15, 0.5);
            if (!H.dead) {
              const dx = Math.abs(H.pos.x - q.x), dz = Math.abs(H.pos.z - q.z), hr = H.radius * 0.35;
              const hit = q.par === 0 ? (dx < CELL * 0.5 + hr && dz < CELL * 0.5 + hr) : Math.hypot(dx, dz) < CELL * 0.52 + hr;
              if (hit) H.hurt(dmg, { x: q.x, z: q.z });
            }
          }
          G.shake(0.35); G.audio.play('land', 1.6);
          e.state = 'slam'; e.t = 0;
          A.w++;
          if (A.w < A.waves) { A.par ^= 1; A.st = 0; A.markT = c.rage ? 0.8 : 0.9; MOVES.w8pistons.mark(c); G.audio.play('warn', 0.6); }
          else { A.stage = 'done'; A.st = 0; A.live = []; }
        }
        return false;
      }
      e.state = 'slam'; e.t = Math.min(0.6, A.st) ;
      return A.st > 0.6;
    },
    zones(A, e, zones) { if (A.stage === 'mark' && A.live) for (const q of A.live) zones.push([q.x, q.z, CELL * 0.85]); },
  },

  // THE ENGINE: jets of steam turn round the boss like the arms of a fan: stay in the gaps
  w8steam: {
    weight: d => (d < 12 ? 1.3 : 0.8),
    start(c) {
      const { G, e, A, H } = c;
      A.n = c.rage ? 4 : 3;
      A.len = 13; A.half = 0.62;
      A.wind = c.rage ? 0.9 : 1.0; A.dur = c.rage ? 4.4 : 4.0;
      A.dir = Math.random() < 0.5 ? -1 : 1;
      A.om = c.rage ? 0.62 : 0.52;
      A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z) + TAU / A.n / 2 + rand(-0.15, 0.15);
      A.r0 = e.radius * 0.7;
      A.decals = [];
      for (let k = 0; k < A.n; k++) {
        const yaw = A.yaw + k * TAU / A.n;
        A.decals.push(strip(G.fx, e.pos.x + Math.sin(yaw) * A.r0, e.pos.z + Math.cos(yaw) * A.r0, yaw, A.len, A.half + 0.1, { gain: 0.5 }));
      }
      A.beams = null;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = Math.min(1, A.t / 0.4);
      if (A.t < A.wind) {
        for (const d of A.decals) d.u.uAge.value = A.t / A.wind;
        e.state = 'slamWind'; e.t = 0.95 * (A.t / A.wind);
        return false;
      }
      if (!A.beams) {
        for (const d of A.decals) fx.releaseDecal(d);
        A.decals.length = 0;
        A.beams = [];
        for (let k = 0; k < A.n; k++) { const b = G.hazards.beams.add(e.pos.x, e.pos.z, 0, A.len, 1.25, P, 99, 0.8); b.hold = true; A.beams.push(b); }
        G.audio.play('beam'); G.shake(0.25);
        e.state = 'slam'; e.t = 0;
      }
      const T = A.t - A.wind;
      const on = T < A.dur;
      if (on) A.yaw += A.dir * A.om * dt;
      for (let k = 0; k < A.n; k++) {
        const yaw = A.yaw + k * TAU / A.n, b = A.beams[k];
        b.x = e.pos.x + Math.sin(yaw) * A.r0; b.z = e.pos.z + Math.cos(yaw) * A.r0; b.yaw = yaw;
        if (on) {
          if (Math.random() < 0.7) { const d = rand(A.r0 + 1, A.len); steam(fx, e.pos.x + Math.sin(yaw) * d, 0.8, e.pos.z + Math.cos(yaw) * d, 1, 0.9, 0.35, 1.5); }
          if (!H.dead && laneDist(H.pos.x, H.pos.z, b.x, b.z, yaw, A.len - A.r0) < A.half + H.radius * 0.5) H.hurt(Math.round(e.type.dmg * 0.8 * e.dmgMul), e.pos);
        }
      }
      if (!on && !A.ended) { A.ended = true; for (const b of A.beams) { b.hold = false; b.life = b.t + 0.25; } }
      return T >= A.dur + 0.35;
    },
    cleanup(c) { const A = c.A; if (A.beams && !A.ended) for (const b of A.beams) { b.hold = false; b.life = b.t + 0.2; } },
    zones(A, e, zones, lanes) {
      if (!A.beams) { if (A.decals) for (let k = 0; k < A.n; k++) lanes.push([e.pos.x, e.pos.z, A.yaw + k * TAU / A.n, A.len, 1.3]); return; }
      if (A.ended) return;
      for (let k = 0; k < A.n; k++) { const yaw = A.yaw + k * TAU / A.n; lanes.push([e.pos.x, e.pos.z, yaw, A.len, 1.4]); lanes.push([e.pos.x, e.pos.z, yaw + A.dir * A.om * 0.5, A.len, 1.2]); }
    },
  },

  // THE CLOCKWORK TITAN: two long clock hands turn round it at different speeds
  w8clock: {
    weight: d => (d < 14 ? 1.4 : 0.9),
    start(c) {
      const { G, e, A, H } = c;
      A.wind = c.rage ? 0.9 : 1.0; A.dur = c.rage ? 5.4 : 5.0;
      A.lenM = 13.5; A.lenH = 9; A.hwM = 0.55; A.hwH = 0.75;
      A.omM = c.rage ? 0.62 : 0.52; A.omH = c.rage ? -0.34 : -0.28;
      const aim = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      A.ym = aim + 1.15 * (Math.random() < 0.5 ? -1 : 1);
      A.yh = aim + (A.ym > aim ? -1 : 1) * 1.2;
      A.r0 = e.radius * 0.7;
      A.decals = [];
      A.dM = strip(G.fx, e.pos.x, e.pos.z, A.ym, A.lenM, A.hwM + 0.1, { gain: 0.5 });
      A.dH = strip(G.fx, e.pos.x, e.pos.z, A.yh, A.lenH, A.hwH + 0.1, { gain: 0.5 });
      A.dial = G.fx.decal(DECAL.ring, e.pos.x, e.pos.z, A.lenM, { color: RED, color2: RED2, manual: true, p: [0.02, 0, 0, 0], pull: 0.6, gain: 0.35, alpha: 0.6 });
      A.dial.u.uAge.value = 0.4;
      A.decals.push(A.dM, A.dH, A.dial);
      A.beams = null;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = Math.min(1, A.t / 0.4);
      if (A.t < A.wind) {
        A.dM.u.uAge.value = A.dH.u.uAge.value = A.t / A.wind;
        return false;
      }
      if (!A.beams) {
        for (const d of A.decals) fx.releaseDecal(d);
        A.decals.length = 0;
        const bm = G.hazards.beams.add(e.pos.x, e.pos.z, A.ym, A.lenM, 1.2, P, 99, 1.0), bh = G.hazards.beams.add(e.pos.x, e.pos.z, A.yh, A.lenH, 1.6, P, 99, 1.0);
        bm.hold = bh.hold = true; A.beams = [bm, bh];
        G.audio.play('beam'); G.shake(0.25);
      }
      const T = A.t - A.wind, on = T < A.dur;
      if (on) { A.ym += A.omM * dt; A.yh += A.omH * dt; }
      const hands = [[A.beams[0], A.ym, A.lenM, A.hwM], [A.beams[1], A.yh, A.lenH, A.hwH]];
      for (const [b, yaw, len, hw] of hands) {
        b.x = e.pos.x + Math.sin(yaw) * A.r0; b.z = e.pos.z + Math.cos(yaw) * A.r0; b.yaw = yaw;
        if (on) {
          if (Math.random() < 0.6) { const d = rand(A.r0, len); fx.spark({ x: e.pos.x + Math.sin(yaw) * d, y: 0.3, z: e.pos.z + Math.cos(yaw) * d }, 2, P.main, { speed: 3, up: 3, size: 0.05, life: 0.3 }); }
          if (!H.dead && laneDist(H.pos.x, H.pos.z, b.x, b.z, yaw, len - A.r0) < hw + H.radius * 0.5) H.hurt(Math.round(e.type.dmg * 0.85 * e.dmgMul), e.pos);
        }
      }
      if (!on && !A.ended) { A.ended = true; for (const b of A.beams) { b.hold = false; b.life = b.t + 0.25; } }
      return T >= A.dur + 0.35;
    },
    cleanup(c) { const A = c.A; if (A.beams && !A.ended) for (const b of A.beams) { b.hold = false; b.life = b.t + 0.2; } },
    zones(A, e, zones, lanes) {
      if (A.ended) return;
      lanes.push([e.pos.x, e.pos.z, A.ym, A.lenM, 1.4], [e.pos.x, e.pos.z, A.yh, A.lenH, 1.5]);
      if (A.beams) lanes.push([e.pos.x, e.pos.z, A.ym + A.omM * 0.5, A.lenM, 1.2], [e.pos.x, e.pos.z, A.yh + A.omH * 0.5, A.lenH, 1.3]);
    },
  },

  // THE CLOCKWORK TITAN: saw blades fly down marked lanes and bounce once off the rim
  w8saws: {
    weight: d => (d < 15 ? 1.3 : 1.0),
    start(c) {
      const { G, e, A, H } = c;
      A.n = c.rage ? 4 : 3;
      A.wind = c.rage ? 0.9 : 1.0; A.gap = 0.32; A.v = c.rage ? 9 : 8.2;
      A.decals = []; A.saws = [];
      const aim = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      const spread = 0.5;
      for (let k = 0; k < A.n; k++) {
        const yaw = aim + (k - (A.n - 1) / 2) * spread;
        const path = sawPath(G, e.pos.x + Math.sin(yaw) * e.radius * 0.8, e.pos.z + Math.cos(yaw) * e.radius * 0.8, yaw);
        if (!path) continue;
        const s = { path, d: 0, live: false, done: false, hit: false, delay: A.wind + k * A.gap, mesh: null };
        s.d1 = strip(G.fx, path.p0.x, path.p0.z, path.y1, path.L1, 0.75, { gain: 0.5 });
        s.d2 = strip(G.fx, path.p1.x, path.p1.z, path.y2, path.L2, 0.75, { gain: 0.4, alpha: 0.75 });
        A.decals.push(s.d1, s.d2);
        A.saws.push(s);
      }
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, H.pos.x, H.pos.z, 3, dt);
      let alive = 0;
      for (const s of A.saws) {
        if (s.done) continue;
        if (!s.live) {
          const k = clamp(A.t / A.wind, 0, 1);
          s.d1.u.uAge.value = k; s.d2.u.uAge.value = k;
          if (A.t >= s.delay) { s.live = true; makeSaw(G, s); G.audio.play('dash', 1.0); fx.spark({ x: s.path.p0.x, y: 0.6, z: s.path.p0.z }, 8, bpal(e).main, { speed: 6, up: 3, size: 0.05, life: 0.4 }); }
          alive++;
          continue;
        }
        alive++;
        const P = s.path, L = P.L1 + P.L2;
        s.d += A.v * dt;
        let x, z;
        if (s.d <= P.L1) { x = P.p0.x + Math.sin(P.y1) * s.d; z = P.p0.z + Math.cos(P.y1) * s.d; }
        else {
          if (!s.bounced) { s.bounced = true; fx.releaseDecal(s.d1); s.d1 = null; fx.spark({ x: P.p1.x, y: 0.6, z: P.p1.z }, 12, bpal(e).main, { speed: 7, up: 4, size: 0.06, life: 0.5 }); G.audio.play('hit', 1.0); }
          const q = s.d - P.L1; x = P.p1.x + Math.sin(P.y2) * q; z = P.p1.z + Math.cos(P.y2) * q;
        }
        s.mesh.position.set(x, 0.55, z);
        s.mesh.rotation.y += dt * 16;
        if (Math.random() < 0.6) fx.spark({ x, y: 0.3, z }, 1, bpal(e).main, { speed: 3, up: 2, size: 0.045, life: 0.3 });
        if (!s.hit && !H.dead && Math.hypot(H.pos.x - x, H.pos.z - z) < 0.8 + H.radius * 0.55) { if (H.hurt(Math.round(e.type.dmg * 0.8 * e.dmgMul), { x, z })) s.hit = true; }
        s.x = x; s.z = z;
        if (s.d >= L) { s.done = true; removeSaw(G, s); if (s.d2) { fx.releaseDecal(s.d2); s.d2 = null; } fx.spark({ x, y: 0.5, z }, 6, bpal(e).main, { speed: 5, up: 3, size: 0.05, life: 0.4 }); alive--; }
      }
      return alive === 0 && A.t > A.wind + 0.4;
    },
    cleanup(c) { for (const s of c.A.saws || []) removeSaw(c.G, s); },
    zones(A, e, zones, lanes) {
      for (const s of A.saws || []) {
        if (s.done) continue;
        const P = s.path;
        if (!s.live) { lanes.push([P.p0.x, P.p0.z, P.y1, P.L1, 1.5], [P.p1.x, P.p1.z, P.y2, P.L2, 1.5]); continue; }
        if (s.d <= P.L1) { lanes.push([s.x ?? P.p0.x, s.z ?? P.p0.z, P.y1, P.L1 - s.d, 1.5]); lanes.push([P.p1.x, P.p1.z, P.y2, P.L2, 1.5]); }
        else lanes.push([s.x, s.z, P.y2, P.L1 + P.L2 - s.d, 1.5]);
      }
    },
  },
};

// ------------------------------------------------------------------ saw blades
let SAW = null;
function sawParts() {
  if (SAW) return SAW;
  const sh = new THREE.Shape(), n = 12;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU, r = i % 2 ? 0.55 : 0.82;
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2); geo.translate(0, -0.07, 0);
  const hub = new THREE.RingGeometry(0.12, 0.42, 10); hub.rotateX(-Math.PI / 2); hub.translate(0, 0.09, 0);
  SAW = {
    geo, hub,
    mat: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.5, 0.06), toneMapped: false }),
    hubMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.5), toneMapped: false, side: THREE.DoubleSide }),
  };
  return SAW;
}
function makeSaw(G, s) {
  const P = sawParts();
  const m = new THREE.Mesh(P.geo, P.mat);
  m.add(new THREE.Mesh(P.hub, P.hubMat));
  m.frustumCulled = false;
  m.position.set(s.path.p0.x, 0.55, s.path.p0.z);
  G.scene.add(m);
  s.mesh = m;
}
function removeSaw(G, s) { if (s.mesh) { G.scene.remove(s.mesh); s.mesh = null; } }
// the lane a saw takes: from (x, z) along yaw to the rim, then once off the rim
function sawPath(G, x, z, yaw) {
  const poly = G.world.poly;
  const walk = (px, pz, y, max) => {
    const dx = Math.sin(y), dz = Math.cos(y);
    let L = 0;
    for (let s = 0.4; s <= max; s += 0.4) {
      const qx = px + dx * s, qz = pz + dz * s;
      if (!poly.contains(qx, qz) || poly.nearest(qx, qz).d < 0.45) break;
      L = s;
    }
    return L;
  };
  const L1 = walk(x, z, yaw, 26);
  if (L1 < 2.5) return null;
  const p1 = { x: x + Math.sin(yaw) * L1, z: z + Math.cos(yaw) * L1 };
  const n = poly.nearest(p1.x, p1.z);
  const dx = Math.sin(yaw), dz = Math.cos(yaw), dot = dx * n.nx + dz * n.nz;
  const rx = dx - 2 * dot * n.nx, rz = dz - 2 * dot * n.nz;
  const y2 = Math.atan2(rx, rz);
  const L2 = Math.min(10, walk(p1.x, p1.z, y2, 10));
  return { p0: { x, z }, p1, y1: yaw, y2, L1, L2: Math.max(3, L2) };
}

// =====================================================================================
//  The world
// =====================================================================================
export const WORLD = {
  id: 'brassfoundry', n: 8, ready: true, pack: 'w8', name: 'Brass Foundry', tag: 'Gears, pipes and steam', color: '#ffb36b',
  blurb: 'An abandoned machine-island of brass gear towers, copper pipes and hissing steam vents above pools of molten brass. Drones strafe, cogs roll, turrets lob mortars and golems vent scalding steam.',
  top: ['#3a3028', '#4a3e32', '#6a5640', '#8a7a64'],
  cliff: { a: '#5a4e44', b: '#443a32', moss: '#6a5030', deep: '#1a1410', vein: '#ffb040', lip: '#8a7a6a' },
  grass: [[0.1, 0.065, 0.03], [0.12, 0.075, 0.035], [0.09, 0.06, 0.03], [0.13, 0.085, 0.04], [0.08, 0.06, 0.035]],
  tip: [1.25, 0.62, 0.14], density: 0.2,
  obstacles: [['W8_GearTower', 1.3, 'tall'], ['W8_PipeStack', 1.2, 'tall block'], ['W8_BoilerTank', 0.7, 'shroom', 1.0], ['W8_Furnace', 0.8, 'crystal short'],
    ['W8_Crate', 1.0, 'block short'], ['W8_Anvil', 0.8, 'short'], ['W8_Slag', 1.2, 'rock'], ['W8_Scrap', 0.9, 'small rock']],
  edge: [['W8_Slag', 0.14, 'rock'], ['W8_SlagFlat', 0.12, 'rock'], ['W8_Scrap', 0.1, 'rock'], ['W8_Cog', 0.18], ['W8_Bolts', 0.14], ['W8_Vent', 0.12], ['W8_PipeStub', 0.1, 'tall']],
  lowEdge: 'W8_Cog',
  poolEdge: [['W8_SlagFlat', 0.35, 'rock'], ['W8_Slag', 0.25, 'rock'], ['W8_Bolts', 0.2], ['W8_Scrap', 0.2, 'rock']],
  inner: [['W8_Bolts', 0.35], ['W8_Cog', 0.3], ['W8_Vent', 0.35]],
  crystals: ['W8_HangGear', 'W8_HangPipe'],
  rocks: ['W8_Slag', 'W8_SlagFlat'],
  portalStone: 'W8_GatePost',
  braziers: 2,
  cracks: { decal: 'cinder', color: [1.5, 0.52, 0.08], color2: [0.5, 0.12, 0.02], n: 3, embers: true, alpha: 0.8 },
  enemyRim: [1.2, 0.5, 0.12],
  pool: { kind: 'lava', deep: [0.03, 0.015, 0.004], surf: [1.5, 0.78, 0.14], glow: [2.0, 1.15, 0.3], bank: '#1c140c' },
  layouts: ['gate', 'corridor', 'pillars', 'ring', 'wall', 'ruins', 'lanes', 'scatter', 'center', 'diamond', 'pond', 'twinPools', 'puddles', 'river'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.012, 0.007, 0.004], mid: [0.045, 0.026, 0.012], n1: [0.34, 0.2, 0.07], n2: [0.16, 0.12, 0.1], n3: [0.45, 0.26, 0.09], glow: [0.7, 0.42, 0.14] },
  fog: 0x1a0e06, env: { lo: [0.07, 0.04, 0.02], hi: [0.28, 0.16, 0.07], key: [1.0, 0.6, 0.28], fill: [0.5, 0.32, 0.2] },
  light: { hemi: [0xd8b088, 0x3a2418, 2.2], moon: [0xffe2c0, 2.3], back: [0xff9a40, 0.9], lantern: 0xffb060 },
  clouds: [[[0.1, 0.06, 0.03], [0.06, 0.04, 0.03]], [[0.08, 0.05, 0.025], [0.04, 0.03, 0.02]], [[0.05, 0.03, 0.015], [0.03, 0.02, 0.012]]],
  weather: { a: [0.9, 0.85, 0.78], b: [1.7, 0.6, 0.1], rise: 0.5, sway: 0.8, size: 1.1 },
  roster: { w8drone: [1, 3], w8cog: [2, 2.2], w8turret: [3, 1.6], w8golem: [4, 1.2] },
  elites: ['w8golem', 'w8cog', 'w8turret'],
  bosses: [
    { name: 'THE ENGINE', model: 'w8engine', hp: 3800, scale: 1.6, summon: ['w8drone', 'w8drone', 'w8turret'],
      phases: [['charge', 'rings', 'meteorWalk', 'w8pistons', 'w8steam', 'summon'], ['charge', 'rings', 'meteorWalk', 'w8pistons', 'w8steam', 'w8pistons', 'summon']] },
    { name: 'THE CLOCKWORK TITAN', model: 'w8titan', hp: 15000, scale: 2.0, final: true, summon: ['w8drone', 'w8drone', 'w8cog'],
      phases: [['leap', 'sweep', 'rings', 'w8clock', 'w8saws', 'summon'], ['leap', 'sweep', 'rings', 'w8clock', 'w8saws', 'summon', 'w8saws']] },
  ],
  foes: ['Drones', 'Rolling Cogs', 'Turrets', 'Steam Golems'],
  foeInfo: [['Drones', 'Strafe round you; the eye swells, then two bolts.'], ['Rolling Cogs', 'Mark a lane, then roll down it. Spun out afterwards.'],
    ['Turrets', 'Rooted. Lob marked mortar shells at your spot.'], ['Steam Golems', 'Vent a steam cone, then charge a lane.']],
};
