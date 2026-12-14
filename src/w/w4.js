import * as THREE from 'three';
import { PAL, explode } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp, pick, easeInOut } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, shoot, contact, spotNear } from '../foes.js';
import { POSES as CORE_POSES } from '../foes.js';
import { predict, faceTo, laneLength, landSpot, bpal } from '../bosses.js';
import { cloneRoot } from '../assets.js';
import { styleInstance } from '../materials.js';

// =====================================================================================
//  World 4, Frostveil Peaks: snow, ice and pines.
//  Frost Wolves flank and pounce, Ice Sprites mark freezing bursts, Yetis throw snow
//  boulders and pound the ground, Frozen Golems send lines of ice spikes.
//  Bosses: the Glacier Titan (avalanche lanes, icicle rain) and the Frost Wyrm
//  (blizzard waves, ice walls, frost dive).
// =====================================================================================

export const PALS = {
  w4frost: { core: [1.25, 1.5, 1.7], main: [0.3, 0.8, 1.4], dark: [0.04, 0.09, 0.16], hex: '#c8f4ff' },
};

const FROST_A = [0.5, 1.15, 1.65], FROST_B = [0.1, 0.32, 0.62];

// a slowing frost patch (no damage): used by sprites, yetis, the wyrm and icicles
function frostPatch(G, x, z, r, life, k = 0.55, owner = null) {
  const P = PAL.w4frost;
  return G.hazards.burn(x, z, r, life, 0, {
    pal: P, decal: DECAL.frost, color: FROST_A, color2: FROST_B, flames: false, slow: [k, 0.5], owner,
    puff: (G2, b) => G2.fx.add.emit(b.x + rand(-b.r, b.r) * 0.7, 0.1, b.z + rand(-b.r, b.r) * 0.7, 0, 1.3, 0, 0.9, 0.09, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.inout),
  });
}

// ------------------------------------------------------------------ monsters
export const TYPES = {
  w4wolf: { ...base, key: 'w4wolf', cost: 1.6, root: 'W4_Wolf', hp: 38, speed: 5.0, radius: 0.6, scale: 1.3, dmg: 9, hitH: 1.1, ai: 'w4_pack', pose: 'w4wolf', pal: 'w4frost',
    shadowR: 1.0, splat: [0.1, 0.22, 0.34, 0.8], bits: 'ice', chunks: 'ice', parts: ['Body', 'Head', 'LegFL', 'LegFR', 'LegBL', 'LegBR', 'Tail'],
    zones(e, zones, lanes) { if (e.state === 'mark' && e.lungeDir) lanes.push([e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), e.lungeLen, e.radius + 0.7]); } },
  w4sprite: { ...base, key: 'w4sprite', cost: 2, root: 'W4_Sprite', hp: 58, speed: 2.8, radius: 0.6, scale: 1.3, dmg: 9, hitH: 2.3, float: true, ai: 'w4_sprite', pose: 'w4sprite', pal: 'w4frost',
    xp: [0, 2], gold: 0.15, shadowR: 1.0, splat: [0.1, 0.22, 0.34, 0.8], bits: 'ice', chunks: 'ice', parts: ['Body', 'Head', 'Crown', 'WingL', 'WingR'],
    zones(e, zones) { if (e.decals) for (const d of e.decals) if (d.mesh) zones.push([d.mesh.position.x, d.mesh.position.z, 2.1]); } },
  w4yeti: { ...base, key: 'w4yeti', cost: 5, root: 'W4_Yeti', hp: 360, speed: 2.1, radius: 1.15, scale: 1.3, dmg: 16, hitH: 3.1, tele: 1.1, fall: 0.48, shake: 0.4, landR: 3.0, mass: 7,
    shadowR: 2.2, cast: true, big: true, ai: 'w4_yeti', pose: 'w4yeti', pal: 'w4frost', xp: [2, 2], gold: 0.9, splat: [0.1, 0.22, 0.34, 0.8], bits: 'ice', chunks: 'ice',
    parts: ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR', 'Boulder'],
    zones(e, zones) { if (e.state === 'poundWind') zones.push([e.pos.x, e.pos.z, 3.6 + e.radius * 0.3 + 0.8]); } },
  w4golem: { ...base, key: 'w4golem', cost: 3, root: 'W4_Golem', hp: 115, speed: 1.8, radius: 0.9, scale: 1.25, dmg: 12, hitH: 2.9, tele: 1.0, fall: 0.45, shake: 0.25, landR: 2.2, mass: 5,
    shadowR: 1.7, cast: true, ai: 'w4_golem', pose: 'w4golem', pal: 'w4frost', xp: [1, 2], gold: 0.4, splat: [0.1, 0.22, 0.34, 0.8], bits: 'ice', chunks: 'ice',
    parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
  // ---------------------------------------------------------------- bosses (real HP comes from WORLD.bosses)
  w4titan: { ...base, key: 'w4titan', root: 'W4_Titan', hp: 1, speed: 2.3, radius: 1.35, scale: 0.95, dmg: 18, hitH: 4.4, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5,
    mass: 8, shadowR: 2.8, cast: true, big: true, pose: 'w4titan', pal: 'w4frost', splat: [0.1, 0.22, 0.34, 0.8], parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
  w4wyrm: { ...base, key: 'w4wyrm', root: 'W4_Wyrm', hp: 1, speed: 2.6, radius: 1.5, scale: 1.1, dmg: 18, hitH: 3.0, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w4frost',
    mass: 8, shadowR: 2.4, cast: true, big: true, pose: 'w4wyrm', splat: [0.1, 0.22, 0.34, 0.8], parts: ['Head', 'Seg1', 'Seg2', 'Seg3', 'Seg4', 'Seg5', 'Seg6'] },
};

// ------------------------------------------------------------------ behaviours
export const AI = {
  // lopes in a loose arc round the hero, stops and marks a short lane, then pounces down it
  w4_pack(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = T.speed;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    if (e.state === 'chase') {
      // circle slowly at a readable distance (fast strafing made arrows miss and kept the hero running)
      if (dP > 6.5) { e.steer = e.orbit * 0.5; }
      else if (dP > 4.6) { e.steer = e.orbit * 0.6; speed = T.speed * 0.7; }
      else if (dP > 3.6) { e.steer = e.orbit * 1.0; speed = T.speed * 0.3; }
      else { e.steer = 0; speed = -T.speed * 0.3; }
      if (e.atkCd <= 0 && dP < 6.2 && dP > 2.2 && !H.dead) {
        // at most two wolves of a pack mark at the same time
        let busy = 0;
        for (const o of E.list) if (o !== e && o.state === 'mark') busy++;
        if (busy >= 1) e.atkCd = 0.5;
        else {
          const dir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
          const L = Math.min(5.2, laneLength(G.world, e.pos, dir, e.radius, 5.2));
          if (L < 2) e.atkCd = 0.8;
          else {
            e.state = 'mark'; e.t = 0; e.lungeDir = dir; e.lungeLen = L;
            const mid = e.pos.clone().addScaledVector(dir, L / 2);
            e.decal = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: Math.atan2(dir.x, dir.z) + Math.PI / 2, sx: L / 2 + 0.2, sz: e.radius + 0.25, pull: 1.0, gain: 0.55 });
            G.audio.play('warn', 0.6);
          }
        }
      }
    } else if (e.state === 'mark') {
      speed = 0; e.steer = 0;
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 14, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.7);
      if (e.t >= 0.7) {
        e.state = 'pounce'; e.t = 0; e.runD = 0; e.hitH2 = false;
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        G.audio.play('dash', 0.8);
      }
    } else if (e.state === 'pounce') {
      speed = 0;
      const v = 13.5;
      e.vel.copy(e.lungeDir).multiplyScalar(v);
      e.runD += v * dt;
      e.lift = 0.55 * Math.sin(Math.PI * clamp(e.runD / e.lungeLen, 0, 1));
      if (!e.hitH2 && dP < e.radius + H.radius * 0.8 + 0.1 && H.hurt(Math.round(T.dmg * 1.2 * e.dmgMul), e.pos)) e.hitH2 = true;
      if (e.runD >= e.lungeLen) {
        e.state = 'recover'; e.t = 0; e.lift = 0; e.vel.set(0, 0, 0);
        fx.dust(e.pos, 3, 0.4, { size: 0.5, speed: 2, opacity: 0.35, life: 0.5 });
      }
    } else if (e.state === 'recover') {
      speed = 0; e.steer = 0;
      if (e.t >= 0.7) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.0, 4.2); e.orbit = -e.orbit; }
    }
    const d = E._move(e, dt, speed, e.state === 'pounce');
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'chase' ? Math.hypot(e.vel.x, e.vel.z) / T.speed : e.state === 'pounce' ? 1.3 : 0);
  },

  // hovers at range, marks circles under the hero, then a freezing burst that leaves a slowing patch
  w4_sprite(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    const R = 1.7;
    if (e.state === 'chase') {
      speed = dP > 9 ? T.speed : dP < 6 ? -T.speed * 0.9 : T.speed * 0.3;
      e.steer = dP < 9 && dP > 6 ? e.orbit * 1.0 : 0;
      if (e.atkCd <= 0 && dP < 13 && !H.dead) {
        const n = e.elite ? 3 : 1;
        e.targets = []; e.decals = [];
        const p0 = predict(H, 0.25);
        for (let i = 0; i < n; i++) {
          const a = rand(0, TAU) + i * 2.1, r = i ? rand(2.6, 3.6) : 0;
          const q = new THREE.Vector3(p0.x + Math.cos(a) * r, 0, p0.z + Math.sin(a) * r);
          G.world.poly.clampInside(q, 0.8);
          e.targets.push(q);
          e.decals.push(fx.telegraph(q.x, q.z, R, 1, RED, RED2, true));
        }
        e.state = 'mark'; e.t = 0;
        G.audio.play('warn', 0.6);
      }
    } else if (e.state === 'mark') {
      speed = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 8, dt);
      const k = Math.min(1, e.t / 0.85);
      for (const d of e.decals) d.u.uAge.value = k;
      if (Math.random() < 0.7) fx.add.emit(e.pos.x + rand(-0.3, 0.3), 2.2 + rand(-0.3, 0.3), e.pos.z + rand(-0.3, 0.3), 0, 0, 0, 0.25, 0.08, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.85) {
        for (const d of e.decals) fx.releaseDecal(d);
        e.decals = [];
        for (const q of e.targets) {
          fx.shock({ x: q.x, y: 0.1, z: q.z }, R * 1.4, pal(e).main, { life: 0.35, thick: 0.12, color2: pal(e).core });
          fx.shards({ x: q.x, y: 0.4, z: q.z }, 8, pal(e).core, { speed: 5, up: 5, size: 0.08, life: 0.6 });
          if (!H.dead && Math.hypot(H.pos.x - q.x, H.pos.z - q.z) < R + H.radius * 0.6) H.hurt(Math.round(T.dmg * e.dmgMul), q);
          frostPatch(G, q.x, q.z, R * 0.95, 2.2, 0.6, e);
        }
        G.audio.play('frost', 0.8);
        e.state = 'burst'; e.t = 0;
      }
    } else if (e.state === 'burst') {
      speed = 0;
      if (e.t >= 0.45) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.8, 3.8); }
    }
    E._move(e, dt, speed);
    E._place(e, dt, 0.5);
  },

  // lumbers; throws a snow boulder at range, pounds the ground when you are close
  w4_yeti(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = T.speed * (e.elite ? 1.15 : 1);
    const PR = 3.6;
    if (e.state === 'chase') {
      e.poundCd = (e.poundCd ?? rand(0.5, 1.5)) - dt;
      if (!H.dead && dP < 4.6 && e.poundCd <= 0) {
        e.state = 'poundWind'; e.t = 0;
        e.decal = fx.telegraph(e.pos.x, e.pos.z, PR, 1, RED, RED2, true);
        G.audio.play('warn');
      } else if (!H.dead && e.atkCd <= 0 && dP > 6 && dP < 16) {
        e.state = 'throwWind'; e.t = 0;
        const p = predict(H, 0.35);
        G.world.poly.clampInside(p, 0.6);
        e.target = p;
      }
    }
    if (e.state === 'throwWind') {
      speed = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 6, dt);
      if (e.t >= 0.8) {
        const n = e.elite ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const q = i ? new THREE.Vector3(e.target.x + rand(-2.4, 2.4), 0, e.target.z + rand(-2.4, 2.4)) : e.target;
          if (i) G.world.poly.clampInside(q, 0.6);
          G.hazards.lob({ x: e.pos.x, y: 4.2, z: e.pos.z }, q.x, q.z, { dur: 1.05, r: 1.9, dmg: Math.round(T.dmg * e.dmgMul), pal: pal(e), boom: { debris: 'ice', fire: false },
            onLand: (G2, x, z) => frostPatch(G2, x, z, 1.5, 2.0, 0.65, e) });
        }
        G.audio.play('throw');
        e.state = 'throw'; e.t = 0; e.atkCd = rand(3.2, 4.4);
      }
    } else if (e.state === 'throw') {
      speed = 0;
      if (e.t >= 0.5) { e.state = 'chase'; e.t = 0; }
    } else if (e.state === 'poundWind') {
      speed = 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 4, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.95);
      if (e.t >= 0.95) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        explode(G, e.pos, PR, pal(e), { fire: false, lava: false, debris: 'ice', smoke: 0.6, light: 0.8, shake: 0.9, dome: true });
        G.audio.play('land', 1.8);
        if (!H.dead && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < PR + H.radius * 0.6) H.hurt(Math.round(T.dmg * 1.2 * e.dmgMul), e.pos);
        e.state = 'pound'; e.t = 0;
      }
    } else if (e.state === 'pound') {
      speed = 0;
      if (e.t >= 0.8) { e.state = 'chase'; e.t = 0; e.poundCd = rand(2.6, 3.6); }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'chase' ? Math.hypot(e.vel.x, e.vel.z) / T.speed : 0);
  },

  // slow; raises both fists, then a line of ice spikes bursts toward where the hero stood (elite: a fan of three)
  w4_golem(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type;
    let speed = T.speed * (e.elite ? 1.15 : 1);
    if (e.state === 'chase' && e.atkCd <= 0 && dP < 12 && dP > 2.2 && !H.dead) {
      e.state = 'raise'; e.t = 0;
      const yaw = aimYaw(e, H);
      const n = e.elite ? 3 : 1;
      for (let i = 0; i < n; i++) {
        G.hazards.spikes.line(e.pos.x, e.pos.z, yaw + (i - (n - 1) / 2) * 0.85, 11, { step: 1.35, wind: 0.95, delay: 0.05, dmg: Math.round(T.dmg * e.dmgMul), r: 0.85, start: e.radius + 1.4, owner: e });
      }
      e.aimYaw = yaw;
      G.audio.play('warn', 0.7);
    }
    if (e.state === 'raise') {
      speed = 0;
      e.facing = angleDamp(e.facing, e.aimYaw, 6, dt);
      if (e.t >= 0.95) { e.state = 'slam'; e.t = 0; G.shake(0.2); G.audio.play('land', 1.2); }
    } else if (e.state === 'slam') {
      speed = 0;
      if (e.t >= 0.7) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.8, 5.0); }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d);
    E._place(e, dt, e.state === 'chase' ? Math.hypot(e.vel.x, e.vel.z) / T.speed : 0);
  },
};

export const ON_DEATH = {};

// ------------------------------------------------------------------ poses
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
export const POSES = {
  w4wolf(E, e, run) {
    const p = e.parts, b = e.base, ph = e.phase * 1.6, t = E.G.time + e.wob;
    let crouch = 0, stretch = 0;
    if (e.state === 'mark') crouch = clamp(e.t / 0.4, 0, 1);
    if (e.state === 'pounce') stretch = 1;
    if (e.state === 'recover') crouch = 0.25;
    const sw = Math.sin(ph) * 0.8 * Math.min(1.1, run);
    // trot: front-left and back-right swing together
    set(p.LegFL, (stretch ? -1.0 : sw) - crouch * 0.5, 0, 0); set(p.LegBR, stretch ? 0.9 : sw, 0, 0);
    set(p.LegFR, (stretch ? -1.0 : -sw) - crouch * 0.5, 0, 0); set(p.LegBL, stretch ? 0.9 : -sw, 0, 0);
    const bob = Math.abs(Math.sin(ph)) * 0.05 * Math.min(1, run) - crouch * 0.16;
    if (p.Body) { p.Body.position.y = b.Body.y + bob; p.Body.rotation.set(crouch * 0.18 - stretch * 0.15, 0, 0); }
    if (p.Head) { p.Head.position.y = b.Head.y + bob - crouch * 0.1; p.Head.rotation.set(crouch * 0.3 - stretch * 0.2, Math.sin(t * 1.5) * 0.08 * (1 - crouch), 0); }
    set(p.Tail, -0.1 - crouch * 0.4 + Math.sin(t * 5) * 0.12 * (1 - crouch), Math.sin(t * 3) * 0.3 * (1 - crouch), 0);
  },
  w4sprite(E, e, run) {
    const p = e.parts, t = E.G.time + e.wob;
    const mk = e.state === 'mark' ? clamp(e.t / 0.4, 0, 1) : 0;
    const fl = Math.sin(t * 9) * 0.5 + mk * 0.6;
    set(p.WingL, 0, 0, fl - 0.1); set(p.WingR, 0, 0, -fl + 0.1);
    if (p.Crown) { p.Crown.rotation.set(0, t * (1.5 + mk * 5), 0); p.Crown.position.y = e.base.Crown.y + mk * 0.15; }
    if (p.Body) { p.Body.rotation.set(0.08 * Math.sin(t * 1.3) - mk * 0.2, 0, Math.sin(t * 0.9) * 0.06); const s = 1 + mk * 0.08 * Math.sin(t * 30); p.Body.scale.set(s, s, s); }
    if (p.Head) p.Head.rotation.set(-mk * 0.35, Math.sin(t * 0.8) * 0.2, 0);
  },
  w4yeti(E, e, run) {
    const p = e.parts, b = e.base, ph = e.phase;
    let arm = Math.sin(ph) * 0.35 * run, lean = 0.05 * run, hold = 0;
    if (e.state === 'throwWind') { const k = easeInOut(clamp(e.t / 0.7, 0, 1)); arm = -2.9 * k; lean = -0.2 * k; hold = k; }
    else if (e.state === 'throw') { const k = clamp(e.t / 0.15, 0, 1), r = 1 - clamp((e.t - 0.2) / 0.3, 0, 1); arm = lerp(-2.9, -0.4, k) * r; lean = lerp(-0.2, 0.4, k) * r; }
    else if (e.state === 'poundWind') { const k = easeInOut(clamp(e.t / 0.9, 0, 1)); arm = -3.0 * k; lean = -0.32 * k; }
    else if (e.state === 'pound') { const r = 1 - clamp(e.t / 0.5, 0, 1); arm = 0.2 * (1 - r) - 3.0 * r * 0.0; lean = 0.38 * r; }
    const swing = Math.sin(ph) * 0.45 * run;
    set(p.LegL, swing, 0, 0); set(p.LegR, -swing, 0, 0);
    set(p.ArmL, arm, 0, 0); set(p.ArmR, e.state === 'chase' ? -arm : arm, 0, 0);
    if (p.Hips) { p.Hips.position.y = b.Hips.y + Math.abs(Math.cos(ph)) * 0.08 * run - (e.state === 'poundWind' ? 0.12 : 0); p.Hips.rotation.set(0, Math.sin(ph) * 0.08 * run, 0); }
    if (p.Torso) p.Torso.rotation.set(lean, Math.sin(ph) * 0.07 * run, 0);
    if (p.Head) p.Head.rotation.set(-lean * 0.5, Math.sin(E.G.time * 0.8 + e.id) * 0.15, 0);
    if (p.Boulder) {
      p.Boulder.visible = hold > 0.02 && e.state === 'throwWind';
      const s = 0.4 + 0.6 * hold; p.Boulder.scale.set(s, s, s);
      p.Boulder.position.set(b.Boulder.x, b.Boulder.y + 0.1 + hold * 0.2, b.Boulder.z + 0.35 * (1 - lean * 0));
    }
  },
  w4golem(E, e, run) {
    const p = e.parts, ph = e.phase;
    let arm = Math.sin(ph) * 0.3 * run, lean = 0.05 * run, legs = Math.sin(ph) * 0.4 * run;
    if (e.state === 'raise') { const k = easeInOut(clamp(e.t / 0.9, 0, 1)); arm = -2.7 * k; lean = -0.25 * k; legs = 0; }
    else if (e.state === 'slam') { const r = 1 - clamp(e.t / 0.45, 0, 1), k = clamp(e.t / 0.1, 0, 1); arm = lerp(-2.7, 0.4, k) * r; lean = lerp(-0.25, 0.35, k) * r; legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, arm, 0, 0); set(p.ArmR, e.state === 'chase' ? -arm : arm, 0, 0);
    if (p.Body) { p.Body.rotation.set(lean, 0, Math.sin(ph) * 0.06 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.05 * run; }
    if (p.Head) p.Head.rotation.set(0, Math.sin(E.G.time * 0.8 + e.id) * 0.2, 0);
  },
  w4titan(E, e, run) {
    const p = e.parts, ph = e.phase * 0.8;
    let arm = Math.sin(ph) * 0.25 * Math.min(1, run), lean = 0.04 * run, legs = Math.sin(ph) * 0.35 * Math.min(1, run);
    const cast = e.castK || 0;
    if (e.state === 'slamWind') { const k = easeInOut(clamp(e.t / 0.95, 0, 1)); arm = -2.7 * k; lean = -0.22 * k; legs = 0; }
    else if (e.state === 'slam') { const r = 1 - clamp(e.t / 0.5, 0, 1), k = clamp(e.t / 0.1, 0, 1); arm = lerp(-2.7, 0.3, k) * r; lean = lerp(-0.22, 0.3, k) * r; legs = 0; }
    else if (cast > 0) { arm = -1.9 * cast; lean = -0.1 * cast; legs = 0; }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, arm, 0, -0.1); set(p.ArmR, e.state === 'chase' && !cast ? -arm : arm, 0, 0.1);
    if (p.Body) { p.Body.rotation.set(lean, Math.sin(ph) * 0.05 * run, 0); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.07 * Math.min(1, run); }
    if (p.Head) p.Head.rotation.set(-lean * 0.6, Math.sin(E.G.time * 0.7 + e.id) * 0.18, 0);
  },
  w4wyrm(E, e, run) {
    CORE_POSES.wyrm(E, e, run);
    const p = e.parts, cast = e.castK || 0;
    if (p.Head) {
      const t = E.G.time + e.wob;
      p.Head.rotation.set(-0.45 * cast + Math.sin(t * 1.2) * 0.06, Math.sin(t * 0.8) * 0.1, 0);
    }
  },
};

// ------------------------------------------------------------------ snowballs (the avalanche) and spike colour
function SB(G) { return G.w4 || (G.w4 = { balls: [], pool: [] }); }
function addBall(G, o) { SB(G).balls.push(Object.assign({ t: -(o.delay || 0), run: 0, hit: false, mesh: null }, o)); }
function takeMesh(G) {
  const S = SB(G);
  let m = S.pool.pop();
  if (!m) {
    m = cloneRoot(G.assets, 'W4_Snowball');
    styleInstance(m, { rim: [0.35, 0.85, 1.3], rimPow: 2.4, hit: false, cast: true });
    G.scene.add(m);
  }
  m.visible = true;
  return m;
}
function giveMesh(G, m) { if (!m) return; m.visible = false; SB(G).pool.push(m); }
const _ax = new THREE.Vector3();

export const HAZARDS = [{
  update(G, dt) {
    // the shared spikes are tinted pink for the other worlds; ice-blue here
    const sp = G.hazards && G.hazards.spikes, frost = !!(G.run && G.run.biome && G.run.biome.id === 'frostveil');
    if (sp && sp.mesh && sp.mesh.material && sp.mesh.material.color && sp._w4 !== frost) {
      sp._w4 = frost;
      sp.mesh.material.color.setHex(frost ? 0x9fdcff : 0xffb3e6);
    }
    const S = G.w4;
    if (!S || !S.balls.length) return;
    const H = G.hero, fx = G.fx;
    for (let i = S.balls.length - 1; i >= 0; i--) {
      const b = S.balls[i];
      b.t += dt;
      if (b.t < 0) continue;
      if (!b.mesh) b.mesh = takeMesh(G);
      b.run += b.speed * dt;
      const x = b.x0 + b.dx * b.run, z = b.z0 + b.dz * b.run;
      const grow = Math.min(1, b.run / 2.0) * (1 - clamp((b.run - (b.len - 1.5)) / 1.5, 0, 1) * 0.7);
      const sc = 0.95 * Math.max(0.05, grow);
      b.mesh.position.set(x, 0.95 * sc, z);
      b.mesh.scale.setScalar(sc);
      _ax.set(b.dz, 0, -b.dx);
      b.mesh.quaternion.setFromAxisAngle(_ax, b.run / 0.95);
      if (Math.random() < dt * 22) fx.dust({ x, y: 0.1, z }, 1, 0.5, { size: 0.7, speed: 1.5, opacity: 0.4, life: 0.6 });
      if (!b.hit && H && !H.dead && Math.hypot(H.pos.x - x, H.pos.z - z) < 0.95 * sc + H.radius * 0.6) {
        if (H.hurt(b.dmg, { x: x - b.dx, z: z - b.dz })) { b.hit = true; fx.shards({ x, y: 0.8, z }, 8, PAL.w4frost.core, { speed: 5, up: 4, size: 0.09, life: 0.5 }); }
      }
      b.cur = [x, z];
      if (b.run >= b.len) {
        fx.shards({ x, y: 0.6, z }, 8, PAL.w4frost.core, { speed: 4, up: 4, size: 0.1, life: 0.6 });
        fx.dust({ x, y: 0, z }, 6, 0.8, { size: 1.0, speed: 3, opacity: 0.4, life: 0.7 });
        giveMesh(G, b.mesh);
        S.balls.splice(i, 1);
      }
    }
  },
  clear(G) {
    const S = G.w4;
    if (!S) return;
    for (const b of S.balls) giveMesh(G, b.mesh);
    S.balls.length = 0;
  },
  dropOwner(G, owner) {
    const S = G.w4;
    if (!S) return;
    for (let i = S.balls.length - 1; i >= 0; i--) if (S.balls[i].owner === owner) { giveMesh(G, S.balls[i].mesh); S.balls.splice(i, 1); }
  },
  zones(out) {
    const S = typeof window !== 'undefined' && window.G && window.G.w4;
    if (S) for (const b of S.balls) if (b.cur && b.t >= 0) out.push([b.cur[0], b.cur[1], 2.2]);
  },
}];

// ------------------------------------------------------------------ boss moves
export const MOVES = {
  // lanes marked across the island; snowballs roll down them. Stand in the gaps between lanes.
  w4avalanche: {
    weight: d => (d > 3 ? 1.5 : 1.0),
    start(c) {
      const { G, e, H, A } = c, W = G.world, P = W.poly;
      A.decals = []; A.lanes = [];
      A.wind = c.rage ? 0.9 : 1.0;
      const ang = rand(0, TAU), dx = Math.sin(ang), dz = Math.cos(ang), px = dz, pz = -dx;
      const n = c.rage ? 4 : 3, spacing = 4.6, half = 0.95;
      const hv = H.pos.x * px + H.pos.z * pz, hu = H.pos.x * dx + H.pos.z * dz;
      const k0 = Math.floor(Math.random() * n);
      for (let i = 0; i < n; i++) {
        const off = hv + (i - k0) * spacing + (i === k0 ? rand(-0.3, 0.3) : 0);
        let first = null, last = null;
        for (let t = -32; t <= 32; t += 1) {
          const x = off * px + (hu + t) * dx, z = off * pz + (hu + t) * dz;
          if (P.contains(x, z) && P.nearest(x, z).d > 0.2) { if (first === null) first = t; last = t; }
        }
        if (first === null || last - first < 6) continue;
        const len = last - first;
        const x0 = off * px + (hu + first) * dx, z0 = off * pz + (hu + first) * dz;
        const yaw = Math.atan2(dx, dz);
        const lane = { x0, z0, dx, dz, len, yaw, half };
        A.lanes.push(lane);
        A.decals.push(G.fx.decal(DECAL.strip, x0 + dx * len / 2, z0 + dz * len / 2, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: len / 2, sz: half + 0.15, pull: 1.0, gain: 0.55 }));
      }
      A.speed = 8; A.launched = false; A.end = 0;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = 1;
      faceTo(e, H.pos.x, H.pos.z, 4, dt);
      if (A.t < A.wind) {
        e.state = 'slamWind'; e.t = (A.t / A.wind) * 0.95;
        for (const d of A.decals) d.u.uAge.value = Math.min(1, A.t / A.wind);
        if (Math.random() < 0.5 && A.lanes.length) { const L = pick(A.lanes); G.fx.dust({ x: L.x0, y: 0.2, z: L.z0 }, 2, 0.8, { size: 0.9, speed: 2, opacity: 0.4, life: 0.6 }); }
        return false;
      }
      if (!A.launched) {
        A.launched = true;
        G.audio.play('roar'); G.shake(0.4);
        e.state = 'slam'; e.t = 0;
        const order = A.lanes.map((_, i) => i).sort(() => Math.random() - 0.5);
        const rounds = c.rage ? 2 : 1;
        let mx = 0;
        for (let r = 0; r < rounds; r++) {
          order.forEach((li, k) => {
            const L = A.lanes[li], delay = k * 0.3 + r * 1.7;
            addBall(G, { x0: L.x0, z0: L.z0, dx: L.dx, dz: L.dz, len: L.len, speed: A.speed, delay, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), owner: e });
            mx = Math.max(mx, delay + L.len / A.speed);
          });
        }
        A.end = A.wind + mx + 0.4;
      }
      e.state = 'slam'; e.t = Math.min(0.5, A.t - A.wind);
      e.castK = 0;
      return A.t >= A.end;
    },
    zones(A, e, zones, lanes) { if (A.lanes) for (const L of A.lanes) lanes.push([L.x0, L.z0, L.yaw, L.len, L.half + 0.5]); },
  },

  // enraged: icicles mark the ground under the hero one after another, each lands after a clear warning
  w4icicle: {
    weight: d => (d > 3 ? 1.2 : 0.9),
    start(c) { const { A } = c; A.n = c.rage ? 9 : 7; A.fired = 0; A.wind = 0.5; c.G.audio.play('meteorIn'); },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.3);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      while (A.fired < A.n && A.t >= A.wind + A.fired * 0.36) {
        const p = predict(H, 0.3);
        p.x += rand(-0.7, 0.7); p.z += rand(-0.7, 0.7);
        G.world.poly.clampInside(p, 0.8);
        G.hazards.blast(p.x, p.z, 1.7, 0.9, Math.round(e.type.dmg * 0.8 * e.dmgMul), bpal(e), { fire: false, lava: false, debris: 'ice', owner: e,
          onBoom: (G2, b) => frostPatch(G2, b.x, b.z, 1.3, 2.5, 0.6, e) });
        A.fired++;
      }
      return A.t >= A.wind + A.n * 0.36 + 1.0;
    },
  },

  // frost patches ring the island edge, then waves of icy orbs, each with one wide gap that drifts round
  w4blizzard: {
    weight: d => (d < 14 ? 1.2 : 0.8),
    start(c) {
      const { G, e, H, A } = c, W = G.world;
      A.wind = 1.0; A.waves = c.rage ? 5 : 4; A.fired = 0; A.every = 1.1;
      A.gap = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z) + rand(-0.25, 0.25);
      A.dir = Math.random() < 0.5 ? -1 : 1;
      const n = c.rage ? 8 : 6, a0 = rand(0, TAU);
      const rx = (W.isl && W.isl.rx) || 10, rz = (W.isl && W.isl.rz) || 10;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU, x = Math.cos(a) * rx * 0.7, z = Math.sin(a) * rz * 0.7;
        if (!W.poly.contains(x, z) || W.obstacleAt(x, z, 1.2)) continue;
        if (Math.hypot(x - H.pos.x, z - H.pos.z) < 2.5) continue;
        frostPatch(G, x, z, 1.9, 7.0, 0.5, e);
      }
      G.fx.shock(e.pos, 4, bpal(e).main, { life: 0.6, thick: 0.1, color2: bpal(e).core });
      G.audio.play('wind');
    },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.4);
      if (Math.random() < 0.8) G.fx.add.emit(e.pos.x + rand(-1.5, 1.5), 2.4 + rand(-0.6, 0.6), e.pos.z + rand(-1.5, 1.5), 0, 0, 0, 0.3, 0.14, 0.02, [...bpal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (A.t < A.wind) { faceTo(e, H.pos.x, H.pos.z, 4, dt); return false; }
      while (A.fired < A.waves && A.t >= A.wind + A.fired * A.every) {
        const N = 14, gapW = 0.46;
        for (let i = 0; i < N; i++) {
          const a = A.gap + ((i + 0.5) / N) * TAU;
          const diff = Math.abs(((a - A.gap + Math.PI) % TAU + TAU) % TAU - Math.PI);
          if (diff < gapW) continue;
          c.E.bossOrbYaw(e, a, 6.0, 0.4);
        }
        G.audio.play('orb'); G.shake(0.15);
        e.facing = A.gap;
        A.gap += A.dir * 0.42 * (A.fired % 2 ? 1.2 : 0.8);
        A.fired++;
      }
      return A.t >= A.wind + (A.waves - 1) * A.every + 1.2;
    },
    zones(A, e, zones) { if (A.t > A.wind) zones.push([e.pos.x, e.pos.z, e.radius + 3.5]); },
  },

  // enraged: two walls of ice spikes close in from the sides; one gap, and standing in it is safe
  w4iceWall: {
    weight: d => 1.0,
    start(c) {
      const { G, e, H, A } = c;
      const ang = rand(0, TAU);
      A.ux = Math.sin(ang); A.uz = Math.cos(ang); A.vx = A.uz; A.vz = -A.ux;
      A.cx = H.pos.x; A.cz = H.pos.z;
      const hv = 0;
      A.gapV = hv + (Math.random() < 0.5 ? -1 : 1) * rand(2.8, 4.2);
      A.rows = [7.5, 4.5, 1.5]; A.fired = 0; A.every = 0.85;
      e.castK = 1;
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, P = G.world.poly;
      e.castK = Math.min(1, A.t / 0.3);
      faceTo(e, H.pos.x, H.pos.z, 4, dt);
      while (A.fired < A.rows.length && A.t >= 0.5 + A.fired * A.every) {
        const U = A.rows[A.fired];
        for (const side of [-1, 1]) {
          for (let v = -10; v <= 10.01; v += 2.2) {
            if (Math.abs(v - A.gapV) < 2.3) continue;
            const x = A.cx + A.ux * U * side + A.vx * v, z = A.cz + A.uz * U * side + A.vz * v;
            if (!P.contains(x, z) || P.nearest(x, z).d < 0.4) continue;
            G.hazards.spikes.line(x, z, 0, 0.01, { start: 0, wind: 0.9, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), r: 1.0, owner: e });
          }
        }
        G.audio.play('land', 0.8);
        A.fired++;
      }
      return A.t >= 0.5 + (A.rows.length - 1) * A.every + 0.9 + 1.0;
    },
  },

  // the wyrm dives under the snow, tracks the hero and erupts where it stood (frost patch, not fire)
  w4dive: {
    weight: d => (d > 4 ? 1.4 : 1),
    start(c) { c.A.phase = 'dive'; c.A.pt = 0; c.G.audio.play('roar'); },
    noMove: A => A.phase !== 'dive' && A.phase !== 'rise',
    cleanup(c) { const { e } = c; e.lift = 0; e.sink = 0; if (e.alive) e.landed = true; },
    zones(A, e, zones) { if (A.to) zones.push([A.to.x, A.to.z, (A.R || 3) + 0.9]); },
    tick(c, dt) {
      const { G, e, A, H, s } = c, fx = G.fx;
      A.pt += dt;
      const P = bpal(e);
      if (A.phase === 'dive') {
        e.sink = clamp(A.pt / 0.5, 0, 1);
        if (Math.random() < 0.8) fx.dust(e.pos, 2, e.radius, { size: 1.0, speed: 3, opacity: 0.4, life: 0.6 });
        if (A.pt >= 0.5) { A.phase = 'under'; A.pt = 0; e.landed = false; e.lift = -12; }
        return false;
      }
      if (A.phase === 'under') {
        const tx = H.pos.x - e.pos.x, tz = H.pos.z - e.pos.z, L = Math.hypot(tx, tz) || 1, v = Math.min(L, 13 * dt);
        e.pos.x += tx / L * v; e.pos.z += tz / L * v;
        G.world.poly.clampInside(e.pos, e.radius * 0.7);
        if (Math.random() < 0.9) fx.dust(e.pos, 2, 0.6, { size: 0.9, speed: 2, opacity: 0.45, life: 0.5 });
        if (Math.random() < 0.5) fx.shards({ x: e.pos.x, y: 0.2, z: e.pos.z }, 1, P.core, { speed: 3, up: 3, size: 0.08, life: 0.4 });
        if (A.pt >= (c.rage ? 0.8 : 1.0)) {
          const q = new THREE.Vector3(H.pos.x + H.vel.x * 0.1, 0, H.pos.z + H.vel.z * 0.1);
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
          frostPatch(G, A.to.x, A.to.z, A.R * 0.8, 3.5, 0.5, e);
          G.shake(0.7);
          A.phase = 'rise'; A.pt = 0;
        }
        return false;
      }
      e.sink = 1 - clamp(A.pt / 0.3, 0, 1);
      return A.pt >= 0.8;
    },
  },
};

// ------------------------------------------------------------------ the world
export const WORLD = {
  id: 'frostveil', n: 4, ready: true, pack: 'w4', name: 'Frostveil Peaks', tag: 'Snow, ice and pines',
  blurb: 'Bright snowfields under a teal aurora, frozen pines and cracked ice lakes. Wolves flank in packs, sprites freeze the ground, yetis hurl boulders and golems raise walls of spikes.',
  color: '#9fe4ff',
  top: ['#6c7c8e', '#8fa0b2', '#bccad8', '#e6eef5'],
  cliff: { a: '#6a7a90', b: '#505c70', moss: '#7e94a8', deep: '#1c2636', vein: '#8fe8ff', lip: '#d4e0ea' },
  grass: [[0.2, 0.26, 0.34], [0.26, 0.33, 0.42], [0.22, 0.3, 0.4], [0.3, 0.38, 0.46], [0.18, 0.28, 0.34]],
  tip: [0.7, 1.0, 1.25], density: 0.55,
  obstacles: [['W4_Pine', 1.6, 'tall shroom', 1.0], ['W4_IceSpire', 1.0, 'tall crystal'], ['W4_Boulder', 1.3, 'rock'], ['W4_Stone', 0.8, 'small rock'], ['W4_Ruin', 1.0, 'block short'], ['W4_Obelisk', 0.4, 'short']],
  edge: [['W4_Tuft', 0.24], ['W4_Shards', 0.14], ['W4_Stone', 0.12, 'rock'], ['W4_Boulder', 0.08, 'rock'], ['W4_Pine', 0.06, 'tall']],
  lowEdge: 'W4_Tuft',
  poolEdge: [['W4_Shards', 0.4], ['W4_Stone', 0.3, 'rock'], ['W4_Tuft', 0.3]],
  inner: [['W4_Tuft', 0.5], ['W4_Shards', 0.3], ['W4_Stone', 0.2, 'rock']],
  crystals: ['W4_Icicles', 'W4_Icicles'], rocks: ['W4_Boulder', 'W4_Stone'], portalStone: 'W4_Obelisk',
  braziers: 2, enemyRim: [0.22, 0.6, 1.0],
  cracks: { decal: 'frost', color: [0.45, 1.1, 1.6], color2: [0.1, 0.3, 0.6], n: 5, motes: [0.6, 0.95, 1.3], embers: false },
  pool: { kind: 'crystal', deep: [0.004, 0.012, 0.04], surf: [0.1, 0.22, 0.38], glow: [0.5, 1.2, 1.7], bank: '#aec2d6' },
  layouts: ['pond', 'twinPools', 'grove', 'pillars', 'ruins', 'puddles', 'ring', 'diamond', 'scatter', 'lanes', 'center', 'river'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.02, 0.045, 0.07], mid: [0.07, 0.17, 0.25], n1: [0.1, 0.5, 0.45], n2: [0.12, 0.3, 0.65], n3: [0.35, 0.22, 0.6], glow: [0.5, 0.85, 1.0] },
  fog: 0x1a3248, env: { lo: [0.1, 0.14, 0.2], hi: [0.3, 0.45, 0.58], key: [0.7, 0.9, 1.0], fill: [0.35, 0.5, 0.8] },
  light: { hemi: [0xc4dcf2, 0x44566c, 2.5], moon: [0xe6f0ff, 2.7], back: [0x70d8ff, 0.9], lantern: 0xbfe8ff },
  clouds: [[[0.1, 0.22, 0.26], [0.12, 0.16, 0.3]], [[0.08, 0.14, 0.22], [0.06, 0.2, 0.22]], [[0.06, 0.1, 0.16], [0.05, 0.12, 0.16]]],
  weather: { a: [1.0, 1.05, 1.15], b: [0.6, 0.85, 1.2], rise: -0.5, sway: 1.2, size: 1.0 },
  roster: { w4wolf: [1, 3], w4sprite: [2, 2], w4golem: [3, 1.6], w4yeti: [4, 1.2] },
  elites: ['w4yeti', 'w4golem', 'w4sprite'],
  bosses: [
    { name: 'THE GLACIER TITAN', model: 'w4titan', hp: 4600, scale: 1.6, summon: ['w4wolf', 'w4wolf', 'w4sprite'],
      phases: [['leap', 'w4avalanche', 'rings', 'spikes', 'summon'], ['leap', 'w4avalanche', 'w4icicle', 'rings', 'spikes', 'fan', 'summon']] },
    { name: 'THE FROST WYRM', model: 'w4wyrm', hp: 17500, scale: 2.0, final: true, summon: ['w4wolf', 'w4sprite', 'w4golem'],
      phases: [['w4dive', 'breath', 'spiral', 'w4blizzard', 'fan', 'summon'], ['w4dive', 'breath', 'spiral', 'w4blizzard', 'w4iceWall', 'fan', 'summon']] },
  ],
  foes: ['Frost Wolves', 'Yetis', 'Ice Sprites', 'Frozen Golems'],
  foeInfo: [['Frost Wolves', 'Lope round you, mark a lane, then pounce.'], ['Ice Sprites', 'Mark a circle under you: a freezing burst and a slowing patch.'],
    ['Yetis', 'Hurl snow boulders; up close, a ground pound.'], ['Frozen Golems', 'Slam out a line of ice spikes toward you.']],
};
