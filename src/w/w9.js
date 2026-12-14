import * as THREE from 'three';
import { PAL, explode } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp, damp, pick, easeInOut } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, shoot, contact, spotNear } from '../foes.js';
import { predict, faceTo, laneLength, landSpot, bpal } from '../bosses.js';
import { setTint } from '../materials.js';

// =====================================================================================
//  World 9: Gravewind Hollow (haunted graveyard)
//  Monsters: ghosts blink next to you and claw, skeleton archers never miss twice,
//  bats dive through your spot, gargoyles sleep as stone until you come near.
//  Bosses: THE LICH (soul volleys, blink + gapped nova) and THE BONE DRAGON
//  (graves with safe lanes, a wing gust behind a wall of orbs with gaps, falling bones).
// =====================================================================================

export const PALS = {
  w9ghost: { core: [1.2, 1.65, 1.55], main: [0.3, 1.15, 0.95], dark: [0.02, 0.1, 0.09], hex: '#bffff0' },
  w9lich: { core: [1.45, 1.15, 1.8], main: [0.62, 0.32, 1.5], dark: [0.07, 0.03, 0.14], hex: '#d9c8ff' },
};

const _v = new THREE.Vector3();
const STONE_TINT = new THREE.Color(0.55, 0.55, 0.7);
const stoneGlow = (e, k) => { for (const m of e.mats) m.userData.uniforms.uGlowBoost.value = k; };
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
const decalStrip = (fx, x, z, yaw, len, hw, pull = 1.0) => {
  const mx = x + Math.sin(yaw) * len / 2, mz = z + Math.cos(yaw) * len / 2;
  return fx.decal(DECAL.strip, mx, mz, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: len / 2, sz: hw, pull, gain: 0.55 });
};
const setStrip = (d, x, z, yaw, len) => {
  d.mesh.position.set(x + Math.sin(yaw) * len / 2, 0.04, z + Math.cos(yaw) * len / 2);
  d.mesh.rotation.y = yaw + Math.PI / 2;
};
const dropFrom = (arr, d, fx) => { const i = arr.indexOf(d); if (i >= 0) arr.splice(i, 1); fx.releaseDecal(d); };

// ------------------------------------------------------------------------------ monsters
export const TYPES = {
  w9ghost: { ...base, key: 'w9ghost', cost: 1.5, root: 'W9_Ghost', hp: 38, speed: 2.7, radius: 0.6, scale: 1.0, dmg: 9, hitH: 1.9, float: true, ghost: true,
    ai: 'w9ghost', pose: 'w9ghost', pal: 'w9ghost', tint: [0.3, 0.9, 0.85], xp: [0, 2], gold: 0.15, shadowR: 0.9, bits: null, chunks: null, splat: [0.04, 0.2, 0.17, 0.55],
    parts: ['Body', 'Head', 'ArmL', 'ArmR'],
    zones(e, zones) { if (e.state === 'claw') zones.push([e.pos.x, e.pos.z, 3.2]); } },
  w9archer: { ...base, key: 'w9archer', cost: 2, root: 'W9_Archer', hp: 50, speed: 2.6, radius: 0.55, scale: 1.1, dmg: 9, hitH: 1.7, ai: 'w9archer', pose: 'w9archer', pal: 'w9ghost',
    tint: [0.3, 0.9, 0.85], xp: [0, 2], gold: 0.2, shadowR: 0.85, bits: 'bit', chunks: 'chitin', splat: [0.1, 0.1, 0.14, 0.6],
    parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
  w9bat: { ...base, key: 'w9bat', cost: 1, root: 'W9_Bat', hp: 30, speed: 5.0, radius: 0.5, scale: 1.1, dmg: 7, hitH: 2.0, float: true, ai: 'w9bat', pose: 'w9bat', pal: 'w9lich',
    tint: [0.6, 0.35, 1.2], xp: [0, 1], gold: 0.08, shadowR: 0.8, bits: 'bit', chunks: null, splat: [0.08, 0.04, 0.16, 0.6],
    parts: ['Body', 'WingL', 'WingR'],
    zones(e, zones, lanes) { if (e.state === 'windup' && e.lungeDir) lanes.push([e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), e.lungeLen + 1, 1.4]); } },
  w9gargoyle: { ...base, key: 'w9gargoyle', cost: 5, root: 'W9_Gargoyle', hp: 250, speed: 2.2, radius: 1.25, scale: 1.0, dmg: 16, hitH: 2.6, tele: 1.0, fall: 0.46, shake: 0.4, landR: 2.8,
    mass: 7, shadowR: 2.0, cast: true, big: true, ai: 'w9gargoyle', pose: 'w9gargoyle', pal: 'w9ghost', tint: [0.3, 0.9, 0.85], xp: [2, 2], gold: 0.8, chunks: 'rock', splat: [0.06, 0.06, 0.1, 0.6],
    parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR', 'WingL', 'WingR'],
    zones(e, zones) { if ((e.state === 'crouch' || e.state === 'air') && e.tgt) zones.push([e.tgt.x, e.tgt.z, 3.3]); },
    onPuppet(e) { e.gPuppet = true; } },
  // bosses (real hp comes from the world's boss entry)
  w9lich: { ...base, key: 'w9lich', root: 'W9_Lich', hp: 1, speed: 1.8, radius: 1.3, scale: 1.1, dmg: 18, hitH: 2.6, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w9lich',
    mass: 8, shadowR: 2.4, cast: false, big: true, float: true, pose: 'w9lich', parts: ['Body', 'Head', 'ArmL', 'ArmR', 'Orb'] },
  w9dragon: { ...base, key: 'w9dragon', root: 'W9_BoneDragon', hp: 1, speed: 2.4, radius: 1.7, scale: 0.7, dmg: 18, hitH: 2.6, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w9ghost',
    mass: 8, shadowR: 2.6, cast: true, big: true, pose: 'w9dragon', parts: ['Body', 'Tail', 'Head', 'Jaw', 'WingL', 'WingR', 'ArmL', 'ArmR', 'LegL', 'LegR'] },
};

// ------------------------------------------------------------------------------ behaviours
export const AI = {
  // drifts in, fades out, a circle shows where it comes back (next to the hero), then claws
  w9ghost(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0, move = true;
    if (e.state === 'chase') {
      e.fadeK = 1;
      speed = dP > 3.4 ? T.speed * (e.elite ? 1.15 : 1) : 0.15 * T.speed;
      if (e.atkCd <= 0 && e.stun <= 0 && !H.dead) { e.state = 'fade'; e.t = 0; }
    } else if (e.state === 'fade') {
      e.fadeK = 1 - clamp(e.t / 0.35, 0, 1);
      if (Math.random() < 0.6) fx.add.emit(e.pos.x + rand(-0.3, 0.3), 1.2 + rand(-0.5, 0.5), e.pos.z + rand(-0.3, 0.3), 0, 0.5, 0, 0.35, 0.12, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.out);
      if (e.t >= 0.35) {
        const q = spotNear(E, 1.9, 2.9);
        if (!q) { e.state = 'chase'; e.t = 0; e.atkCd = 1.0; e.fadeK = 1; }
        else {
          e.spot = q; e.state = 'gone'; e.t = 0;
          e.landed = false; e.model.visible = false;
          e.decal = fx.telegraph(q.x, q.z, 1.5, 1, RED, RED2, true);
          G.audio.play('warn', 0.6);
        }
      }
    } else if (e.state === 'gone') {
      move = false;
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.75);
      if (Math.random() < 0.5) fx.add.emit(e.spot.x + rand(-1, 1), 0.3, e.spot.z + rand(-1, 1), 0, 1.5, 0, 0.5, 0.12, 0.02, [...pal(e).main, 1], null, SHAPE.glow, CURVE.out);
      if (e.t >= 0.75) {
        e.pos.x = e.spot.x; e.pos.z = e.spot.z;
        e.landed = true; e.model.visible = true; e.state = 'claw'; e.t = 0; e.fadeK = 0;
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        e.decal = fx.telegraph(e.pos.x, e.pos.z, 2.4, 1, RED, RED2, true);
        fx.burst({ x: e.pos.x, y: 1.0, z: e.pos.z }, 12, pal(e).main, { speed: 4, life: 0.4, size: 0.1 });
        G.audio.play('dash', 0.6);
      }
    } else if (e.state === 'claw') {
      e.fadeK = clamp(e.t / 0.3, 0, 1);
      e.facing = angleDamp(e.facing, aimYaw(e, H), 8, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.7);
      if (e.t >= 0.7) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        if (!H.dead && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < 2.4 + H.radius * 0.5) H.hurt(Math.round(T.dmg * 1.0 * e.dmgMul), e.pos);
        fx.shock(e.pos, 2.4, pal(e).main, { life: 0.25, thick: 0.08, color2: pal(e).core });
        fx.spark({ x: e.pos.x, y: 1.0, z: e.pos.z }, 10, pal(e).core, { speed: 6, up: 2, size: 0.05, life: 0.3 });
        G.audio.play('slash', 0.8);
        e.state = 'recover'; e.t = 0;
      }
    } else if (e.state === 'recover') {
      e.fadeK = 1;
      if (e.t >= 0.6) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.6); }
    }
    if (move) {
      const d = E._move(e, dt, speed);
      if (e.state === 'chase') contact(E, e, d, 0.6);
      E._place(e, dt, speed / T.speed);
    }
  },

  // keeps its range, draws, a thin lane shows the shot; a second lane leads where you are running
  w9archer(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
      if (dP > 12.5) speed = T.speed; else if (dP < 7) speed = -T.speed * 0.9; else speed = T.speed * 0.4;
      e.steer = dP >= 7 && dP <= 12.5 ? e.orbit * 1.45 : 0;
      e.facing = angleDamp(e.facing, aimYaw(e, H), 6, dt);
      if (e.atkCd <= 0 && dP < 17 && e.stun <= 0 && !H.dead) {
        e.state = 'aim'; e.t = 0; e.shot = 0; e.shots = e.elite ? 3 : 2;
        e.yaw = aimYaw(e, H);
        e.lanes = [{ yaw: e.yaw, dec: decalStrip(fx, e.pos.x, e.pos.z, e.yaw, 17, 0.3) }];
        G.audio.play('warn', 0.8);
      }
    } else if (e.state === 'aim') {
      const L = e.lanes[0], wind = e.shot ? 0.65 : 0.8;
      if (e.shot === 0 && e.t < wind - 0.3) e.yaw = angleDamp(e.yaw, aimYaw(e, H), 7, dt);   // the first lane follows you, then locks
      e.facing = angleDamp(e.facing, e.yaw, 12, dt);
      L.yaw = e.yaw;
      setStrip(L.dec, e.pos.x, e.pos.z, e.yaw, 17);
      L.dec.u.uAge.value = Math.min(1, e.t / wind);
      if (Math.random() < 0.5) fx.add.emit(e.pos.x + Math.sin(e.yaw) * 0.6, 1.3, e.pos.z + Math.cos(e.yaw) * 0.6, 0, 0, 0, 0.25, 0.08, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= wind) {
        shoot(E, e, e.yaw, 8.8, 1, 1.3, 0.24);
        fx.glow({ x: e.pos.x + Math.sin(e.yaw) * 0.7, y: 1.3, z: e.pos.z + Math.cos(e.yaw) * 0.7 }, 0.9, pal(e).main, 0.12, 0.8);
        G.audio.play('bow');
        e.shot++; e.t = 0;
        if (e.shot >= e.shots) { fx.releaseDecal(L.dec); e.lanes = null; e.state = 'chase'; e.atkCd = rand(2.8, 3.8); }
        else {
          // never miss twice: the next lane leads the way you are running
          const lead = Math.min(1.0, 5 / Math.max(0.1, Math.hypot(H.vel.x, H.vel.z)));
          const tx = H.pos.x + H.vel.x * lead, tz = H.pos.z + H.vel.z * lead;
          e.yaw = Math.atan2(tx - e.pos.x, tz - e.pos.z);
        }
      }
    }
    const d = E._move(e, dt, speed);
    if (e.state === 'chase') contact(E, e, d, 0.6);
    E._place(e, dt, Math.hypot(e.vel.x, e.vel.z) / T.speed);
  },

  // erratic flight; now and then a short lane, then a quick dive through it
  w9bat(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    let speed = 0;
    if (e.state === 'chase') {
      e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
      speed = dP > 8 ? T.speed : dP < 3.5 ? -T.speed * 0.7 : T.speed * 0.8;
      e.steer = dP < 10 ? Math.sin(G.time * 3.1 + e.wob * 2) * 1.1 + e.orbit * 0.5 : 0;
      if (e.atkCd <= 0 && dP < 11 && e.stun <= 0 && !H.dead) {
        e.state = 'windup'; e.t = 0;
        e.lungeDir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z).normalize();
        e.lungeLen = Math.min(dP + 2.5, 10);
        e.decal = decalStrip(fx, e.pos.x, e.pos.z, Math.atan2(e.lungeDir.x, e.lungeDir.z), e.lungeLen, e.radius + 0.25);
        G.audio.play('warn', 0.5);
      }
    } else if (e.state === 'windup') {
      e.steer = 0;
      e.facing = angleDamp(e.facing, Math.atan2(e.lungeDir.x, e.lungeDir.z), 14, dt);
      if (e.decal) e.decal.u.uAge.value = Math.min(1, e.t / 0.8);
      if (e.t >= 0.8) { e.state = 'dive'; e.t = 0; e.hit = false; if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; } G.audio.play('dash', 0.8); }
    } else if (e.state === 'dive') {
      e.vel.copy(e.lungeDir).multiplyScalar(13);
      e.lift = -0.35 * Math.sin(Math.PI * clamp(e.t / (e.lungeLen / 13), 0, 1));
      if (!e.hit && dP < e.radius + H.radius + 0.1 && H.hurt(Math.round(T.dmg * 1.0 * e.dmgMul), e.pos)) e.hit = true;
      if (e.t >= e.lungeLen / 13) { e.state = 'chase'; e.t = 0; e.lift = 0; e.atkCd = rand(3.4, 5.0); }
    }
    E._move(e, dt, speed, e.state === 'dive');
    E._place(e, dt, 1);
  },

  // a statue until you come close; wakes, leaps onto your spot (circle), slams, then settles back to stone
  w9gargoyle(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    if (!e.gInit) { e.gInit = true; e.state = 'stone'; e.t = 0; e.lastHp = e.hp; e.leaps = 0; }
    let speed = 0;
    const R = 2.4;
    if (e.state === 'stone') {
      // armoured while asleep: half of any damage is shrugged off
      if (e.hp < e.lastHp) { e.hp += (e.lastHp - e.hp) * 0.5; if (Math.random() < 0.5) fx.spark({ x: e.pos.x, y: 1.8, z: e.pos.z }, 3, [1.2, 1.2, 1.4], { speed: 4, up: 2, size: 0.04, life: 0.2 }); }
      e.lastHp = e.hp;
      setTint(e.mats, STONE_TINT, 0.5); stoneGlow(e, 0.2);
      if (e.t > 1.2 && (dP < 7 || e.t > 8 || e.hp < e.maxHp * 0.75) && !H.dead) { e.state = 'wake'; e.t = 0; G.audio.play('roar', 0.7); }
    } else if (e.state === 'wake') {
      const k = clamp(e.t / 0.8, 0, 1);
      setTint(e.mats, STONE_TINT, 0.5 * (1 - k)); stoneGlow(e, lerp(0.2, e.elite ? 1.6 : 1.1, k));
      e.facing = angleDamp(e.facing, aimYaw(e, H), 6, dt);
      if (Math.random() < 0.5) fx.add.emit(e.pos.x + rand(-0.6, 0.6), 2.2 + rand(-0.3, 0.3), e.pos.z + rand(-0.6, 0.6), 0, 0.5, 0, 0.3, 0.12, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.out);
      if (e.t >= 0.8) { e.state = 'chase'; e.t = 0; e.atkCd = 0.4; e.leaps = 0; }
    } else if (e.state === 'chase') {
      speed = T.speed;
      if (e.atkCd <= 0 && dP > 2.2 && dP < 15 && e.stun <= 0 && !H.dead) {
        e.state = 'crouch'; e.t = 0;
        e.tgt = landSpot(G.world, H.pos.x, H.pos.z, e.radius);
        e.decal = fx.telegraph(e.tgt.x, e.tgt.z, R, 1, RED, RED2, true);
        G.audio.play('warn');
      }
    } else if (e.state === 'crouch') {
      if (e.t < 0.45) { const q = landSpot(G.world, H.pos.x + H.vel.x * 0.12, H.pos.z + H.vel.z * 0.12, e.radius); e.tgt.copy(q); e.decal.mesh.position.set(q.x, 0.04, q.z); }
      e.decal.u.uAge.value = Math.min(1, e.t / 0.95);
      e.facing = angleDamp(e.facing, Math.atan2(e.tgt.x - e.pos.x, e.tgt.z - e.pos.z), 10, dt);
      if (e.t >= 0.95) { e.state = 'air'; e.t = 0; e.from = e.pos.clone(); G.audio.play('dash', 1.2); }
    } else if (e.state === 'air') {
      const k = clamp(e.t / 0.5, 0, 1);
      e.pos.lerpVectors(e.from, e.tgt, easeInOut(k));
      e.lift = Math.sin(Math.PI * k) * 3.4;
      e.vel.set(0, 0, 0);
      if (k >= 1) {
        e.lift = 0; e.pos.copy(e.tgt);
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        explode(G, e.tgt, R, pal(e), { fire: false, lava: false, debris: 'rock', smoke: 0.8, light: 1, shake: 1.2, dome: true });
        G.audio.play('land', 2.0);
        if (!H.dead && Math.hypot(H.pos.x - e.tgt.x, H.pos.z - e.tgt.z) < R + H.radius) H.hurt(Math.round(T.dmg * 1.3 * e.dmgMul), e.tgt);
        const n = 6, off = rand(0, TAU);
        for (let i = 0; i < n; i++) shoot(E, e, off + (i / n) * TAU, 5.0, 0.5, 1.2, 0.32);
        G.shake(0.5);
        e.leaps++; e.state = 'slam'; e.t = 0;
      }
    } else if (e.state === 'slam') {
      // the window: it is still, shoot it
      if (e.t >= 1.15) {
        if (e.leaps >= (e.elite ? 3 : 2)) { e.state = 'settle'; e.t = 0; }
        else { e.state = 'chase'; e.t = 0; e.atkCd = rand(0.5, 1.0); }
      }
    } else if (e.state === 'settle') {
      const k = clamp(e.t / 0.8, 0, 1);
      setTint(e.mats, STONE_TINT, 0.5 * k); stoneGlow(e, lerp(e.elite ? 1.6 : 1.1, 0.2, k));
      if (e.t >= 0.8) { e.state = 'stone'; e.t = 0; e.lastHp = e.hp; }
    }
    const air = e.state === 'air';
    const d = E._move(e, dt, e.state === 'chase' ? speed : 0, air);
    if (e.state === 'chase' || e.state === 'slam') contact(E, e, d, 0.6);
    E._place(e, dt, e.state === 'chase' ? Math.hypot(e.vel.x, e.vel.z) / T.speed : 0);
  },
};

// ------------------------------------------------------------------------------ poses
export const POSES = {
  w9ghost(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const k = e.fadeK ?? 1;
    e.model.scale.setScalar(e.scale * Math.max(0.02, k));
    let armX = Math.sin(t * 2.2) * 0.2, armZ = 0.1;
    if (e.state === 'claw') { const c = clamp(e.t / 0.7, 0, 1); armX = -1.5 * c; armZ = 0.5 * c; }
    if (e.state === 'recover') { const r = clamp(e.t / 0.3, 0, 1); armX = lerp(0.9, 0.0, r); armZ = 0.2; }
    set(p.ArmL, armX, 0, armZ); set(p.ArmR, armX, 0, -armZ);
    if (p.Head) p.Head.rotation.set(Math.sin(t * 1.3) * 0.1, Math.sin(t * 0.9) * 0.25, 0);
    if (p.Body) { p.Body.rotation.set(0.1 + (e.state === 'claw' ? -0.25 : 0), Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.7) * 0.08); }
  },
  w9archer(E, e, run) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob;
    let armL = -0.5, armR = 0.1, armRy = 0, bodyX = 0;
    if (e.state === 'aim') {
      const k = clamp(e.t / (e.shot ? 0.65 : 0.8), 0, 1);
      armL = lerp(-0.5, -1.5, Math.min(1, k * 4)); armR = lerp(0.1, -1.3, Math.min(1, k * 3)); armRy = 0.35 * Math.min(1, k * 3); bodyX = -0.1 * k;
      if (k > 0.9) { armR += Math.sin(t * 60) * 0.02; }
    }
    const legs = Math.sin(ph) * 0.5 * run;
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, armL, 0, 0); set(p.ArmR, armR, armRy, 0);
    if (p.Body) { p.Body.rotation.set(bodyX, Math.sin(ph) * 0.05 * run, 0); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.04 * run; }
    if (p.Head) p.Head.rotation.set(0, Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.3) * 0.05);
  },
  w9bat(E, e) {
    const p = e.parts, t = E.G.time * (e.state === 'dive' ? 4 : e.state === 'windup' ? 14 : 10) + e.wob;
    const flap = e.state === 'dive' ? 0.9 : Math.sin(t) * 0.6;
    set(p.WingL, 0, 0, flap - 0.1); set(p.WingR, 0, 0, -flap + 0.1);
    if (p.Body) p.Body.rotation.set(e.state === 'dive' ? 0.5 : e.state === 'windup' ? -0.3 : 0.06 * Math.sin(t * 0.5), 0, Math.sin(t * 0.5) * 0.08);
  },
  w9gargoyle(E, e, run, dt) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob;
    const st = e.state;
    let bodyX = 0.12, headX = 0.25, arm = 0.3, legs = 0, wing = 0.0, wingFlap = 0, y = 0;
    const stone = st === 'stone' || st === 'idle' || e.gPuppet || st === 'land';
    if (stone && !e.gPuppet) { bodyX = 0.3; headX = 0.35; arm = 0.5; wing = -1.0; y = -0.1; }
    else if (e.gPuppet) { bodyX = 0.2; headX = 0.1; arm = 0.4; wing = -0.35; }
    else if (st === 'wake') { const k = clamp(e.t / 0.8, 0, 1); bodyX = lerp(0.3, -0.15, k); headX = lerp(0.35, -0.3, k); arm = lerp(0.5, -0.4, k); wing = lerp(-1.0, 0.1, k); y = lerp(-0.1, 0, k); }
    else if (st === 'chase') { bodyX = 0.1 + Math.sin(ph) * 0.05; arm = Math.sin(ph) * 0.35; legs = Math.sin(ph) * 0.4 * Math.min(1, run); wing = 0.1 + Math.sin(t * 2) * 0.1; headX = 0; }
    else if (st === 'crouch') { const k = clamp(e.t / 0.95, 0, 1); bodyX = lerp(0.1, 0.55, k); headX = -0.2; arm = lerp(0, 0.9, k); legs = 0; wing = lerp(0.1, 0.7, k); y = -0.35 * k; }
    else if (st === 'air') { bodyX = 0.45; arm = -1.4; headX = 0.2; wing = -0.2 + Math.sin(t * 22) * 0.35; legs = -0.5; }
    else if (st === 'slam') { const r = 1 - clamp(e.t / 0.6, 0, 1); bodyX = 0.55 * r + 0.15; arm = 0.8 * r; headX = 0.3; wing = 0.2 - 0.4 * (1 - r); y = -0.2 * r; legs = 0.1; }
    else if (st === 'settle') { const k = clamp(e.t / 0.8, 0, 1); bodyX = lerp(0.1, 0.3, k); headX = lerp(0, 0.35, k); arm = lerp(0.2, 0.5, k); wing = lerp(0.1, -1.0, k); y = lerp(0, -0.1, k); }
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, arm, 0, 0); set(p.ArmR, st === 'chase' ? -arm : arm, 0, 0);
    set(p.WingL, 0, 0, wing); set(p.WingR, 0, 0, -wing);
    if (p.Body) { p.Body.rotation.set(bodyX, 0, 0); p.Body.position.y = e.base.Body.y + y; }
    if (p.Head) { p.Head.rotation.set(headX, stone ? 0 : Math.sin(t * 0.8) * 0.2, 0); p.Head.position.y = e.base.Head.y + y * 0.8; }
  },
  w9lich(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const k = e.blinkK ?? 1;
    e.model.scale.setScalar(e.scale * Math.max(0.02, k));
    const c = e.castK || 0, rage = e.boss && e.boss.rage ? 1 : 0;
    if (p.Body) p.Body.rotation.set(0.05 * Math.sin(t * 0.9) - 0.1 * c, 0, 0.04 * Math.sin(t * 0.7));
    if (p.Head) p.Head.rotation.set(-0.15 * c, Math.sin(t * 0.6) * 0.25, 0);
    set(p.ArmL, -0.5 - 1.0 * c + Math.sin(t * 1.4) * 0.08, 0, -0.15 * c);
    set(p.ArmR, -0.1 - 0.5 * c, 0, 0.05 * Math.sin(t * 1.1));
    if (p.Orb) { const s = 1 + Math.sin(t * 3) * 0.12 + c * 0.45 + rage * 0.15; p.Orb.scale.set(s, s, s); }
  },
  w9dragon(E, e, run) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob;
    const c = e.castK || 0;
    let crouch = 0, rear = c, legs = Math.sin(ph) * 0.5 * Math.min(1.3, run), wing = 0.1 + Math.sin(t * 1.6) * 0.12, jaw = 0.1 + 0.5 * c;
    if (e.state === 'slamWind') { const k = clamp(e.t / 0.95, 0, 1); crouch = k; wing = 0.1 + 0.6 * k; rear = 0.4 * k; legs = 0; }
    if (e.state === 'slam') { const k = 1 - clamp(e.t / 0.4, 0, 1); crouch = k * 0.6; wing = 0.1 + 0.3 * k; legs = 0; jaw = 0.3 * k; }
    if (c > 0) wing = 0.15 + 0.55 * c + Math.sin(t * 8) * 0.12 * c;
    set(p.LegL, legs, 0, 0); set(p.LegR, -legs, 0, 0);
    set(p.ArmL, -legs * 0.6 + crouch * 0.2, 0, 0); set(p.ArmR, legs * 0.6 + crouch * 0.2, 0, 0);
    set(p.WingL, 0, 0, wing); set(p.WingR, 0, 0, -wing);
    if (p.Body) { p.Body.position.y = e.base.Body.y - crouch * 0.45 + Math.abs(Math.cos(ph)) * 0.05 * run; p.Body.rotation.set(-rear * 0.18 + crouch * 0.12, Math.sin(ph) * 0.03 * run, 0); }
    if (p.Head) p.Head.rotation.set(-0.45 * rear + Math.sin(t * 0.8) * 0.05 + crouch * 0.2, Math.sin(t * 0.6) * 0.12 * (1 - c), 0);
    if (p.Jaw) p.Jaw.rotation.set(jaw, 0, 0);
    if (p.Tail) p.Tail.rotation.set(0.05 * Math.sin(t), Math.sin(ph * 0.5 + t * 0.6) * 0.25, 0);
  },
};

export const ON_DEATH = {};

// ------------------------------------------------------------------------------ a small custom hazard system: tells the test bot where ghosts will come back
export const HAZARDS = [{
  G: null,
  update(G) { this.G = G; },
  clear() {},
  dropOwner() {},
  zones(out) {
    const G = this.G;
    if (!G || !G.enemies) return;
    for (const e of G.enemies.list) if (e.type.key === 'w9ghost' && e.state === 'gone' && e.spot) out.push([e.spot.x, e.spot.z, 3.5]);
  },
}];

// ------------------------------------------------------------------------------ boss moves
export const MOVES = {};

// THE LICH: souls circle the boss, then break off one by one along marked lines
MOVES.w9souls = {
  weight: d => (d > 5 ? 1.3 : 1),
  start(c) {
    const { A, e } = c;
    A.n = c.rage ? 6 : 5; A.every = c.rage ? 0.55 : 0.62; A.lead = 0.85; A.gather = 0.9;
    A.decals = []; A.R = e.radius + 1.0; A.spin = rand(0, TAU);
    A.souls = [];
    for (let i = 0; i < A.n; i++) A.souls.push({ a: (i / A.n) * TAU, st: 'orbit', t0: 0, x: 0, z: 0, yaw: 0, dec: null });
    c.G.audio.play('warn');
  },
  tick(c, dt) {
    const { G, E, e, A, H } = c, fx = G.fx, P = bpal(e);
    e.castK = Math.min(1, A.t / 0.4);
    faceTo(e, H.pos.x, H.pos.z, 4, dt);
    const spin = 1.6 + Math.min(1, A.t / A.gather) * 1.8;
    A.spin += spin * dt;
    const Y = 1.8;
    A.souls.forEach((s, i) => {
      if (s.st === 'gone') return;
      if (s.st === 'orbit') {
        const a = A.spin + s.a;
        s.x = e.pos.x + Math.cos(a) * A.R; s.z = e.pos.z + Math.sin(a) * A.R;
        if (A.t >= A.gather + i * A.every) {
          // mark the line from here to the hero; the soul waits, then flies
          const lead = predict(H, 0.2);
          s.yaw = Math.atan2(lead.x - s.x, lead.z - s.z);
          s.dec = decalStrip(fx, s.x, s.z, s.yaw, 16, 0.42);
          A.decals.push(s.dec);
          s.st = 'aim'; s.t0 = A.t;
          G.audio.play('warn', 0.6);
        }
      } else if (s.st === 'aim') {
        s.dec.u.uAge.value = Math.min(1, (A.t - s.t0) / A.lead);
        if (A.t - s.t0 >= A.lead) {
          dropFrom(A.decals, s.dec, fx); s.dec = null;
          G.proj.spawn({
            kind: 'orb', team: 'enemy', pos: new THREE.Vector3(s.x, Y, s.z), vel: new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)).multiplyScalar(8.2),
            life: 3.4, radius: 0.42, dmg: Math.round(e.type.dmg * 0.75 * e.dmgMul), pal: P, y: Y,
          });
          fx.glow({ x: s.x, y: Y, z: s.z }, 1.6, P.main, 0.2, 0.9);
          G.audio.play('orb');
          s.st = 'gone';
          return;
        }
      }
      const pulse = s.st === 'aim' ? 1.1 + 0.4 * Math.sin(A.t * 30) : 0.85;
      fx.glow({ x: s.x, y: Y, z: s.z }, pulse, s.st === 'aim' ? P.core : P.main, 0.07, 0.9);
      if (Math.random() < 0.5) fx.add.emit(s.x + rand(-0.15, 0.15), Y + rand(-0.15, 0.15), s.z + rand(-0.15, 0.15), 0, 0.3, 0, 0.35, 0.1, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.out);
    });
    return A.t >= A.gather + (A.n - 1) * A.every + A.lead + 0.5;
  },
  zones(A, e, zones, lanes) {
    if (!A.souls) return;
    for (const s of A.souls) if (s.st === 'aim') lanes.push([s.x, s.z, s.yaw, 16, 1.5]);
  },
};

// THE LICH: vanishes, a mark shows where it returns, then a nova ring with gaps
MOVES.w9blink = {
  weight: d => (d < 12 ? 1.2 : 0.8),
  start(c) {
    const { G, e, H, A } = c;
    A.phase = 'out'; A.pt = 0; A.fired = 0;
    let q = null;
    for (let i = 0; i < 30 && !q; i++) {
      const r = G.world.poly.randomPoint(Math.random, 3.5);
      if (Math.hypot(r.x - H.pos.x, r.z - H.pos.z) >= 8 && Math.hypot(r.x - e.pos.x, r.z - e.pos.z) >= 4 && !G.world.obstacleAt(r.x, r.z, e.radius * 0.5)) q = r;
    }
    if (!q) q = { x: -H.pos.x * 0.8, z: -H.pos.z * 0.8 };
    A.dest = landSpot(G.world, q.x, q.z, e.radius);
    G.audio.play('roar', 0.7);
  },
  tick(c, dt) {
    const { G, E, e, A, s, H } = c, fx = G.fx, P = bpal(e);
    A.pt += dt;
    if (A.phase === 'out') {
      e.castK = 1;
      e.blinkK = 1 - clamp(A.pt / 0.45, 0, 1);
      if (Math.random() < 0.8) fx.add.emit(e.pos.x + rand(-1, 1) * s, 2 * s + rand(-1, 1), e.pos.z + rand(-1, 1) * s, 0, 1, 0, 0.4, 0.3, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.out);
      if (A.pt >= 0.45) {
        fx.smoke({ x: e.pos.x, y: 2, z: e.pos.z }, 8, { size: 1.5, spread: 1.2, rise: 1.5, life: 0.9, opacity: 0.6, color: [0.04, 0.02, 0.08] });
        e.landed = false; e.model.visible = false; e.pos.x = A.dest.x; e.pos.z = A.dest.z;
        A.decal = fx.telegraph(A.dest.x, A.dest.z, e.radius + 1.0, 1, RED, RED2, true);
        A.phase = 'gone'; A.pt = 0; G.audio.play('warn');
      }
      return false;
    }
    if (A.phase === 'gone') {
      if (A.decal) A.decal.u.uAge.value = Math.min(1, A.pt / 0.85);
      if (Math.random() < 0.7) fx.add.emit(A.dest.x + rand(-1.5, 1.5), 0.3, A.dest.z + rand(-1.5, 1.5), 0, 2, 0, 0.5, 0.15, 0.02, [...P.main, 1], null, SHAPE.glow, CURVE.out);
      if (A.pt >= 0.85) {
        if (A.decal) { fx.releaseDecal(A.decal); A.decal = null; }
        e.landed = true; e.model.visible = true; e.blinkK = 0; e.pos.x = A.dest.x; e.pos.z = A.dest.z;
        fx.shock(e.pos, 4 * s, P.main, { life: 0.4, thick: 0.1, color2: P.core });
        fx.dust(e.pos, 10, 1.4 * s, { size: 1.0, speed: 5, opacity: 0.4, life: 0.8 });
        G.shake(0.4); G.audio.play('land', 1.4);
        if (!H.dead && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < e.radius + 1.0 + H.radius * 0.5) H.hurt(Math.round(e.type.dmg * 1.2 * e.dmgMul), e.pos);
        A.phase = 'in'; A.pt = 0;
        A.reach = e.radius + 7.5; A.base = rand(0, TAU);
        A.ring = MOVES.w9blink.ring(c, 0.95);
      }
      return false;
    }
    // in: it forms again while the nova waits at its feet, then rolls out; enraged, a second one follows
    e.castK = 1;
    e.blinkK = clamp(A.pt / 0.3, 0, 1);
    e.state = A.pt < 0.95 ? 'slamWind' : 'slam';
    e.t = A.pt < 0.95 ? (A.pt / 0.95) * 0.95 : A.pt - 0.95;
    if (A.fired === 0 && A.pt >= 0.95) {
      A.fired = 1;
      G.shake(0.3); G.audio.play('land', 1.4);
      fx.shock(e.pos, 2.6 * s, P.main, { life: 0.3, thick: 0.1, color2: P.core });
      if (c.rage) A.ring2 = MOVES.w9blink.ring(c, 1.2);
    }
    if (A.ring2 && A.fired === 1 && A.pt >= 0.95 + 1.2) { A.fired = 2; A.ring2 = null; G.shake(0.25); G.audio.play('land', 1.2); }
    const run = (A.reach - e.radius) / 5.5;
    return A.pt >= 0.95 + (c.rage ? 1.2 : 0) + run + 0.2;
  },
  // a ring with three wide gaps, waiting at the boss's feet (harmless, gaps showing) for `hold` seconds
  ring(c, hold) {
    const { e, A } = c;
    A.base += rand(0.5, 0.9);
    const b = A.base, gaps = [b, b + TAU / 3 + rand(-0.15, 0.15), b + (2 * TAU) / 3 + rand(-0.15, 0.15)];
    return c.E.brain.rings.add({ x: e.pos.x, z: e.pos.z, r0: e.radius, speed: 5.5, max: A.reach, w: 0.45, gaps, gapW: 0.5, dmg: Math.round(e.type.dmg * 0.8 * e.dmgMul), pal: bpal(e), hold });
  },
  cleanup(c) {
    const { e, A } = c;
    e.blinkK = 1;
    if (e.model) e.model.visible = true;
    if (e.alive) e.landed = true;
    if (A.ring && A.ring.hold > 0) c.E.brain.rings.drop(A.ring);
    if (A.ring2 && A.ring2.hold > 0) c.E.brain.rings.drop(A.ring2);
  },
  zones(A, e, zones) {
    if (A.phase === 'gone' && A.dest) zones.push([A.dest.x, A.dest.z, e.radius + 2.2]);
    if (A.phase === 'in' && A.fired < 1) zones.push([e.pos.x, e.pos.z, e.radius + 2.0]);
  },
};

// THE BONE DRAGON: graves erupt in rows of marked circles, with safe lanes between the rows
MOVES.w9graves = {
  weight: d => (d > 3 ? 1.2 : 0.9),
  start(c) {
    const { G, e, H, A } = c;
    A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    A.rows = c.rage ? 4 : 3; A.wind = c.rage ? 0.95 : 1.1; A.r = 1.35;
    A.items = []; A.decals = [];
    const ux = Math.sin(A.yaw), uz = Math.cos(A.yaw), px = Math.cos(A.yaw), pz = -Math.sin(A.yaw);
    const off = rand(-1.5, 1.5), P = G.world.poly;
    let j = 0;
    for (let i = 0; i < A.rows; i++) {
      const u = (i - (A.rows - 1) / 2) * 5.0 + off;
      for (let w = e.radius + 2.4; w <= e.radius + 15; w += 2.8, j++) {
        const x = e.pos.x + ux * w + px * u, z = e.pos.z + uz * w + pz * u;
        if (!P.contains(x, z) || P.nearest(x, z).d < 0.4) continue;
        const dec = G.fx.telegraph(x, z, A.r, 1, RED, RED2, true);
        A.decals.push(dec);
        A.items.push({ x, z, dec, at: A.wind + (w / 2.8) * 0.06 });
      }
    }
    G.audio.play('roar');
  },
  tick(c, dt) {
    const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
    e.castK = Math.min(1, A.t / 0.4);
    e.facing = angleDamp(e.facing, A.yaw, 5, dt);
    for (let i = A.items.length - 1; i >= 0; i--) {
      const it = A.items[i];
      it.dec.u.uAge.value = Math.min(1, A.t / it.at);
      if (A.t < it.at) continue;
      dropFrom(A.decals, it.dec, fx);
      A.items.splice(i, 1);
      const p = { x: it.x, y: 0.4, z: it.z };
      fx.shock(p, A.r * 1.5, P.main, { life: 0.3, thick: 0.1, color2: P.core });
      fx.dust(p, 5, 0.6, { size: 0.7, speed: 3, opacity: 0.4, life: 0.6 });
      fx.debris('rock', p, 4, { speed: 4, up: 6, scale: 0.14, life: 2 });
      fx.glow({ x: it.x, y: 1.0, z: it.z }, 1.8, P.main, 0.2, 0.9);
      if (Math.random() < 0.4) G.audio.play('land', 0.9);
      if (!H.dead && Math.hypot(H.pos.x - it.x, H.pos.z - it.z) < A.r + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), p);
    }
    if (A.t > A.wind && !A.shook) { A.shook = true; G.shake(0.4); }
    return !A.items.length && A.t >= A.wind + 0.9;
  },
  zones(A, e, zones) { if (A.items) for (const it of A.items) zones.push([it.x, it.z, A.r + 0.7]); },
};

// THE BONE DRAGON: a wing gust shoves you back, then a wall of orbs with wide gaps comes through
MOVES.w9gust = {
  weight: d => (d < 12 ? 1.2 : 0.8),
  start(c) {
    const { G, e, H, A } = c;
    A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    A.wind = c.rage ? 1.0 : 1.15; A.step = 1.15; A.slots = 13; A.len = 17;
    A.ox = e.pos.x + Math.sin(A.yaw) * (e.radius + 1.2); A.oz = e.pos.z + Math.cos(A.yaw) * (e.radius + 1.2);
    A.walls = c.rage ? 2 : 1; A.wall = 0; A.decals = []; A.segs = []; A.fired = 0;
    // two gaps, three slots wide each
    const mid = (A.slots - 1) / 2;
    const g1 = Math.round(mid - rand(2, 4)), g2 = Math.round(mid + rand(2, 4));
    A.gaps = [g1, g2]; A.shift = (Math.random() < 0.5 ? -1 : 1) * 2;
    MOVES.w9gust.mark(c, 0);
    G.audio.play('warn');
  },
  // the lanes of one wall: contiguous stretches of orbs get one strip each
  mark(c, k) {
    const { G, A } = c, fx = G.fx, mid = (A.slots - 1) / 2;
    const px = Math.cos(A.yaw), pz = -Math.sin(A.yaw);
    const gaps = A.gaps.map(g => g + k * A.shift);
    const open = i => gaps.some(g => Math.abs(i - g) <= 1);
    A.cur = [];
    let i = 0;
    while (i < A.slots) {
      if (open(i)) { i++; continue; }
      let j = i;
      while (j + 1 < A.slots && !open(j + 1)) j++;
      const u0 = (i - mid) * A.step, u1 = (j - mid) * A.step, uc = (u0 + u1) / 2;
      const x = A.ox + px * uc, z = A.oz + pz * uc, hw = (u1 - u0) / 2 + 0.5;
      const dec = decalStrip(fx, x, z, A.yaw, A.len, hw);
      A.decals.push(dec);
      const seg = { k, x, z, hw, dec };
      A.cur.push(seg); A.segs.push(seg);
      i = j + 1;
    }
    A.wallT0 = A.t;
    A.curK = k;
  },
  tick(c, dt) {
    const { G, E, e, A, H } = c, fx = G.fx, P = bpal(e);
    e.castK = Math.min(1, A.t / 0.4);
    e.facing = angleDamp(e.facing, A.yaw, 6, dt);
    const ux = Math.sin(A.yaw), uz = Math.cos(A.yaw), px = Math.cos(A.yaw), pz = -Math.sin(A.yaw);
    for (const s of A.cur) if (s.dec) s.dec.u.uAge.value = Math.min(1, (A.t - A.wallT0) / A.wind);
    // gust: the wind builds, then shoves
    if (A.t > A.wind * 0.5 && A.t < A.wind + 1.3 && Math.random() < 0.9) {
      const w = rand(2, 14), u = rand(-8, 8);
      fx.add.emit(A.ox + ux * w + px * u, rand(0.4, 2.2), A.oz + uz * w + pz * u, ux * 14, 0, uz * 14, 0.5, 0.12, 0.02, [...P.core, 0.7], null, SHAPE.glow, CURVE.out);
    }
    if (A.t >= A.wind && A.t < A.wind + 0.9 && !H.dead) H.knock.addScaledVector(_v.set(ux, 0, uz), 30 * dt);
    // the wall: orbs on the marked lanes, gaps left open
    if (A.fired === A.curK && A.t - A.wallT0 >= A.wind) {
      A.fired = A.curK + 1;
      const mid = (A.slots - 1) / 2;
      const gaps = A.gaps.map(g => g + A.curK * A.shift);
      for (let i = 0; i < A.slots; i++) {
        if (gaps.some(g => Math.abs(i - g) <= 1)) continue;
        const u = (i - mid) * A.step;
        G.proj.spawn({
          kind: 'orb', team: 'enemy', pos: new THREE.Vector3(A.ox + px * u, 1.5, A.oz + pz * u), vel: new THREE.Vector3(ux, 0, uz).multiplyScalar(5.8),
          life: 3.6, radius: 0.38, dmg: Math.round(e.type.dmg * 0.55 * e.dmgMul), pal: P, y: 1.5,
        });
      }
      for (const sg of A.cur) { dropFrom(A.decals, sg.dec, fx); sg.dec = null; }
      A.cur = [];
      fx.shock({ x: A.ox, z: A.oz }, 3, P.main, { life: 0.3, thick: 0.1, color2: P.core });
      G.shake(0.35); G.audio.play('wind'); G.audio.play('orb', 0.8);
    }
    // enraged: a second wall, marked well ahead, its gaps shifted a little
    if (A.walls > 1 && A.fired === 1 && A.curK === 0 && A.t >= A.wallT0 + A.wind + 0.45) MOVES.w9gust.mark(c, 1);
    return A.fired >= A.walls && A.t >= A.wallT0 + A.wind + 0.9;
  },
  zones(A, e, zones, lanes) {
    if (!A.segs) return;
    for (const s of A.segs) if (s.dec) lanes.push([s.x, s.z, A.yaw, A.len, s.hw + 0.8]);
  },
};

// THE BONE DRAGON: bones fall where you stand, one after another (a marked circle each)
MOVES.w9bones = {
  weight: d => (d > 4 ? 1.2 : 0.9),
  start(c) { const { A } = c; A.n = c.rage ? 8 : 6; A.fired = 0; A.wind = 0.4; A.warn = 0.95; c.G.audio.play('meteorIn'); },
  tick(c, dt) {
    const { G, e, A, H } = c, P = bpal(e);
    e.castK = Math.min(1, A.t / 0.3);
    faceTo(e, H.pos.x, H.pos.z, 5, dt);
    while (A.fired < A.n && A.t >= A.wind + A.fired * 0.38) {
      const p = predict(H, 0.25);
      G.world.poly.clampInside(p, 0.6);
      G.hazards.blast(p.x, p.z, 1.9, A.warn, Math.round(e.type.dmg * 0.8 * e.dmgMul), P, {
        fire: false, lava: false, debris: 'rock', owner: e,
        onBoom: (g, b) => { g.fx.debris('bit', { x: b.x, y: 0.5, z: b.z }, 8, { speed: 5, up: 6, scale: 0.14, life: 2 }); g.fx.glow({ x: b.x, y: 1.0, z: b.z }, 2.0, P.main, 0.2, 0.9); },
      });
      // a bone streaks down from above the marked spot
      G.fx.add.emit(p.x, 12, p.z, 0, -12, 0, A.warn, 0.35, 0.1, [...P.core, 0.8], null, SHAPE.glow, CURVE.in || CURVE.out);
      A.fired++;
    }
    return A.t >= A.wind + A.n * 0.38 + 0.4;
  },
};

// ------------------------------------------------------------------------------ the world
export const WORLD = {
  id: 'gravewind', n: 9, ready: true, pack: 'w9', name: 'Gravewind Hollow', tag: 'Haunted graveyard',
  blurb: 'Tombstones and dead trees in a violet fog, ghost lanterns burning cold. Ghosts blink in beside you, skeleton archers never miss twice, and the gargoyles only look like stone.',
  color: '#b7a8ff',
  top: ['#1e1e2a', '#2a2a3a', '#3a3a4e', '#5a5a6e'],
  cliff: { a: '#3e3e4a', b: '#2e2e3a', moss: '#3a3050', deep: '#100e18', vein: '#a890ff', lip: '#5e5e6e' },
  grass: [[0.04, 0.045, 0.085], [0.05, 0.055, 0.1], [0.04, 0.06, 0.08], [0.06, 0.055, 0.11], [0.035, 0.05, 0.09]],
  tip: [0.38, 0.55, 1.0], density: 0.55,
  obstacles: [
    ['W9_DeadTree', 1.2, 'tall shroom', 1.0], ['W9_Angel', 0.8, 'tall'], ['W9_Crypt', 0.9, 'block'], ['W9_Tombs', 1.3, 'short'],
    ['W9_Tombstone', 1.2, 'short small'], ['W9_BonePile', 1.0, 'rock'], ['W9_GraveRock', 0.8, 'rock small'], ['W9_LampPost', 0.7, 'crystal low'],
  ],
  edge: [['W9_Tombstone', 0.14, 'rock'], ['W9_GraveRock', 0.12, 'rock'], ['W9_Fence', 0.18], ['W9_Candles', 0.18], ['W9_BonePile', 0.06, 'rock'], ['W9_DeadTree', 0.04, 'tall'], ['W9_LampPost', 0.04, 'tall']],
  lowEdge: 'W9_Candles',
  poolEdge: [['W9_Candles', 0.3], ['W9_Tombstone', 0.25, 'rock'], ['W9_BonePile', 0.2, 'rock'], ['W9_Fence', 0.25]],
  inner: [['W9_Candles', 0.4], ['W9_Bones', 0.4], ['W9_Fence', 0.2]],
  crystals: ['W9_SoulSpire', 'W9_Tusk'],
  rocks: ['W9_GraveRock'],
  portalStone: 'W9_Gatepost',
  braziers: 0, enemyRim: [0.3, 0.85, 0.9],
  cracks: { decal: 'sigil', color: [0.2, 0.12, 0.55], color2: [0.1, 0.45, 0.4], n: 2, alpha: 0.6, motes: [0.5, 0.45, 1.2], embers: false },
  pool: { kind: 'crystal', deep: [0.003, 0.01, 0.012], surf: [0.02, 0.07, 0.07], glow: [0.3, 1.2, 0.95], bank: '#14131e' },
  layouts: ['ruins', 'scatter', 'pillars', 'wall', 'gate', 'puddles', 'diamond', 'center', 'pond', 'ring', 'lanes', 'corridor'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.004, 0.003, 0.01], mid: [0.014, 0.012, 0.03], n1: [0.12, 0.1, 0.3], n2: [0.2, 0.08, 0.25], n3: [0.06, 0.16, 0.24], glow: [0.5, 0.45, 0.8] },
  fog: 0x0c0a1a, env: { lo: [0.05, 0.04, 0.1], hi: [0.12, 0.1, 0.26], key: [0.55, 0.5, 1.0], fill: [0.2, 0.45, 0.5] },
  light: { hemi: [0x8e86d0, 0x2a2440, 2.1], moon: [0xcfd0ff, 2.3], back: [0x5ff0d0, 0.7], lantern: 0x8ff4e8 },
  clouds: [[[0.05, 0.04, 0.1], [0.03, 0.07, 0.09]], [[0.04, 0.03, 0.08], [0.02, 0.05, 0.07]], [[0.03, 0.025, 0.06], [0.015, 0.04, 0.05]]],
  weather: { a: [0.6, 0.5, 1.2], b: [0.45, 1.1, 1.0], rise: 0.15, sway: 0.9, size: 1.1 },
  roster: { w9ghost: [1, 3], w9bat: [2, 2], w9archer: [3, 1.8], w9gargoyle: [4, 1.2] },
  elites: ['w9gargoyle', 'w9ghost', 'w9archer'],
  bosses: [
    { name: 'THE LICH', model: 'w9lich', hp: 3600, scale: 1.6, summon: ['w9archer', 'w9ghost', 'w9ghost'],
      phases: [['spiral', 'spikes', 'w9souls', 'w9blink', 'summon'], ['spiral', 'spikes', 'w9souls', 'w9blink', 'fan', 'summon']] },
    { name: 'THE BONE DRAGON', model: 'w9dragon', hp: 14500, scale: 2.1, final: true, summon: ['w9ghost', 'w9archer', 'w9bat'],
      phases: [['breath', 'charge', 'leap', 'w9bones', 'w9graves', 'w9gust', 'summon'], ['breath', 'charge', 'leap', 'w9bones', 'w9graves', 'w9gust', 'spiral', 'summon']] },
  ],
  foes: ['Ghosts', 'Skeleton Archers', 'Bats', 'Gargoyles'],
  foeInfo: [['Ghosts', 'Fade out, then claw you from right beside you.'], ['Skeleton Archers', 'Mark a lane and shoot. A second arrow leads your run.'],
    ['Bats', 'Flit about, then dive through the lane they mark.'], ['Gargoyles', 'Stone until you come close. Then they leap onto you.']],
};
