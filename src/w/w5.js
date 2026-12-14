// =====================================================================================
//  World 5: Tidebreak Atoll (beach, coral and tide pools)
//  Monsters: crabs strafe and snip-dash, pufferfish inflate and burst into spines,
//  jellyfish pulse electric rings, sirens sing a gapped wall of orbs and fire water lances.
//  Bosses: THE CORAL LEVIATHAN (dives under the sand, tidal waves with marked gaps) and
//  THE KRAKEN (marked tentacle slams, a whirlpool that pulls while gapped rings go out, ink).
// =====================================================================================
import * as THREE from 'three';
import { PAL, explode } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp, pick, easeInOut } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, shoot, contact, spotNear } from '../foes.js';
import { predict, faceTo, laneLength, landSpot, bpal } from '../bosses.js';
import { U_TIME } from '../materials.js';

// ------------------------------------------------------------------ colours
export const PALS = {
  w5tide: { core: [0.85, 1.6, 1.85], main: [0.12, 0.85, 1.4], dark: [0.02, 0.08, 0.14], hex: '#a8f4ff' },
  w5coral: { core: [1.7, 0.95, 0.9], main: [1.5, 0.3, 0.55], dark: [0.2, 0.03, 0.08], hex: '#ff9fb0' },
};
const AQUA = [0.2, 0.95, 1.3], AQUA2 = [0.7, 1.5, 1.8];
const SPLAT = [0.02, 0.2, 0.28, 0.8];

// ------------------------------------------------------------------ helpers
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
const yawOf = (dx, dz) => Math.atan2(dx, dz);
const stripDecal = (fx, x0, z0, yaw, len, half, o = {}) => {
  const mx = x0 + Math.sin(yaw) * len / 2, mz = z0 + Math.cos(yaw) * len / 2;
  return fx.decal(DECAL.strip, mx, mz, 1, { color: o.color || RED, color2: o.color2 || RED2, manual: true, rot: yaw + Math.PI / 2, sx: len / 2, sz: half, pull: 1.0, gain: o.gain ?? 0.55, alpha: o.alpha ?? 1 });
};
// a ring of spines flying out from a point (the puffers' burst)
function spines(G, x, z, n, off, v, dmg, p, y = 1.3, r = 0.32) {
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * TAU, sx = Math.sin(a), cz = Math.cos(a);
    G.proj.spawn({ kind: 'orb', team: 'enemy', pos: new THREE.Vector3(x + sx * 0.8, y, z + cz * 0.8), vel: new THREE.Vector3(sx, 0, cz).multiplyScalar(v), life: 3.4, radius: r, dmg, pal: p, y });
  }
}

// ------------------------------------------------------------------ monsters
export const TYPES = {
  w5crab: { ...base, key: 'w5crab', cost: 1.2, root: 'W5_Crab', hp: 54, speed: 3.9, radius: 0.7, scale: 1.25, dmg: 9, hitH: 0.9, ai: 'w5crab', pose: 'w5crab', pal: 'w5tide',
    shadowR: 1.1, splat: SPLAT, bits: 'chitin', chunks: 'chitin', zones: (e, z, l) => zCrab(e, z, l),
    parts: ['Body', 'ClawL', 'ClawR', 'Leg1L', 'Leg2L', 'Leg3L', 'Leg1R', 'Leg2R', 'Leg3R'] },
  w5puffer: { ...base, key: 'w5puffer', cost: 2, root: 'W5_Puffer', hp: 62, speed: 2.3, radius: 0.8, scale: 1.3, dmg: 10, hitH: 2.0, float: true, ai: 'w5puffer', pose: 'w5puffer', pal: 'w5coral',
    shadowR: 1.1, xp: [0, 2], gold: 0.15, splat: SPLAT, bits: 'crystal', chunks: null, onDeath: 'w5pop', parts: ['Body', 'Tail', 'FinL', 'FinR'],
    zones: (e, z) => { if (e.state === 'inflate') z.push([e.pos.x, e.pos.z, PUFF_R + 0.5]); } },
  w5jelly: { ...base, key: 'w5jelly', cost: 2.2, root: 'W5_Jelly', hp: 68, speed: 1.9, radius: 0.8, scale: 1.3, dmg: 11, hitH: 2.3, float: true, ai: 'w5jelly', pose: 'w5jelly', pal: 'w5tide',
    shadowR: 1.1, xp: [0, 2], gold: 0.15, splat: SPLAT, bits: 'ice', chunks: null, parts: ['Body', 'Tentacles'],
    zones: (e, z, l) => zJelly(e, z, l) },
  w5siren: { ...base, key: 'w5siren', cost: 2.8, root: 'W5_Siren', hp: 80, speed: 2.7, radius: 0.7, scale: 1.35, dmg: 10, hitH: 2.3, float: true, ai: 'w5siren', pose: 'w5siren', pal: 'w5tide',
    shadowR: 1.1, xp: [1, 1], gold: 0.25, splat: SPLAT, bits: 'bit', chunks: null, parts: ['Body', 'Head', 'ArmL', 'ArmR', 'Tail'],
    zones: (e, z, l) => zSiren(e, z, l) },
  // ---------------------------------------------------------------- bosses (stats come from the world's boss entry)
  w5leviathan: { ...base, key: 'w5leviathan', root: 'W5_Leviathan', hp: 1, speed: 2.6, radius: 1.25, scale: 1.1, dmg: 18, hitH: 2.2, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w5tide',
    mass: 8, shadowR: 2.4, cast: true, big: true, splat: SPLAT, pose: 'w5leviathan', parts: ['Head', 'Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'],
    onPuppet(e, x, z) { e.trail = []; for (let i = 40; i >= 0; i--) e.trail.push({ x: x + Math.sin(i * 0.22) * 0.9, z: z - i * 0.2 }); } },
  w5kraken: { ...base, key: 'w5kraken', root: 'W5_Kraken', hp: 1, speed: 1.5, radius: 1.5, scale: 1.0, dmg: 18, hitH: 2.0, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w5tide',
    mass: 8, shadowR: 3.4, cast: true, big: true, splat: SPLAT, pose: 'w5kraken', parts: ['Body', 'Arm1', 'Arm2', 'Arm3', 'Arm4', 'Arm5', 'Arm6', 'Arm7', 'Arm8'] },
};

// ------------------------------------------------------------------ behaviours
const PUFF_R = 2.5, PULSE_R = 3.3;
export const AI = {
  // scuttles sideways round the hero, then marks a lane and snip-dashes down it
  w5crab(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      if (!e.strafe) e.strafe = Math.random() < 0.5 ? -1 : 1;
      e.strafeT = (e.strafeT ?? rand(0.4, 1.2)) - dt;
      if (e.strafeT <= 0) { e.strafe = -e.strafe; e.strafeT = rand(1.3, 2.3); }
      if (dP > 8) { speed = T.speed; e.steer = 0; }
      else if (dP > 3.4) { speed = T.speed * 0.85; e.steer = e.strafe * 1.25; }
      else { speed = T.speed * 0.7; e.steer = e.strafe * 1.9; }
      if (e.atkCd <= 0 && dP < 8.5 && dP > 2.2 && !H.dead && e.stun <= 0) {
        e.state = 'windup'; e.t = 0; e.steer = 0;
        e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
        e.lungeLen = clamp(dP + 1.4, 4.5, 8);
        e.decal = stripDecal(fx, e.pos.x, e.pos.z, yawOf(e.lungeDir.x, e.lungeDir.z), e.lungeLen, e.radius + 0.12);
        G.audio.play('warn', 0.7);
      }
    } else e.steer = 0;
    if (e.state === 'windup') {
      speed = 0;
      e.facing = angleDamp(e.facing, yawOf(e.lungeDir.x, e.lungeDir.z), 12, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.7);
      if (e.t >= 0.7) { e.state = 'dash'; e.t = 0; e.runD = 0; e.hitD = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('dash'); }
    } else if (e.state === 'dash') {
      speed = 0;
      const v = e.elite ? 15 : 13.5;
      e.vel.copy(e.lungeDir).multiplyScalar(v);
      e.runD += v * dt;
      if (Math.random() < 0.5) fx.dust({ x: e.pos.x, z: e.pos.z }, 1, 0.3, { size: 0.45, speed: 1.5, opacity: 0.3, life: 0.4 });
      if (!e.hitD && dP < e.radius + H.radius + 0.1 && H.hurt(Math.round(T.dmg * 1.25 * e.dmgMul), e.pos)) e.hitD = true;
      if (e.runD >= e.lungeLen) { e.state = 'snap'; e.t = 0; e.vel.set(0, 0, 0); }
    } else if (e.state === 'snap') {
      // snapping its claws: a safe moment to stand and shoot
      speed = 0;
      if (e.t >= 0.75) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.3, 3.3); }
    }
    const d = E._move(e, dt, speed, e.state === 'dash');
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'dash' ? 1.3 : Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },

  // drifts at the hero, swells up with a marked circle, then bursts into a ring of spines
  w5puffer(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      speed = dP > 3.6 ? T.speed * (e.elite ? 1.15 : 1) : 0.25 * T.speed;
      if (e.atkCd <= 0 && dP < 5.4 && !H.dead && e.stun <= 0) {
        e.state = 'inflate'; e.t = 0;
        e.decal = fx.telegraph(e.pos.x, e.pos.z, PUFF_R, 1, RED, RED2, true);
        G.audio.play('warn', 0.8);
      }
    } else if (e.state === 'inflate') {
      speed = 0.2 * T.speed;
      if (e.decal) { e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); e.decal.u.uAge.value = Math.min(1, e.t / 0.9); }
      e.flash = e.t > 0.55 && Math.sin(e.t * 34) > 0 ? 0.55 : 0;
      if (e.t >= 0.9) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        e.exploded = true;
        const off = rand(0, TAU), n = 8;
        for (let i = 0; i < n; i++) shoot(E, e, off + (i / n) * TAU, e.elite ? 7.0 : 6.4, 0.9, 1.3, 0.32);
        if (!H.dead && dP < PUFF_R + H.radius * 0.5) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
        const p = { x: e.pos.x, y: 1.3, z: e.pos.z };
        fx.shock(p, PUFF_R * 1.1, pal(e).main, { life: 0.3, thick: 0.1, color2: pal(e).core });
        fx.burst(p, 16, pal(e).main, { speed: 5, life: 0.5, size: 0.1 });
        G.audio.play('pop');
        E.kill(e);
        return;
      }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d, 0.7);
    E._place(e, dt, 0.5);
  },

  // hangs in the air; every few seconds it pulses an electric ring (elites also chain a bolt to a neighbour)
  w5jelly(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      speed = dP > 6.5 ? T.speed : dP < 4.2 ? -T.speed * 0.7 : 0.15 * T.speed;
      if (e.atkCd <= 0 && dP < 10 && !H.dead && e.stun <= 0) {
        e.state = 'charge'; e.t = 0;
        e.decal = fx.telegraph(e.pos.x, e.pos.z, PULSE_R, 1, RED, RED2, true);
        e.chain = null;
        if (e.elite) {
          let best = null, bd = 10;
          for (const o of E.list) if (o !== e && o.alive && o.landed && o.type.key === 'w5jelly') { const q = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z); if (q < bd) { bd = q; best = o; } }
          if (best) {
            const yaw = yawOf(best.pos.x - e.pos.x, best.pos.z - e.pos.z);
            e.chain = { yaw, len: bd, x: best.pos.x, z: best.pos.z };
            e.lanes = [{ dec: stripDecal(fx, e.pos.x, e.pos.z, yaw, bd, 0.5), yaw }];
          }
        }
        G.audio.play('warn', 0.8);
      }
    } else if (e.state === 'charge') {
      speed = 0;
      if (e.decal) { e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); e.decal.u.uAge.value = Math.min(1, e.t / 0.9); }
      if (e.lanes) for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.9);
      if (Math.random() < 0.5) fx.add.emit(e.pos.x + rand(-0.5, 0.5), 1.8 + rand(-0.3, 0.3), e.pos.z + rand(-0.5, 0.5), 0, 0, 0, 0.25, 0.08, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.9) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        const p = { x: e.pos.x, y: 1.5, z: e.pos.z };
        fx.shock(e.pos, PULSE_R * 1.05, pal(e).main, { life: 0.35, thick: 0.12, color2: pal(e).core });
        fx.glow(p, 3, pal(e).main, 0.2, 0.7);
        fx.light(p.x, 1.6, p.z, pal(e).main, 4, 6, 0.25);
        for (let i = 0; i < 4; i++) {
          const a = rand(0, TAU);
          fx.bolt(new THREE.Vector3(p.x, 1.5, p.z), new THREE.Vector3(p.x + Math.cos(a) * PULSE_R, 0.3, p.z + Math.sin(a) * PULSE_R), { width: 0.18, life: 0.18, color: pal(e).main, core: pal(e).core, branches: 1, segs: 8 });
        }
        if (!H.dead && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < PULSE_R + H.radius * 0.5) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
        if (e.chain) {
          const C = e.chain;
          fx.bolt(new THREE.Vector3(e.pos.x, 1.5, e.pos.z), new THREE.Vector3(C.x, 1.5, C.z), { width: 0.3, life: 0.3, color: pal(e).main, core: pal(e).core, branches: 2, segs: 14 });
          if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, C.yaw, C.len) < 0.5 + H.radius * 0.6) H.hurt(Math.round(T.dmg * 1.1 * e.dmgMul), e.pos);
          if (e.lanes) { for (const L of e.lanes) fx.releaseDecal(L.dec); e.lanes = null; }
          e.chain = null;
        }
        G.audio.play('zap');
        G.shake(0.1);
        e.state = 'zap'; e.t = 0;
      }
    } else if (e.state === 'zap') {
      speed = 0;
      if (e.t >= 0.45) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.2, 4.4); }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d, 0.6);
    E._place(e, dt, 0.4);
  },

  // keeps its distance; sings a slow arc of orbs with one clear gap, now and then a water lance
  w5siren(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    if (e.state === 'chase') {
      if (dP > 11) { speed = T.speed; e.steer = 0; }
      else if (dP < 6.5) { speed = -T.speed * 1.05; e.steer = 0; }
      else { speed = T.speed * 0.4; e.steer = e.orbit * 1.45; }
      if (e.atkCd <= 0 && dP < 15 && !H.dead && e.stun <= 0) {
        e.steer = 0;
        e.songs = (e.songs || 0) + 1;
        const lead = predict(H, 0.2);
        const yaw = yawOf(lead.x - e.pos.x, lead.z - e.pos.z);
        e.aimYaw = yaw;
        if (e.songs % 3 === 0) {
          e.state = 'aim'; e.t = 0;
          const n = e.elite ? 2 : 1;
          e.lanes = [];
          for (let i = 0; i < n; i++) {
            const y = yaw + (n === 1 ? 0 : (i - 0.5) * 0.6);
            e.lanes.push({ yaw: y, dec: stripDecal(fx, e.pos.x, e.pos.z, y, 14, 0.55) });
          }
        } else {
          e.state = 'charge'; e.t = 0; e.fired = 0;
          const half = 0.7;
          e.song = { n: 10, half, gap: 2 + Math.floor(Math.random() * 5) };
          e.decals = [fx.decal(DECAL.sector, e.pos.x, e.pos.z, 10.5, { color: RED, color2: RED2, manual: true, rot: yaw, p: [half + 0.05, 0, 0, 0], pull: 0.9, gain: 0.45 })];
          // the gap is marked in water-blue: stand in it
          const S = e.song, step = (half * 2) / (S.n - 1), gy = yaw - half + step * (S.gap + 0.5);
          e.decals.push(stripDecal(fx, e.pos.x, e.pos.z, gy, 10.5, 0.9, { color: AQUA, color2: AQUA2, alpha: 0.85, gain: 0.7 }));
        }
        G.audio.play('warn', 0.8);
      }
    } else e.steer = 0;
    if (e.state === 'charge') {
      speed = 0;
      e.facing = angleDamp(e.facing, e.aimYaw, 6, dt);
      const w = 0.85;
      if (e.decals) { e.decals[0].mesh.position.set(e.pos.x, 0.04, e.pos.z); e.decals[0].u.uAge.value = Math.min(1, e.t / w); e.decals[1].u.uAge.value = 1; }
      if (Math.random() < 0.6) fx.add.emit(e.pos.x + rand(-0.4, 0.4), 2.3 + rand(-0.3, 0.5), e.pos.z + rand(-0.4, 0.4), rand(-0.3, 0.3), 0.8, rand(-0.3, 0.3), 0.5, 0.1, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      const S = e.song, waves = e.elite ? 2 : 1;
      while (e.fired < waves && e.t >= w + e.fired * 0.6) {
        const step = (S.half * 2) / (S.n - 1);
        for (let i = 0; i < S.n; i++) {
          if (i === S.gap || i === S.gap + 1) continue;
          shoot(E, e, e.aimYaw - S.half + step * i, 5.5, 1, 1.7, 0.36);
        }
        G.audio.play('orb');
        if (e.fired === waves - 1 && e.decals) { for (const d of e.decals) fx.releaseDecal(d); e.decals = null; }
        e.fired++;
      }
      if (e.fired >= waves && e.t >= w + (waves - 1) * 0.6 + 0.5) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.6); }
    } else if (e.state === 'aim') {
      speed = 0;
      e.facing = angleDamp(e.facing, e.aimYaw, 6, dt);
      for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.95);
      if (Math.random() < 0.6) fx.add.emit(e.pos.x + rand(-0.3, 0.3), 2.2 + rand(-0.3, 0.3), e.pos.z + rand(-0.3, 0.3), 0, 0, 0, 0.25, 0.08, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.95) {
        for (const L of e.lanes) {
          fx.releaseDecal(L.dec);
          G.hazards.beams.add(e.pos.x + Math.sin(L.yaw) * 0.6, e.pos.z + Math.cos(L.yaw) * 0.6, L.yaw, 14, 0.6, pal(e), 0.3, 1.9);
          if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, L.yaw, 14) < 0.5 + H.radius * 0.6) H.hurt(Math.round(T.dmg * 1.1 * e.dmgMul), e.pos);
        }
        e.lanes = null;
        G.audio.play('beam'); G.shake(0.1);
        e.state = 'lance'; e.t = 0;
      }
    } else if (e.state === 'lance') {
      speed = 0;
      if (e.t >= 0.5) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.6); }
    }
    E._move(e, dt, speed);
    E._place(e, dt, 0.5);
  },
};

// danger for the test bot
function zCrab(e, z, l) {
  if (e.state === 'windup' && e.lungeDir) l.push([e.pos.x, e.pos.z, yawOf(e.lungeDir.x, e.lungeDir.z), e.lungeLen, e.radius + 0.5]);
}
function zJelly(e, z, l) {
  if (e.state === 'charge') z.push([e.pos.x, e.pos.z, PULSE_R + 0.5]);
  if (e.state === 'charge' && e.chain) l.push([e.pos.x, e.pos.z, e.chain.yaw, e.chain.len, 0.9]);
}
function zSiren(e, z, l) {
  if (e.state === 'aim' && e.lanes) for (const L of e.lanes) l.push([e.pos.x, e.pos.z, L.yaw, 14, 0.9]);
}

// shot before it burst: a smaller, delayed burst
export const ON_DEATH = {
  w5pop(E, e) {
    if (e.exploded) return;
    const G = E.G, p = PAL.w5coral, dmg = Math.round(e.type.dmg * 0.7 * e.dmgMul);
    G.hazards.blast(e.pos.x, e.pos.z, 1.7, 0.65, dmg, p, { fire: false, lava: false, debris: null,
      onBoom(G2, b) { spines(G2, b.x, b.z, 6, rand(0, TAU), 6.0, Math.round(dmg * 0.8), p, 1.3, 0.3); } });
  },
};

// ------------------------------------------------------------------ poses
export const POSES = {
  w5crab(E, e, run) {
    const p = e.parts, ph = e.phase * 1.8, t = E.G.time + e.wob;
    const A = Math.sin(ph) * 0.42 * Math.min(1.2, run + 0.2), B = Math.max(0, Math.cos(ph)) * 0.32 * run, B2 = Math.max(0, -Math.cos(ph)) * 0.32 * run;
    set(p.Leg1L, 0, A, -B); set(p.Leg3L, 0, A, -B); set(p.Leg2R, 0, A, B);
    set(p.Leg1R, 0, -A, B2); set(p.Leg3R, 0, -A, B2); set(p.Leg2L, 0, -A, -B2);
    let cx = -0.3 + Math.sin(t * 2) * 0.05, cy = 0.1, lean = 0;
    if (e.state === 'windup') { const k = clamp(e.t / 0.7, 0, 1); cx = -0.3 - 1.0 * k; cy = 0.1 + 0.55 * k; lean = -0.12 * k; }
    else if (e.state === 'dash') { cx = -0.05; cy = -0.1; lean = 0.18; }
    else if (e.state === 'snap') { cx = -0.5 + Math.sin(e.t * 30) * 0.4; cy = 0.15; }
    set(p.ClawL, cx, cy, 0); set(p.ClawR, cx, -cy, 0);
    if (p.Body) { p.Body.position.y = e.base.Body.y + Math.abs(Math.sin(ph)) * 0.04 * run; p.Body.rotation.set(lean, 0, Math.sin(ph) * 0.05 * run); }
  },
  w5puffer(E, e) {
    const p = e.parts, t = E.G.time * 5 + e.wob;
    let k = 0;
    if (e.state === 'inflate') k = easeInOut(clamp(e.t / 0.9, 0, 1));
    const shake = e.state === 'inflate' ? Math.sin(E.G.time * 50) * 0.03 * k : 0;
    e.model.scale.setScalar(e.scale * (1 + 0.75 * k) * (1 + shake));
    set(p.FinL, 0, 0, Math.sin(t) * 0.45 * (1 - k * 0.6)); set(p.FinR, 0, 0, -Math.sin(t) * 0.45 * (1 - k * 0.6));
    set(p.Tail, 0, Math.sin(t * 0.8) * 0.4, 0);
    if (p.Body) p.Body.rotation.set(Math.sin(t * 0.4) * 0.05, 0, 0);
  },
  w5jelly(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    let sq = Math.sin(t * 3) * 0.07, tent = 1 + Math.sin(t * 3 + 1) * 0.06;
    if (e.state === 'charge') { const k = clamp(e.t / 0.9, 0, 1); sq = -0.18 * k + Math.sin(e.t * 40) * 0.03 * k; tent = 1 + 0.25 * k; }
    else if (e.state === 'zap') { const k = 1 - clamp(e.t / 0.45, 0, 1); sq = 0.3 * k; tent = 1 - 0.1 * k; }
    if (p.Body) { p.Body.scale.set(1 + sq * 0.7, 1 + sq * 0.7, 1 - sq); p.Body.rotation.set(Math.sin(t * 1.1) * 0.06, t * 0.3, Math.cos(t * 0.9) * 0.06); }
    if (p.Tentacles) { p.Tentacles.scale.set(1 - sq * 0.3, 1 - sq * 0.3, tent); p.Tentacles.rotation.set(Math.sin(t * 1.7) * 0.1, t * 0.3, Math.cos(t * 1.4) * 0.1); }
  },
  w5siren(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    let armL = -0.3 + Math.sin(t * 1.5) * 0.1, armR = -0.3 + Math.sin(t * 1.5 + 1) * 0.1, spread = 0.1, headX = Math.sin(t) * 0.05, body = 0;
    if (e.state === 'charge') { const k = clamp(e.t / 0.6, 0, 1); armL = armR = lerp(-0.3, -2.4, k); spread = 0.1 + 0.5 * k; headX = -0.35 * k; body = -0.12 * k; }
    else if (e.state === 'aim') { const k = clamp(e.t / 0.5, 0, 1); armR = lerp(-0.3, -1.57, k); armL = lerp(-0.3, -0.6, k); body = 0.08 * k; headX = 0.1 * k; }
    else if (e.state === 'lance') { armR = -1.2; armL = -0.4; }
    set(p.ArmL, armL, spread * 0.6, -spread); set(p.ArmR, armR, -spread * 0.6, spread);
    set(p.Head, headX, Math.sin(t * 0.7) * 0.15, 0);
    set(p.Tail, 0, Math.sin(t * 2.2) * 0.35, Math.sin(t * 1.7) * 0.12);
    if (p.Body) p.Body.rotation.set(body, Math.sin(t * 0.8) * 0.06, Math.sin(t * 1.3) * 0.04);
  },
  // the serpent's body follows the path its head took, arching out of and back into the sand
  w5leviathan(E, e) {
    const p = e.parts, T = E.G.time + e.wob;
    const tr = e.trail || (e.trail = []);
    const last = tr[tr.length - 1];
    if (!last || Math.hypot(last.x - e.pos.x, last.z - e.pos.z) > 0.2) { tr.push({ x: e.pos.x, z: e.pos.z }); if (tr.length > 80) tr.shift(); }
    const S = e.scale, cy = Math.cos(e.facing), sy = Math.sin(e.facing);
    const sink = e.sink || 0;
    let rear = 0;
    if (e.state === 'slamWind') rear = clamp(e.t / 0.95, 0, 1);
    if (e.castK > 0) rear = Math.max(rear, e.castK);
    const head = 2.5 + rear * 0.9 - sink * 4.2;
    if (p.Head) { p.Head.position.set(0, head / S, 0.4 / S); p.Head.rotation.set(-0.12 - rear * 0.25 + Math.sin(T * 1.2) * 0.04, Math.sin(T * 0.8) * 0.1, 0); }
    const segs = ['Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'];
    let need = 1.1, idx = tr.length - 1, px = e.pos.x, pz = e.pos.z;
    for (let i = 0; i < segs.length; i++) {
      let gx = px - Math.sin(e.facing) * 1.1, gz = pz - Math.cos(e.facing) * 1.1;
      let left = need;
      while (idx > 0) {
        const a = tr[idx], b = tr[idx - 1], L = Math.hypot(a.x - b.x, a.z - b.z);
        if (L >= left) { const k = left / L; gx = a.x + (b.x - a.x) * k; gz = a.z + (b.z - a.z) * k; break; }
        left -= L; idx--;
      }
      px = gx; pz = gz;
      const f = (i + 1) / segs.length;
      const y = Math.max(-1.5, (head * 0.92) * Math.cos(f * Math.PI * 0.64) - f * 0.5 - sink * 3.2);
      const dx = gx - e.pos.x, dz = gz - e.pos.z;
      const lx = (dx * cy - dz * sy) / S, lz = (dx * sy + dz * cy) / S;
      const sw = Math.sin(T * 1.6 - i * 0.8) * (0.35 + 0.35 * f) / S * 1.6;
      const o = p[segs[i]];
      if (o) { o.position.set(lx + sw, y / S, lz); o.visible = y > -1.4; }
    }
  },
  // eight arms that lie round the body; the tentacle move raises and slams them one by one
  w5kraken(E, e, run, dt) {
    const p = e.parts, t = E.G.time + e.wob;
    if (!e.w5cur) { e.w5cur = new Array(8).fill(0); e.w5spinA = 0; }
    const tg = e.w5arm, cast = e.castK || 0;
    e.w5spinA += dt * (e.w5spin || 0);
    let wind = 0;
    if (e.state === 'slamWind') wind = clamp(e.t / 0.95, 0, 1);
    for (let k = 0; k < 8; k++) {
      let target = tg ? tg[k] : -0.4 * Math.max(cast, wind);
      const cur = e.w5cur[k];
      const rate = target > cur ? 26 : 6;
      e.w5cur[k] = cur + (target - cur) * (1 - Math.exp(-rate * dt));
      const o = p['Arm' + (k + 1)];
      if (!o) continue;
      o.rotation.order = 'YXZ';
      o.rotation.set(e.w5cur[k] * 1.15 + Math.sin(t * 1.4 + k * 0.9) * 0.07, k * Math.PI / 4 + e.w5spinA + Math.sin(t * 0.9 + k * 1.3) * 0.06, 0);
    }
    if (p.Body) { p.Body.position.y = e.base.Body.y + Math.sin(t * 1.5) * 0.05; p.Body.rotation.set(-0.08 * Math.max(cast, wind) + Math.sin(t * 0.7) * 0.02, e.w5spin ? e.w5spinA * 0.25 : 0, 0); }
  },
};

// ------------------------------------------------------------------ boss moves
// the water's edge: a tidal wave sweeping the island with gaps marked on the ground
const WAVE_V = 6.5;
let _waveGeo = null;
const WAVE_VERT = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const WAVE_FRAG = `
uniform float uTime, uW;
varying vec3 vP;
void main() {
  float h = vP.y + 0.5;
  float ripple = 0.5 + 0.5 * sin(vP.x * uW * 0.9 + uTime * 7.0 + h * 6.0);
  float foam = smoothstep(0.6, 1.0, h);
  float edge = smoothstep(0.5, 0.42, abs(vP.x));
  vec3 col = mix(vec3(0.03, 0.32, 0.55), vec3(0.55, 1.15, 1.35), foam * (0.55 + 0.45 * ripple));
  float a = (0.38 + 0.4 * foam) * (0.7 + 0.3 * edge);
  gl_FragColor = vec4(col * a, a);
}`;
function waveMesh(G) {
  if (!_waveGeo) _waveGeo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: U_TIME, uW: { value: 10 } }, vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const m = new THREE.Mesh(_waveGeo, mat);
  m.frustumCulled = false;
  m.renderOrder = 4;
  const g = new THREE.Group();
  g.add(m);
  g.userData = { body: m };
  G.scene.add(g);
  return g;
}
function dropWave(A, G) {
  if (A.meshes) { for (const m of A.meshes) { G.scene.remove(m); m.userData.body.material.dispose(); } A.meshes = null; }
}

export const MOVES = {
  // dive under the sand, race at the hero as rubble, surface on a marked circle with a ring of orbs and a slowing pool
  w5dive: {
    weight: d => (d > 4 ? 1.4 : 1),
    noMove: A => A.phase !== 'dive' && A.phase !== 'rise',
    start(c) { c.A.phase = 'dive'; c.A.pt = 0; c.G.audio.play('roar'); },
    tick(c, dt) {
      const { G, e, A, H, s } = c, fx = G.fx;
      A.pt += dt;
      if (A.phase === 'dive') {
        e.sink = clamp(A.pt / 0.5, 0, 1);
        if (Math.random() < 0.8) fx.dust(e.pos, 2, e.radius, { size: 1.0, speed: 3, opacity: 0.4, life: 0.6 });
        if (A.pt >= 0.5) { A.phase = 'under'; A.pt = 0; e.landed = false; e.lift = -12; }
        return false;
      }
      if (A.phase === 'under') {
        const tx = H.pos.x - e.pos.x, tz = H.pos.z - e.pos.z, L = Math.hypot(tx, tz) || 1, v = Math.min(L, 12 * dt);
        e.pos.x += tx / L * v; e.pos.z += tz / L * v;
        G.world.poly.clampInside(e.pos, e.radius * 0.7);
        if (Math.random() < 0.9) fx.dust(e.pos, 2, 0.6, { size: 0.9, speed: 2, opacity: 0.45, life: 0.5 });
        if (Math.random() < 0.5) fx.spark({ x: e.pos.x, y: 0.2, z: e.pos.z }, 2, bpal(e).main, { speed: 3, up: 3, size: 0.07, life: 0.4 });
        if (A.pt >= (c.rage ? 0.8 : 1.0)) {
          const q = predict(H, 0.1);
          A.to = landSpot(G.world, q.x, q.z, e.radius);
          A.R = Math.max(Math.min(3.2, 2.0 * s), e.radius * 0.8 + 0.4);
          A.decal = fx.telegraph(A.to.x, A.to.z, A.R, 1, RED, RED2, true);
          A.phase = 'aim'; A.pt = 0;
        }
        return false;
      }
      if (A.phase === 'aim') {
        const aim = c.rage ? 0.95 : 1.05;
        if (A.decal) A.decal.u.uAge.value = clamp(A.pt / aim, 0, 1);
        if (Math.random() < 0.8) fx.dust(A.to, 2, A.R * 0.6, { size: 0.8, speed: 2, opacity: 0.4, life: 0.5 });
        if (A.pt >= aim) {
          fx.releaseDecal(A.decal); A.decal = null;
          e.pos.copy(A.to); e.lift = 0; e.landed = true;
          c.E._slam(e, A.to, A.R, e.type.dmg * 1.4);
          const n = c.rage ? 10 : 8, off = rand(0, TAU);
          for (let i = 0; i < n; i++) c.E.bossOrb(e, off + (i / n) * TAU, 5.4, 0.4);
          G.hazards.burn(A.to.x, A.to.z, A.R * 0.8, 3.5, 0, { pal: PAL.w5tide, decal: DECAL.frost, color: [0.2, 0.9, 1.3], color2: [0.05, 0.3, 0.5], flames: false, slow: [0.6, 0.6] });
          fx.shock(A.to, A.R * 1.6, PAL.w5tide.main, { life: 0.45, thick: 0.1, color2: PAL.w5tide.core });
          G.shake(0.7);
          A.phase = 'rise'; A.pt = 0;
        }
        return false;
      }
      e.sink = 1 - clamp(A.pt / 0.3, 0, 1);
      return A.pt >= 0.8;
    },
    cleanup(c) { const { e } = c; e.lift = 0; e.sink = 0; if (e.alive) e.landed = true; },
    zones(A, e, z) { if (A.phase === 'aim' && A.to) z.push([A.to.x, A.to.z, A.R + 0.6]); },
  },

  // SIGNATURE: a tidal wave. Red lanes show where the water will pass; the gaps (blue) are safe.
  w5tide: {
    weight: () => 1.5,
    start(c) {
      const { A } = c;
      A.waves = c.rage ? 2 : 1; A.k = 0; A.meshes = []; A.decals = [];
      A.lastYaw = c.B.tideYaw ?? rand(0, TAU);
      MOVES.w5tide.aim(c);
      c.G.audio.play('roar');
    },
    aim(c) {
      const { G, e, H, A } = c, fx = G.fx, P = G.world.poly;
      for (const d of A.decals) fx.releaseDecal(d);
      A.decals.length = 0;
      dropWave(A, G); A.meshes = [];
      // the wave runs across the island from a random side (never the same way twice running)
      A.yaw = A.lastYaw + rand(1.6, 2.6) * (Math.random() < 0.5 ? -1 : 1) + (A.k ? 0 : 0);
      A.lastYaw = A.yaw; c.B.tideYaw = A.yaw;
      const Dx = Math.sin(A.yaw), Dz = Math.cos(A.yaw), Nx = Math.cos(A.yaw), Nz = -Math.sin(A.yaw);
      A.D = [Dx, Dz]; A.N = [Nx, Nz];
      let t0 = 1e9, t1 = -1e9, n0 = 1e9, n1 = -1e9;
      for (const q of P.p) { const t = q.x * Dx + q.z * Dz, n = q.x * Nx + q.z * Nz; t0 = Math.min(t0, t); t1 = Math.max(t1, t); n0 = Math.min(n0, n); n1 = Math.max(n1, n); }
      A.t0 = t0 - 3.5; A.t1 = t1 + 1.5; A.n0 = n0 - 1.5; A.n1 = n1 + 1.5;
      // gaps: one beside the hero's lane, one on the other side, so everyone has to move
      const hn = H.pos.x * Nx + H.pos.z * Nz;
      const gw = 1.9;
      const pickG = side => clamp(hn + side * rand(3.5, 7), n0 + gw + 0.5, n1 - gw - 0.5);
      const sgn = Math.random() < 0.5 ? -1 : 1;
      const gaps = [pickG(sgn), pickG(-sgn)].sort((a, b) => a - b);
      if (gaps[1] - gaps[0] < 2 * gw + 1.5) gaps[1] = gaps[0] + 2 * gw + 3;
      A.gaps = gaps; A.gw = gw;
      // danger lanes between the gaps
      const edges = [A.n0, gaps[0] - gw, gaps[0] + gw, gaps[1] - gw, gaps[1] + gw, A.n1];
      A.segs = [[edges[0], edges[1]], [edges[2], edges[3]], [edges[4], edges[5]]].filter(([a, b]) => b - a > 0.6);
      const at = (t, n) => [Dx * t + Nx * n, Dz * t + Nz * n];
      const len = A.t1 - A.t0;
      A.lanes = [];
      for (const [a, b] of A.segs) {
        const [x0, z0] = at(A.t0, (a + b) / 2);
        const d = stripDecal(fx, x0, z0, A.yaw, len, (b - a) / 2);
        A.decals.push(d);
        A.lanes.push({ d, a, b });
        const m = waveMesh(G);
        m.rotation.y = A.yaw;
        m.userData.body.scale.set(b - a, 1.7, 1.3); m.userData.body.position.y = 0.85; m.userData.body.material.uniforms.uW.value = b - a;
        m.userData.n = (a + b) / 2;
        m.visible = false;
        A.meshes.push(m);
      }
      for (const g of gaps) {
        const [x0, z0] = at(A.t0, g);
        A.decals.push(stripDecal(fx, x0, z0, A.yaw, len, gw - 0.25, { color: AQUA, color2: AQUA2, alpha: 1.0, gain: 0.8 }));
      }
      A.warn = c.rage ? 1.1 : 1.3;
      A.phase = 'warn'; A.pt = 0; A.hit = false; A.front = A.t0;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      A.pt += dt;
      e.castK = 1;
      faceTo(e, H.pos.x, H.pos.z, 4, dt);
      const [Dx, Dz] = A.D, [Nx, Nz] = A.N;
      if (A.phase === 'warn') {
        for (const L of A.lanes) L.d.u.uAge.value = Math.min(1, A.pt / A.warn);
        if (A.pt >= A.warn) { A.phase = 'run'; A.pt = 0; G.audio.play('wind'); G.shake(0.2); for (const m of A.meshes) m.visible = true; }
        return false;
      }
      if (A.phase === 'run') {
        A.front = A.t0 + WAVE_V * A.pt;
        const f = A.front;
        for (const m of A.meshes) {
          const n = m.userData.n;
          m.position.set(Dx * f + Nx * n, 0, Dz * f + Nz * n);
          if (Math.random() < 0.5) {
            const w = m.userData.body.scale.x, nn = n + rand(-w / 2, w / 2);
            fx.spark({ x: Dx * f + Nx * nn, y: 1.0, z: Dz * f + Nz * nn }, 2, AQUA, { speed: 3, up: 4, size: 0.09, life: 0.5 });
            if (Math.random() < 0.3) fx.dust({ x: Dx * f + Nx * nn, y: 0.6, z: Dz * f + Nz * nn }, 1, 0.3, { size: 0.9, speed: 2, color: [0.35, 0.6, 0.7], opacity: 0.3, life: 0.6 });
          }
        }
        // the red lanes shrink behind the front
        const rest = A.t1 - f;
        for (const L of A.lanes) {
          if (rest <= 0) { L.d.mesh.scale.x = 0.001; continue; }
          const [x0, z0] = [Dx * (f + rest / 2) + Nx * (L.a + L.b) / 2, Dz * (f + rest / 2) + Nz * (L.a + L.b) / 2];
          L.d.mesh.position.set(x0, 0.04, z0); L.d.mesh.scale.x = Math.max(0.01, rest / 2);
        }
        const ht = H.pos.x * Dx + H.pos.z * Dz, hn = H.pos.x * Nx + H.pos.z * Nz;
        if (!A.hit && !H.dead && Math.abs(ht - f) < 0.9 + H.radius * 0.5 && hn > A.n0 && hn < A.n1) {
          let inGap = false;
          for (const g of A.gaps) if (Math.abs(hn - g) < A.gw - H.radius * 0.3) inGap = true;
          if (!inGap && H.hurt(Math.round(e.type.dmg * 1.3 * e.dmgMul), { x: H.pos.x - Dx, z: H.pos.z - Dz })) { A.hit = true; H.knock.x += Dx * 8; H.knock.z += Dz * 8; }
        }
        if (f >= A.t1) {
          A.k++;
          dropWave(A, G);
          for (const d of A.decals) fx.releaseDecal(d);
          A.decals.length = 0;
          if (A.k < A.waves) { MOVES.w5tide.aim(c); return false; }
          A.phase = 'end'; A.pt = 0;
        }
        return false;
      }
      return A.pt >= 0.5;
    },
    cleanup(c) { dropWave(c.A, c.G); },
    zones(A, e, z, l) {
      if (!A.lanes || !A.D) return;
      for (const L of A.lanes) {
        const n = (L.a + L.b) / 2, f = A.phase === 'run' ? Math.max(A.t0, A.front - 1) : A.t0;
        l.push([A.D[0] * f + A.N[0] * n, A.D[1] * f + A.N[1] * n, A.yaw, A.t1 - f, (L.b - L.a) / 2 + 0.3]);
      }
    },
  },

  // SIGNATURE: raise the arms, mark lanes radiating from the body, then slam them down one after another
  w5tentacles: {
    weight: d => (d < 15 ? 1.5 : 1.0),
    start(c) {
      const { A, e, H } = c;
      A.rounds = c.rage ? 2 : 1; A.round = 0; A.decals = [];
      A.face = e.facing = yawOf(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      e.w5arm = new Array(8).fill(0);
      MOVES.w5tentacles.mark(c);
      c.G.audio.play('roar');
    },
    mark(c) {
      const { G, e, A, s } = c, fx = G.fx;
      for (const d of A.decals) fx.releaseDecal(d);
      A.decals.length = 0;
      // arm 0 (round 0) points at the hero; a few more fan out round the body, always leaving wide gaps
      const rest = [1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
      const arms = A.round ? rest.slice(0, 5) : [0, ...rest.slice(0, c.rage ? 5 : 4)];
      arms.sort((x, y) => x - y);
      A.arms = arms.map(k => ({ k, yaw: A.face + k * Math.PI / 4, done: false, dec: null }));
      A.r0 = 1.3 * e.scale; A.len = 4.6 * e.scale - A.r0; A.half = 1.0 * Math.max(1, e.scale / 2.1);
      A.wind = c.rage ? 0.85 : 0.95; A.step = c.rage ? 0.22 : 0.26;
      A.t = 0; A.slammed = 0;
      for (const a of A.arms) {
        a.dec = stripDecal(fx, e.pos.x + Math.sin(a.yaw) * A.r0, e.pos.z + Math.cos(a.yaw) * A.r0, a.yaw, A.len, A.half);
        A.decals.push(a.dec);
      }
      for (let k = 0; k < 8; k++) e.w5arm[k] = 0;
      G.audio.play('warn');
      void s;
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx;
      e.facing = A.face;
      e.castK = 0;
      const rate = A.wind;
      // raise the marked arms during the wind-up
      for (const a of A.arms) {
        if (a.done) continue;
        a.dec.u.uAge.value = Math.min(1, A.t / A.wind);
        e.w5arm[a.k] = -1.0 * clamp((A.t - 0.15) / (A.wind - 0.35), 0, 1);
      }
      // arm.k yaw in the pose is k * 45deg; round 1 is offset by half a step through the model spin
      e.w5spin = 0;
      const nextI = A.slammed;
      if (nextI < A.arms.length && A.t >= A.wind + nextI * A.step) {
        const a = A.arms[nextI];
        a.done = true; A.slammed++;
        e.w5arm[a.k] = 0.22;
        const mx = e.pos.x + Math.sin(a.yaw) * (A.r0 + A.len * 0.5), mz = e.pos.z + Math.cos(a.yaw) * (A.r0 + A.len * 0.5);
        const tx = e.pos.x + Math.sin(a.yaw) * (A.r0 + A.len), tz = e.pos.z + Math.cos(a.yaw) * (A.r0 + A.len);
        fx.releaseDecal(a.dec); a.dec = null;
        fx.shock({ x: tx, y: 0, z: tz }, 2.6, PAL.w5tide.main, { life: 0.3, thick: 0.1, color2: PAL.w5tide.core });
        fx.dust({ x: tx, z: tz }, 8, 1.2, { size: 0.9, speed: 4, opacity: 0.4, life: 0.7 });
        fx.dust({ x: mx, z: mz }, 6, 1.4, { size: 0.9, speed: 3, opacity: 0.35, life: 0.6 });
        fx.spark({ x: tx, y: 0.3, z: tz }, 12, AQUA, { speed: 6, up: 5, size: 0.07, life: 0.5 });
        G.shake(0.25); G.audio.play('land', 1.4);
        if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x + Math.sin(a.yaw) * A.r0, e.pos.z + Math.cos(a.yaw) * A.r0, a.yaw, A.len) < A.half + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 1.3 * e.dmgMul), e.pos);
      }
      const end = A.wind + A.arms.length * A.step + 0.55;
      if (A.t >= end) {
        if (A.round + 1 < A.rounds) { A.round++; MOVES.w5tentacles.mark(c); return false; }
        return true;
      }
      void rate;
      return false;
    },
    cleanup(c) { c.e.w5arm = null; c.e.w5spin = 0; },
    zones(A, e, z, l) {
      if (!A.arms) return;
      for (const a of A.arms) if (!a.done) l.push([e.pos.x + Math.sin(a.yaw) * A.r0, e.pos.z + Math.cos(a.yaw) * A.r0, a.yaw, A.len, A.half + 0.4]);
    },
  },

  // SIGNATURE: a whirlpool pulls the hero in (walk against it) while gapped rings roll out
  w5whirlpool: {
    weight: d => (d < 14 ? 1.2 : 0.6),
    start(c) {
      const { G, e, A } = c;
      A.n = c.rage ? 4 : 3; A.fired = 0; A.wind = c.rage ? 0.85 : 1.0; A.every = c.rage ? 1.3 : 1.5; A.base = rand(0, TAU);
      A.reach = e.radius + 7.5; A.pullR = e.radius + 9; A.pullV = c.rage ? 2.5 : 2.1;
      A.decals = [G.fx.decal(DECAL.ring, e.pos.x, e.pos.z, A.pullR, { color: AQUA, color2: AQUA2, manual: true, p: [0.03, 0, 0, 0], pull: 0.6, gain: 0.4, alpha: 0.75 })];
      A.decals[0].u.uAge.value = 0.4;
      A.next = MOVES.w5whirlpool.make(c, A.wind);
      e.w5spin = 0.9;
      G.audio.play('wind');
    },
    make(c, hold) {
      const { e, A } = c;
      A.base += rand(0.3, 0.45) * ((A.made || 0) % 2 ? -1 : 1);
      A.made = (A.made || 0) + 1;
      const b = A.base;
      const gaps = [b, b + TAU / 3 + rand(-0.2, 0.2), b + (2 * TAU) / 3 + rand(-0.2, 0.2)];
      return c.E.brain.rings.add({ x: e.pos.x, z: e.pos.z, r0: e.radius, speed: 5.5, max: A.reach, w: 0.45, gaps, gapW: c.rage ? 0.46 : 0.5,
        dmg: Math.round(e.type.dmg * 0.8 * e.dmgMul), pal: PAL.w5tide, hold });
    },
    tick(c, dt) {
      const { G, e, A, H, s } = c, fx = G.fx;
      e.castK = Math.min(1, A.t / 0.4);
      e.w5spin = 0.9 + (A.t > A.wind ? 0.8 : 0);
      if (A.decals && A.decals[0]) A.decals[0].mesh.position.set(e.pos.x, 0.04, e.pos.z);
      if (Math.random() < 0.7) { const a = rand(0, TAU), r = rand(3, A.pullR); fx.add.emit(e.pos.x + Math.cos(a) * r, 0.3, e.pos.z + Math.sin(a) * r, -Math.sin(a) * 2.5 - Math.cos(a) * 1.2, 0.2, Math.cos(a) * 2.5 - Math.sin(a) * 1.2, 0.5, 0.1, 0.02, [0.5, 1.4, 1.8, 1], null, SHAPE.glow, CURVE.inout); }
      while (A.fired < A.n && A.t >= A.wind + A.fired * A.every) {
        A.fired++;
        A.next = A.fired < A.n ? MOVES.w5whirlpool.make(c, A.every) : null;
        fx.shock(e.pos, 2.6 * s, PAL.w5tide.main, { life: 0.3, thick: 0.1, color2: PAL.w5tide.core });
        G.shake(0.25); G.audio.play('land', 1.4);
      }
      e.state = A.fired === 0 ? 'slamWind' : 'slam'; e.t = A.fired === 0 ? (A.t / A.wind) * 0.95 : (A.t - A.wind) % A.every * 0.6;
      // the pull: gentle, always beatable by walking away; it stops at arm's length of the body
      const pullEnd = A.wind + (A.n - 1) * A.every + 1.4;
      if (A.t >= A.wind && A.t < pullEnd && !H.dead) {
        const dx = e.pos.x - H.pos.x, dz = e.pos.z - H.pos.z, d = Math.hypot(dx, dz) || 1;
        if (d < A.pullR && d > e.radius + 2.2) {
          const k = A.pullV * 9 * dt * (0.5 + 0.5 * (1 - d / A.pullR));
          H.knock.x += dx / d * k; H.knock.z += dz / d * k;
        }
      }
      const done = A.t >= A.wind + (A.n - 1) * A.every + (A.reach - e.radius) / 5.5 + 0.2;
      if (A.t >= pullEnd - 0.6 && A.decals && A.decals[0]) { fx.releaseDecal(A.decals[0]); A.decals = null; e.w5spin = 0; }
      return done;
    },
    cleanup(c) { c.e.w5spin = 0; },
  },

  // lobs globs of ink that leave slowing pools
  w5ink: {
    weight: d => (d > 3 ? 0.9 : 0.5),
    start(c) { c.A.wind = 0.5; c.A.fired = 0; c.G.audio.play('throw'); },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.4);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      const n = c.rage ? 4 : 3;
      while (A.fired < n && A.t >= A.wind + A.fired * 0.3) {
        const q = predict(H, 0.5);
        const a = rand(0, TAU), r = A.fired ? rand(2.2, 4) : 0;
        q.x += Math.cos(a) * r; q.z += Math.sin(a) * r;
        G.world.poly.clampInside(q, 0.8);
        G.hazards.lob({ x: e.pos.x, y: 4.5, z: e.pos.z }, q.x, q.z, { dur: 1.0, r: 2.0, dmg: Math.round(e.type.dmg * 0.6 * e.dmgMul), pal: PAL.w5tide, boom: { fire: false, debris: null },
          onLand(G2, x, z) { G2.hazards.burn(x, z, 1.9, 5, 0, { pal: PAL.w5tide, decal: DECAL.shadow, color: [0.05, 0.03, 0.2], color2: [0.01, 0.01, 0.06], flames: false, slow: [0.55, 0.6] }); } });
        A.fired++;
      }
      return A.t >= A.wind + n * 0.3 + 0.4;
    },
  },
};

// ------------------------------------------------------------------ the world
export const WORLD = {
  id: 'tidebreak', n: 5, ready: true, pack: 'w5', name: 'Tidebreak Atoll', tag: 'Beach, coral and tide pools', color: '#4fd6ff',
  blurb: 'Warm sand islands ringed by glowing tide pools, coral groves and giant shells. Crabs scuttle sideways, pufferfish burst, jellyfish crackle and sirens sing.',
  top: ['#a88a58', '#caa468', '#e2c082', '#f2dca4'],
  cliff: { a: '#7a6a58', b: '#5e5246', moss: '#3a6a60', deep: '#14202a', vein: '#40d0e0', lip: '#b0a080' },
  grass: [[0.42, 0.33, 0.17], [0.5, 0.4, 0.21], [0.38, 0.33, 0.18], [0.46, 0.36, 0.2], [0.34, 0.34, 0.2]],
  tip: [0.25, 0.7, 0.65], density: 0.08,
  obstacles: [['W5_CoralTree', 1.2, 'tall shroom'], ['W5_BrainCoral', 1.0, 'short block low'], ['W5_Shell', 0.9, 'block crystal'], ['W5_FanCoral', 0.9, 'short'], ['W5_BarnacleRock', 1.5, 'rock small']],
  edge: [['W5_BarnacleRock', 0.12, 'rock'], ['W5_Kelp', 0.2, 'tall'], ['W5_Anemone', 0.2], ['W5_Starfish', 0.14], ['W5_ShellSm', 0.12], ['W5_FanCoral', 0.05, 'tall']],
  lowEdge: 'W5_Anemone',
  poolEdge: [['W5_Anemone', 0.3], ['W5_Starfish', 0.25], ['W5_BarnacleRock', 0.2, 'rock'], ['W5_Kelp', 0.15, 'tall'], ['W5_ShellSm', 0.1]],
  inner: [['W5_Starfish', 0.3], ['W5_ShellSm', 0.25], ['W5_Anemone', 0.3], ['W5_Kelp', 0.15]],
  crystals: ['W5_PearlCoral', 'W5_PearlCoral'], rocks: ['W5_BarnacleRock'], braziers: 0, enemyRim: [0.08, 0.42, 0.6],
  pool: { kind: 'water', deep: [0.0, 0.05, 0.07], surf: [0.04, 0.36, 0.42], glow: [0.4, 1.4, 1.7], bank: '#8a7552' },
  layouts: ['puddles', 'twinPools', 'pond', 'river', 'grove', 'scatter', 'ring', 'diamond', 'center', 'lanes', 'ruins', 'pillars'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.002, 0.012, 0.02], mid: [0.01, 0.05, 0.08], n1: [0.04, 0.28, 0.4], n2: [0.05, 0.18, 0.34], n3: [0.24, 0.12, 0.3], glow: [0.2, 0.75, 0.85] },
  fog: 0x04202c, env: { lo: [0.04, 0.09, 0.12], hi: [0.1, 0.32, 0.42], key: [0.45, 0.9, 0.95], fill: [0.55, 0.3, 0.42] },
  light: { hemi: [0xc0e2ec, 0x5a4630, 2.4], moon: [0xe4f4ff, 2.5], back: [0x3fd8ff, 0.5], lantern: 0xffd08a },
  clouds: [[[0.02, 0.1, 0.14], [0.05, 0.06, 0.16]], [[0.02, 0.07, 0.1], [0.08, 0.04, 0.1]], [[0.02, 0.05, 0.08], [0.03, 0.08, 0.1]]],
  weather: { a: [0.5, 1.0, 1.1], b: [1.0, 1.0, 1.0], rise: 0.4, sway: 1.2, size: 0.9 },
  roster: { w5crab: [1, 3], w5puffer: [2, 2], w5jelly: [3, 2], w5siren: [4, 1.6] },
  elites: ['w5siren', 'w5jelly', 'w5puffer'],
  bosses: [
    { name: 'THE CORAL LEVIATHAN', model: 'w5leviathan', hp: 4600, scale: 1.5, summon: ['w5crab', 'w5crab', 'w5puffer'],
      phases: [['w5dive', 'w5tide', 'fan', 'rings', 'summon'], ['w5dive', 'w5tide', 'fan', 'rings', 'spiral', 'summon']] },
    { name: 'THE KRAKEN', model: 'w5kraken', hp: 17500, scale: 2.1, final: true, summon: ['w5crab', 'w5jelly', 'w5siren'],
      phases: [['w5tentacles', 'w5whirlpool', 'rings', 'spiral', 'summon', 'w5ink'], ['w5tentacles', 'w5whirlpool', 'rings', 'spiral', 'fan', 'summon', 'w5ink']] },
  ],
  foes: ['Crabs', 'Pufferfish', 'Jellyfish', 'Sirens'],
  foeInfo: [['Crabs', 'Scuttle sideways, then mark a lane and snip-dash.'], ['Pufferfish', 'Swell up, then burst into a ring of spines.'],
    ['Jellyfish', 'Pulse an electric ring around themselves.'], ['Sirens', 'Sing a wall of orbs with one gap, and fire water lances.']],
};
