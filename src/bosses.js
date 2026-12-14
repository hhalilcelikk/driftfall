import * as THREE from 'three';
import { U_TIME } from './materials.js';
import { DECAL, SHAPE, CURVE } from './vfx.js';
import { PAL, explode } from './combat.js';
import { clamp, lerp, rand, pick, TAU, angleDamp, easeInOut } from './util.js';
import { laneDist } from './hazards.js';

// =====================================================================================
//  Boss brains. A boss runs one move at a time from its phase list; each move is a small
//  state machine with a readable warning (a red shape on the ground, a lane, a cone) and an
//  attack that forces the hero to move: leaps onto the hero, charges down a lane, aimed fans,
//  turning spirals, shockwave rings with gaps to slip through, meteors that walk after you,
//  and summons. Below half health the boss enrages: shorter warnings, more of everything,
//  and its second move list.
// =====================================================================================

export const RED = [1.3, 0.16, 0.5], RED2 = [1.7, 0.7, 1.2];
export const FIRE = [1.4, 0.35, 0.08], FIRE2 = [1.7, 0.9, 0.3];

// ------------------------------------------------------------------ gapped shockwave rings
const RING_VERT = `
varying vec2 vXZ;
void main() { vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FRAG = `
uniform float uR, uW, uMax, uGapW, uAlpha, uTime;
uniform vec4 uGaps;
uniform float uNGaps;
uniform vec3 uColor, uColor2;
varying vec2 vXZ;
float angDist(float a, float b) { float d = mod(a - b + 3.14159265, 6.2831853) - 3.14159265; return abs(d); }
void main() {
  float r = length(vXZ);
  float band = smoothstep(uW, uW * 0.35, abs(r - uR));
  float ang = atan(vXZ.y, vXZ.x);
  float open = 1.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNGaps) break;
    float g = i == 0 ? uGaps.x : i == 1 ? uGaps.y : i == 2 ? uGaps.z : uGaps.w;
    // soft gap edge measured in metres along the ring so it reads the same near and far
    float arc = (angDist(ang, g) - uGapW) * max(r * uMax, 0.5);
    open *= smoothstep(-0.05, 0.35, arc);
  }
  float core = smoothstep(uW * 0.45, 0.0, abs(r - uR));
  float flick = 0.85 + 0.15 * sin(uTime * 30.0 + r * 3.0);
  float a = band * open * uAlpha * flick;
  if (a < 0.004) discard;
  vec3 col = mix(uColor, uColor2, core);
  gl_FragColor = vec4(col * a * 0.9, 0.0);
}`;

class GapRings {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.pool = [];
    this.live = [];
  }
  _mesh() {
    let m = this.pool.pop();
    if (!m) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uR: { value: 1 }, uW: { value: 0.5 }, uMax: { value: 20 }, uGapW: { value: 0.4 }, uAlpha: { value: 1 }, uTime: U_TIME,
          uGaps: { value: new THREE.Vector4() }, uNGaps: { value: 3 }, uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
        },
        vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      });
      m = new THREE.Mesh(this.geo, mat);
      m.renderOrder = 3;
      m.frustumCulled = false;
    }
    this.scene.add(m);
    return m;
  }
  // a ring that grows from (x, z); gaps are angles (radians, atan2(dz, dx)) left open
  add({ x, z, r0, speed, max, w, gaps, gapW, dmg, pal, hold = 0 }) {
    const mesh = this._mesh();
    mesh.position.set(x, 0.06, z);
    mesh.scale.set(max + w, 1, max + w);
    const u = mesh.material.uniforms;
    u.uMax.value = max + w; u.uW.value = w; u.uGapW.value = gapW; u.uNGaps.value = gaps.length;
    u.uGaps.value.set(gaps[0] || 0, gaps[1] || 0, gaps[2] || 0, gaps[3] || 0);
    u.uColor.value.setRGB(...pal.main); u.uColor2.value.setRGB(...pal.core);
    // the mesh is scaled, so the shader's position is in units of (max + w): rescale in uniforms
    const ring = { mesh, x, z, r: r0, speed, max, w, gaps, gapW, dmg, hit: false, hold };
    this.live.push(ring);
    return ring;
  }
  update(dt, H, onHit) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      const S = g.max + g.w, u = g.mesh.material.uniforms;
      if (g.hold > 0) {
        // waiting at the boss's feet: harmless, pulsing, gaps already showing
        g.hold -= dt;
        u.uR.value = g.r / S; u.uW.value = g.w / S;
        u.uAlpha.value = 0.55 + 0.25 * Math.sin(U_TIME.value * 9);
        continue;
      }
      g.r += g.speed * dt;
      u.uR.value = g.r / S; u.uW.value = g.w / S;
      u.uAlpha.value = clamp((g.max - g.r) / 1.5, 0, 1);
      if (H && !g.hit && !H.dead && g.r < g.max - 1.0) {
        const dx = H.pos.x - g.x, dz = H.pos.z - g.z, d = Math.hypot(dx, dz);
        if (Math.abs(d - g.r) < g.w + H.radius * 0.45) {
          const a = Math.atan2(dz, dx);
          let open = false;
          for (const c of g.gaps) {
            const da = Math.abs(((a - c + Math.PI) % TAU + TAU) % TAU - Math.PI);
            // the hero's body must fit inside the gap
            if ((da - g.gapW) * Math.max(d, 0.5) < -H.radius * 0.5) { open = true; break; }
          }
          if (!open && onHit(g)) g.hit = true;
        }
      }
      if (g.r >= g.max) { this.scene.remove(g.mesh); this.pool.push(g.mesh); this.live.splice(i, 1); }
    }
  }
  drop(g) {
    const i = this.live.indexOf(g);
    if (i < 0) return;
    this.scene.remove(g.mesh); this.pool.push(g.mesh); this.live.splice(i, 1);
  }
  clear() {
    for (const g of this.live) { this.scene.remove(g.mesh); this.pool.push(g.mesh); }
    this.live.length = 0;
  }
}

// ------------------------------------------------------------------ helpers
export const predict = (H, lead) => new THREE.Vector3(H.pos.x + H.vel.x * lead, 0, H.pos.z + H.vel.z * lead);
export const faceTo = (e, x, z, k, dt) => { e.facing = angleDamp(e.facing, Math.atan2(x - e.pos.x, z - e.pos.z), k, dt); };

// distance a body of radius r can travel from p along dir before an obstacle or the rim
export function laneLength(W, p, dir, r, max) {
  let L = 0;
  const q = new THREE.Vector3();
  for (let s = 0.5; s <= max; s += 0.5) {
    q.set(p.x + dir.x * s, 0, p.z + dir.z * s);
    if (!W.poly.contains(q.x, q.z) || W.poly.nearest(q.x, q.z).d < r * 0.65) break;
    let hit = false;
    for (const c of W.colliders) if (Math.hypot(q.x - c.x, q.z - c.z) < c.r + r * 0.8) { hit = true; break; }
    if (hit) break;
    L = s;
  }
  return L;
}
// nearest spot a body of radius r fits at, near (x, z)
export function landSpot(W, x, z, r) {
  const q = new THREE.Vector3(x, 0, z);
  W.poly.clampInside(q, r * 0.7);
  for (let k = 0; k < 12; k++) {
    let bad = null;
    for (const c of W.colliders) if (Math.hypot(q.x - c.x, q.z - c.z) < c.r + r * 0.8) { bad = c; break; }
    if (!bad) break;
    const dx = q.x - bad.x, dz = q.z - bad.z, L = Math.hypot(dx, dz) || 1;
    q.x = bad.x + dx / L * (bad.r + r * 0.85); q.z = bad.z + dz / L * (bad.r + r * 0.85);
    W.poly.clampInside(q, r * 0.7);
  }
  return q;
}

// =====================================================================================
//  Moves. start(c) sets up; tick(c, dt) returns true when finished. c: { G, E, e, B, A, s, rage, H }
// =====================================================================================
export const MOVES = {
  // jump onto the hero's spot: the landing circle shows where; rings of orbs on impact
  leap: {
    weight: d => (d > 6 ? 1.6 : 0.8),
    start(c) {
      const { G, e, H, A, s } = c;
      // aims at where the hero stands now (a step ahead), so moving off the circle works
      const t = predict(H, 0.12);
      A.to = landSpot(G.world, t.x, t.z, e.radius);
      A.from = e.pos.clone();
      A.R = Math.max(Math.min(3.3, 2.0 * s), e.radius * 0.8 + 0.4);
      A.crouch = 0.5; A.air = c.rage ? 0.72 : 0.85;
      A.decal = G.fx.telegraph(A.to.x, A.to.z, A.R, 1, RED, RED2, true);
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, E, e, A, s, H } = c, fx = G.fx;
      const T = A.crouch + A.air;
      if (A.decal) A.decal.u.uAge.value = Math.min(1, A.t / T);
      if (A.t < A.crouch) { e.state = 'slamWind'; e.t = (A.t / A.crouch) * 0.95; faceTo(e, A.to.x, A.to.z, 8, dt); return false; }
      if (A.t < T) {
        const k = (A.t - A.crouch) / A.air;
        e.pos.lerpVectors(A.from, A.to, easeInOut(k));
        e.lift = Math.sin(Math.PI * k) * 5.5 * s;
        e.vel.set(0, 0, 0);
        e.state = 'slamWind'; e.t = 0.95;
        e.air = true;
        return false;
      }
      if (!A.landed) {
        A.landed = true; e.lift = 0; e.air = false; e.pos.copy(A.to);
        if (A.decal) { fx.releaseDecal(A.decal); A.decal = null; }
        E._slam(e, A.to, A.R, e.type.dmg * 1.4);
        // a loose ring of orbs: wide gaps to step between
        const n = c.rage ? 10 : 8, off = rand(0, TAU);
        for (let i = 0; i < n; i++) E.bossOrb(e, off + (i / n) * TAU, 5.4, 0.4);
        G.shake(0.6);
        e.state = 'slam'; e.t = 0;
      }
      e.state = 'slam'; e.t = A.t - T;
      return A.t > T + 0.55;
    },
  },

  // stare down a lane, then run it; enraged, it turns and charges again
  charge: {
    weight: d => (d > 4 ? 1.3 : 0.7),
    start(c) { c.A.left = c.rage ? 2 : 1; MOVES.charge.aim(c); },
    aim(c) {
      const { G, e, H, A, s } = c;
      const dir = new THREE.Vector3(H.pos.x - e.pos.x, 0, H.pos.z - e.pos.z);
      if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
      dir.normalize();
      A.dir = dir;
      A.L = Math.max(3, laneLength(G.world, e.pos, dir, e.radius, 22));
      A.wind = (c.rage ? 0.9 : 1.0) + Math.max(0, e.radius - 3) * 0.15 + (A.left < (c.rage ? 2 : 1) ? 0.15 : 0);
      A.run = 0; A.hit = false; A.phase = 'wind'; A.pt = 0;
      const mid = e.pos.clone().addScaledVector(dir, A.L / 2);
      if (A.decal) G.fx.releaseDecal(A.decal);
      A.decal = G.fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: Math.atan2(dir.x, dir.z) + Math.PI / 2, sx: A.L / 2 + e.radius * 0.5, sz: e.radius * 0.8, pull: 1.0, gain: 0.55 });
      G.audio.play('warn');
      void s;
    },
    tick(c, dt) {
      const { G, e, A, H, s } = c, fx = G.fx;
      A.pt += dt;
      if (A.phase === 'wind') {
        if (A.decal) A.decal.u.uAge.value = Math.min(1, A.pt / A.wind);
        e.facing = angleDamp(e.facing, Math.atan2(A.dir.x, A.dir.z), 10, dt);
        e.state = 'slamWind'; e.t = Math.min(0.95, A.pt / A.wind * 0.6);
        if (A.pt >= A.wind) { A.phase = 'run'; A.pt = 0; G.audio.play('roar'); }
        return false;
      }
      if (A.phase === 'run') {
        const v = (c.rage ? 19 : 16), step = Math.min(v * dt, A.L - A.run);
        e.pos.x += A.dir.x * step; e.pos.z += A.dir.z * step; A.run += step;
        e.vel.set(0, 0, 0);
        e.state = 'chase'; e.phase += dt * 14;
        if (Math.random() < 0.9) fx.dust({ x: e.pos.x, z: e.pos.z }, 2, e.radius * 0.6, { size: 0.9, speed: 3, opacity: 0.35, life: 0.6 });
        if (!A.hit && Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < e.radius * 0.75 + H.radius * 0.5) {
          if (H.hurt(Math.round(e.type.dmg * 1.3 * e.dmgMul), e.pos)) A.hit = true;
        }
        if (A.run >= A.L - 1e-3) {
          A.phase = 'stop'; A.pt = 0;
          if (A.decal) { fx.releaseDecal(A.decal); A.decal = null; }
          fx.shock(e.pos, 3 * s, PAL.enemy.main, { life: 0.35, thick: 0.1, color2: PAL.enemy.core });
          fx.dust(e.pos, 14, 1.4 * s, { size: 1.0, speed: 6, opacity: 0.4, life: 0.8 });
          G.shake(0.35); G.audio.play('land', 1.6);
          if (c.rage) { const n = 6, off = rand(0, TAU); for (let i = 0; i < n; i++) c.E.bossOrb(e, off + (i / n) * TAU, 5.2, 0.4); }
        }
        return false;
      }
      // stop: brief recovery, then another charge if enraged
      e.state = 'slam'; e.t = Math.min(0.5, A.pt);
      if (A.pt > 0.5) {
        A.left--;
        if (A.left > 0) { MOVES.charge.aim(c); return false; }
        return true;
      }
      return false;
    },
  },

  // bursts of orbs in a cone aimed at the hero: step sideways between bursts
  fan: {
    weight: () => 1,
    start(c) {
      const { G, e, H, A } = c;
      A.bursts = c.rage ? 4 : 3; A.n = c.rage ? 6 : 5; A.spread = 0.95; A.fired = 0; A.wind = c.rage ? 0.6 : 0.75;
      // aimed once: the cone on the ground is where the orbs will go, the whole time
      A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      A.decal = G.fx.decal(DECAL.sector, e.pos.x, e.pos.z, 11, { color: RED, color2: RED2, manual: true, rot: A.yaw, p: [A.spread / 2 + 0.06, 0, 0, 0], pull: 0.9, gain: 0.45 });
      G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A } = c;
      const yaw = A.yaw;
      e.facing = angleDamp(e.facing, yaw, 8, dt);
      e.castK = Math.min(1, A.t / 0.3);
      if (A.decal) { A.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); A.decal.u.uAge.value = Math.min(1, A.t / A.wind); }
      while (A.fired < A.bursts && A.t >= A.wind + A.fired * 0.42) {
        const v = c.rage ? 9.5 : 8.5;
        for (let i = 0; i < A.n; i++) {
          const a = yaw + (i / (A.n - 1) - 0.5) * A.spread + (A.fired % 2 ? A.spread / (A.n - 1) / 2 : 0);
          c.E.bossOrbYaw(e, a, v, 0.45);
        }
        G.audio.play('orb');
        A.fired++;
      }
      if (A.fired >= A.bursts && A.decal && A.t >= A.wind + (A.bursts - 1) * 0.42 + 0.35) { G.fx.releaseDecal(A.decal); A.decal = null; }
      return A.t >= A.wind + A.bursts * 0.42 + 0.25;
    },
  },

  // turning arms of orbs: keep to the space between the arms and drift with them
  spiral: {
    weight: d => (d < 10 ? 1 : 0.6),
    start(c) {
      const { A } = c;
      A.arms = 3; A.dir = Math.random() < 0.5 ? -1 : 1; A.rot = rand(0, TAU);
      A.dur = c.rage ? 3.4 : 3.0; A.acc = 0; A.wind = 0.7;
      c.G.audio.play('warn');
    },
    tick(c, dt) {
      const { G, e, A } = c;
      e.castK = Math.min(1, A.t / 0.3);
      if (A.t < A.wind) {
        if (Math.random() < 0.8) G.fx.add.emit(e.pos.x + rand(-1, 1), 2.2 + rand(-0.5, 0.5), e.pos.z + rand(-1, 1), 0, 0, 0, 0.3, 0.14, 0.02, [...PAL.enemy.core, 1], null, SHAPE.glow, CURVE.inout);
        return false;
      }
      if (A.t < A.wind + A.dur) {
        A.rot += A.dir * (c.rage ? 0.62 : 0.55) * dt;
        e.facing = angleDamp(e.facing, A.rot, 4, dt);
        A.acc += dt;
        while (A.acc >= (c.rage ? 0.2 : 0.18)) {
          A.acc -= c.rage ? 0.2 : 0.18;
          for (let k = 0; k < A.arms; k++) c.E.bossOrbYaw(e, A.rot + (k / A.arms) * TAU, 5.6, 0.4);
          if (Math.random() < 0.3) G.audio.play('orb', 0.5);
        }
        return false;
      }
      return A.t >= A.wind + A.dur + 0.3;
    },
  },

  // stomps: shockwave rings that cover the island, each with gaps to stand in
  rings: {
    weight: d => (d < 12 ? 1.1 : 0.7),
    start(c) {
      const { G, e, A } = c;
      // two rings (three enraged), well apart; they only reach part-way across the island
      A.n = c.rage ? 3 : 2; A.fired = 0; A.wind = c.rage ? 0.8 : 0.9; A.base = rand(0, TAU); A.every = c.rage ? 1.6 : 1.8;
      A.reach = e.radius + 6.5;
      G.audio.play('warn');
      // a thin line on the ground shows how far the rings go: beyond it is safe
      A.decal = G.fx.decal(DECAL.ring, e.pos.x, e.pos.z, A.reach, { color: RED, color2: RED2, manual: true, p: [0.025, 0, 0, 0], pull: 0.6, gain: 0.35, alpha: 0.7 });
      A.decal.u.uAge.value = 0.35;
      // the first ring waits at the boss's feet through the wind-up, gaps showing
      A.next = MOVES.rings.make(c, A.wind);
    },
    // a ring with three gaps, nudged a little from the last one; it holds for `hold` seconds
    make(c, hold) {
      const { G, e, A } = c;
      A.base += rand(0.3, 0.45) * (A.made % 2 ? -1 : 1);
      A.made = (A.made || 0) + 1;
      const base = A.base;
      const gaps = [base, base + TAU / 3 + rand(-0.2, 0.2), base + (2 * TAU) / 3 + rand(-0.2, 0.2)];
      void G;
      return c.E.brain.rings.add({ x: e.pos.x, z: e.pos.z, r0: e.radius, speed: 5.5, max: A.reach, w: 0.45, gaps, gapW: c.rage ? 0.44 : 0.5,
        dmg: Math.round(e.type.dmg * 0.8 * e.dmgMul), pal: PAL[e.type.pal] || PAL.enemy, hold });
    },
    tick(c, dt) {
      const { G, e, A, s } = c;
      while (A.fired < A.n && A.t >= A.wind + A.fired * A.every) {
        // this ring rolls out; the next one appears at the boss's feet
        A.fired++;
        A.next = A.fired < A.n ? MOVES.rings.make(c, A.every) : null;
        G.fx.shock(e.pos, 2.6 * s, PAL.enemy.main, { life: 0.3, thick: 0.1, color2: PAL.enemy.core });
        G.fx.dust(e.pos, 12, 1.2 * s, { size: 0.9, speed: 6, opacity: 0.4, life: 0.8 });
        G.shake(0.3); G.audio.play('land', 1.6);
        e.state = 'slam'; e.t = 0;
      }
      if (A.fired === 0) { e.state = 'slamWind'; e.t = (A.t / A.wind) * 0.95; }
      else { e.state = 'slam'; e.t = (A.t - A.wind) % A.every * 0.6; }
      // the last ring has run its course
      const done = A.t >= A.wind + (A.n - 1) * A.every + (A.reach - e.radius) / 5.5 + 0.2;
      if (done && A.decal) { G.fx.releaseDecal(A.decal); A.decal = null; }
      return done;
    },
  },

  // meteors that land where the hero is standing, one after another
  meteorWalk: {
    weight: d => (d > 5 ? 1.1 : 0.8),
    start(c) { const { A } = c; A.n = c.rage ? 8 : 6; A.fired = 0; A.wind = 0.4; c.G.audio.play('meteorIn'); },
    tick(c, dt) {
      const { G, e, A, H } = c;
      e.castK = Math.min(1, A.t / 0.3);
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      while (A.fired < A.n && A.t >= A.wind + A.fired * 0.34) {
        const p = predict(H, 0.25);
        G.world.poly.clampInside(p, 0.6);
        const d = G.fx.telegraph(p.x, p.z, 2.0, 1, FIRE, FIRE2, true);
        c.E.brain.timed.push({ t: 0, at: 0.62, p, d, dmg: Math.round(16 * e.dmgMul), owner: e });
        A.fired++;
      }
      return A.t >= A.wind + A.n * 0.34 + 0.4;
    },
  },

  // calls the island's monsters in
  summon: {
    weight: (d, c) => (c.E.list.length < 9 && (c.B.summons || 0) < (c.B.final ? 6 : 4) ? 0.8 : 0),
    start(c) { c.B.summons = (c.B.summons || 0) + 1; c.G.audio.play('roar'); },
    tick(c, dt) {
      const { G, E, e, A, B, H } = c;
      e.castK = Math.sin(Math.PI * clamp(A.t / 1.1, 0, 1));
      faceTo(e, H.pos.x, H.pos.z, 6, dt);
      if (!A.fired && A.t >= 0.55) {
        A.fired = 1;
        G.fx.shock(e.pos, 4 * c.s, PAL.enemy.main, { life: 0.5, thick: 0.08, color2: PAL.enemy.core });
        const list = B.cfg.summon || ['mite'];
        const n = (B.final ? 5 : 3) + (c.rage ? 1 : 0);
        for (let i = 0; i < n; i++) { const q = E._spot(H.pos, rand(4.5, 7.5)); E.spawn(list[i % list.length], q.x, q.z, 0.2 + i * 0.1); }
      }
      return A.t >= 1.1;
    },
  },
};

// ------------------------------------------------------------------ moves of the later worlds
export const bpal = e => PAL[e.type.pal] || PAL.enemy;

// lines of crystal spikes burst out of the ground toward the hero
MOVES.spikes = {
  weight: d => (d < 14 ? 1.1 : 0.7),
  start(c) { const { A } = c; A.wind = 0.45; A.volleys = c.rage ? 2 : 1; c.G.audio.play('warn'); },
  // one volley: lines fanning out from the boss; step into the space between two lines
  volley(c, yaw, n) {
    const { G, e } = c, spread = 0.62;
    for (let i = 0; i < n; i++) {
      G.hazards.spikes.line(e.pos.x, e.pos.z, yaw + (i - (n - 1) / 2) * spread, 17, { step: 1.3, wind: 0.8, delay: 0.045, dmg: Math.round(e.type.dmg * 0.9 * e.dmgMul), r: 0.78, start: e.radius + 0.6, owner: e });
    }
    G.fx.shock(e.pos, 2.4 * c.s, bpal(e).main, { life: 0.3, thick: 0.1, color2: bpal(e).core });
    G.audio.play('land', 1.4); G.shake(0.25);
  },
  tick(c, dt) {
    const { e, A, H } = c;
    e.castK = Math.min(1, A.t / 0.3);
    faceTo(e, H.pos.x, H.pos.z, 8, dt);
    if (!A.fired && A.t >= A.wind) {
      A.fired = 1;
      A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
      MOVES.spikes.volley(c, A.yaw, 3);
    }
    // enraged: once the first volley has burst, a second one lands in its gaps
    // (step back onto the spent lines)
    if (A.volleys > 1 && A.fired === 1 && A.t >= A.wind + 1.1) { A.fired = 2; MOVES.spikes.volley(c, A.yaw, 2); }
    return A.t >= A.wind + (A.volleys > 1 ? 2.6 : 1.6);
  },
};

// a laser that turns across the island: the cone on the ground shows its sweep
MOVES.sweep = {
  weight: () => 1.2,
  start(c) {
    const { G, e, A, H } = c;
    A.wind = c.rage ? 0.85 : 1.0; A.dur = c.rage ? 2.6 : 2.3; A.arc = c.rage ? Math.PI * 1.05 : Math.PI * 0.75;
    A.dir = Math.random() < 0.5 ? -1 : 1;
    const aim = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    A.yaw0 = aim - A.dir * A.arc / 2;
    A.len = 22;
    A.decal = G.fx.decal(DECAL.sector, e.pos.x, e.pos.z, A.len, { color: RED, color2: RED2, manual: true, rot: aim, p: [A.arc / 2, 0, 0, 0], pull: 0.7, gain: 0.35 });
    const mid = { x: e.pos.x + Math.sin(A.yaw0) * A.len / 2, z: e.pos.z + Math.cos(A.yaw0) * A.len / 2 };
    A.lane = G.fx.decal(DECAL.strip, mid.x, mid.z, 1, { color: RED, color2: RED2, manual: true, rot: A.yaw0 + Math.PI / 2, sx: A.len / 2, sz: 0.7, pull: 1.0, gain: 0.55 });
    G.audio.play('warn');
  },
  tick(c, dt) {
    const { G, e, A, H } = c;
    e.castK = 1;
    if (A.t < A.wind) {
      const k = A.t / A.wind;
      if (A.decal) A.decal.u.uAge.value = k;
      if (A.lane) A.lane.u.uAge.value = k;
      e.facing = angleDamp(e.facing, A.yaw0, 6, dt);
      return false;
    }
    if (A.decal) { G.fx.releaseDecal(A.decal); A.decal = null; }
    if (A.lane) { G.fx.releaseDecal(A.lane); A.lane = null; }
    const k = clamp((A.t - A.wind) / A.dur, 0, 1);
    const yaw = A.yaw0 + A.dir * A.arc * k;
    e.facing = yaw;
    if (!A.beam) { A.beam = G.hazards.beams.add(e.pos.x, e.pos.z, yaw, A.len, 1.1, bpal(e), 99, 1.4); A.beam.hold = true; G.audio.play('beam'); }
    A.beam.x = e.pos.x + Math.sin(yaw) * e.radius * 0.5; A.beam.z = e.pos.z + Math.cos(yaw) * e.radius * 0.5; A.beam.yaw = yaw;
    if (Math.random() < 0.6) {
      const d = rand(2, A.len);
      G.fx.spark({ x: e.pos.x + Math.sin(yaw) * d, y: 0.3, z: e.pos.z + Math.cos(yaw) * d }, 2, bpal(e).main, { speed: 4, up: 3, size: 0.05, life: 0.3 });
    }
    if (!H.dead && laneDist(H.pos.x, H.pos.z, e.pos.x, e.pos.z, yaw, A.len) < 0.6 + H.radius * 0.6) H.hurt(Math.round(e.type.dmg * 0.9 * e.dmgMul), e.pos);
    if (k >= 1) {
      if (A.beam) { A.beam.hold = false; A.beam.life = A.beam.t + 0.25; A.beam = null; }
      return A.t >= A.wind + A.dur + 0.3;
    }
    return false;
  },
};

// dives into the ground, runs under it and erupts where the hero is standing
MOVES.burrow = {
  weight: d => (d > 4 ? 1.4 : 1),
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
      // a churning line of rubble races toward the hero
      const tx = H.pos.x - e.pos.x, tz = H.pos.z - e.pos.z, L = Math.hypot(tx, tz) || 1, v = Math.min(L, 13 * dt);
      e.pos.x += tx / L * v; e.pos.z += tz / L * v;
      G.world.poly.clampInside(e.pos, e.radius * 0.7);
      if (Math.random() < 0.9) fx.dust(e.pos, 2, 0.6, { size: 0.9, speed: 2, opacity: 0.45, life: 0.5 });
      if (Math.random() < 0.4) fx.embers({ x: e.pos.x, y: 0.2, z: e.pos.z }, 2, bpal(e).main, 0.5, 1.4);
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
        G.hazards.burn(A.to.x, A.to.z, A.R * 0.7, 3.5, Math.round(e.type.dmg * 0.5 * e.dmgMul));
        G.shake(0.7);
        A.phase = 'rise'; A.pt = 0;
      }
      return false;
    }
    e.sink = 1 - clamp(A.pt / 0.3, 0, 1);
    return A.pt >= 0.8;
  },
};

// a cone of fire that slowly follows the hero
MOVES.breath = {
  weight: d => (d < 10 ? 1.3 : 0.6),
  start(c) {
    const { G, e, A, H } = c;
    A.wind = c.rage ? 0.9 : 1.0; A.dur = c.rage ? 1.6 : 1.3; A.half = 0.45; A.len = 8.5;
    A.yaw = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    A.decal = G.fx.decal(DECAL.sector, e.pos.x, e.pos.z, A.len, { color: RED, color2: RED2, manual: true, rot: A.yaw, p: [A.half, 0, 0, 0], pull: 0.9, gain: 0.45 });
    G.audio.play('warn');
  },
  tick(c, dt) {
    const { G, e, A, H } = c, fx = G.fx;
    const want = Math.atan2(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    if (A.t < A.wind) {
      A.yaw = angleDamp(A.yaw, want, 1.5, dt);
      e.facing = A.yaw;
      if (A.decal) { A.decal.u.uAge.value = A.t / A.wind; A.decal.mesh.rotation.y = A.yaw; A.decal.mesh.position.set(e.pos.x, 0.04, e.pos.z); }
      e.castK = A.t / A.wind;
      return false;
    }
    if (A.decal) { fx.releaseDecal(A.decal); A.decal = null; }
    if (!A.roared) { A.roared = true; G.audio.play('roar'); }
    A.yaw = angleDamp(A.yaw, want, c.rage ? 0.6 : 0.45, dt);
    e.facing = A.yaw;
    e.castK = 1;
    const P = bpal(e);
    for (let i = 0; i < 5; i++) {
      const a = A.yaw + rand(-A.half, A.half) * 0.8, sp = rand(9, 13);
      const ox = e.pos.x + Math.sin(A.yaw) * e.radius, oz = e.pos.z + Math.cos(A.yaw) * e.radius;
      fx.add.emit(ox, 1.3, oz, Math.sin(a) * sp, rand(-0.5, 0.8), Math.cos(a) * sp, A.len / sp, 0.5, 1.6, [...P.core, 1], [...P.main, 0.6], SHAPE.flame, CURVE.out);
    }
    const dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z, d = Math.hypot(dx, dz);
    const off = Math.abs(((Math.atan2(dx, dz) - A.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI);
    if (!H.dead && d < A.len + H.radius && (off < A.half || d < e.radius + 1)) H.hurt(Math.round(e.type.dmg * 0.7 * e.dmgMul), e.pos);
    return A.t >= A.wind + A.dur + 0.25;
  },
};

// =====================================================================================
//  The brain: picks moves, walks the boss between them, enrages at half health
// =====================================================================================
export class BossBrain {
  constructor(E) {
    this.E = E;
    this.G = E.G;
    this.MOVES = MOVES;
    this.rings = new GapRings(E.G.scene);
    this.timed = [];
  }
  init(e, cfg) {
    e.boss = { name: cfg.name, final: !!cfg.final, cfg, act: null, cd: 2.0, rage: false, last: null, summons: 0 };
  }
  update(e, dt) {
    const G = this.G, E = this.E, H = G.hero, B = e.boss, T = e.type;
    const s = e.scale / T.scale;
    if (!B.rage && e.hp < e.maxHp * 0.5) {
      B.rage = true;
      G.hud.toast(B.name, 'enraged');
      for (const m of e.mats) m.userData.uniforms.uGlowBoost.value = 2.4;
      G.fx.shock(e.pos, 5 * s, bpal(e).main, { life: 0.6, thick: 0.1, color2: bpal(e).core });
      G.audio.play('roar');
    }
    const c = { G, E, e, B, A: B.act, s, rage: B.rage, H };
    e.castK = 0;
    let speed = 0;
    if (B.act) {
      B.act.t += dt;
      const done = MOVES[B.act.kind].tick(c, dt);
      if (done) this.end(e);
    } else {
      // between moves the boss walks at the hero; touching it hurts
      B.cd -= dt;
      speed = T.speed * (B.rage ? 1.3 : 1);
      e.state = 'chase';
      if (B.cd <= 0 && e.stun <= 0 && H && !H.dead) this.begin(e, c);
    }
    // a move can hold the boss off the ground (noMove) or set its run animation (run)
    const M = B.act ? MOVES[B.act.kind] : null;
    const held = B.act && (B.act.kind === 'leap' || (B.act.kind === 'burrow' && B.act.phase !== 'dive' && B.act.phase !== 'rise') || (M && M.noMove && M.noMove(B.act, e)));
    if (!held) {
      const d = E._move(e, dt, B.act ? 0 : speed);
      if (!B.act && H && d < e.radius * 0.8 + H.radius) H.hurt(Math.round(T.dmg * e.dmgMul), e.pos);
    }
    const run = M && M.run ? M.run(B.act, e) : null;
    E._place(e, dt, run != null ? run : B.act && B.act.kind === 'charge' && B.act.phase === 'run' ? 1.2 : Math.hypot(e.vel.x, e.vel.z) / T.speed);
    if (Math.random() < dt * 3) G.fx.embers({ x: e.pos.x, y: 2.5 * s, z: e.pos.z }, 1, bpal(e).main, 0.8 * s, 1.2);
  }
  begin(e, c) {
    const B = e.boss, H = this.G.hero;
    const list = (B.rage && B.cfg.phases[1]) || B.cfg.phases[0];
    const dP = Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z);
    let tot = 0;
    const opts = [];
    for (const k of list) {
      const M = MOVES[k];
      if (!M) continue;
      let w = M.weight(dP, c);
      if (k === B.last) w *= 0.25;
      if (w > 0) { opts.push([k, w]); tot += w; }
    }
    if (!opts.length) { B.cd = 0.5; return; }
    let r = Math.random() * tot, kind = opts[0][0];
    for (const [k, w] of opts) { r -= w; if (r <= 0) { kind = k; break; } }
    B.act = { kind, t: 0, fired: 0 };
    B.last = kind;
    c.A = B.act;
    MOVES[kind].start(c);
  }
  // start a given move now (tests and scripted moments)
  force(e, kind) {
    const B = e.boss, H = this.G.hero;
    if (B.act) this.end(e);
    const c = { G: this.G, E: this.E, e, B, A: null, s: e.scale / e.type.scale, rage: B.rage, H };
    B.act = { kind, t: 0, fired: 0 };
    B.last = kind;
    c.A = B.act;
    MOVES[kind].start(c);
  }
  // drop whatever the current move left on the ground
  cleanup(e) {
    const B = e.boss, fx = this.G.fx, A = B.act;
    if (!A) return;
    if (A.decal) fx.releaseDecal(A.decal);
    if (A.lane) fx.releaseDecal(A.lane);
    if (A.next && A.next.hold > 0) this.rings.drop(A.next);
    if (A.beam) { A.beam.hold = false; A.beam.life = A.beam.t + 0.2; }
    if (A.kind === 'leap' && !A.landed) { e.lift = 0; e.air = false; }
    if (A.kind === 'burrow') { e.lift = 0; e.sink = 0; if (e.alive) e.landed = true; }
    // moves of the later worlds keep any extra ground marks in A.decals, and may tidy up after themselves
    if (A.decals) { for (const d of A.decals) fx.releaseDecal(d); A.decals.length = 0; }
    const M = MOVES[A.kind];
    if (M && M.cleanup) { try { M.cleanup({ G: this.G, E: this.E, e, B, A, s: e.scale / e.type.scale, rage: B.rage, H: this.G.hero }); } catch (err) { console.error(err); } }
    B.act = null;
  }
  end(e) {
    const B = e.boss;
    this.cleanup(e);
    B.cd = rand(1.1, 1.6) * (B.rage ? 0.8 : 1);
    e.state = 'chase'; e.t = 0; e.castK = 0;
  }
  // the boss died: its pending meteors go too
  dropOwned(e) {
    const fx = this.G.fx;
    this.cleanup(e);
    for (let i = this.timed.length - 1; i >= 0; i--) if (this.timed[i].owner === e) { if (this.timed[i].d) fx.releaseDecal(this.timed[i].d); this.timed.splice(i, 1); }
    if (this.G.hazards) this.G.hazards.dropOwner(e);
  }
  // per frame, once: rings and delayed meteors
  updateHazards(dt) {
    const G = this.G, H = G.hero, fx = G.fx;
    this.rings.update(dt, H, g => H.hurt(g.dmg, { x: g.x, z: g.z }));
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const m = this.timed[i];
      m.t += dt;
      if (m.d) m.d.u.uAge.value = Math.min(1, m.t / (m.at + 0.35));
      if (m.t >= m.at) {
        this.E.hazards.push({ kind: 'meteor', owner: m.owner, p: m.p, t: 0, dur: 0.35, d: m.d, dmg: m.dmg });
        this.timed.splice(i, 1);
      }
    }
    void fx;
  }
  clear() {
    const fx = this.G.fx;
    this.rings.clear();
    for (const m of this.timed) if (m.d) fx.releaseDecal(m.d);
    this.timed.length = 0;
  }
}
