import * as THREE from 'three';
import { cloneRoot, rootGeometry } from './assets.js';
import { styleShared, makeMaterial } from './materials.js';
import { DECAL, Trail, SHAPE, CURVE, C } from './vfx.js';
import { PAL, explode, hitFx } from './combat.js';
import { rand, TAU, clamp, lerp, easeOutBack, easeOutCubic } from './util.js';

const _v = new THREE.Vector3();
const dirTo = (from, to) => _v.set(to.x - from.x, 0, to.z - from.z).normalize().clone();

// =====================================================================================
//  Shared area effects used by the auto abilities and the revive: frost bursts with ice
//  spikes, falling meteors with lava pools, arrow rain. (The aimed Q/E skills are gone.)
// =====================================================================================
// ice spikes that punch out of the ground (frost nova)
class Spikes {
  constructor(G) {
    this.G = G;
    const geo = rootGeometry(G.assets, 'IceShard');
    const mat = makeMaterial('crystal', { color: 0xbfe6ff });
    mat.userData.uniforms.uGlow.value = 0.9;
    this.mesh = new THREE.InstancedMesh(geo, mat, 64);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    G.scene.add(this.mesh);
    this.items = [];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
  }
  burst(c, R, n = 18) {
    for (let i = 0; i < n; i++) {
      if (this.items.length >= 64) this.items.shift();
      const a = (i / n) * TAU + rand(-0.15, 0.15), r = lerp(R * 0.35, R * 0.92, Math.sqrt(Math.random()));
      this.items.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, ry: rand(0, TAU), tx: Math.cos(a) * 0.35, tz: Math.sin(a) * 0.35, s: rand(0.55, 1.1) * (1.1 - r / R * 0.4), t: -r / R * 0.12 });
    }
  }
  update(dt) {
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.t > 1.5) { this.items.splice(i, 1); continue; }
      if (it.t < 0) continue;
      const grow = it.t < 0.12 ? easeOutBack(it.t / 0.12) : 1;
      const sink = it.t > 1.1 ? (it.t - 1.1) / 0.4 : 0;
      const s = it.s * Math.max(0.001, grow * (1 - sink * 0.6));
      this.e.set(it.tz * 0.6, it.ry, -it.tx * 0.6);
      this.q.setFromEuler(this.e);
      this.p.set(it.x, -sink * 0.6 * it.s, it.z);
      this.s.set(s, s * 1.3, s);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.items.length = 0; this.mesh.count = 0; }
}

export class Skills {
  constructor(G) {
    this.G = G;
    this.zones = [];
    this.meteors = [];
    this.trails = [];
    this.spikes = new Spikes(G);
    this.meteorPool = [];
    this.power = 1;
  }
  get area() { return 1; }

  // shared burst used by frost nova and the revive
  nova(p, R, pal, dmg, src = 'nova', freeze = false) {
    const G = this.G, fx = G.fx;
    fx.decal(DECAL.frost, p.x, p.z, R, { color: pal.main, color2: pal.core, life: 2.6, pull: 0.5, gain: 0.5 });
    fx.shock(p, R * 1.1, pal.main, { life: 0.45, thick: 0.08, color2: pal.core });
    fx.ring3D(p.x, p.z, { radius: R, height: 1.0, life: 0.45, color: pal.main, core: pal.core });
    fx.flare({ x: p.x, y: 1.0, z: p.z }, 2.2, pal.core, 0.14, 0.7);
    this.spikes.burst(p, R, 18);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU, q = { x: p.x + Math.cos(a) * R * 0.55, y: 0.2, z: p.z + Math.sin(a) * R * 0.55 };
      fx.pm.emit(q.x, q.y, q.z, Math.cos(a) * 2.2, rand(0.2, 0.6), Math.sin(a) * 2.2, rand(1.2, 1.8), 0.9, 2.0, [0.16, 0.24, 0.3, 0.16], null, SHAPE.puff, CURVE.inout, 1.5, -0.1, 0, rand(-0.5, 0.5));
    }
    fx.spark({ x: p.x, y: 0.8, z: p.z }, 28, pal.core, { speed: 10, up: 3, size: 0.045, life: 0.45, grav: 8 });
    fx.debris('ice', p, 10, { speed: 6, up: 6, scale: 0.2, life: 2.5 });
    fx.light(p.x, 1.6, p.z, pal.main, 8, 10, 0.35);
    G.world.grassWave(p.x, p.z, 1.3);
    G.shake(0.25);
    for (const e of G.enemies.queryRadius(p.x, p.z, R)) {
      if (freeze && e.alive) G.enemies.freeze(e, 2.4);
      if (dmg) G.dealDamage(e, dmg, src, { knock: 5, dir: dirTo(p, e.pos), pal });
      else G.enemies.push(e, dirTo(p, e.pos), 14);
    }
  }
  // frozen enemies burst into ice when they die (frost nova IV)
  shatterAt(p) {
    const G = this.G, fx = G.fx, pal = PAL.frost;
    fx.spark({ x: p.x, y: 0.8, z: p.z }, 10, pal.core, { speed: 7, up: 4, size: 0.045, life: 0.35 });
    fx.debris('ice', p, 4, { speed: 5, up: 5, scale: 0.16, life: 2 });
    fx.shock(p, 2.2, pal.main, { life: 0.3, thick: 0.08, color2: pal.core });
    this.spikes.burst(p, 1.6, 5);
    for (const e of G.enemies.queryRadius(p.x, p.z, 2.2)) G.dealDamage(e, 25 * this.power, 'frostNova', { knock: 3, dir: dirTo(p, e.pos), small: true, pal });
  }

  dropMeteor(to, delay, opts) {
    const G = this.G;
    G.fx.decal(DECAL.reticle, to.x, to.z, opts.R, { color: PAL.fire.main, color2: PAL.fire.core, life: 1.0 + delay, pull: 0.8, gain: (opts.scale || 1) < 1 ? 0.26 : 0.45 });
    let m = this.meteorPool.pop();
    if (!m) { m = cloneRoot(G.assets, 'Meteor'); styleShared(m, { cast: true, receive: false }); G.scene.add(m); }
    m.visible = false;
    m.scale.setScalar(opts.scale || 1);
    const from = new THREE.Vector3(to.x - 7, 24, to.z - 5);
    m.position.copy(from);
    this.meteors.push({ m, t: -0.05 - delay, dur: 0.95, from, to: to.clone(), ...opts });
  }
  _meteorImpact(M) {
    const G = this.G, p = M.to, R = M.R, pal = PAL.fire;
    explode(G, p, R, pal, { fire: true, lava: true, debris: 'rock', dome: true, shake: M.scale < 1 ? 0.8 : 1.8, light: 1.5 });
    G.fx.fire({ x: p.x, y: 0.4, z: p.z }, Math.round(14 * (M.scale || 1)), { size: 1.3 * (M.scale || 1), spread: R * 0.22, rise: 4.5, life: 1.5, hot: [1.5, 0.48, 0.1], heat: 0.22, opacity: 0.85 });
    G.fx.smoke({ x: p.x, y: 2.5, z: p.z }, 8, { size: 1.8, spread: 0.8, rise: 2.2, life: 2.4, opacity: 0.6, color: [0.025, 0.02, 0.022] });
    G.fx.debris('rock', p, 14, { speed: 8, up: 11, scale: 0.3, life: 5 });
    for (const e of G.enemies.queryRadius(p.x, p.z, R)) {
      G.dealDamage(e, M.dmg, M.src, { knock: 12, stun: 0.6, dir: dirTo(p, e.pos), pal });
      if (e.alive) G.enemies.burn(e, M.dmg * 0.08, 3, M.src);
    }
    if (M.lavaLife) this.zones.push({ kind: 'lava', p: p.clone(), r: R * M.lavaR, t: 0, life: M.lavaLife, tick: 0.3, acc: 0, src: M.src });
    G.hitstop(0.06);
    G.audio.play('boom');
  }

  // arrows that fall from the sky over an area; also used by the bow's volley and the barrage
  arrowRain(c, n, R, dmg, dur, src, fire = false, scale = 1.05) {
    const G = this.G, pal = fire ? PAL.fire : PAL.nature;
    const centerOf = typeof c === 'function' ? c : () => c;
    for (let i = 0; i < n; i++) {
      G.fx.after(rand(0, dur), () => {
        const cc = centerOf();
        const a = rand(0, TAU), r = Math.sqrt(Math.random()) * R;
        this.fallArrow(new THREE.Vector3(cc.x + Math.cos(a) * r, 0.35, cc.z + Math.sin(a) * r), dmg, src, fire, pal, scale);
      });
    }
  }
  fallArrow(tgt, dmg, src, fire, pal, scale = 1.05, hitR = 1.0, streak = false) {
    const G = this.G;
    const start = new THREE.Vector3(tgt.x + 2.4, 13, tgt.z - 1.6);
    const vel = tgt.clone().sub(start).multiplyScalar(1 / 0.24);
    G.proj.spawn({
      kind: 'fall', team: 'none', pos: start, vel, life: 3, pal, scale, y: start.y, streak,
      yaw: Math.atan2(vel.x, vel.z), tilt: Math.atan2(-vel.y, Math.hypot(vel.x, vel.z)),
      onLand: (p) => {
        G.fx.dust(p.pos, 2, 0.1, { size: 0.35, speed: 1.5, opacity: 0.3, life: 0.5 });
        if (streak) {
          // each barrage arrow pops a small ring so the rain reads even on the wide island view
          G.fx.glow({ x: p.pos.x, y: 0.3, z: p.pos.z }, 1.3, pal.main, 0.14, 0.8);
          G.fx.shock(p.pos, 1.3, pal.main, { life: 0.32, thick: 0.1, color2: pal.core });
        }
        G.fx.spark({ x: p.pos.x, y: 0.3, z: p.pos.z }, 3, pal.main, { speed: 4, up: 3, size: 0.035, life: 0.25 });
        if (fire && Math.random() < 0.5) G.fx.fire({ x: p.pos.x, y: 0.2, z: p.pos.z }, 1, { size: 0.4, rise: 1.2, life: 0.5, hot: [1.3, 0.45, 0.1], opacity: 0.4 });
        for (const e of G.enemies.queryRadius(p.pos.x, p.pos.z, hitR)) {
          G.dealDamage(e, dmg, src, { knock: 2, small: true, pal });
          if (fire && e.alive) G.enemies.burn(e, dmg * 0.25, 2, src);
        }
      },
    });
  }

  // ================================================================ per frame
  update(dt) {
    const G = this.G, fx = G.fx, H = G.hero;
    if (H) H.rate = 1;
    this.spikes.update(dt);
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const T = this.trails[i];
      T.t += dt; T.tr.push(null, dt);
      if (T.t > 0.4) { T.tr.dispose(); this.trails.splice(i, 1); }
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const M = this.meteors[i];
      M.t += dt;
      if (M.t < 0) continue;
      M.m.visible = true;
      const k = clamp(M.t / M.dur, 0, 1), e = k * k;
      M.m.position.lerpVectors(M.from, M.to, e);
      M.m.position.y = lerp(M.from.y, 0.6, e);
      M.m.rotation.x += dt * 4; M.m.rotation.z += dt * 3;
      const q = M.m.position, sc = M.scale || 1;
      fx.glow(q, 2.0 * sc, PAL.fire.main, 0.06, 0.6);
      fx.fire(q, 2, { size: 0.9 * sc, spread: 0.3 * sc, rise: 0.4, life: 0.55, hot: [1.5, 0.5, 0.1], heat: 0.24, opacity: 0.6 });
      if (Math.random() < 0.6) fx.embers(q, 1, C.ember, 0.3, 0.6);
      if (k >= 1) {
        M.m.visible = false;
        this.meteorPool.push(M.m);
        this.meteors.splice(i, 1);
        this._meteorImpact(M);
      }
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const Z = this.zones[i];
      Z.t += dt; Z.acc += dt; Z.tick -= dt;
      const fade = 1 - clamp((Z.t - Z.life + 0.8) / 0.8, 0, 1);
      if (Z.kind === 'lava') {
        while (Z.acc > 0.08) {
          Z.acc -= 0.08;
          const a = rand(0, TAU), r = Math.sqrt(Math.random()) * Z.r;
          fx.embers({ x: Z.p.x + Math.cos(a) * r, y: 0.1, z: Z.p.z + Math.sin(a) * r }, 1, C.ember, 0.1, 1.4);
          if (Math.random() < 0.25 * fade) fx.fire({ x: Z.p.x + Math.cos(a) * r, y: 0.1, z: Z.p.z + Math.sin(a) * r }, 1, { size: 0.5, rise: 1.4, life: 0.6, hot: [1.3, 0.4, 0.08], heat: 0.2, opacity: 0.45 });
        }
        if (Z.tick <= 0) {
          Z.tick = 0.5;
          for (const e of G.enemies.queryRadius(Z.p.x, Z.p.z, Z.r)) { const P = G.hero ? G.hero.stats.power : 20; G.dealDamage(e, Z.dmg || P * 0.25, Z.src || 'meteor', { small: true, noKnock: true, pal: PAL.fire, quiet: true }); if (e.alive) G.enemies.burn(e, P * 0.15, 1.5, Z.src || 'meteor'); }
        }
      } else if (Z.kind === 'smoke') {
        while (Z.acc > 0.1) {
          Z.acc -= 0.1;
          const a = rand(0, TAU), r = Math.sqrt(Math.random()) * Z.r * 0.85;
          fx.pm.emit(Z.p.x + Math.cos(a) * r, rand(0.2, 0.8), Z.p.z + Math.sin(a) * r, rand(-0.3, 0.3), rand(0.1, 0.4), rand(-0.3, 0.3), rand(1.6, 2.4),
            rand(1.0, 1.4), rand(1.8, 2.4), [0.05, 0.032, 0.065, 0.55 * fade], null, SHAPE.puff, CURVE.inout, 0.6, -0.05, 0, rand(-0.4, 0.4));
          if (Math.random() < 0.2) fx.spark({ x: Z.p.x + Math.cos(a) * r, y: 0.6, z: Z.p.z + Math.sin(a) * r }, 1, PAL.arcane.main, { speed: 2, up: 1, size: 0.03, life: 0.4, grav: 2 });
        }
        if (Z.L >= 5 && H && Math.hypot(H.pos.x - Z.p.x, H.pos.z - Z.p.z) < Z.r) H.rate = 1.5;
        if (Z.tick <= 0) {
          Z.tick = 0.5;
          const strong = Z.L >= 4;
          for (const e of G.enemies.queryRadius(Z.p.x, Z.p.z, Z.r)) {
            G.dealDamage(e, 10 * this.power * (strong ? 1.8 : 1), 'smokeBomb', { small: true, noKnock: true, pal: PAL.arcane, color: '#c8a0ff', quiet: true });
            if (e.alive) { G.enemies.slow(e, strong ? 0.25 : 0.4, 0.7); e.blind = 0.7; }
          }
        }
      }
      if (Z.t >= Z.life) this.zones.splice(i, 1);
    }
  }

  clear() {
    for (const M of this.meteors) { M.m.visible = false; this.meteorPool.push(M.m); }
    this.meteors.length = 0; this.zones.length = 0;
    for (const T of this.trails) T.tr.dispose();
    this.trails.length = 0;
    this.spikes.clear();
  }
  dispose() {
    this.clear();
    for (const m of this.meteorPool) this.G.scene.remove(m);
    this.G.scene.remove(this.spikes.mesh);
  }
}
