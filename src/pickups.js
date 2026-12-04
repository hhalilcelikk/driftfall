import * as THREE from 'three';
import { cloneRoot, rootGeometry } from './assets.js';
import { makeMaterial, styleShared, sharedMaterial, kindOf } from './materials.js';
import { DECAL, SHAPE, CURVE } from './vfx.js';
import { PAL } from './combat.js';
import { rand, TAU, clamp, lerp, chance, findNode, easeOutBack } from './util.js';

// gem tiers: xp value, colour (material tint), size
const GEM_TIERS = [
  { xp: 1, color: 0x7ffff0, scale: 1.0, spark: [0.3, 1.1, 1.0] },
  { xp: 4, color: 0x8fb4ff, scale: 1.3, spark: [0.4, 0.7, 1.5] },
  { xp: 12, color: 0xff8fe0, scale: 1.65, spark: [1.4, 0.4, 1.2] },
];

class InstSet {
  constructor(G, geo, mat, cap) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    G.scene.add(this.mesh);
    this.n = 0; this.cap = cap;
  }
  begin() { this.n = 0; }
  push(m) { if (this.n < this.cap) this.mesh.setMatrixAt(this.n++, m); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

export class Pickups {
  constructor(G) {
    this.G = G;
    const gemGeo = rootGeometry(G.assets, 'Gem');
    this.gemSets = GEM_TIERS.map(t => {
      const m = makeMaterial('crystal', { color: t.color });
      m.userData.uniforms.uGlow.value = 1.5;
      return new InstSet(G, gemGeo, m, 420);
    });
    let coinGeo = null, coinMat = null;
    cloneRoot(G.assets, 'Coin').traverse(o => { if (o.isMesh && !coinGeo) { coinGeo = o.geometry; coinMat = sharedMaterial(kindOf(o.material)); } });
    this.coinSet = new InstSet(G, coinGeo, coinMat, 120);
    this.items = [];     // {kind, tier, p, v, t, magnet}
    this.fruits = [];    // {m, p, t}
    this.chests = [];    // {m, lid, p, t, opened}
    this.vacuum = 0;
    this.fruitPool = []; this.chestPool = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3();
  }

  gem(p, tier, n = 1) {
    for (let i = 0; i < n; i++) {
      if (this.items.length > 900) { this._mergeGems(); }
      const a = rand(0, TAU), sp = rand(1.2, 3.8);
      this.items.push({ kind: 'gem', tier, p: new THREE.Vector3(p.x, 0.6, p.z), v: new THREE.Vector3(Math.cos(a) * sp, rand(4.5, 7.5), Math.sin(a) * sp), t: 0, magnet: false, rot: rand(0, TAU) });
    }
  }
  coin(p, n = 1) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(1.5, 4.5);
      this.items.push({ kind: 'coin', p: new THREE.Vector3(p.x, 0.7, p.z), v: new THREE.Vector3(Math.cos(a) * sp, rand(6, 9), Math.sin(a) * sp), t: 0, magnet: false, rot: rand(0, TAU) });
    }
  }
  fruit(p) {
    let m = this.fruitPool.pop();
    if (!m) { m = cloneRoot(this.G.assets, 'Fruit'); styleShared(m, { cast: true, receive: false }); this.G.scene.add(m); }
    m.visible = true;
    m.scale.setScalar(1.35);
    const a = rand(0, TAU);
    const ring = this.G.fx.decal(DECAL.sigil, p.x, p.z, 0.85, { color: [0.3, 1.2, 0.5], color2: [0.7, 1.6, 0.8], manual: true, alpha: 0.9, pull: 0.4, gain: 0.5, persistent: true });
    this.fruits.push({ m, p: new THREE.Vector3(p.x, 0.6, p.z), v: new THREE.Vector3(Math.cos(a) * 2, 6, Math.sin(a) * 2), t: 0, ring });
  }
  chest(p) {
    const G = this.G;
    let c = this.chestPool.pop();
    if (!c) {
      const m = cloneRoot(G.assets, 'Chest');
      styleShared(m, { cast: true, receive: true });
      m.scale.setScalar(1.25);
      G.scene.add(m);
      c = { m, lid: findNode(m, 'Lid') };
    }
    c.m.visible = true;
    const q = new THREE.Vector3(p.x, 0, p.z);
    G.world.poly.clampInside(q, 1.2);
    for (const pl of G.world.pools) pl.poly.pushOut(q, 1.0);
    c.p = q; c.t = 0; c.opened = false; c.landed = false; c.openT = 0;
    if (c.lid) c.lid.rotation.set(0, 0, 0);
    c.m.position.set(q.x, 10, q.z);
    c.beam = G.fx.decal(DECAL.sigil, q.x, q.z, 1.4, { color: [1.2, 0.8, 0.25], color2: [1.6, 1.2, 0.5], manual: true, alpha: 0.8, pull: 0.4, gain: 0.45, persistent: true });
    this.chests.push(c);
  }

  dropFrom(e) {
    const p = e.pos, T = e.type;
    if (e.boss) { this.gem(p, 2, 6); this.gem(p, 1, 8); this.coin(p, 14); this.fruit(p); return; }
    if (e.elite) { this.chest(p); this.gem(p, 2, 2); this.coin(p, 6); this.fruit(p); return; }
    this.gem(p, T.xp[0], T.xp[1]);
    if (chance(T.gold || 0.05)) this.coin(p, T.big ? 3 : 1);
    // red hearts (healing fruit)
    if (chance(T.big ? 0.35 : T.key === 'mite' ? 0.025 : 0.05)) this.fruit(p);
  }
  // end of a wave: every gem and coin on the island flies to the hero
  collectAll() { this.vacuum = 2.5; }
  get loose() { return this.items.length; }

  _mergeGems() {
    // too many gems on the floor: fold the oldest small ones into a big one
    let n = 0, at = null;
    for (let i = 0; i < this.items.length && n < 12; i++) {
      const it = this.items[i];
      if (it.kind === 'gem' && it.tier === 0 && !it.magnet) { at = at || it.p.clone(); this.items.splice(i, 1); i--; n++; }
    }
    if (at) this.items.push({ kind: 'gem', tier: 2, p: at, v: new THREE.Vector3(0, 3, 0), t: 0.5, magnet: false, rot: 0 });
  }

  update(dt) {
    const G = this.G, H = G.hero, fx = G.fx;
    this.vacuum = Math.max(0, this.vacuum - dt);
    const R = 1.4;
    for (const s of this.gemSets) s.begin();
    this.coinSet.begin();
    const m = this._m, q = this._q, e = this._e, sc = this._s;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const g = this.items[i];
      g.t += dt; g.rot += dt * 3;
      const dx = H ? H.pos.x - g.p.x : 0, dz = H ? H.pos.z - g.p.z : 0, d = Math.hypot(dx, dz) || 1;
      if (H && !g.magnet && g.t > 0.35 && !H.dead && (d < R || this.vacuum > 0)) g.magnet = true;
      if (g.magnet && H && !H.dead) {
        const sp = 10 + g.t * 14;
        g.v.set(dx / d * sp, (1.1 - g.p.y) * 6, dz / d * sp);
        g.p.addScaledVector(g.v, dt);
        if (d < 0.7) { this.items.splice(i, 1); this._collect(g); continue; }
      } else {
        g.v.y -= 24 * dt;
        g.v.x *= Math.exp(-2.2 * dt); g.v.z *= Math.exp(-2.2 * dt);
        g.p.addScaledVector(g.v, dt);
        if (g.p.y < 0.35) { g.p.y = 0.35; g.v.y = Math.abs(g.v.y) > 2 ? -g.v.y * 0.4 : 0; }
        if (g.t > 0.7) g.p.y = 0.35 + Math.sin(g.t * 4 + i) * 0.07;
        if (G.world && !G.world.poly.contains(g.p.x, g.p.z)) G.world.poly.clampInside(g.p, 0.4);
        // loot that rolls into a pool washes up on the bank
        if (G.world) for (const pl of G.world.pools) pl.poly.pushOut(g.p, 0.35);
      }
      if (g.kind === 'gem') {
        e.set(0, g.rot, 0, 'XYZ'); q.setFromEuler(e); sc.setScalar(1.15 * GEM_TIERS[g.tier].scale);
        m.compose(g.p, q, sc); this.gemSets[g.tier].push(m);
      } else if (g.kind === 'coin') {
        e.set(0, g.rot * 2, 0, 'XYZ'); q.setFromEuler(e); sc.setScalar(1.2);
        m.compose(g.p, q, sc); this.coinSet.push(m);
      }
    }
    for (const s of this.gemSets) s.end();
    this.coinSet.end();

    // fruit
    for (let i = this.fruits.length - 1; i >= 0; i--) {
      const f = this.fruits[i];
      f.t += dt;
      if (f.p.y > 0.45 || f.v.y > 0) { f.v.y -= 22 * dt; f.p.addScaledVector(f.v, dt); if (f.p.y < 0.45) { f.p.y = 0.45; f.v.set(0, 0, 0); } }
      f.m.position.set(f.p.x, f.p.y + 0.15 + Math.sin(f.t * 3) * 0.1, f.p.z);
      f.m.rotation.y += dt;
      if (f.ring) f.ring.mesh.position.set(f.p.x, 0.05, f.p.z);
      if (Math.random() < dt * 4) fx.motes(f.p, 1, [0.4, 1.3, 0.6], { radius: 0.3, rise: 0.8, life: 0.7, size: 0.04 });
      // fruit waits on the ground while you're at full health, so none is wasted
      if (H && !H.dead && f.t > 0.4 && H.hp < H.stats.maxHp - 0.5 && Math.hypot(H.pos.x - f.p.x, H.pos.z - f.p.z) < 1.0) {
        H.heal(H.stats.maxHp * 0.2);
        fx.motes({ x: H.pos.x, y: 0.4, z: H.pos.z }, 16, [0.4, 1.4, 0.6], { radius: 0.8, rise: 2.2, life: 0.9, size: 0.06 });
        G.audio.play('heal');
        G.fx.shock(H.pos, 2.4, [0.3, 1.2, 0.5], { life: 0.4, thick: 0.08, color2: [0.7, 1.6, 0.8] });
        if (f.ring) G.fx.releaseDecal(f.ring);
        f.m.visible = false; this.fruitPool.push(f.m); this.fruits.splice(i, 1);
      }
    }

    // chests
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const c = this.chests[i];
      c.t += dt;
      const fall = clamp(c.t / 0.5, 0, 1);
      const y = c.t < 0.5 ? 10 * (1 - fall * fall) : 0;
      c.m.position.set(c.p.x, y, c.p.z);
      if (c.t >= 0.5 && !c.landed) {
        c.landed = true;
        fx.dust(c.p, 8, 0.6, { size: 0.5, speed: 3, opacity: 0.35, life: 0.6 });
        fx.shock(c.p, 2, [1.2, 0.8, 0.25], { life: 0.4, thick: 0.08, color2: [1.6, 1.2, 0.5] });
        G.audio.play('land', 0.6);
      }
      if (c.landed && !c.opened && Math.random() < dt * 8) fx.motes({ x: c.p.x, y: 0.4, z: c.p.z }, 1, [1.4, 1.0, 0.35], { radius: 0.6, rise: 1.8, life: 1.0, size: 0.05 });
      if (c.landed && !c.opened && H && !H.dead && Math.hypot(H.pos.x - c.p.x, H.pos.z - c.p.z) < 1.4) {
        c.opened = true; c.openT = 0;
        fx.flare({ x: c.p.x, y: 1.0, z: c.p.z }, 2.4, [1.6, 1.3, 0.7], 0.25, 0.8);
        fx.beam(c.p.x, c.p.z, { radius: 0.32, height: 7, life: 0.55, color: [0.9, 0.6, 0.18], core: [1.3, 1.05, 0.55] });
        fx.motes({ x: c.p.x, y: 0.5, z: c.p.z }, 18, [1.4, 1.0, 0.35], { radius: 0.5, rise: 3.2, life: 1.2, size: 0.06 });
        fx.spark({ x: c.p.x, y: 0.9, z: c.p.z }, 30, [1.5, 1.0, 0.35], { speed: 8, up: 7, size: 0.05, life: 0.7 });
        fx.light(c.p.x, 2, c.p.z, [1.6, 1.1, 0.4], 9, 9, 0.6);
        this.coin(c.p, 4);
        G.audio.play('chest');
        G.fx.after(0.45, () => G.openChest());
      }
      if (c.opened) {
        c.openT += dt;
        if (c.lid) c.lid.rotation.x = -Math.min(1.9, easeOutBack(clamp(c.openT / 0.35, 0, 1)) * 1.9);
        if (c.openT > 3) {
          c.m.visible = false;
          if (c.beam) { fx.releaseDecal(c.beam); c.beam = null; }
          this.chestPool.push(c); this.chests.splice(i, 1);
        }
      }
    }
  }

  _collect(g) {
    const G = this.G, H = G.hero;
    if (g.kind === 'gem') {
      G.addXP(GEM_TIERS[g.tier].xp * H.stats.wisdom);
      G.fx.spark({ x: H.pos.x, y: 1.1, z: H.pos.z }, 2, GEM_TIERS[g.tier].spark, { speed: 3, up: 2, size: 0.035, life: 0.22 });
      G.audio.play('gem', Math.min(12, G.xpStreak));
    } else if (g.kind === 'coin') {
      G.addGold(1);
      G.audio.play('coin');
    }
  }

  clear() {
    for (const f of this.fruits) if (f.ring) this.G.fx.releaseDecal(f.ring);
    this.items.length = 0;
    for (const s of this.gemSets) { s.begin(); s.end(); }
    this.coinSet.begin(); this.coinSet.end();
    for (const f of this.fruits) { f.m.visible = false; this.fruitPool.push(f.m); }
    this.fruits.length = 0;
    for (const c of this.chests) { c.m.visible = false; if (c.beam) this.G.fx.releaseDecal(c.beam); c.beam = null; c.landed = false; this.chestPool.push(c); }
    this.chests.length = 0;
    this.vacuum = 0;
  }
}
