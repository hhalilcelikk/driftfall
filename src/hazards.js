import * as THREE from 'three';
import { U_TIME, makeMaterial } from './materials.js';
import { rootGeometry } from './assets.js';
import { DECAL } from './vfx.js';
import { PAL, explode } from './combat.js';
import { clamp, rand, TAU, easeOutBack } from './util.js';

// =====================================================================================
//  Enemy hazards shared by monsters and bosses: laser beams, lines of crystal spikes,
//  lobbed shards, burning ground and delayed blasts. Every one of them is shown on the
//  ground before it hurts (a lane, a circle or a ring of fire).
// =====================================================================================

const RED = [1.3, 0.16, 0.5], RED2 = [1.7, 0.7, 1.2];

// ------------------------------------------------------------------ beams
const BEAM_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FRAG = `
uniform float uTime, uAlpha;
uniform vec3 uColor, uCore;
varying vec2 vUv;
void main() {
  float across = abs(vUv.y * 2.0 - 1.0);
  float core = smoothstep(0.35, 0.0, across);
  float body = smoothstep(1.0, 0.2, across);
  float flow = 0.75 + 0.25 * sin(vUv.x * 60.0 - uTime * 40.0);
  float a = (body * 0.55 * flow + core) * uAlpha * smoothstep(0.0, 0.02, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uColor, uCore, core) * a, 0.0);
}`;
class Beams {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    this.pool = [];
    this.live = [];
  }
  // a beam from (x, z) along yaw, len metres; lives `life` seconds
  add(x, z, yaw, len, w, pal, life = 0.3, y = 1.2) {
    let m = this.pool.pop();
    if (!m) {
      m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
        uniforms: { uTime: U_TIME, uAlpha: { value: 1 }, uColor: { value: new THREE.Color() }, uCore: { value: new THREE.Color() } },
        vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      }));
      m.frustumCulled = false;
      m.renderOrder = 4;
    }
    m.material.uniforms.uColor.value.setRGB(...pal.main);
    m.material.uniforms.uCore.value.setRGB(...pal.core);
    this.scene.add(m);
    const b = { m, x, z, yaw, len, w, life, t: 0, y };
    this.place(b);
    this.live.push(b);
    return b;
  }
  place(b) {
    b.m.position.set(b.x, b.y, b.z);
    // the plane runs along +x; turn it so +x points along yaw (atan2(dx, dz))
    b.m.rotation.set(0, b.yaw - Math.PI / 2, 0);
    b.m.scale.set(b.len, 1, b.w);
  }
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.t += dt;
      // a quick flash in, a short fade at the end; a held beam never starts fading
      if (b.hold) b.t = Math.min(b.t, b.life - 0.3);
      b.m.material.uniforms.uAlpha.value = Math.min(1, b.t / 0.05) * clamp((b.life - b.t) / Math.min(0.15, b.life * 0.5), 0, 1);
      this.place(b);
      if (b.t >= b.life) { this.scene.remove(b.m); this.pool.push(b.m); this.live.splice(i, 1); }
    }
  }
  clear() { for (const b of this.live) { this.scene.remove(b.m); this.pool.push(b.m); } this.live.length = 0; }
}

// distance from point to a segment starting at (x, z) along yaw for len metres (Infinity if past the ends)
export function laneDist(px, pz, x, z, yaw, len) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const t = (px - x) * dx + (pz - z) * dz;
  if (t < -0.3 || t > len + 0.3) return Infinity;
  return Math.abs((px - x) * dz - (pz - z) * dx);
}

// ------------------------------------------------------------------ crystal spikes
class Spikes {
  constructor(G) {
    this.G = G;
    const geo = rootGeometry(G.assets, 'IceShard');
    const mat = makeMaterial('crystal', { color: 0xffb3e6 });
    mat.userData.uniforms.uGlow.value = 1.2;
    this.mesh = new THREE.InstancedMesh(geo, mat, 120);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    G.scene.add(this.mesh);
    this.items = [];
    this.pending = [];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
  }
  // a line of eruptions from (x, z) along yaw: each point is marked, then bursts in turn
  line(x, z, yaw, len, { step = 1.3, wind = 0.6, delay = 0.045, dmg = 10, r = 1.0, start = 1.6, owner = null } = {}) {
    const G = this.G, P = G.world.poly;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (let d = start, i = 0; d <= len; d += step, i++) {
      const px = x + dx * d, pz = z + dz * d;
      if (!P.contains(px, pz)) break;
      const dec = G.fx.telegraph(px, pz, r, 1, RED, RED2, true);
      this.pending.push({ x: px, z: pz, t: -i * delay, at: wind, dec, dmg, r, owner });
    }
  }
  // the caster died: its spikes that have not burst yet are called off
  dropOwner(o) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].owner !== o) continue;
      this.G.fx.releaseDecal(this.pending[i].dec);
      this.pending.splice(i, 1);
    }
  }
  // a single eruption under a point
  at(px, pz, { wind = 0.7, dmg = 12, r = 1.3 } = {}) {
    const dec = this.G.fx.telegraph(px, pz, r, 1, RED, RED2, true);
    this.pending.push({ x: px, z: pz, t: 0, at: wind, dec, dmg, r });
  }
  update(dt) {
    const G = this.G, H = G.hero;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t += dt;
      if (s.dec) s.dec.u.uAge.value = clamp(s.t / s.at, 0, 1);
      if (s.t < s.at) continue;
      G.fx.releaseDecal(s.dec);
      for (let k = 0; k < 3; k++) {
        if (this.items.length >= 120) this.items.shift();
        const a = rand(0, TAU), rr = k ? rand(0.25, 0.5) * s.r : 0;
        this.items.push({ x: s.x + Math.cos(a) * rr, z: s.z + Math.sin(a) * rr, ry: rand(0, TAU), tx: rand(-0.3, 0.3), tz: rand(-0.3, 0.3), sc: (k ? rand(0.55, 0.8) : rand(0.9, 1.15)) * s.r, t: 0 });
      }
      G.fx.shards({ x: s.x, y: 0.4, z: s.z }, 5, PAL.enemy.core, { speed: 5, up: 5, size: 0.08, life: 0.5 });
      G.fx.dust({ x: s.x, y: 0, z: s.z }, 3, 0.4, { size: 0.6, speed: 2, opacity: 0.3, life: 0.5 });
      if (H && Math.hypot(H.pos.x - s.x, H.pos.z - s.z) < s.r + H.radius * 0.6) H.hurt(s.dmg, { x: s.x, z: s.z });
      this.pending.splice(i, 1);
    }
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.t > 1.3) { this.items.splice(i, 1); continue; }
      const grow = it.t < 0.1 ? easeOutBack(it.t / 0.1) : 1;
      const sink = it.t > 0.9 ? (it.t - 0.9) / 0.4 : 0;
      const s = it.sc * Math.max(0.001, grow * (1 - sink * 0.7));
      this.e.set(it.tz, it.ry, -it.tx);
      this.q.setFromEuler(this.e);
      this.p.set(it.x, -sink * 0.7 * it.sc, it.z);
      this.s.set(s, s * 1.4, s);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() {
    for (const s of this.pending) this.G.fx.releaseDecal(s.dec);
    this.pending.length = 0; this.items.length = 0; this.mesh.count = 0;
  }
}

// ------------------------------------------------------------------ hazards hub
// The later worlds add their own hazards here: { update(G, dt), clear(G), dropOwner(G, owner),
// zones(out) / lanes(out) for the test bot }. Each is updated once per frame and cleared with the island.
export const EXTRA = [];
export class Hazards {
  constructor(G) {
    this.G = G;
    this.beams = new Beams(G.scene);
    this.spikes = new Spikes(G);
    this.lobs = [];
    this.burns = [];
    this.blasts = [];
  }
  // a shard / fireball thrown in an arc at (tx, tz); the landing spot is marked
  lob(from, tx, tz, { dur = 0.95, r = 1.6, dmg = 12, pal = PAL.enemy, burn = 0, burnOpts = null, boom = null, onLand = null } = {}) {
    const d = this.G.fx.telegraph(tx, tz, r, 1, RED, RED2, true);
    this.lobs.push({ x0: from.x, y0: from.y ?? 2.2, z0: from.z, tx, tz, t: 0, dur, r, dmg, pal, d, burn, burnOpts, boom, onLand });
  }
  // burning ground: hurts the hero while standing in it
  // (other worlds: decal kind and colours, flames: false for no fire, puff: a particle callback,
  //  slow: [k, dur] slows the hero while standing in it)
  burn(x, z, r, life, dps, { pal = PAL.fire, tick = 0.5, decal = DECAL.lava, color = [1.6, 0.45, 0.08], color2 = [0.35, 0.05, 0.01], flames = true, puff = null, slow = null, owner = null } = {}) {
    if (this.burns.length > 40) { const o = this.burns.shift(); this.G.fx.releaseDecal(o.d); }
    const d = this.G.fx.decal(decal, x, z, r * 1.15, { color, color2, manual: true, alpha: 0.9, pull: 0.7, gain: 0.55 });
    const b = { x, z, r, life, t: 0, dps, tick, acc: tick * 0.6, d, pal, flames, puff, slow, owner };
    this.burns.push(b);
    return b;
  }
  // a marked blast that goes off after `wind`
  blast(x, z, r, wind, dmg, pal = PAL.fire, { fire = true, lava = true, debris = 'rock', owner = null, onBoom = null } = {}) {
    const d = this.G.fx.telegraph(x, z, r, 1, RED, RED2, true);
    const b = { x, z, r, wind, t: 0, dmg, pal, d, fire, lava, debris, owner, onBoom };
    this.blasts.push(b);
    return b;
  }
  update(dt) {
    const G = this.G, H = G.hero, fx = G.fx;
    this.beams.update(dt);
    this.spikes.update(dt);
    for (let i = this.lobs.length - 1; i >= 0; i--) {
      const L = this.lobs[i];
      L.t += dt;
      const k = clamp(L.t / L.dur, 0, 1);
      const x = L.x0 + (L.tx - L.x0) * k, z = L.z0 + (L.tz - L.z0) * k;
      const y = L.y0 * (1 - k) + Math.sin(Math.PI * k) * 4.5;
      if (L.d) L.d.u.uAge.value = k;
      fx.glow({ x, y, z }, 1.0, L.pal.main, 0.06, 0.8);
      if (Math.random() < 0.7) fx.add.emit(x, y, z, 0, 0, 0, 0.35, 0.22, 0.02, [...L.pal.core, 1], null, 0, 0);
      if (k >= 1) {
        fx.releaseDecal(L.d);
        explode(G, { x: L.tx, y: 0, z: L.tz }, L.r, L.pal, Object.assign({ fire: !!L.burn, lava: false, debris: 'rock', shake: 0.3, light: 0.6, smoke: 0.4 }, L.boom || {}));
        G.audio.play('boom', 0.6);
        if (H && Math.hypot(H.pos.x - L.tx, H.pos.z - L.tz) < L.r + H.radius * 0.6) H.hurt(L.dmg, { x: L.tx, z: L.tz });
        if (L.burn) this.burn(L.tx, L.tz, L.r * 0.8, L.burn, Math.round(L.dmg * 0.4), L.burnOpts || {});
        if (L.onLand) { try { L.onLand(G, L.tx, L.tz); } catch (err) { console.error(err); } }
        this.lobs.splice(i, 1);
      }
    }
    for (let i = this.burns.length - 1; i >= 0; i--) {
      const b = this.burns[i];
      b.t += dt;
      b.d.u.uAlpha.value = clamp((b.life - b.t) / 0.6, 0, 0.9);
      // a few flames per patch (slugs leave many patches; keep phones happy)
      const rate = dt * (this.burns.length > 16 ? 2.5 : 6);
      if (b.flames && Math.random() < rate) fx.fire({ x: b.x + rand(-b.r, b.r) * 0.6, y: 0.1, z: b.z + rand(-b.r, b.r) * 0.6 }, 1, { size: 0.5, rise: 1.6, life: 0.6, opacity: 0.5 });
      if (b.puff && Math.random() < rate) b.puff(G, b);
      b.acc += dt;
      const inside = H && Math.hypot(H.pos.x - b.x, H.pos.z - b.z) < b.r + H.radius * 0.4;
      if (inside && b.slow && H.slow) H.slow(b.slow[0], b.slow[1]);
      if (inside && b.dps > 0 && b.acc >= b.tick) { b.acc = 0; H.hurt(b.dps, { x: b.x, z: b.z }); }
      if (b.t >= b.life) { fx.releaseDecal(b.d); this.burns.splice(i, 1); }
    }
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.t += dt;
      b.d.u.uAge.value = clamp(b.t / b.wind, 0, 1);
      if (b.t >= b.wind) {
        fx.releaseDecal(b.d);
        explode(G, { x: b.x, y: 0, z: b.z }, b.r, b.pal, { fire: b.fire, lava: b.lava, debris: b.debris, shake: 0.6, light: 1 });
        G.audio.play('boom');
        if (H && Math.hypot(H.pos.x - b.x, H.pos.z - b.z) < b.r + H.radius * 0.6) H.hurt(b.dmg, { x: b.x, z: b.z });
        if (b.onBoom) { try { b.onBoom(G, b); } catch (err) { console.error(err); } }
        this.blasts.splice(i, 1);
      }
    }
    for (const X of EXTRA) if (X.update) { try { X.update(G, dt); } catch (err) { console.error(err); } }
  }
  dropOwner(o) {
    this.spikes.dropOwner(o);
    // marked blasts of a dead caster are called off too
    for (let i = this.blasts.length - 1; i >= 0; i--) if (this.blasts[i].owner && this.blasts[i].owner === o) { this.G.fx.releaseDecal(this.blasts[i].d); this.blasts.splice(i, 1); }
    // ground patches a caster keeps up (frost, ink, pollen) go with it
    for (let i = this.burns.length - 1; i >= 0; i--) if (this.burns[i].owner && this.burns[i].owner === o) { this.G.fx.releaseDecal(this.burns[i].d); this.burns.splice(i, 1); }
    for (const X of EXTRA) if (X.dropOwner) { try { X.dropOwner(this.G, o); } catch (err) { console.error(err); } }
  }
  // danger zones for the test bot: [x, z, r] circles and [x, z, yaw, len, halfWidth] lanes
  zones(out = [], lanes = []) {
    for (const X of EXTRA) { if (X.zones) X.zones(out); if (X.lanes) X.lanes(lanes); }
    return out;
  }
  clear() {
    const fx = this.G.fx;
    for (const X of EXTRA) if (X.clear) { try { X.clear(this.G); } catch (err) { console.error(err); } }
    this.beams.clear(); this.spikes.clear();
    for (const L of this.lobs) fx.releaseDecal(L.d);
    for (const b of this.burns) fx.releaseDecal(b.d);
    for (const b of this.blasts) fx.releaseDecal(b.d);
    this.lobs.length = 0; this.burns.length = 0; this.blasts.length = 0;
  }
}
