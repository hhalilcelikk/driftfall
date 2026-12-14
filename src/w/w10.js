import * as THREE from 'three';
import { PAL, explode } from '../combat.js';
import { DECAL, SHAPE, CURVE } from '../vfx.js';
import { clamp, lerp, rand, TAU, angleDamp } from '../util.js';
import { laneDist } from '../hazards.js';
import { RED, RED2, base, pal, aimYaw, shoot, spotNear } from '../foes.js';
import { predict, faceTo, landSpot, bpal } from '../bosses.js';

// =====================================================================================
//  World 10, VOIDHEART: shattered black rock in the heart of the void.
//  Monsters: Void Eyes (drifting beam lanes), Shadow Stalkers (blink in, marked slash),
//  Star Wraiths (rotating rings of star orbs), Rift Spawners (rooted, spit stalkers).
//  Bosses: THE VOID HERALD (rifts fire beams across the island, blinks behind you) and
//  THE DEVOURER (gravity well, collapsing arena, falling stars).
// =====================================================================================

export const PALS = {
  w10void: { core: [1.8, 1.25, 1.85], main: [1.25, 0.22, 1.2], dark: [0.07, 0.015, 0.09], hex: '#ffb8f4' },
  w10star: { core: [1.5, 1.3, 2.0], main: [0.7, 0.4, 1.55], dark: [0.05, 0.03, 0.14], hex: '#d8c4ff' },
};
const VIOLET = [0.62, 0.34, 1.5], VIOLET2 = [1.1, 0.9, 1.9];

const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
// which of the six wedges (from offset off) a bearing falls in
const secOf = (a, off, S) => (((Math.floor((a - off) / S)) % 6) + 6) % 6;
const rel = (list, d) => { const i = list ? list.indexOf(d) : -1; if (i >= 0) list.splice(i, 1); return d; };
// release a decal and forget it (decals kept in a list are also released when the owner dies)
const drop = (G, list, d) => { if (!d) return; rel(list, d); G.fx.releaseDecal(d); };

// ------------------------------------------------------------------ monsters
export const TYPES = {
  w10stalker: { ...base, key: 'w10stalker', cost: 1.3, root: 'W10_Stalker', hp: 36, speed: 3.7, radius: 0.55, scale: 1.3, dmg: 9, hitH: 1.3, tele: 0.8, fall: 0.38, landR: 1.3,
    ai: 'w10stalk', pose: 'w10stalker', pal: 'w10void', parts: ['Body', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'], bits: 'bit', chunks: 'chitin', splat: [0.1, 0.012, 0.13, 0.8],
    zones(e, zones) { if (e.state === 'mark') zones.push([e.pos.x, e.pos.z, 3.7]); } },
  w10eye: { ...base, key: 'w10eye', cost: 2.2, root: 'W10_Eye', hp: 66, speed: 2.4, radius: 0.8, scale: 1.25, dmg: 13, hitH: 2.2, float: true, ghost: true, tele: 0.85, landR: 1.5, shadowR: 1.1,
    ai: 'w10gaze', pose: 'w10eye', pal: 'w10void', xp: [0, 2], gold: 0.18, parts: ['Eye', 'Cage'], chunks: 'crystal', splat: [0.1, 0.012, 0.13, 0.8] },
  w10wraith: { ...base, key: 'w10wraith', cost: 2.4, root: 'W10_Wraith', hp: 56, speed: 3.0, radius: 0.7, scale: 1.25, dmg: 10, hitH: 2.3, float: true, ghost: true, tele: 0.85, landR: 1.5, shadowR: 1.0,
    ai: 'w10orbit', pose: 'w10wraith', pal: 'w10star', xp: [0, 2], gold: 0.18, parts: ['Body', 'Star', 'ArmL', 'ArmR'], chunks: 'crystal', splat: [0.06, 0.03, 0.14, 0.8], tint: [0.45, 0.3, 1.0] },
  w10rift: { ...base, key: 'w10rift', cost: 4.5, root: 'W10_Rift', hp: 240, speed: 0, radius: 1.05, scale: 1.2, dmg: 12, hitH: 2.2, tele: 1.0, fall: 0.45, shake: 0.25, landR: 2.4, mass: 99, shadowR: 1.8, cast: true,
    big: true, ai: 'w10rift', pose: 'w10rift', pal: 'w10void', xp: [1, 2], gold: 0.6, parts: ['Core', 'Shards', 'Body'], bits: 'crystal', chunks: 'rock', splat: [0.1, 0.012, 0.13, 0.8] },
  // bosses (hp comes from WORLD.bosses)
  w10herald: { ...base, key: 'w10herald', root: 'W10_Herald', hp: 1, speed: 2.4, radius: 1.5, scale: 1.15, dmg: 18, hitH: 3.2, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w10void',
    mass: 8, shadowR: 2.4, cast: false, big: true, float: true, pose: 'w10herald', parts: ['Body', 'WingL', 'WingR', 'ArmL', 'ArmR', 'Halo'] },
  w10devourer: { ...base, key: 'w10devourer', root: 'W10_Devourer', hp: 1, speed: 1.7, radius: 1.6, scale: 1.05, dmg: 18, hitH: 3.6, tele: 1.3, fall: 0.5, shake: 0.5, landR: 3.5, pal: 'w10void',
    mass: 8, shadowR: 3.0, cast: true, big: true, pose: 'w10devourer', parts: ['Body', 'Jaw', 'Halo', 'ArmA', 'ArmB', 'ArmC', 'ArmD', 'ArmE', 'ArmF'] },
};

// ------------------------------------------------------------------ behaviours
// a free spot behind the hero (against the way it is running), a few metres off
function stalkerDest(E) {
  const G = E.G, H = G.hero, W = G.world;
  const sp = Math.hypot(H.vel.x, H.vel.z);
  const back = sp > 0.8 ? Math.atan2(-H.vel.z, -H.vel.x) : rand(0, TAU);
  for (let i = 0; i < 16; i++) {
    const a = back + rand(-1, 1) * (i < 8 ? 0.7 : 1.6), r = rand(2.9, 3.9);
    const x = H.pos.x + Math.cos(a) * r, z = H.pos.z + Math.sin(a) * r;
    if (W.poly.contains(x, z) && W.poly.nearest(x, z).d > 1.2 && !W.obstacleAt(x, z, 0.9)) return { x, z };
  }
  return spotNear(E, 3, 4.5);
}

export const AI = {
  // blinks in behind the hero, marks an arc in front of it, then slashes
  w10stalk(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx, P = pal(e);
    let speed = 0;
    const markStart = () => {
      e.state = 'mark'; e.t = 0;
      e.yaw0 = aimYaw(e, H); e.facing = e.yaw0;
      e.decal = fx.decal(DECAL.sector, e.pos.x, e.pos.z, 2.8, { color: RED, color2: RED2, manual: true, rot: e.yaw0, p: [0.8, 0, 0, 0], pull: 0.9, gain: 0.5 });
      G.audio.play('warn', 0.8);
    };
    if (e.state === 'chase') {
      e.blinkK = 1;
      speed = T.speed * (e.elite ? 1.15 : 1);
      if (e.atkCd <= 0 && !H.dead && dP < 13) {
        if (dP > 4.2) {
          e.state = 'out'; e.t = 0; e.dest = stalkerDest(E);
          G.audio.play('dash', 0.6);
          fx.smoke({ x: e.pos.x, y: 1.0, z: e.pos.z }, 6, { size: 0.9, spread: 0.4, rise: 1.4, life: 0.8, opacity: 0.6, color: [0.04, 0.01, 0.06] });
        } else { speed = 0; markStart(); }
      }
    } else if (e.state === 'out') {
      e.blinkK = 1 - clamp(e.t / 0.3, 0, 1);
      if (e.dest && Math.random() < 0.7) fx.motes({ x: e.dest.x, y: 0.2, z: e.dest.z }, 1, P.main, { radius: 0.5, rise: 1.6, life: 0.5, size: 0.07 });
      if (e.t >= 0.3) {
        if (e.dest) { e.pos.x = e.dest.x; e.pos.z = e.dest.z; }
        fx.burst({ x: e.pos.x, y: 1.0, z: e.pos.z }, 12, P.main, { speed: 4, life: 0.4, size: 0.1 });
        fx.smoke({ x: e.pos.x, y: 0.9, z: e.pos.z }, 4, { size: 0.8, spread: 0.3, rise: 1.2, life: 0.7, opacity: 0.55, color: [0.04, 0.01, 0.06] });
        e.state = 'in'; e.t = 0; e.facing = aimYaw(e, H);
      }
    } else if (e.state === 'in') {
      e.blinkK = clamp(e.t / 0.22, 0, 1);
      e.facing = aimYaw(e, H);
      if (e.t >= 0.22) { e.blinkK = 1; markStart(); }
    } else if (e.state === 'mark') {
      e.facing = e.yaw0;
      if (e.decal) { e.decal.u.uAge.value = Math.min(1, e.t / 0.7); e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); }
      if (e.t >= 0.7) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        fx.slash({ x: e.pos.x, y: 0.9, z: e.pos.z }, e.yaw0, { arc: 1.6, radius: 2.8, color: P.main, core: P.core, dur: 0.1, linger: 0.16 });
        G.audio.play('slash', 0.9);
        const dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z;
        if (!H.dead && Math.hypot(dx, dz) < 2.8 + 0.15 && Math.abs(wrap(Math.atan2(dx, dz) - e.yaw0)) < 0.8) H.hurt(Math.round(T.dmg * 1.0 * e.dmgMul), e.pos);
        e.state = 'slash'; e.t = 0;
      }
    } else if (e.state === 'slash') {
      if (e.t >= 0.5) { e.state = 'chase'; e.t = 0; e.atkCd = rand(3.0, 4.2); }
    }
    const d = E._move(e, dt, speed);
    e.touchCd = (e.touchCd || 0) - dt;
    if (e.state === 'chase' && e.touchCd <= 0 && e.lift <= 0.2 && e.stun <= 0 && d < e.radius + H.radius + 0.05 && H.hurt(Math.round(T.dmg * 0.6 * e.dmgMul), e.pos)) e.touchCd = 1.4;
    E._place(e, dt, speed / T.speed);
  },

  // drifts at range, stares at the hero: a lane is marked, then a beam fires down it
  w10gaze(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx, P = pal(e);
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    let speed = 0;
    if (e.state === 'chase') {
      e.facing = angleDamp(e.facing, aimYaw(e, H), 4, dt);
      speed = dP > 11 ? T.speed : dP < 6.5 ? -T.speed * 0.9 : T.speed * 0.5;
      e.steer = dP < 11 && dP > 6 ? e.orbit * 1.1 : 0;
      if (e.atkCd <= 0 && dP < 16 && !H.dead) {
        e.state = 'aim'; e.t = 0; e.steer = 0;
        const n = e.elite ? 3 : 1, yaw0 = aimYaw(e, H);
        e.lanes = [];
        for (let i = 0; i < n; i++) {
          const yaw = yaw0 + (i - (n - 1) / 2) * 0.42;
          const mid = { x: e.pos.x + Math.sin(yaw) * 9, z: e.pos.z + Math.cos(yaw) * 9 };
          const dec = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: 9, sz: 0.85, pull: 1.0, gain: 0.55 });
          e.lanes.push({ yaw, dec });
        }
        G.audio.play('warn');
      }
    } else if (e.state === 'aim') {
      const mid = e.lanes[(e.lanes.length - 1) >> 1];
      e.facing = angleDamp(e.facing, mid.yaw, 14, dt);
      for (const L of e.lanes) L.dec.u.uAge.value = Math.min(1, e.t / 0.95);
      if (Math.random() < 0.7) fx.add.emit(e.pos.x + Math.sin(e.facing) * 0.5 + rand(-0.2, 0.2), 2.2 + rand(-0.3, 0.3), e.pos.z + Math.cos(e.facing) * 0.5 + rand(-0.2, 0.2), 0, 0, 0, 0.25, 0.1, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.95) {
        for (const L of e.lanes) {
          fx.releaseDecal(L.dec);
          G.hazards.beams.add(e.pos.x + Math.sin(L.yaw) * 0.6, e.pos.z + Math.cos(L.yaw) * 0.6, L.yaw, 18, 0.9, P, 0.32, 2.1);
          if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, L.yaw, 18) < 0.45 + H.radius * 0.6) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
        }
        e.lanes = null;
        G.audio.play('beam'); G.shake(0.12);
        e.state = 'fire'; e.t = 0;
      }
    } else if (e.state === 'fire') {
      if (e.t >= 0.45) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.6, 3.4); }
    }
    E._move(e, dt, speed);
    E._place(e, dt, 0.4);
  },

  // circles at range; charges a star, then sends rings of orbs, each one turned from the last
  w10orbit(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx, P = pal(e);
    e.orbit = e.orbit || (Math.random() < 0.5 ? -1 : 1);
    let speed = 0;
    if (e.state === 'chase') {
      e.facing = angleDamp(e.facing, aimYaw(e, H), 4, dt);
      speed = dP > 10 ? T.speed : dP < 6.5 ? -T.speed * 0.9 : T.speed * 0.6;
      e.steer = dP < 10 && dP > 6 ? e.orbit * 1.3 : 0;
      if (e.atkCd <= 0 && dP < 15 && !H.dead) {
        e.state = 'charge'; e.t = 0; e.steer = 0; e.shots = 0; e.base0 = aimYaw(e, H);
        e.decal = fx.telegraph(e.pos.x, e.pos.z, 1.7, 1, RED, RED2, true);
        G.audio.play('warn', 0.8);
      }
    } else if (e.state === 'charge') {
      const n = e.elite ? 8 : 6, bursts = e.elite ? 3 : 2;
      e.facing = angleDamp(e.facing, e.base0, 6, dt);
      if (e.decal) { e.decal.u.uAge.value = Math.min(1, e.t / 0.75); e.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); }
      if (e.shots === 0 && Math.random() < 0.8) fx.add.emit(e.pos.x + Math.sin(e.facing) * 0.7 + rand(-0.4, 0.4), 1.9 + rand(-0.4, 0.4), e.pos.z + Math.cos(e.facing) * 0.7 + rand(-0.4, 0.4), 0, 0, 0, 0.3, 0.1, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.inout);
      while (e.shots < bursts && e.t >= 0.75 + e.shots * 0.55) {
        if (e.decal) { fx.releaseDecal(e.decal); e.decal = null; }
        const off = e.base0 + e.shots * (TAU / n) * 0.5;
        for (let i = 0; i < n; i++) shoot(E, e, off + (i / n) * TAU, 5.6, 1, 1.9, 0.36);
        fx.glow({ x: e.pos.x, y: 1.9, z: e.pos.z }, 1.5, P.main, 0.15, 0.6);
        G.audio.play('orb');
        e.shots++;
      }
      if (e.shots >= bursts && e.t >= 0.75 + bursts * 0.55 - 0.2) { e.state = 'chase'; e.t = 0; e.atkCd = rand(2.4, 3.2); }
    }
    E._move(e, dt, speed);
    E._place(e, dt, 0.4);
  },

  // rooted tear in the world: pulses, then a stalker steps out (at most two of its own alive)
  w10rift(E, e, dt, dP) {
    const G = E.G, H = G.hero, T = e.type, fx = G.fx;
    e.facing = 0;
    e.kids = (e.kids || []).filter(k => k.alive);
    if (e.state === 'chase') {
      e.spawnCd = (e.spawnCd ?? rand(1.6, 2.6)) - dt;
      const total = E.list.filter(x => x.type.key === 'w10stalker').length;
      if (e.spawnCd <= 0 && !H.dead) {
        if (e.kids.length >= (e.elite ? 3 : 2) || total >= 6) e.spawnCd = 0.6;
        else {
          e.state = 'open'; e.t = 0;
          const q = E._near(e.pos, 4.2);
          const sp = Math.hypot(q.x - e.pos.x, q.z - e.pos.z) < 2.0 ? E._spot(e.pos, 3.2) : q;
          e.kids.push(E.spawn('w10stalker', sp.x, sp.z, 0));
          e.decals = e.decals || [];
          e.decals.push(fx.decal(DECAL.ring, e.pos.x, e.pos.z, 2.6, { color: VIOLET, color2: VIOLET2, manual: true, p: [0.05, 0, 0, 0], pull: 0.8, gain: 0.5 }));
          G.audio.play('warn', 0.7);
        }
      }
    } else if (e.state === 'open') {
      const k = clamp(e.t / 0.85, 0, 1);
      for (const d of e.decals || []) d.u.uAge.value = k;
      if (Math.random() < 0.8) fx.add.emit(e.pos.x + rand(-0.6, 0.6), 2.0 + rand(-1, 1), e.pos.z + rand(-0.3, 0.3), 0, 0.5, 0, 0.35, 0.12, 0.02, [...pal(e).core, 1], null, SHAPE.glow, CURVE.inout);
      if (e.t >= 0.85) {
        for (const d of e.decals || []) fx.releaseDecal(d);
        e.decals = [];
        fx.shock({ x: e.pos.x, y: 0.1, z: e.pos.z }, 2.6, pal(e).main, { life: 0.3, thick: 0.08, color2: pal(e).core });
        fx.light(e.pos.x, 2, e.pos.z, pal(e).main, 3, 6, 0.25);
        e.state = 'chase'; e.t = 0; e.spawnCd = rand(4.4, 5.4);
      }
    }
    E._move(e, dt, 0);
    E._place(e, dt, 0);
    void T;
  },
};

// ------------------------------------------------------------------ poses
const set = (o, x, y, z) => { if (o) o.rotation.set(x, y, z); };
// shrink in and out while blinking (and give the drop-in squash back afterwards)
function blinkScale(e) {
  const k = e.blinkK;
  if (k !== undefined && (k < 1 || e.blinkOn)) {
    e.model.scale.setScalar(e.scale * Math.max(0.02, k));
    e.blinkOn = k < 1;
  }
}
export const POSES = {
  w10stalker(E, e, run) {
    const p = e.parts, ph = e.phase, t = E.G.time + e.wob;
    let armL = -Math.sin(ph) * 0.5 * run - 0.1, armR = Math.sin(ph) * 0.5 * run - 0.1, lean = 0.28 * Math.min(1, run);
    if (e.state === 'mark') { const k = clamp(e.t / 0.7, 0, 1); armR = -2.75 * k; armL = -0.5 * k; lean = -0.2 * k; }
    else if (e.state === 'slash') { const s = clamp(e.t / 0.12, 0, 1), r = 1 - clamp((e.t - 0.2) / 0.3, 0, 1); armR = lerp(-2.75, 0.5, s) * r; armL = -0.2 * r; lean = lerp(-0.2, 0.5, s) * r; }
    set(p.LegL, Math.sin(ph) * 0.75 * run, 0, 0); set(p.LegR, -Math.sin(ph) * 0.75 * run, 0, 0);
    set(p.ArmL, armL, 0, 0.1); set(p.ArmR, armR, 0, -0.1);
    if (p.Body) { p.Body.rotation.set(lean, 0, Math.sin(ph) * 0.06 * run); p.Body.position.y = e.base.Body.y + Math.abs(Math.cos(ph)) * 0.05 * run; }
    if (p.Head) p.Head.rotation.set(-lean * 0.5, Math.sin(t * 1.1) * 0.2, 0);
    blinkScale(e);
  },
  w10eye(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const aim = e.state === 'aim' ? clamp(e.t / 0.95, 0, 1) : 0, fire = e.state === 'fire' ? 1 - clamp(e.t / 0.3, 0, 1) : 0;
    if (p.Cage) { p.Cage.rotation.set(Math.sin(t * 0.9) * 0.08, t * (0.6 + aim * 4), 0); p.Cage.scale.setScalar(1 + 0.08 * aim - 0.1 * fire); }
    if (p.Eye) { p.Eye.rotation.set(Math.sin(t * 0.7) * 0.1, 0, 0); p.Eye.scale.setScalar(1 + 0.2 * aim + 0.25 * fire); p.Eye.position.y = e.base.Eye.y + Math.sin(t * 38) * 0.012 * aim; }
  },
  w10wraith(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const k = e.state === 'charge' ? clamp(e.t / 0.75, 0, 1) : 0;
    if (p.Star) { p.Star.rotation.set(0, 0, t * (1.2 + k * 9)); p.Star.scale.setScalar(1 + 0.9 * k); }
    set(p.ArmL, -1.0 * k + Math.sin(t * 2) * 0.06, 0, 0.55 * k);
    set(p.ArmR, -1.0 * k + Math.sin(t * 2 + 1) * 0.06, 0, -0.55 * k);
    if (p.Body) p.Body.rotation.set(0.06 * Math.sin(t * 1.3) - 0.1 * k, Math.sin(t * 0.8) * 0.12, Math.sin(t * 1.1) * 0.05);
  },
  w10rift(E, e) {
    const p = e.parts, t = E.G.time + e.wob;
    const k = e.state === 'open' ? clamp(e.t / 0.85, 0, 1) : 0;
    if (p.Core) { const s = 1 + 0.05 * Math.sin(t * 3) + 0.4 * k * k; p.Core.scale.set(s, s, s); }
    if (p.Shards) p.Shards.rotation.set(0, t * (0.7 + k * 3), 0);
    e.facing = 0;
  },
  w10herald(E, e) {
    const p = e.parts, t = E.G.time + e.wob, rage = e.boss && e.boss.rage;
    const wind = e.state === 'slamWind' ? clamp(e.t / 0.95, 0, 1) : 0, cast = e.castK || 0;
    const flap = Math.sin(t * (rage ? 2.6 : 1.8)) * 0.17 + wind * 0.35 + cast * 0.3;
    set(p.WingL, 0, -cast * 0.2, flap); set(p.WingR, 0, cast * 0.2, -flap);
    set(p.ArmL, -cast * 1.3 - wind * 0.8 + Math.sin(t * 1.3) * 0.05, 0, 0.1); set(p.ArmR, -cast * 1.3 - wind * 0.8 + Math.sin(t * 1.3 + 1) * 0.05, 0, -0.1);
    if (p.Body) { p.Body.position.y = e.base.Body.y + Math.sin(t * 1.4) * 0.1; p.Body.rotation.set(-cast * 0.1, Math.sin(t * 0.6) * 0.06, 0); }
    if (p.Halo) p.Halo.rotation.set(0, 0, t * (rage ? 1.5 : 0.7));
    blinkScale(e);
  },
  w10devourer(E, e, run) {
    const p = e.parts, t = E.G.time + e.wob, rage = e.boss && e.boss.rage;
    const wind = e.state === 'slamWind' ? clamp(e.t / 0.95, 0, 1) : 0, cast = e.castK || 0;
    ['ArmA', 'ArmB', 'ArmC', 'ArmD', 'ArmE', 'ArmF'].forEach((n, i) => {
      const ph = e.phase * 0.9 + i * 1.05;
      set(p[n], Math.sin(ph) * 0.1 * (0.3 + run) + Math.sin(t * 1.3 + i) * 0.04, Math.sin(ph + 1) * 0.12 * (0.3 + run), Math.cos(ph) * 0.06 + cast * 0.05);
    });
    if (p.Jaw) p.Jaw.rotation.set(0.08 + Math.sin(t * 1.2) * 0.05 + cast * 0.55 + wind * 0.3, 0, 0);
    if (p.Body) { const b = 1 + 0.02 * Math.sin(t * 1.6) + 0.03 * cast; p.Body.scale.set(b, b, b); p.Body.rotation.set(-0.04 * cast, Math.sin(t * 0.5) * 0.03, 0); }
    if (p.Halo) { p.Halo.rotation.set(0, t * (rage ? 0.9 : 0.5), 0); p.Halo.position.y = e.base.Halo.y + Math.sin(t * 1.1) * 0.12; }
  },
};

export const ON_DEATH = {};

// ------------------------------------------------------------------ boss moves
const arenaOf = G => {
  const P = G.world.poly, isl = G.world.isl;
  return { cx: P.cx, cz: P.cz, rx: (isl && isl.rx) || 10, rz: (isl && isl.rz) || 12 };
};
// a ring of three gaps (>= 1.2 m wide at any radius it reaches) that waits at the maw, then rolls out
function voidRing(c, hold, reach) {
  const { e } = c, b = rand(0, TAU);
  const gaps = [b, b + TAU / 3 + rand(-0.2, 0.2), b + (2 * TAU) / 3 + rand(-0.2, 0.2)];
  return c.E.brain.rings.add({ x: e.pos.x, z: e.pos.z, r0: e.radius, speed: 5.5, max: reach, w: 0.45, gaps, gapW: c.rage ? 0.44 : 0.5, dmg: Math.round(e.type.dmg * 0.8 * e.dmgMul), pal: bpal(e), hold });
}

export const MOVES = {
  // rifts tear open around the edge of the island and fire beams across it, one after another
  w10rifts: {
    weight: () => 1.3,
    start(c) {
      const { G, e, A } = c;
      A.n = c.rage ? 6 : 4; A.every = c.rage ? 0.55 : 0.65; A.wind = c.rage ? 0.85 : 1.0;
      A.lanes = []; A.decals = []; A.opened = 0; A.base = rand(0, TAU);
      const ar = arenaOf(G);
      A.pts = [];
      for (let i = 0; i < A.n; i++) {
        const a = A.base + (i / A.n) * TAU + rand(-0.25, 0.25);
        const q = new THREE.Vector3(ar.cx + Math.cos(a) * ar.rx * 0.8, 0, ar.cz + Math.sin(a) * ar.rz * 0.8);
        G.world.poly.clampInside(q, 1.4);
        A.pts.push(q);
      }
      // shuffle so the sequence does not just go round
      for (let i = A.pts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [A.pts[i], A.pts[j]] = [A.pts[j], A.pts[i]]; }
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = Math.min(1, A.t / 0.3);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      while (A.opened < A.n && A.t >= A.opened * A.every + 0.2) {
        const q = A.pts[A.opened++];
        const tgt = predict(H, 0.3);
        const yaw = Math.atan2(tgt.x - q.x, tgt.z - q.z), len = Math.min(34, Math.hypot(tgt.x - q.x, tgt.z - q.z) + 12);
        const mid = { x: q.x + Math.sin(yaw) * len / 2, z: q.z + Math.cos(yaw) * len / 2 };
        const dec = fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: yaw + Math.PI / 2, sx: len / 2, sz: 0.85, pull: 1.0, gain: 0.55 });
        const rd = fx.decal(DECAL.sigil, q.x, q.z, 1.7, { color: P.main, color2: P.core, manual: true, pull: 0.8, gain: 0.7 });
        A.decals.push(dec, rd);
        A.lanes.push({ x: q.x, z: q.z, yaw, len, t0: A.t, dec, rd, fired: false });
        fx.flare({ x: q.x, y: 1.6, z: q.z }, 2.2, P.core, 0.4, 0.9);
        fx.glow({ x: q.x, y: 1.4, z: q.z }, 2.6, P.main, 0.9, 0.6);
        G.audio.play('warn', 0.8);
      }
      for (const L of A.lanes) {
        if (L.fired) {
          continue;
        }
        const age = (A.t - L.t0) / A.wind;
        L.dec.u.uAge.value = Math.min(1, age);
        L.rd.u.uAge.value = 0.6;
        if (Math.random() < 0.7) fx.add.emit(L.x + rand(-0.4, 0.4), rand(0.5, 3.2), L.z + rand(-0.4, 0.4), 0, 0.6, 0, 0.35, 0.12, 0.02, [...P.core, 1], null, SHAPE.glow, CURVE.inout);
        if (age >= 1) {
          L.fired = true; L.tFire = A.t;
          drop(G, A.decals, L.dec); drop(G, A.decals, L.rd);
          G.hazards.beams.add(L.x, L.z, L.yaw, L.len, 1.3, P, 0.35, 1.2);
          fx.flare({ x: L.x, y: 1.2, z: L.z }, 3, P.core, 0.2, 1);
          fx.light(L.x, 1.5, L.z, P.main, 4, 8, 0.25);
          G.audio.play('beam', 0.9); G.shake(0.12);
          if (!H.dead && laneDist(H.pos.x, H.pos.z, L.x, L.z, L.yaw, L.len) < 0.5 + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), { x: L.x, z: L.z });
        }
      }
      return A.opened >= A.n && A.lanes.every(L => L.fired) && A.t >= A.lanes[A.lanes.length - 1].tFire + 0.5;
    },
    zones(A, e, zones, lanes) { if (A.lanes) for (const L of A.lanes) if (!L.fired) lanes.push([L.x, L.z, L.yaw, L.len, 1.6]); },
  },

  // blinks out, reappears behind the hero (the spot is marked) and sends a gapped ring
  w10blink: {
    weight: d => (d > 4.5 ? 1.2 : 0.8),
    noMove: () => true,
    start(c) { const { G, A } = c; A.phase = 'out'; A.pt = 0; G.audio.play('dash'); },
    tick(c, dt) {
      const { G, E, e, A, H } = c, fx = G.fx, P = bpal(e);
      A.pt += dt;
      if (A.phase === 'out') {
        e.blinkK = 1 - clamp(A.pt / 0.5, 0, 1);
        e.castK = 1 - e.blinkK;
        if (Math.random() < 0.8) fx.smoke({ x: e.pos.x, y: 1.5, z: e.pos.z }, 2, { size: 1.2, spread: 0.8, rise: 1.2, life: 0.8, opacity: 0.5, color: [0.05, 0.01, 0.07] });
        if (A.pt >= 0.5) {
          e.landed = false;
          // behind the hero, seen from the herald: the hero ends up between it and its old spot
          const dir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z);
          if (dir.lengthSq() < 1) dir.set(0, 0, 1);
          dir.normalize();
          const q = landSpot(G.world, H.pos.x + dir.x * 4.6, H.pos.z + dir.z * 4.6, e.radius);
          A.to = q; A.R = Math.max(2.6, e.radius + 0.7);
          A.decal = fx.telegraph(q.x, q.z, A.R, 1, RED, RED2, true);
          e.pos.set(q.x, 0, q.z); e.vel.set(0, 0, 0);
          A.dur = c.rage ? 0.95 : 1.1;
          A.phase = 'gone'; A.pt = 0;
          G.audio.play('warn');
        }
        return false;
      }
      if (A.phase === 'gone') {
        e.blinkK = 0;
        if (A.decal) A.decal.u.uAge.value = Math.min(1, A.pt / A.dur);
        if (Math.random() < 0.9) fx.motes({ x: A.to.x, y: 0.2, z: A.to.z }, 1, P.main, { radius: A.R * 0.7, rise: 2.4, life: 0.6, size: 0.07 });
        if (A.pt >= A.dur) {
          fx.releaseDecal(A.decal); A.decal = null;
          e.landed = true; e.blinkK = 0.05; e.facing = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
          fx.shock({ x: A.to.x, y: 0.1, z: A.to.z }, A.R * 1.2, P.main, { life: 0.35, thick: 0.1, color2: P.core });
          fx.dust(A.to, 12, A.R * 0.6, { size: 0.9, speed: 5, opacity: 0.35, life: 0.7 });
          G.shake(0.4); G.audio.play('land', 1.4);
          if (!H.dead && Math.hypot(H.pos.x - A.to.x, H.pos.z - A.to.z) < A.R + H.radius * 0.3) H.hurt(Math.round(e.type.dmg * 1.1 * e.dmgMul), A.to);
          A.next = voidRing(c, 0.8, e.radius + 7.5);
          A.phase = 'appear'; A.pt = 0;
        }
        return false;
      }
      // reappearing: the ring waits at its feet (gaps showing), then rolls out
      e.blinkK = clamp(0.05 + A.pt / 0.3, 0, 1);
      e.castK = Math.max(0, 1 - A.pt / 0.8);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      if (A.pt >= 0.8 && A.next && A.next.hold <= 0) { G.shake(0.3); A.next = null; }
      return A.pt >= 1.3;
    },
    cleanup(c) { const { e } = c; e.blinkK = 1; if (e.alive) e.landed = true; },
    zones(A, e, zones) { if (A.to && A.phase === 'gone') zones.push([A.to.x, A.to.z, (A.R || 3) + 0.9]); },
  },

  // the maw drags the hero in while gapped rings roll out: keep walking away, slip through the gaps
  w10gravity: {
    weight: d => (d > 6 ? 1.3 : 0.8),
    start(c) {
      const { G, e, A } = c;
      A.wind = 0.9; A.dur = c.rage ? 5.4 : 4.8; A.rings = c.rage ? 4 : 3; A.made = 0; A.decals = [];
      A.R = e.radius + 12;
      A.decals.push(G.fx.decal(DECAL.sigil, e.pos.x, e.pos.z, A.R, { color: VIOLET, color2: VIOLET2, manual: true, pull: 0.5, gain: 0.35, alpha: 0.6 }));
      G.audio.play('roar');
    },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = Math.min(1, A.t / 0.5);
      faceTo(e, H.pos.x, H.pos.z, 3, dt);
      if (A.decals[0]) A.decals[0].u.uAge.value = clamp(A.t / A.wind, 0, 1) * 0.6 + 0.2;
      if (A.t < A.wind) {
        if (Math.random() < 0.9) fx.motes({ x: e.pos.x, y: 0.3, z: e.pos.z }, 1, P.main, { radius: A.R * 0.6, rise: 0.4, life: 0.8, size: 0.08 });
        return false;
      }
      const T = A.t - A.wind;
      if (T < A.dur) {
        // the pull: a gentle drag toward the maw, always weaker than walking away
        const dx = e.pos.x - H.pos.x, dz = e.pos.z - H.pos.z, d = Math.hypot(dx, dz) || 1;
        if (!H.dead && d < A.R) {
          const k = clamp(T / 0.6, 0, 1) * (0.55 + 0.45 * clamp(1 - d / A.R, 0, 1));
          H.knock.x += dx / d * 21 * k * dt; H.knock.z += dz / d * 21 * k * dt;
        }
        if (Math.random() < 0.9) {
          const a = rand(0, TAU), rr = rand(A.R * 0.4, A.R);
          fx.implode({ x: e.pos.x + Math.cos(a) * rr * 0.3, y: 1.2, z: e.pos.z + Math.sin(a) * rr * 0.3 }, 2, P.main, rr * 0.5, 0.5);
        }
        // the maw itself bites
        if (!H.dead && d < e.radius * 0.8 + H.radius) H.hurt(Math.round(e.type.dmg * 1.1 * e.dmgMul), e.pos);
        // gapped rings, one after another
        while (A.made < A.rings && T >= A.made * 1.7) {
          A.next = voidRing(c, 0.8, e.radius + 8);
          A.made++;
          G.audio.play('warn', 0.8);
        }
        return false;
      }
      if (A.decals[0]) { drop(G, A.decals, A.decals[0]); }
      return T >= A.dur + 0.4;
    },
    zones(A, e, zones) { zones.push([e.pos.x, e.pos.z, e.radius + 1.6]); },
  },

  // the arena splits into six wedges; all but one collapse, then the safe path shifts one wedge over
  w10collapse: {
    weight: () => 1.0,
    start(c) {
      const { G, e, A, H } = c;
      A.S = TAU / 6; A.off = rand(0, TAU); A.rounds = c.rage ? 4 : 3; A.every = c.rage ? 1.6 : 1.75; A.wind = c.rage ? 1.05 : 1.2;
      A.next = 0; A.act = []; A.decals = []; A.dir = Math.random() < 0.5 ? -1 : 1; A.safe = -1; A.cx = e.pos.x; A.cz = e.pos.z;
      A.start0 = secOf(Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z), A.off, A.S);
      G.audio.play('roar');
    },
    sectorYaw(A, i) { return A.off + (i + 0.5) * A.S; },
    tick(c, dt) {
      const { G, E, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = 1;
      const R = 16;
      while (A.next < A.rounds && A.t >= 0.4 + A.next * A.every) {
        // the first safe wedge is the one the hero stands in; each round the safe path moves one wedge along
        A.safe = A.next === 0 ? A.start0 : (A.safe + A.dir + 6) % 6;
        const rd = { t0: A.t, safe: A.safe, decs: [], done: false };
        for (let i = 0; i < 6; i++) {
          const yaw = MOVES.w10collapse.sectorYaw(A, i);
          const safe = i === A.safe;
          const d = fx.decal(DECAL.sector, A.cx, A.cz, R, safe
            ? { color: VIOLET, color2: VIOLET2, manual: true, rot: yaw, p: [A.S / 2 - 0.02, 0, 0, 0], pull: 0.6, gain: 0.25, alpha: 0.55 }
            : { color: RED, color2: RED2, manual: true, rot: yaw, p: [A.S / 2 - 0.02, 0, 0, 0], pull: 0.9, gain: 0.45 });
          if (safe) d.u.uAge.value = 0.7;
          rd.decs.push(d); A.decals.push(d);
        }
        A.act.push(rd); A.next++;
        G.audio.play('warn');
      }
      for (const rd of A.act) {
        if (rd.done) continue;
        const age = A.t - rd.t0, k = Math.min(1, age / A.wind);
        rd.decs.forEach((d, i) => { if (i !== rd.safe) d.u.uAge.value = k; });
        if (age >= A.wind) {
          rd.done = true;
          const dx = H.pos.x - A.cx, dz = H.pos.z - A.cz, d = Math.hypot(dx, dz);
          const hs = secOf(Math.atan2(dx, dz), A.off, A.S);
          for (let i = 0; i < 6; i++) {
            if (i === rd.safe) continue;
            const yaw = MOVES.w10collapse.sectorYaw(A, i);
            for (const rr of [4, 8, 12]) {
              const p = { x: A.cx + Math.sin(yaw) * rr, y: 0.2, z: A.cz + Math.cos(yaw) * rr };
              fx.shock(p, 2.2, P.main, { life: 0.35, thick: 0.1, color2: P.core });
              fx.dust(p, 5, 1.6, { size: 0.9, speed: 4, opacity: 0.4, life: 0.7 });
              fx.debris('rock', p, 3, { speed: 4, up: 6, scale: 0.2, life: 2 });
            }
            fx.lava(A.cx + Math.sin(yaw) * 7, A.cz + Math.cos(yaw) * 7, 3.4, 2.5, [1.3, 0.2, 1.1], [0.1, 0.01, 0.12]);
          }
          fx.light(A.cx, 2, A.cz, P.main, 6, 16, 0.3);
          G.shake(0.7); G.audio.play('land', 2.0);
          if (!H.dead && d > 0.2 && hs !== rd.safe) {
            // only a hero well inside a wedge is caught (the line between wedges is forgiving)
            const off = Math.abs(wrap(Math.atan2(dx, dz) - MOVES.w10collapse.sectorYaw(A, hs)));
            if (off < A.S / 2 - 0.03) H.hurt(Math.round(e.type.dmg * 1.2 * e.dmgMul), { x: A.cx, z: A.cz });
          }
          for (const dd of rd.decs) drop(G, A.decals, dd);
        }
      }
      void E;
      return A.next >= A.rounds && A.act.every(r => r.done) && A.t >= 0.4 + (A.rounds - 1) * A.every + A.wind + 0.5;
    },
    zones(A, e, zones) {
      for (const rd of A.act || []) {
        if (rd.done) continue;
        for (let i = 0; i < 6; i++) {
          if (i === rd.safe) continue;
          const yaw = A.off + (i + 0.5) * A.S;
          for (const d of [4, 8, 12]) zones.push([A.cx + Math.sin(yaw) * d, A.cz + Math.cos(yaw) * d, d * 0.42 + 0.6]);
        }
      }
    },
  },

  // stars fall from the void where the hero is walking; each lands in a marked circle
  w10stars: {
    weight: d => (d > 5 ? 1.1 : 0.9),
    start(c) { const { G, A } = c; A.n = c.rage ? 10 : 7; A.gap = c.rage ? 0.36 : 0.42; A.dur = c.rage ? 0.9 : 1.0; A.fired = 0; A.stars = []; A.decals = []; A.done = 0; G.audio.play('meteorIn'); },
    tick(c, dt) {
      const { G, e, A, H } = c, fx = G.fx, P = bpal(e);
      e.castK = Math.min(1, A.t / 0.3);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      while (A.fired < A.n && A.t >= 0.4 + A.fired * A.gap) {
        const p = predict(H, 0.3);
        p.x += rand(-1.3, 1.3); p.z += rand(-1.3, 1.3);
        G.world.poly.clampInside(p, 0.8);
        const d = fx.telegraph(p.x, p.z, 2.0, 1, RED, RED2, true);
        A.decals.push(d);
        A.stars.push({ p, d, t: 0, done: false });
        A.fired++;
      }
      for (const S of A.stars) {
        if (S.done) continue;
        S.t += dt;
        S.d.u.uAge.value = Math.min(1, S.t / A.dur);
        if (S.t > A.dur - 0.35) {
          const f = clamp((S.t - (A.dur - 0.35)) / 0.35, 0, 1), y = 18 * (1 - f);
          fx.glow({ x: S.p.x - 3 * (1 - f), y, z: S.p.z - 2 * (1 - f) }, 1.5, P.main, 0.06, 0.7);
          fx.add.emit(S.p.x - 3 * (1 - f), y, S.p.z - 2 * (1 - f), 0, 0, 0, 0.25, 0.5, 0.05, [...P.core, 0.9], null, SHAPE.glow, CURVE.out);
        }
        if (S.t >= A.dur) {
          S.done = true; A.done++;
          drop(G, A.decals, S.d);
          explode(G, S.p, 2.2, P, { fire: false, lava: false, debris: 'rock', shake: 0.5, light: 0.8, smoke: 0.6 });
          G.audio.play('boom', 0.8);
          if (!H.dead && Math.hypot(H.pos.x - S.p.x, H.pos.z - S.p.z) < 2.0 + H.radius * 0.35) H.hurt(Math.round(15 * e.dmgMul), S.p);
        }
      }
      return A.fired >= A.n && A.done >= A.n && A.t > 0.4 + A.n * A.gap + 0.3;
    },
    zones(A, e, zones) { if (A.stars) for (const S of A.stars) if (!S.done) zones.push([S.p.x, S.p.z, 2.9]); },
  },
};

// ------------------------------------------------------------------ the world
export const WORLD = {
  id: 'voidheart', n: 10, ready: true, pack: 'w10', name: 'Voidheart', tag: 'Shattered void rock',
  blurb: 'Shattered rock floating in the heart of the void, black monoliths humming with magenta runes. Eyes watch from the dark, stalkers blink in behind you, rifts spill monsters.',
  color: '#ff6bd8',
  top: ['#1a1020', '#26182e', '#3a2448', '#5a4068'],
  cliff: { a: '#2e2438', b: '#221a2a', moss: '#3a1a40', deep: '#0a060e', vein: '#ff50d0', lip: '#4e3e5e' },
  grass: [[0.035, 0.018, 0.06], [0.045, 0.022, 0.08], [0.04, 0.02, 0.07], [0.05, 0.026, 0.09], [0.03, 0.02, 0.07]],
  tip: [1.0, 0.18, 0.9], density: 0.5,
  obstacles: [['W10_Monolith', 1.5, 'tall short', 1.0], ['W10_ShardCluster', 1.4, 'tall crystal', 0.85], ['W10_Slab', 1.2, 'block short', 0.95], ['W10_VoidRock', 1.4, 'rock small', 1.0], ['W10_StarShard', 0.8, 'crystal small', 1.0]],
  edge: [['W10_VoidRock', 0.16, 'rock'], ['W10_StarShard', 0.16, 'tall'], ['W10_StarBloom', 0.2], ['W10_ShardCluster', 0.04, 'tall'], ['W10_Slab', 0.06, 'rock'], ['W10_VoidCrystal', 0.05, 'tall']],
  poolEdge: [['W10_StarShard', 0.4], ['W10_VoidRock', 0.3, 'rock'], ['W10_StarBloom', 0.3]],
  inner: [['W10_StarBloom', 0.5], ['W10_StarShard', 0.3], ['W10_VoidRock', 0.2, 'rock']],
  lowEdge: 'W10_StarBloom', rocks: ['W10_VoidRock', 'W10_Slab', 'W10_VoidRock', 'W10_Slab'],
  crystals: ['W10_VoidCrystal', 'W10_VoidCrystal'], portalStone: 'W10_Monolith', braziers: 0,
  enemyRim: [0.8, 0.22, 0.85],
  pool: { kind: 'crystal', deep: [0.003, 0.001, 0.01], surf: [0.05, 0.01, 0.08], glow: [1.5, 0.22, 1.3], bank: '#120a1a' },
  cracks: { decal: 'sigil', color: [1.2, 0.2, 1.05], color2: [1.7, 0.6, 1.5], n: 3, motes: [1.1, 0.3, 1.0], embers: 0.4 },
  layouts: ['center', 'pillars', 'ruins', 'diamond', 'wall', 'gate', 'scatter', 'ring', 'twinPools', 'puddles', 'lanes', 'pond'],
  bossLayouts: ['arena', 'arenaPools'],
  sky: { lo: [0.002, 0.001, 0.004], mid: [0.01, 0.003, 0.018], n1: [0.34, 0.04, 0.34], n2: [0.08, 0.03, 0.42], n3: [0.5, 0.06, 0.3], glow: [0.75, 0.15, 0.66] },
  fog: 0x07030c, env: { lo: [0.04, 0.02, 0.07], hi: [0.2, 0.06, 0.3], key: [0.9, 0.3, 0.9], fill: [0.3, 0.2, 0.8] },
  light: { hemi: [0xa07ad8, 0x20102e, 2.1], moon: [0xe0c8ff, 2.3], back: [0xff4fd0, 0.95], lantern: 0xff9be8 },
  clouds: [[[0.09, 0.015, 0.1], [0.03, 0.02, 0.14]], [[0.06, 0.012, 0.08], [0.02, 0.014, 0.1]], [[0.04, 0.01, 0.06], [0.015, 0.01, 0.07]]],
  weather: { a: [1.3, 0.4, 1.2], b: [1.0, 1.0, 1.4], rise: 0.1, sway: 0.5, size: 0.8 },
  roster: { w10stalker: [1, 3], w10eye: [2, 2], w10wraith: [3, 1.8], w10rift: [4, 1.3] },
  elites: ['w10eye', 'w10wraith', 'w10stalker'],
  bosses: [
    { name: 'THE VOID HERALD', model: 'w10herald', hp: 3500, scale: 1.6, summon: ['w10stalker', 'w10stalker', 'w10eye'],
      phases: [['sweep', 'spiral', 'rings', 'fan', 'w10rifts', 'w10blink', 'summon'], ['sweep', 'spiral', 'rings', 'fan', 'w10rifts', 'w10blink', 'summon']] },
    { name: 'THE DEVOURER', model: 'w10devourer', hp: 14500, scale: 2.1, final: true, summon: ['w10stalker', 'w10wraith', 'w10eye'],
      phases: [['rings', 'spiral', 'summon', 'w10stars', 'w10gravity', 'w10collapse'], ['rings', 'spiral', 'fan', 'summon', 'w10stars', 'w10gravity', 'w10collapse']] },
  ],
  foes: ['Void Eyes', 'Shadow Stalkers', 'Star Wraiths', 'Rift Spawners'],
  foeInfo: [['Void Eyes', 'Drift in the dark, mark a lane, then fire a beam down it.'], ['Shadow Stalkers', 'Blink in behind you, mark an arc, then slash.'],
    ['Star Wraiths', 'Circle at range and send turning rings of star orbs.'], ['Rift Spawners', 'Rooted tears that spit out stalkers. Destroy them.']],
};
