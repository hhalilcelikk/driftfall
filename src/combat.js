import * as THREE from 'three';
import { sharedMaterial, kindOf } from './materials.js';
import { cloneRoot } from './assets.js';
import { C, SHAPE, CURVE, DECAL, Trail } from './vfx.js';
import { rand, TAU, clamp, lerp } from './util.js';

// ------------------------------------------------------------------ palettes (linear HDR)
export const PAL = {
  steel:  { core: [1.25, 1.35, 1.45], main: [0.3, 0.7, 1.05], dark: [0.03, 0.08, 0.14], hex: '#bfe9ff' },
  arcane: { core: [1.3, 1.05, 1.6], main: [0.62, 0.24, 1.35], dark: [0.07, 0.02, 0.14], hex: '#d9b8ff' },
  frost:  { core: [1.2, 1.45, 1.65], main: [0.35, 0.85, 1.4], dark: [0.05, 0.1, 0.16], hex: '#c8f4ff' },
  fire:   { core: [1.7, 1.15, 0.55], main: [1.5, 0.5, 0.1], dark: [0.25, 0.05, 0.01], hex: '#ffc27a' },
  nature: { core: [1.35, 1.4, 1.0], main: [0.65, 1.1, 0.35], dark: [0.06, 0.1, 0.03], hex: '#e4ffb8' },
  blood:  { core: [1.5, 0.95, 1.0], main: [1.25, 0.14, 0.22], dark: [0.1, 0.01, 0.03], hex: '#ffc0c8' },
  storm:  { core: [1.3, 1.45, 1.8], main: [0.4, 0.62, 1.6], dark: [0.04, 0.06, 0.15], hex: '#cfe0ff' },
  sigil:  { core: [1.0, 1.5, 1.4], main: [0.2, 0.95, 0.85], dark: [0.02, 0.1, 0.09], hex: '#b9fff4' },
  enemy:  { core: [1.5, 0.8, 1.3], main: [1.25, 0.2, 0.75], dark: [0.09, 0.02, 0.08], hex: '#ffb3ea' },
};

// ------------------------------------------------------------------ composed effects
// Every effect is layered the same way: a tiny hot core, a soft glow, directional sparks,
// fire-lit smoke and dust, a ground mark, a short light flash and a little camera shake.
export const GOO = [0.12, 0.02, 0.11, 0.8];
export function hitFx(G, p, pal, k = 1, dir = null) {
  const fx = G.fx;
  const d = dir ? { x: dir.x * 7, z: dir.z * 7 } : null;
  fx.spark(p, Math.round(3 + 3 * k), pal.core, { speed: 6 + 3 * k, up: 2.5, size: 0.06, life: 0.2, dir: d, spread: 5, stretch: 0.035 });
  fx.spark(p, Math.round(2 + 2 * k), pal.main, { speed: 4 + 2 * k, up: 4, size: 0.05, life: 0.4, dir: d, spread: 6, grav: 18 });
  fx.glow(p, 0.5 + 0.3 * k, pal.main, 0.09, 0.5);
  if (k > 1.2) fx.flare(p, 0.7 * k, pal.core, 0.08, 0.6);
  if (Math.random() < 0.35 * k) fx.debris('bit', p, 1, { speed: 3, up: 4, scale: 0.13, life: 3 });
  if (Math.random() < 0.1 * k) fx.splat(p.x + (dir ? dir.x * 0.5 : 0), p.z + (dir ? dir.z * 0.5 : 0), 0.28 + Math.random() * 0.2, GOO, 6);
}

export function explode(G, p, r, pal, { fire = false, lava = false, debris = 'rock', scorch = true, shake = 1, light = 1, smoke = 1, dome = false, sparks = 1 } = {}) {
  const fx = G.fx;
  const c = { x: p.x, y: 0.5, z: p.z };
  fx.flare({ x: p.x, y: 0.8, z: p.z }, 1.1 + r * 0.45, pal.core, 0.12, 0.8);
  fx.glow({ x: p.x, y: 0.7, z: p.z }, 1.2 + r * 0.9, pal.main, 0.26, 0.55);
  if (fire) {
    fx.fire(c, Math.round(6 + r * 3), { size: 0.55 + r * 0.22, spread: r * 0.35, rise: 1.6 + r * 0.25, life: 0.8 + r * 0.08, hot: pal.main, heat: 0.22, opacity: 0.75 * smoke });
    fx.embers({ x: p.x, y: 0.3, z: p.z }, Math.round(4 + r * 2), pal.main, r * 0.4, 2.2);
  }
  if (smoke > 0) fx.smoke({ x: p.x, y: 0.3, z: p.z }, Math.round(3 + r * 1.5), { size: 0.7 + r * 0.35, spread: r * 0.35, rise: 1.3, life: 1.5, opacity: 0.5 * smoke, color: [pal.dark[0] * 0.4 + 0.02, pal.dark[1] * 0.4 + 0.02, pal.dark[2] * 0.4 + 0.025] });
  fx.spark({ x: p.x, y: 0.5, z: p.z }, Math.round((10 + r * 6) * sparks), pal.main, { speed: 7 + r * 2.2, up: 5, size: 0.055, life: 0.5, grav: 14 });
  fx.dust(p, Math.round(8 + r * 2), r * 0.5, { size: 0.5 + r * 0.2, speed: 3 + r * 1.6, opacity: 0.4, life: 0.8 });
  fx.shock(p, r * 1.25, pal.main, { life: 0.34, thick: 0.1, color2: pal.core });
  if (dome) fx.dome(p.x, p.z, { radius: r * 1.05, life: 0.32, color: pal.main, core: pal.core });
  if (scorch) fx.scorch(p.x, p.z, r * 0.75, 9);
  if (lava) fx.lava(p.x, p.z, r * 0.95, 3.5, pal.main, pal.dark);
  if (debris) fx.debris(debris, p, Math.round(3 + r * 2), { speed: 2.5 + r, up: 5 + r, scale: 0.12 + r * 0.03 });
  if (light > 0) fx.light(p.x, 1.4, p.z, pal.main, (4 + r * 2.5) * light, 4 + r * 2.2, 0.28);
  G.world.grassWave(p.x, p.z, Math.min(1.6, 0.35 + r * 0.2));
  if (shake > 0) G.shake(Math.min(0.5, 0.05 + r * 0.045) * shake);
}

// ------------------------------------------------------------------ instanced projectile meshes
class InstGroup {
  constructor(G, rootName, cap, castShadow = true) {
    this.parts = [];
    const root = cloneRoot(G.assets, rootName);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    root.traverse(o => {
      if (!o.isMesh) return;
      const local = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const geo = o.geometry.clone().applyMatrix4(local);
      const im = new THREE.InstancedMesh(geo, sharedMaterial(kindOf(o.material)), cap);
      im.count = 0; im.frustumCulled = false; im.castShadow = castShadow; im.receiveShadow = false;
      G.scene.add(im);
      this.parts.push(im);
    });
    this.n = 0; this.cap = cap;
  }
  begin() { this.n = 0; }
  push(m4) { if (this.n >= this.cap) return; for (const p of this.parts) p.setMatrixAt(this.n, m4); this.n++; }
  end() { for (const p of this.parts) { p.count = this.n; p.instanceMatrix.needsUpdate = true; } }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _d = new THREE.Vector3();

// ------------------------------------------------------------------ projectiles
// kinds: arrow, kunai, shuriken, bomb, bolt, lash, orb (enemy), fall (arrow rain), pierce (piercing shot)
export class Projectiles {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.inst = {
      arrow: new InstGroup(G, 'Arrow', 220),
      kunai: new InstGroup(G, 'Kunai', 80),
      shuriken: new InstGroup(G, 'Shuriken', 220),
      bomb: new InstGroup(G, 'Bomb', 24),
    };
  }

  spawn(o) {
    const p = Object.assign({
      kind: 'arrow', team: 'hero', src: 'weapon', dmg: 10, pierce: 0, ricochet: 0, radius: 0.45, knock: 3,
      life: 1, t: 0, homing: 0, target: null, spin: 0, fire: 0, burst: 0, chain: 0, pal: PAL.steel, scale: 1,
      stun: 0, alive: true, y: 1.0,
    }, o);
    p.pos = o.pos.clone(); p.pos.y = o.pos.y ?? p.y;
    p.vel = o.vel.clone();
    p.hit = new Set();
    p.rot = rand(0, TAU);
    if (p.kind === 'lash') {
      p.wave = this.G.fx.wave(p.pal.main, p.pal.core, { arc: p.arc || 1.9, radius: p.waveR || 1.8 });
      p.wave.mesh.position.copy(p.pos);
      p.wave.mesh.rotation.set(0, Math.atan2(p.vel.x, p.vel.z), 0);
    }
    if (p.kind === 'pierce') p.trail = new Trail(this.G.fx, { max: 26, life: 0.28, width: 0.34, color: p.pal.main, core: p.pal.core, coreW: 22 });
    this.list.push(p);
    return p;
  }

  // lob a bomb in an arc to a ground target
  lob(from, to, o) {
    const T = o.flight || 0.6;
    return this.spawn(Object.assign({ kind: 'bomb', pos: from, vel: new THREE.Vector3(), life: T, from: from.clone(), to: to.clone(), arcH: o.arcH || 3.2 }, o));
  }

  _end(p) {
    p.alive = false;
    if (p.wave) { this.G.fx.releaseWave(p.wave); p.wave = null; }
    if (p.trail) { const tr = p.trail; p.trail = null; this.G.fx.after(0.35, () => tr.dispose()); }
    if (p.onEnd) p.onEnd(p);
  }

  _nearest(x, z, maxD, exclude) {
    let best = null, bd = maxD * maxD;
    for (const e of this.G.enemies.list) {
      if (!e.landed || (exclude && exclude.has(e.id))) continue;
      const d = (e.pos.x - x) ** 2 + (e.pos.z - z) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  _hitEnemy(p, e) {
    const G = this.G;
    p.hit.add(e.id);
    _d.copy(p.vel).setY(0);
    if (_d.lengthSq() < 1e-6) _d.set(e.pos.x - p.pos.x, 0, e.pos.z - p.pos.z);
    _d.normalize();
    G.dealDamage(e, p.dmg, p.src, { knock: p.knock, dir: _d.clone(), stun: p.stun, pal: p.pal, small: p.basic && p.hits > 0 });
    p.hits = (p.hits || 0) + 1;
    if (p.fire && e.alive) G.enemies.burn(e, p.fire, 2.2);
    if (p.onHit) p.onHit(p, e);
    const hp = { x: e.pos.x, y: p.pos.y, z: e.pos.z };
    hitFx(G, hp, p.pal, p.kind === 'pierce' ? 1.6 : 0.9, _d);
    if (p.ricochet > 0) {
      const nxt = this._nearest(e.pos.x, e.pos.z, 7, p.hit);
      if (nxt) {
        p.ricochet--;
        const sp = p.vel.length();
        p.vel.set(nxt.pos.x - p.pos.x, 0, nxt.pos.z - p.pos.z).normalize().multiplyScalar(sp);
        p.t = Math.min(p.t, p.life * 0.4);
        G.fx.spark(hp, 4, p.pal.core, { speed: 6, up: 2, size: 0.04, life: 0.2 });
        return;
      }
    }
    if (p.pierce > 0) { p.pierce--; p.dmg *= p.falloff || 1; return; }
    if (p.pierce < 0) { p.dmg *= p.falloff || 1; return; } // infinite
    this._end(p);
  }

  update(dt) {
    const G = this.G, fx = G.fx, H = G.hero;
    for (const k in this.inst) this.inst[k].begin();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.alive) { this.list.splice(i, 1); continue; }
      p.t += dt;
      // start of this frame's swept segment (the first frame of a hero shot starts at the hero,
      // so enemies standing between the hero and the weapon are still hit)
      const sx = p.sweep0 ? p.sweep0.x : p.pos.x, sz = p.sweep0 ? p.sweep0.z : p.pos.z;
      p.sweep0 = null;
      // ------------------------------------------------ motion
      if (p.kind === 'bomb') {
        const k = clamp(p.t / p.life, 0, 1);
        p.pos.lerpVectors(p.from, p.to, k);
        p.pos.y = lerp(p.from.y, 0.25, k) + Math.sin(Math.PI * k) * p.arcH;
        p.rot += dt * 9;
        if (Math.random() < 0.7) fx.add.emit(p.pos.x, p.pos.y + 0.3, p.pos.z, rand(-1, 1), rand(1, 2.5), rand(-1, 1), 0.25, 0.05, 0.01, [1.8, 0.9, 0.3, 1], null, SHAPE.spark, CURVE.out, 2, 6, 0.04);
        if (k >= 1) { this._end(p); this.list.splice(i, 1); continue; }
      } else if (p.kind === 'fall') {
        // arrow rain: falls on a straight steep line, then sticks in the ground
        if (!p.stuck) {
          p.pos.addScaledVector(p.vel, dt);
          if (p.streak) this.G.fx.add.emit(p.pos.x, p.pos.y, p.pos.z, p.vel.x * 0.25, p.vel.y * 0.25, p.vel.z * 0.25, 0.1, 0.16, 0.05, [...p.pal.core, 0.95], null, SHAPE.spark, CURVE.out, 0, 0, 0.09);
          if (p.pos.y <= 0.35) {
            p.pos.y = 0.35; p.stuck = true; p.t = 0;
            if (p.onLand) p.onLand(p);
          }
        } else if (p.t > 0.9) { p.alive = false; this.list.splice(i, 1); continue; }
      } else if (p.kind === 'glaive') {
        const H = this.G.hero, sp = p.vel.length();
        if (!p.back) {
          p.dist = (p.dist || 0) + sp * dt;
          if (p.dist >= p.range) { p.back = true; p.hit.clear(); }
        } else if (H) {
          _v.set(H.pos.x - p.pos.x, 0, H.pos.z - p.pos.z);
          if (_v.length() < 0.9) { this._end(p); this.list.splice(i, 1); continue; }
          p.vel.lerp(_v.normalize().multiplyScalar(sp * 1.04 + 0.2), 1 - Math.exp(-7 * dt));
        }
        p.pos.addScaledVector(p.vel, dt);
        p.rot += p.spin * dt;
      } else {
        if (p.homing > 0) {
          if (!p.target || !p.target.alive || !p.target.landed) p.target = this._nearest(p.pos.x, p.pos.z, 12, p.hit);
          if (p.target) {
            const sp = p.vel.length();
            _v.set(p.target.pos.x - p.pos.x, 0, p.target.pos.z - p.pos.z).normalize().multiplyScalar(sp);
            p.vel.lerp(_v, 1 - Math.exp(-p.homing * dt)).setLength(sp);
          }
        }
        p.pos.addScaledVector(p.vel, dt);
        p.rot += p.spin * dt;
      }
      // ------------------------------------------------ visuals
      const vx = p.vel.x, vz = p.vel.z, sp = Math.hypot(vx, vz) || 1;
      const yaw = Math.atan2(vx, vz);
      switch (p.kind) {
        case 'arrow': case 'kunai': {
          _e.set(0, yaw, 0, 'XYZ'); _q.setFromEuler(_e); _s.setScalar(p.scale);
          _m4.compose(p.pos, _q, _s); this.inst[p.kind].push(_m4);
          fx.add.emit(p.pos.x, p.pos.y, p.pos.z, vx / sp * 2, 0, vz / sp * 2, 0.13, 0.045, 0.02, [...p.pal.main, 0.8], null, SHAPE.spark, CURVE.out, 0, 0, 0.25);
          if (p.fire && Math.random() < 0.6) {
            fx.pm.emit(p.pos.x, p.pos.y, p.pos.z, rand(-0.3, 0.3), rand(0.4, 1), rand(-0.3, 0.3), 0.32, 0.16, 0.34, [1.5, 0.55, 0.12, 0.2], [0.03, 0.02, 0.02, 0.35], SHAPE.puff, CURVE.punch, 1, -0.5, 0, rand(-2, 2), 0, 0.5);
            if (Math.random() < 0.3) fx.embers(p.pos, 1, C.ember, 0.05, 1);
          }
          break;
        }
        case 'fall': {
          _e.set(p.tilt, p.yaw, 0, 'YXZ'); _q.setFromEuler(_e); _s.setScalar(p.scale);
          _m4.compose(p.pos, _q, _s); this.inst.arrow.push(_m4);
          if (!p.stuck) fx.add.emit(p.pos.x, p.pos.y, p.pos.z, p.vel.x * 0.06, p.vel.y * 0.06, p.vel.z * 0.06, 0.12, 0.05, 0.02, [...p.pal.main, 0.8], null, SHAPE.spark, CURVE.out, 0, 0, 0.3);
          break;
        }
        case 'shuriken': case 'glaive': {
          _e.set(0, p.rot, 0, 'XYZ'); _q.setFromEuler(_e); _s.setScalar(p.scale);
          _m4.compose(p.pos, _q, _s); this.inst.shuriken.push(_m4);
          fx.add.emit(p.pos.x, p.pos.y, p.pos.z, vx / sp * 1.5, 0, vz / sp * 1.5, 0.12, 0.05, 0.02, [...p.pal.main, 0.7], null, SHAPE.spark, CURVE.out, 0, 0, 0.3);
          break;
        }
        case 'bomb': {
          _e.set(p.rot, p.rot * 0.6, 0, 'XYZ'); _q.setFromEuler(_e); _s.setScalar(p.scale);
          _m4.compose(p.pos, _q, _s); this.inst.bomb.push(_m4);
          break;
        }
        case 'bolt': {
          const c = p.pal;
          fx.add.emit(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, 0.05, 0.36 * p.scale, 0.3 * p.scale, [...c.core, 0.9], null, SHAPE.glow, CURVE.hold);
          fx.add.emit(p.pos.x + rand(-0.05, 0.05), p.pos.y + rand(-0.05, 0.05), p.pos.z + rand(-0.05, 0.05), rand(-0.4, 0.4), rand(-0.2, 0.5), rand(-0.4, 0.4),
            rand(0.22, 0.36), 0.16 * p.scale, 0.02, [...c.main, 0.9], [c.main[0] * 0.4, c.main[1] * 0.3, c.main[2] * 0.6, 1], SHAPE.glow, CURVE.out, 1.5, 0);
          if (Math.random() < 0.5) fx.add.emit(p.pos.x, p.pos.y, p.pos.z, -vx * 0.08 + rand(-1, 1), rand(-0.5, 1), -vz * 0.08 + rand(-1, 1), 0.3, 0.035, 0.01, [...c.core, 1], null, SHAPE.spark, CURVE.out, 2, 2, 0.06);
          break;
        }
        case 'orb': {
          const c = p.pal;
          fx.add.emit(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, 0.05, 0.42, 0.36, [...c.core, 0.75], null, SHAPE.glow, CURVE.hold);
          if (Math.random() < 0.7) fx.pm.emit(p.pos.x, p.pos.y, p.pos.z, rand(-0.3, 0.3), rand(0, 0.4), rand(-0.3, 0.3), 0.45, 0.2, 0.45,
            [c.main[0], c.main[1], c.main[2], 0.12], [0.04, 0.012, 0.04, 0.4], SHAPE.puff, CURVE.punch, 1.2, -0.3, 0, rand(-2, 2), 0, 0.4);
          break;
        }
        case 'lash': {
          const k = p.t / p.life;
          p.wave.mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
          p.wave.mesh.rotation.set(0, yaw, 0);
          p.wave.mat.uniforms.uFade.value = (k < 0.1 ? k / 0.1 : 1) * (1 - smoothK(k, 0.65, 1));
          if (Math.random() < 0.45) fx.dust({ x: p.pos.x + vz / sp * rand(-1, 1), z: p.pos.z - vx / sp * rand(-1, 1) }, 1, 0.1, { size: 0.35, speed: 0.6, opacity: 0.22, life: 0.5 });
          break;
        }
        case 'pierce': {
          p.trail.push(p.pos, dt);
          if (Math.random() < 0.8) fx.spark(p.pos, 1, p.pal.main, { speed: 2, up: 1, size: 0.04, life: 0.3, grav: 3 });
          break;
        }
      }
      // ------------------------------------------------ obstacles and the island edge
      if (p.alive && p.kind !== 'bomb' && p.kind !== 'fall' && !p.phase && G.world.colliders.length) {
        const c = G.world.obstacleAt(p.pos.x, p.pos.z, p.kind === 'lash' ? 0.2 : 0.05, false);
        if (c && (p.team === 'enemy' || c.tall !== false || p.pos.y < 1.2)) {
          _v.set(p.pos.x - c.x, 0, p.pos.z - c.z);
          const L = _v.length() || 1;
          _v.multiplyScalar(1 / L);
          if (p.bounces > 0) {
            p.bounces--;
            const vn = p.vel.x * _v.x + p.vel.z * _v.z;
            if (vn < 0) { p.vel.x -= 2 * vn * _v.x; p.vel.z -= 2 * vn * _v.z; }
            p.pos.x = c.x + _v.x * (c.r + 0.12); p.pos.z = c.z + _v.z * (c.r + 0.12);
            p.hit.clear(); p.t = Math.min(p.t, p.life * 0.5);
            fx.spark(p.pos, 4, p.pal.core, { speed: 4, up: 2, size: 0.04, life: 0.2 });
          } else {
            fx.spark({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, 5, p.pal.main, { speed: 4, up: 2, size: 0.045, life: 0.25, dir: { x: _v.x * 4, z: _v.z * 4 }, spread: 4 });
            fx.dust(p.pos, 1, 0.1, { size: 0.3, speed: 1, opacity: 0.3, life: 0.4 });
            this._end(p);
          }
        }
      }
      if (p.alive && p.bounces > 0 && p.team === 'hero' && G.world.poly && !G.world.poly.contains(p.pos.x, p.pos.z)) {
        const q = G.world.poly.nearest(p.pos.x, p.pos.z);
        _v.set(q.x - p.pos.x, 0, q.z - p.pos.z).normalize();
        const vn = p.vel.x * _v.x + p.vel.z * _v.z;
        if (vn < 0) { p.vel.x -= 2 * vn * _v.x; p.vel.z -= 2 * vn * _v.z; }
        p.pos.x = q.x + _v.x * 0.1; p.pos.z = q.z + _v.z * 0.1;
        p.bounces--; p.hit.clear(); p.t = Math.min(p.t, p.life * 0.5);
      }
      // ------------------------------------------------ collisions
      if (!p.alive) { this.list.splice(i, 1); continue; }
      if (p.team === 'hero' && p.kind !== 'bomb' && p.kind !== 'fall') {
        const list = G.enemies.list;
        // swept test: closest point on the segment travelled this frame, so fast shots
        // never skip a target on a slow frame
        const ux = p.pos.x - sx, uz = p.pos.z - sz, L2 = ux * ux + uz * uz;
        for (let j = 0; j < list.length && p.alive; j++) {
          const e = list[j];
          if (!e.landed || p.hit.has(e.id)) continue;
          const k = L2 > 1e-6 ? clamp(((e.pos.x - sx) * ux + (e.pos.z - sz) * uz) / L2, 0, 1) : 1;
          const dx = e.pos.x - (sx + ux * k), dz = e.pos.z - (sz + uz * k), r = p.radius + e.radius;
          if (dx * dx + dz * dz < r * r && Math.abs((e.lift || 0) + e.hitH * 0.5 - p.pos.y) < e.hitH + 0.8) this._hitEnemy(p, e);
        }
      } else if (p.team === 'enemy' && H && !H.dead) {
        const dx = H.pos.x - p.pos.x, dz = H.pos.z - p.pos.z, r = p.radius + H.radius;
        if (dx * dx + dz * dz < r * r && !H.airborne) {
          if (H.hurt(p.dmg, p.pos)) {
            fx.glow(p.pos, 1.1, p.pal.main, 0.15, 0.7);
            fx.spark(p.pos, 8, p.pal.main, { speed: 6, size: 0.05, life: 0.3 });
            // (enemy orbs of the later worlds can chill, poison or push on a hit)
            if (p.onHit) { try { p.onHit(G, H, p); } catch (err) { console.error(err); } }
            this._end(p);
          }
        }
      }
      if (p.alive && p.kind !== 'bomb' && p.kind !== 'fall' && p.t >= p.life) this._end(p);
      if (!p.alive) this.list.splice(i, 1);
    }
    for (const k in this.inst) this.inst[k].end();
  }

  clear() {
    for (const p of this.list) { if (p.wave) this.G.fx.releaseWave(p.wave); if (p.trail) p.trail.dispose(); }
    this.list.length = 0;
    for (const k in this.inst) { this.inst[k].begin(); this.inst[k].end(); }
  }
}

function smoothK(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
