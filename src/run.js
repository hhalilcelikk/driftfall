import * as THREE from 'three';
import { U_TIME, styleShared } from './materials.js';
import { cloneRoot } from './assets.js';
import { DECAL } from './vfx.js';
import { PAL } from './combat.js';
import { ISLANDS_PER_SECTION, ISLAND_KIND, ABILITIES } from './data.js';
import { worldFor } from './worlds.js';
import { SHAPES } from './island.js';
import { TYPES } from './enemies.js';
import { rand, TAU, clamp, lerp, mulberry32, pick } from './util.js';

// =====================================================================================
//  The run: a section is 10 islands. Each island drops 3-4 waves of monsters from the sky;
//  clearing it opens a portal at the far end. Elites on 3 and 8 carry a chest, bosses hold
//  islands 5 and 10. After the first boss an angel (or, if the boss never hit you, a devil)
//  waits by the portal. Clearing island 10 ends the section.
// =====================================================================================

// ------------------------------------------------------------------ portal
const SWIRL_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SWIRL_FRAG = /* glsl */`
uniform float uTime; uniform float uOpen; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv;
void main(){
  vec2 c = vUv - 0.5; float r = length(c) * 2.0; float a = atan(c.y, c.x);
  float sw = sin(a * 3.0 + r * 9.0 - uTime * 4.5) * 0.5 + 0.5;
  float sw2 = sin(a * 5.0 - r * 6.0 + uTime * 2.7) * 0.5 + 0.5;
  float core = smoothstep(0.55, 0.0, r);
  vec3 col = mix(uA, uB, sw * 0.7 + sw2 * 0.3) * (0.55 + 1.6 * core);
  float alpha = (sw * 0.55 + sw2 * 0.25 + core * 0.8) * smoothstep(1.0, 0.82, r) * uOpen;
  gl_FragColor = vec4(col * alpha, 1.0);
}`;

class Portal {
  constructor(G) {
    this.G = G;
    const grp = new THREE.Group();
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.9, 1.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 8, 56), this.ringMat);
    this.u = { uTime: U_TIME, uOpen: { value: 0 }, uA: { value: new THREE.Color(0.08, 0.45, 0.7) }, uB: { value: new THREE.Color(0.55, 0.2, 1.1) } };
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.22, 48), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: SWIRL_VERT, fragmentShader: SWIRL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    grp.add(this.ring, this.disc);
    this.ring.position.y = this.disc.position.y = 1.45;
    this.grp = grp;
    grp.visible = false;
    G.scene.add(grp);
    this.open = 0; this.opening = false; this.acc = 0; this.decal = null;
  }
  place(p) {
    this.p = new THREE.Vector3(p.x, 0, p.z);
    this.grp.position.copy(this.p);
    this.grp.visible = true;
    this.open = 0; this.opening = false;
    this.u.uOpen.value = 0;
    this.ringMat.opacity = 0.18;
    if (this.decal) this.G.fx.releaseDecal(this.decal);
    this.decal = this.G.fx.decal(DECAL.sigil, p.x, p.z + 0.2, 1.7, { color: [0.1, 0.35, 0.45], color2: [0.3, 0.7, 0.9], manual: true, alpha: 0.35, pull: 0.4, gain: 0.3, persistent: true });
  }
  activate() {
    const G = this.G, p = this.p, fx = G.fx;
    this.opening = true;
    fx.flare({ x: p.x, y: 1.4, z: p.z }, 3.2, [0.8, 1.4, 1.6], 0.3, 0.9);
    fx.shock(p, 4, [0.25, 0.9, 1.2], { life: 0.6, thick: 0.08, color2: [0.8, 1.4, 1.6] });
    fx.beam(p.x, p.z, { radius: 0.5, height: 14, life: 0.7, color: [0.2, 0.6, 1.0], core: [0.8, 1.3, 1.6] });
    fx.spark({ x: p.x, y: 1.4, z: p.z }, 30, [0.5, 1.2, 1.5], { speed: 8, up: 4, size: 0.05, life: 0.6 });
    if (this.decal) { this.decal.u.uAlpha.value = 0.9; }
    G.audio.play('chest');
  }
  update(dt) {
    if (!this.grp.visible) return;
    const G = this.G, fx = G.fx, p = this.p;
    if (this.opening) this.open = Math.min(1, this.open + dt * 1.6);
    const o = this.open;
    this.u.uOpen.value = o;
    this.ringMat.opacity = 0.18 + o * 0.82;
    this.ring.rotation.z += dt * 0.6;
    // face the camera a little
    this.grp.rotation.y = 0;
    const L = G.world.portalLight;
    L.position.set(p.x, 1.6, p.z + 0.6);
    L.intensity = o * (7 + Math.sin(G.time * 5) * 1.2);
    if (o > 0.2) {
      this.acc += dt;
      while (this.acc > 0.05) {
        this.acc -= 0.05;
        const a = rand(0, TAU);
        fx.motes({ x: p.x + Math.cos(a) * 1.2, y: 1.45 + Math.sin(a) * 1.2, z: p.z }, 1, [0.3, 1.0, 1.3], { radius: 0.1, rise: 0.6, life: 0.7, size: 0.05 });
      }
    }
  }
  hide() {
    this.grp.visible = false;
    if (this.decal) { this.G.fx.releaseDecal(this.decal); this.decal = null; }
    this.G.world.portalLight.intensity = 0;
  }
}

// ------------------------------------------------------------------ angel / devil shrine
class Shrine {
  constructor(G, kind, p) {
    this.G = G; this.kind = kind; this.p = p; this.t = 0; this.used = false; this.gone = 0;
    const angel = kind === 'angel';
    const pal = angel ? { main: [1.2, 1.0, 0.5], core: [1.7, 1.5, 0.9] } : { main: [1.4, 0.12, 0.2], core: [1.8, 0.5, 0.4] };
    this.pal = pal;
    // a stone plinth with a glowing crystal floating over it: gold with a halo for the angel,
    // blood red inside a turning ring for the devil
    const grp = this.grp = new THREE.Group();
    grp.position.set(p.x, 0, p.z);
    const base = cloneRoot(G.assets, 'Pillar_Short');
    styleShared(base, { cast: true, receive: true });
    base.scale.setScalar(0.6);
    grp.add(base);
    const top = new THREE.Box3().setFromObject(base).max.y;
    this.mats = [];
    const glow = (r, g, b, o = {}) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), ...o }); this.mats.push(m); return m; };
    const crystal = this.crystal = cloneRoot(G.assets, angel ? 'Crystal_Teal' : 'Crystal_Violet');
    const cm = angel ? glow(1.5, 1.2, 0.55) : glow(1.5, 0.12, 0.22);
    crystal.traverse(o => { if (o.isMesh) { o.material = cm; o.castShadow = false; } });
    crystal.scale.setScalar(angel ? 0.5 : 0.55);
    this.cy = top + 0.85;
    crystal.position.y = this.cy;
    grp.add(crystal);
    this.geos = [new THREE.TorusGeometry(angel ? 0.42 : 0.75, angel ? 0.04 : 0.03, 8, 48)];
    const hm = glow(...pal.core, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.halo = new THREE.Mesh(this.geos[0], hm);
    if (angel) { this.halo.rotation.x = Math.PI / 2; this.halo.position.y = this.cy + 0.95; }
    else this.halo.position.y = this.cy + 0.2;
    grp.add(this.halo);
    G.scene.add(grp);
    this.decal = G.fx.decal(DECAL.sigil, p.x, p.z, 1.6, { color: pal.main, color2: pal.core, manual: true, alpha: 0.9, pull: 0.4, gain: 0.5, persistent: true });
    this.light = G.world.hold(pal.main, 6, 9);
    this.light.set(new THREE.Vector3(p.x, 2, p.z));
    G.fx.beam(p.x, p.z, { radius: 0.4, height: 12, life: 0.8, color: pal.main, core: pal.core });
    G.fx.shock(p, 3, pal.main, { life: 0.5, thick: 0.08, color2: pal.core });
    G.audio.play('chest');
  }
  update(dt) {
    const G = this.G, H = G.hero, fx = G.fx, p = this.p;
    this.t += dt;
    const t = this.t;
    this.crystal.position.y = this.cy + Math.sin(t * 2) * 0.12;
    this.crystal.rotation.y += dt * 1.2;
    if (this.kind === 'angel') this.halo.position.y = this.cy + 0.95 + Math.sin(t * 2) * 0.12;
    else { this.halo.rotation.y += dt * 2.4; this.halo.rotation.x = Math.sin(t * 1.3) * 0.5; }
    if (this.used) {
      // the shrine sinks away once it has given its gift
      this.gone = Math.min(1, this.gone + dt * 1.5);
      const k = 1 - this.gone;
      this.crystal.scale.setScalar((this.kind === 'angel' ? 0.5 : 0.55) * k);
      this.halo.scale.setScalar(k);
      this.grp.position.y = -1.4 * this.gone * this.gone;
      return;
    }
    if (Math.random() < dt * 14) {
      const a = rand(0, TAU), r = rand(0.2, 1.0);
      fx.motes({ x: p.x + Math.cos(a) * r, y: 0.3, z: p.z + Math.sin(a) * r }, 1, this.pal.main, { radius: 0.1, rise: 2.4, life: 1.0, size: 0.06 });
    }
    fx.glow({ x: p.x, y: this.crystal.position.y, z: p.z }, 1.6, this.pal.main, 0.05, 0.5);
    if (H && !H.dead && Math.hypot(H.pos.x - p.x, H.pos.z - p.z) < 1.6) {
      this.used = true;
      fx.flare({ x: p.x, y: this.cy, z: p.z }, 3, this.pal.core, 0.3, 0.9);
      G.openShrine(this.kind);
    }
  }
  dispose() {
    this.G.scene.remove(this.grp);
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    this.G.fx.releaseDecal(this.decal);
    this.light.release();
  }
}

// ------------------------------------------------------------------ the runner
// how much of a wave's budget each monster takes
const cost = k => (TYPES[k] && TYPES[k].cost) || 2;
// island sizes (half-widths in metres): each island in a section gets a different one
const SIZES = {
  compact: { rx: [9.8, 10.3], rz: [13.3, 14.0] },
  long: { rx: [9.3, 9.9], rz: [15.6, 16.6] },
  wide: { rx: [11.6, 12.3], rz: [13.4, 14.2] },
  large: { rx: [10.8, 11.5], rz: [14.8, 15.8] },
  boss: { rx: [11.6, 12.2], rz: [14.0, 14.8] },
  final: { rx: [12.4, 13.0], rz: [14.8, 15.6] },
};

export class Runner {
  constructor(G) {
    this.G = G;
    this.portal = new Portal(G);
    this.shrine = null;
    this.phase = 'idle';
    this.t = 0;
  }

  // ---------------------------------------------------------------- section / island setup
  startSection(section, seed = null) {
    const G = this.G;
    this.section = section;
    this.island = 0;
    this.seed = seed ?? ((Date.now() & 0xffff) ^ (section * 7919));
    this.rng = mulberry32(this.seed);
    this.world = worldFor(section);
    this.biome = this.world;
    // every island in the section gets its own shape, size and layout
    const rng = this.rng, W = this.world;
    const shapes = [...SHAPES], layouts = [...(W.layouts || [])];
    const sizes = ['compact', 'long', 'wide', 'large'];
    const take = arr => arr.splice(Math.floor(rng() * arr.length), 1)[0];
    let si = Math.floor(rng() * 4);
    this.plan = ISLAND_KIND.map((kind, i) => {
      const boss = kind === 'boss';
      return {
        kind,
        preset: boss ? (i === 9 ? pick(['oval', 'hex']) : pick(['oval', 'quad', 'kite'])) : (take(shapes) || pick(SHAPES)),
        layout: boss ? pick(W.bossLayouts || ['arena']) : (take(layouts) || pick(W.layouts)),
        size: boss ? (i === 9 ? 'final' : 'boss') : sizes[(si++) % 4],
      };
    });
    G.run.section = section;
    G.run.biome = this.world;
    G.run.seed = this.seed;
  }

  // build island n (1-based) and drop the hero onto it
  enterIsland(n) {
    const G = this.G;
    this.island = n;
    if (G.guide) G.guide.onIsland(n);
    const plan = this.plan[n - 1];
    const sect = this.section;
    this.kind = plan.kind;
    // difficulty
    // every section starts the hero fresh, so the step up between sections stays within
    // what a section's gold buys in upgrades (and, later, items)
    const sm = 1 + 0.25 * (sect - 1);
    G.run.island = n;
    G.run.sectMul = sm;
    G.run.hpMul = sm * (1 + 0.11 * (n - 1));
    G.run.dmgMul = (1 + 0.15 * (sect - 1)) * (1 + 0.04 * (n - 1));
    // clean up the last island
    this._clearIsland();
    const boss = plan.kind === 'boss';
    // sizes come from a per-island generator so a resumed island is built the same way
    const srng = mulberry32((this.seed * 131 + n * 7) >>> 0);
    const S = SIZES[plan.size] || SIZES.compact;
    const spec = {
      seed: (this.seed * 31 + n * 977) >>> 0, biome: this.world, kind: plan.kind,
      rx: lerp(S.rx[0], S.rx[1], srng()), rz: lerp(S.rz[0], S.rz[1], srng()),
      preset: plan.preset, layout: plan.layout,
    };
    void boss;
    const isl = G.world.setIsland(spec);
    G.fitIsland();
    this.portal.place(isl.portal);
    G.hero.place(isl.start);
    G.hero.hitThisIsland = 0;
    G.snapCamera();
    // waves
    this.waves = this._plan(n, plan.kind);
    this.wave = -1;
    this.phase = 'drop';
    this.t = 0;
    G.hud.setIsland(sect, n, this.biome.name);
    G.beginDrop();
    // the save point: quitting now (or losing the tab) resumes here
    if (G.saveRun) G.saveRun();
  }
  _clearIsland() {
    const G = this.G;
    G.fx.clearTransient();
    G.enemies.clear();
    if (G.hazards) G.hazards.clear();
    G.proj.clear();
    G.pickups.clear();
    G.skills.clear();
    if (G.build) G.build.clearIsland();
    if (this.shrine) { this.shrine.dispose(); this.shrine = null; }
    this.portal.hide();
    G.hud.boss([]);
  }

  // wave plans for one island. A wave arrives in groups: the next group drops when the
  // last one is nearly dead (or after a while), so the fight keeps flowing for 60-90 s.
  _plan(n, kind) {
    const sect = this.section, rng = this.rng;
    if (kind === 'boss') return [{ boss: this.world.bosses[n === 10 ? 1 : 0], groups: [] }];
    const nWaves = n <= 2 || kind === 'elite' ? 3 : 4;
    const out = [];
    for (let w = 0; w < nWaves; w++) {
      const budget = (7 + 1.6 * n) * (1 + 0.12 * (sect - 1)) * (1 + 0.12 * w);
      out.push({ groups: this._split(this._compose(budget, n, sect, rng)) });
    }
    if (kind === 'elite') {
      const E = this.world.elites;
      const eliteType = n === 3 ? E[0] : pick(E);
      out[out.length - 1] = { groups: this._split(this._compose(7 + n * 0.8, n, sect, rng)), elite: eliteType };
    }
    return out;
  }
  // split a pack into drop groups (big ones first, so the bruisers lead)
  _split(pack) {
    if (pack.length <= 5) return [pack];
    const k = pack.length <= 10 ? 2 : 3, out = Array.from({ length: k }, () => []);
    pack.sort((a, b) => cost(b) - cost(a)).forEach((t, i) => out[i % k].push(t));
    return out;
  }
  // a pack of monsters from this world's roster: types join as the islands go on; heavies
  // (big ones) at most one per wave
  _compose(budget, n, sect, rng) {
    const R = this.world.roster;
    // a world brings in its monsters island by island; later sections bring them in sooner
    const early = sect >= 3 ? 1 : 0;
    const types = Object.entries(R).filter(([, [from]]) => n >= from - early).map(([k, [, w]]) => [k, w]);
    let heavy = false;
    const pack = [];
    let left = budget;
    while (left >= 1 && pack.length < 16) {
      const opts = types.filter(([t]) => cost(t) <= left + 0.5 && !(heavy && TYPES[t].big));
      if (!opts.length) break;
      let s = rng() * opts.reduce((a, b) => a + b[1], 0), pickT = opts[0][0];
      for (const [t, w] of opts) { s -= w; if (s <= 0) { pickT = t; break; } }
      if (TYPES[pickT].big) heavy = true;
      pack.push(pickT);
      left -= cost(pickT);
    }
    return pack;
  }

  // drop a wave from the sky
  _spawnWave(i) {
    const G = this.G, E = G.enemies, W = this.waves[i];
    this.wave = i;
    this.waveT = 0;
    this.group = 0;
    this.groupT = 0;
    if (W.boss) {
      const P = G.world.isl.poly;
      const q = { x: (P.minX + P.maxX) / 2, z: P.minZ + (P.maxZ - P.minZ) * 0.33 };
      E.spawnBoss(W.boss, q.x, q.z);
      G.hud.toast(W.boss.name, W.boss.final ? 'the island shakes' : 'a giant falls from the nebula');
      G.audio.play('bossIn');
      return;
    }
    this._spawnGroup(W, 0);
    if (W.elite) {
      const q = this._spot(7.5, []);
      E.spawn(W.elite, q.x, q.z, 0.6, { elite: true, scale: 1.35 });
      G.hud.toast('ELITE', 'it carries treasure');
      G.audio.play('warn');
    }
  }
  _spot(minD, spots) {
    const G = this.G, H = G.hero, P = G.world.isl.poly;
    for (let k = 0; k < 40; k++) {
      const q = P.randomPoint(Math.random, 1.6);
      if (Math.hypot(q.x - H.pos.x, q.z - H.pos.z) < minD) continue;
      if (G.world.obstacleAt(q.x, q.z, 1.1)) continue;
      if (spots.some(s => Math.hypot(s.x - q.x, s.z - q.z) < 1.6)) continue;
      spots.push(q);
      return q;
    }
    return P.randomPoint(Math.random, 1.6);
  }
  _spawnGroup(W, g) {
    const E = this.G.enemies, spots = [];
    this.group = g;
    this.groupT = 0;
    this.groupN = W.groups[g].length;
    W.groups[g].forEach((key, k) => {
      const q = this._spot(key === 'colossus' ? 8 : 6, spots);
      E.spawn(key, q.x, q.z, 0.15 + k * 0.09);
    });
  }

  // ---------------------------------------------------------------- hooks
  onKill() {}
  onBossDown(e) {
    const G = this.G;
    G.hitstop(0.12);
    G.flash([1.0, 0.8, 0.5], 0.3);
    // its minions crumble with it
    for (const o of [...G.enemies.list]) G.fx.after(rand(0.1, 0.8), () => { if (o.alive) G.enemies.kill(o); });
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const G = this.G, H = G.hero;
    this.portal.update(dt);
    if (this.shrine) this.shrine.update(dt);
    if (!H || G.state === 'dying') return;
    this.t += dt;
    switch (this.phase) {
      case 'drop':
        if (G.state === 'play' && this.t > 0.1) { this.phase = 'intro'; this.t = 0; }
        break;
      case 'intro':
        // (the first-run guide holds the first wave until the player has tried moving)
        if (G.guide && G.guide.holdWave(this)) break;
        if (this.t > (this.kind === 'boss' ? 1.0 : 0.6)) { this._spawnWave(0); this.phase = 'wave'; this.t = 0; if (G.guide) G.guide.onWave(); }
        break;
      case 'wave': {
        const W = this.waves[this.wave];
        this.groupT += dt;
        // reinforcements: when the group on the field is nearly gone, or it has been a while
        if (W.groups && this.group < W.groups.length - 1) {
          const alive = G.enemies.list.length;
          if (alive <= Math.max(1, Math.floor(this.groupN * 0.3)) || this.groupT > 11) this._spawnGroup(W, this.group + 1);
          break;
        }
        if (this.t > 0.5 && G.enemies.list.length === 0) {
          G.pickups.collectAll();
          if (this.wave < this.waves.length - 1) { this.phase = 'between'; this.t = 0; }
          else this._islandCleared();
        }
        break;
      }
      case 'between':
        // let the loot fly in, take any level-ups, then drop the next wave
        if (this.t > 1.0 && G.state === 'play') G.tryLevelUp();
        if (this.t > 1.6 && G.state === 'play' && G.pendingLevels === 0) { this._spawnWave(this.wave + 1); this.phase = 'wave'; this.t = 0; }
        break;
      case 'cleared':
        if (this.t > 0.9 && G.state === 'play') G.tryLevelUp();
        if (this.island === ISLANDS_PER_SECTION) {
          if (this.t > 2.6 && G.state === 'play' && G.pendingLevels === 0) { this.phase = 'done'; G.sectionCleared(); }
          break;
        }
        if (G.state === 'play' && this.portal.open >= 0.6 && Math.hypot(H.pos.x - this.portal.p.x, H.pos.z - this.portal.p.z) < 1.35) this._enterPortal();
        break;
      case 'portal': {
        const k = this.t;
        G.fadeA = clamp(k / 0.45, 0, 1);
        if (k > 0.5 && !this.built) { this.built = true; this.enterIsland(this.island + 1); this.phase = 'portalIn'; this.t = 0; }
        break;
      }
      case 'portalIn':
        G.fadeA = 1 - clamp(this.t / 0.5, 0, 1);
        if (this.t > 0.05 && this.phase === 'portalIn' && G.state === 'drop') { /* hero is falling in */ }
        if (this.t >= 0.5) { G.fadeA = 0; this.phase = 'drop'; this.t = 0; }
        break;
    }
  }

  _islandCleared() {
    const G = this.G, H = G.hero;
    this.phase = 'cleared';
    this.t = 0;
    const last = this.island === ISLANDS_PER_SECTION;
    G.run.cleared = this.island;
    G.addGold(3 + this.island);
    H.heal(H.stats.maxHp * (0.08 + H.stats.recovery));
    G.hud.markIsland(this.island);
    if (last) {
      G.hud.toast('SECTION CLEARED', this.biome.name);
      G.audio.play('victory');
      return;
    }
    G.hud.toast(this.kind === 'boss' ? 'BOSS DEFEATED' : 'ISLAND CLEARED', 'the portal is open');
    G.fx.after(0.5, () => this.portal.activate());
    if (G.guide) G.guide.onCleared(this);
    // after the first boss: an angel, or a devil if the boss never touched you
    if (this.kind === 'boss') {
      const kind = H.hitThisIsland === 0 || Math.random() < 0.25 ? 'devil' : 'angel';
      const p = new THREE.Vector3(this.portal.p.x, 0, this.portal.p.z + 4.2);
      G.world.resolve(p, 1);
      G.fx.after(1.2, () => { if (this.phase === 'cleared') this.shrine = new Shrine(G, kind, p); });
    }
  }
  _enterPortal() {
    const G = this.G, H = G.hero, p = this.portal.p;
    this.phase = 'portal';
    this.t = 0;
    this.built = false;
    G.state = 'portal';
    H.controls = false;
    G.input.setEnabled(false);
    for (let i = 0; i < 4; i++) H.spawnGhost(H.pal.main, 0.5 + i * 0.1, 0.6, { x: H.pos.x, y: i * 0.4, z: H.pos.z }, H.yaw);
    H.model.visible = false;
    G.fx.beam(p.x, p.z, { radius: 0.7, height: 16, life: 0.6, color: [0.2, 0.6, 1.0], core: [0.8, 1.3, 1.6] });
    G.fx.flare({ x: p.x, y: 1.4, z: p.z }, 3.5, [0.8, 1.4, 1.6], 0.3, 1);
    G.audio.play('dash');
  }
  dispose() {
    this._clearIsland();
  }
}
