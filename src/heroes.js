import * as THREE from 'three';
import { cloneRoot } from './assets.js';
import { styleInstance, setFlash } from './materials.js';
import { findNode, damp, angleDamp, clamp, lerp, easeOutCubic, easeInOut, rand, TAU } from './util.js';
import { C, Trail, DECAL } from './vfx.js';
import { HEROES } from './data.js';
import { PAL } from './combat.js';

// the warrior's sword at rest: blade forward and a little down out of a normal grip
const W_REST = 0.45;

export const HERO_PAL = { warrior: PAL.steel, mage: PAL.arcane, archer: PAL.nature, ninja: PAL.blood };

const GHOST_VERT = /* glsl */`
varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const GHOST_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uAlpha;
varying vec3 vN; varying vec3 vV;
void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f = clamp(f, 0.0, 1.0); float a = (0.1 + f * f * 0.9) * uAlpha; gl_FragColor = vec4(uColor * a, 0.0); }`;

const FLASH_WHITE = new THREE.Color(1.1, 1.2, 1.3);
const FLASH_HURT = new THREE.Color(1.6, 0.2, 0.25);
const sk = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// =====================================================================================
//  Rig: the hero model plus procedural animation. Used by the playable hero and the
//  hero-select lineup.
// =====================================================================================
export class Rig {
  constructor(G, id) {
    this.G = G; this.id = id; this.def = HEROES[id];
    const m = cloneRoot(G.assets, this.def.root);
    this.model = m;
    this.scale = 1.55;
    m.scale.setScalar(this.scale);
    this.mats = styleInstance(m, { rim: this.def.rim, rimPow: 2.8, hit: true });
    const P = n => findNode(m, n);
    this.p = { hips: P('Hips'), torso: P('Torso'), head: P('Head'), armL: P('ArmL'), armR: P('ArmR'), weapon: P('Weapon'), back: P('Back'), legL: P('LegL'), legR: P('LegR') };
    this.hipsY = this.p.hips ? this.p.hips.position.y : 0.62;
    this.phase = 0; this.t = rand(0, 10);
    this._tmp = new THREE.Vector3();
  }

  // world-space point where projectiles / effects leave the weapon
  muzzle(out) {
    const w = this.p.weapon;
    this.model.updateMatrixWorld(true);
    if (!w) return out.copy(this.model.position).setY(1.2);
    switch (this.id) {
      case 'warrior': return w.localToWorld(out.set(0, 0, 1.15));
      case 'mage': return w.localToWorld(out.set(0, 1.29, 0));
      case 'archer': return w.localToWorld(out.set(0, 0, 0.1));
      default: return w.localToWorld(out.set(0, 0, 0.1));
    }
  }

  /**
   * s: { run, act, dashing, air, hurt, yaw }
   * act: { kind, t, dur, flip }
   */
  pose(dt, s) {
    const p = this.p, id = this.id;
    this.t += dt;
    const run = clamp(s.run || 0, 0, 1.2);
    this.phase += dt * (5 + 9 * run);
    const ph = this.phase, t = this.t;
    const breath = Math.sin(t * 2.2) * (1 - Math.min(1, run));

    let hipsY = this.hipsY + Math.abs(Math.cos(ph)) * 0.06 * run, hipsYaw = Math.sin(ph) * 0.15 * run;
    let legL = Math.sin(ph) * 0.95 * run, legR = -legL;
    let tX = 0.18 * run + breath * 0.02, tY = -Math.sin(ph) * 0.12 * run, tZ = 0;
    let hX = 0, hY = 0;
    let aLx = -Math.sin(ph) * 0.8 * run, aLy = 0, aLz = 0.12;
    let aRx = Math.sin(ph) * 0.5 * run, aRy = 0, aRz = -0.08;
    let wX = 0, wY = 0, wZ = 0;
    let backX = -(0.1 + run * 0.55 + Math.sin(ph * 2) * 0.09 * run), backZ = Math.sin(t * 1.7) * 0.04;
    let spin = 0, lift = 0;

    // ---------------------------------------------- class stance
    if (id === 'warrior') { wX = W_REST; }
    else if (id === 'mage') { aRx += -0.32; aRz = -0.14; wX = 0.34; aLx += -0.1; tX += 0.04; }
    else if (id === 'archer') { aLx += -0.18; aLz = 0.2; wZ = 0.25; wX = -0.1; }
    else if (id === 'ninja') { tX += 0.16; hipsY -= 0.035; aRx += -0.35; aRz = -0.3; aLx += -0.2; aLz = 0.3; hX = -0.12; }

    // ---------------------------------------------- actions
    const a = s.act;
    if (a) {
      const k = clamp(a.t / a.dur, 0, 1), T = a.t;
      switch (a.kind) {
        case 'swing': {
          const u = clamp(T / 0.13, 0, 1), e = easeOutCubic(u);
          const rec = clamp((T - 0.13) / Math.max(0.01, a.dur - 0.13), 0, 1);
          const f = a.flip ? -1 : 1;
          tY = lerp(-1.05 * f, 1.25 * f, e) * (1 - rec * 0.6);
          aRz = -1.35 * (1 - rec); aRy = lerp(0.8 * f, -0.9 * f, e) * (1 - rec);
          wX = lerp(0.05, W_REST, rec * rec); tX = 0.3;
          break;
        }
        case 'spin': {
          const rec = clamp((T - 0.24) / Math.max(0.01, a.dur - 0.24), 0, 1);
          spin = easeInOut(clamp(T / 0.24, 0, 1)) * TAU;
          aRz = -1.45 * (1 - rec); wX = lerp(0, W_REST, rec); tX = 0.25;
          break;
        }
        case 'cleave': {
          const wind = sk(T, 0, 0.14), strike = easeOutCubic(clamp((T - 0.14) / 0.1, 0, 1));
          const rec = clamp((T - 0.3) / Math.max(0.01, a.dur - 0.3), 0, 1);
          tY = (lerp(0, -1.4, wind) + strike * 3.1) * (1 - rec);
          aRz = -1.3 * (1 - rec); aRy = (lerp(0, 1.1, wind) - strike * 2.4) * (1 - rec);
          wX = lerp(0.1, W_REST, rec * rec); tX = lerp(-0.1, 0.45, strike) * (1 - rec); hipsY -= 0.08 * strike * (1 - rec);
          legL = 0.5 * strike * (1 - rec); legR = -0.4 * strike * (1 - rec);
          break;
        }
        case 'leap': {
          const air = a.air || 0.45;
          if (T < air) {
            const u = T / air;
            tX = lerp(-0.1, -0.35, u); aRx = lerp(-1.6, -2.9, sk(u, 0, 0.5)); aLx = -2.4 * sk(u, 0, 0.4); wX = 0.5;
            legL = -1.2; legR = -0.5; backX = -1.2;
          } else {
            const u = clamp((T - air) / Math.max(0.01, a.dur - air), 0, 1);
            const hit = 1 - sk(u, 0.35, 1);
            tX = 0.75 * hit; aRx = lerp(-0.8, 0.1, u) * hit; wX = lerp(1.45, W_REST, u * u); aLx = -0.3 * hit;
            hipsY -= 0.16 * hit; legL = 0.9 * hit; legR = -0.6 * hit;
          }
          break;
        }
        case 'cast': {
          const amt = k < 0.22 ? easeOutCubic(k / 0.22) : 1 - sk(k, 0.4, 1);
          aRx = lerp(aRx, -1.1, amt); aRz = lerp(aRz, -0.05, amt); wX = lerp(wX, 1.95, amt);
          tX += 0.1 * amt; aLx = lerp(aLx, -0.35, amt); tY = lerp(tY, 0.18, amt);
          break;
        }
        case 'nova': {
          const up = sk(T, 0, 0.22), down = easeOutCubic(clamp((T - 0.22) / 0.08, 0, 1)), rec = sk(k, 0.6, 1);
          aRx = lerp(lerp(-0.3, -2.8, up), -0.55, down) * (1 - rec) + aRx * rec;
          wX = lerp(lerp(0.3, 0.25, up), W_REST, down) * (1 - rec) + wX * rec;
          aLx = lerp(-2.2 * up, -0.4, down) * (1 - rec);
          tX = lerp(-0.25 * up, 0.55, down) * (1 - rec); hipsY -= 0.12 * down * (1 - rec);
          legL = 0.4 * down * (1 - rec); legR = -0.4 * down * (1 - rec);
          break;
        }
        case 'call': {
          const up = sk(T, 0, 0.25), point = sk(T, 0.32, 0.45), rec = sk(k, 0.75, 1);
          aRx = lerp(lerp(-0.3, -2.7, up), -1.5, point) * (1 - rec) + aRx * rec;
          aLx = lerp(-2.6 * up, -0.4, point) * (1 - rec); aLz = 0.12 + 0.35 * up * (1 - point);
          wX = lerp(0.2, 1.7, point) * (1 - rec) + wX * rec; hX = -0.45 * up * (1 - point) * (1 - rec); tX = -0.2 * up * (1 - point) + 0.2 * point * (1 - rec);
          break;
        }
        case 'shoot': case 'charge': case 'volley': {
          // bow arm straight out at the target, bow held upright, string hand drawn to the cheek
          const rel = a.rel || 0.45;
          const raise = sk(k, 0, Math.min(0.3, rel * 0.6)), draw = sk(k, 0.05, rel * 0.95), snap = sk(k, rel, rel + 0.1), rec = sk(k, 0.74, 1);
          const hold = 1 - rec;
          const upA = a.kind === 'volley' ? 0.85 : 0;
          const armL = -1.5 - upA;
          const twistT = 0.5 * raise * hold;
          tY = -twistT; tX = (a.kind === 'charge' ? 0.14 : 0.04) * hold;
          // the bow arm swings back toward the target to undo the torso twist
          aLx = lerp(aLx, armL, raise) * hold + aLx * rec; aLy = 0; aLz = 0.1 + twistT * 1.05;
          // counter-rotate the bow so it stays upright in the outstretched hand, with a slight cant
          wX = lerp(-0.1, -armL - 0.08, raise) * hold - 0.1 * rec; wZ = lerp(0.25, 0.16 - aLz * 0.8, raise * hold); wY = 0;
          // string hand: from the bow back to the chest, then flicks open on release
          const pull = draw * (1 - snap);
          aRx = lerp(-0.25, armL + 0.25, raise) * hold + aRx * rec;
          aRy = 0;
          aRz = (lerp(0.35, 1.05, pull) - 0.5 * snap) * raise * hold + aRz * rec;
          hX = -upA * 0.4 * hold; hY = twistT * 0.8;
          break;
        }
        case 'throw': case 'lob': {
          const big = a.kind === 'lob' ? 1.3 : 1;
          const wind = sk(k, 0, 0.32), fling = easeOutCubic(clamp((k - 0.32) / 0.22, 0, 1)), rec = sk(k, 0.62, 1);
          aRx = (lerp(-0.4, 0.7 * big, wind) * (1 - fling) + lerp(0.7 * big, -2.1 * big, fling) * fling) * (1 - rec) + aRx * rec;
          aRz = lerp(-0.6, -0.15, fling) * (1 - rec) + aRz * rec;
          tY = (lerp(0, 0.45, wind) - 0.9 * fling) * (1 - rec); tX += 0.15 * fling * (1 - rec);
          aLx = lerp(aLx, -0.9, wind) * (1 - rec) + aLx * rec;
          break;
        }
        case 'fan': {
          spin = easeInOut(k) * TAU;
          const open = Math.sin(Math.PI * k);
          aLz = 0.3 + 1.2 * open; aRz = -0.3 - 1.2 * open; aLx = -0.4 * open; aRx = -0.4 * open; tX = 0.3;
          break;
        }
        case 'step': {
          const amt = 1 - sk(k, 0.5, 1);
          tX = 0.9 * amt + tX * (1 - amt); aLx = 0.9 * amt; aRx = 1.0 * amt; aRz = -0.6 * amt;
          legL = -1.0 * amt; legR = 0.7 * amt; backX = -1.3 * amt + backX * (1 - amt);
          break;
        }
        case 'tempest': {
          // ultimate spin: arms out, blade level, turning fast
          spin = T * 15;
          aRz = -1.45; aLz = 1.25; aRx = -0.2; aLx = -0.2; wX = 1.55; tX = 0.15;
          legL = Math.sin(T * 30) * 0.5; legR = -legL; backX = -1.2; hipsY -= 0.05;
          break;
        }
        case 'flourish': {
          // hero-select idle flourish
          const amt = Math.sin(Math.PI * k);
          if (id === 'warrior') { aRx = -2.6 * amt; wX = lerp(W_REST, 0.2, amt); tX = -0.15 * amt; }
          else if (id === 'mage') { aRx = lerp(aRx, -2.4, amt); wX = lerp(wX, 0.1, amt); aLx = -1.2 * amt; aLz = 0.12 + 0.5 * amt; }
          else if (id === 'archer') { aLx = -1.5 * amt; aLy = 0.38 * amt; aRx = -1.42 * amt; aRz = -0.75 * amt; aRy = -0.5 * amt; tY = -0.4 * amt; }
          else { spin = easeInOut(k) * TAU; aLz = 0.3 + 1.1 * amt; aRz = -0.3 - 1.1 * amt; }
          break;
        }
      }
    }
    // upper-body aim while the legs keep running
    if (s.twist) { tY += s.twist * 0.85; hipsYaw += s.twist * 0.15; }
    if (s.dashing) { tX = 0.75; legL = -0.9; legR = 0.5; backX = -1.1; aLx = 0.7; aRx = Math.min(aRx, 0) + 0.6; }
    if (s.hurt) tX -= s.hurt * 0.4;

    if (s.dead) {
      const k = easeOutCubic(clamp(s.dead / 0.5, 0, 1));
      tX = 0.3 * k; aLx = -0.6 * k; aRx = -0.4 * k; legL = 0.2 * k; legR = -0.3 * k; hX = 0.4 * k; backX = -0.2;
    }
    // ---------------------------------------------- apply
    this.model.rotation.set(s.dead ? -1.35 * easeOutCubic(clamp(s.dead / 0.5, 0, 1)) : 0, (s.yaw || 0) + spin, 0, 'YXZ');
    if (p.hips) { p.hips.position.y = hipsY + lift; p.hips.rotation.set(0, hipsYaw, 0); }
    if (p.legL) p.legL.rotation.set(legL, 0, 0);
    if (p.legR) p.legR.rotation.set(legR, 0, 0);
    if (p.torso) p.torso.rotation.set(tX, tY, tZ);
    if (p.head) p.head.rotation.set(hX - tX * 0.45, hY - tY * 0.35, 0);
    if (p.armL) p.armL.rotation.set(aLx, aLy, aLz);
    if (p.armR) p.armR.rotation.set(aRx, aRy, aRz);
    if (p.weapon) p.weapon.rotation.set(wX, wY, wZ);
    if (p.back) p.back.rotation.set(backX, 0, backZ);
  }
}

// =====================================================================================
//  Hero: the playable character
// =====================================================================================
export class Hero {
  constructor(G, id) {
    this.G = G; this.id = id; this.def = HEROES[id]; this.pal = HERO_PAL[id];
    this.rig = new Rig(G, id);
    this.model = this.rig.model;
    this.mats = this.rig.mats;
    G.scene.add(this.model);
    const st = G.world.isl ? G.world.isl.start : { x: 0, z: 0 };
    this.pos = new THREE.Vector3(st.x, 0, st.z);
    this.vel = new THREE.Vector3();
    this.knock = new THREE.Vector3();
    this.moveDir = new THREE.Vector3();
    this.facing = Math.PI;
    this.yaw = Math.PI;
    this.radius = 0.62;
    this.stats = {};
    this.recalc();
    this.hp = this.stats.maxHp;
    this.invuln = 0; this.hurtT = 0; this.flash = 0; this.dead = false;
    this.slowK = 1; this.slowT = 0;
    this.act = null; this.air = null; this.t = 0;
    this.moving = false; this.still = 0;
    this.revives = G.meta.ranks.revive ? 1 : 0;
    this.controls = false;
    this.rate = 1;
    this.hitThisIsland = 0;
    this.muzzlePos = new THREE.Vector3();
    this.weaponTrail = id === 'warrior' ? new Trail(G.fx, { max: 16, life: 0.1, width: 0.22, color: [0.1, 0.45, 0.7], core: [0.6, 0.95, 1.1], coreW: 18, alpha: 0.9 }) : null;
    this.tip = new THREE.Vector3();
    this._ghosts();
  }

  // ---------------------------------------------------------------- stats
  // base stats x permanent upgrades (meta ranks) x run abilities
  recalc() {
    const G = this.G, b = this.def.stats, m = G.meta.ranks, L = G.build ? G.build.levels : {};
    const lv = k => L[k] || 0, mv = k => m[k] || 0;
    const old = this.stats.maxHp || 0;
    const S = this.stats;
    S.maxHp = Math.round(b.maxHp * (1 + 0.1 * mv('vitality')) * (1 + 0.2 * lv('hpBoost')) * (1 - (G.build ? G.build.hpCut : 0)));
    S.speed = b.speed * (1 + 0.04 * mv('swift')) * (1 + 0.1 * lv('swift'));
    S.atk = b.atk * (1 + 0.06 * mv('might')) * (1 + 0.2 * lv('attack'));
    // auto abilities hit the same for every hero; they grow with the damage upgrades
    S.power = 22 * (S.atk / b.atk);
    S.rate = b.rate * (1 + 0.05 * mv('haste')) * (1 + 0.15 * lv('attackSpeed'));
    S.crit = (b.crit || 0.05) + 0.03 * mv('fortune') + 0.1 * lv('crit');
    S.critMult = 1.8 + 0.3 * lv('crit');
    S.armor = b.armor || 0;
    S.greed = 1 + 0.12 * mv('greed');
    S.wisdom = 1 + 0.12 * mv('wisdom');
    S.recovery = 0.05 * mv('recovery');
    S.might = 1; S.haste = 1; S.area = 1; S.amount = 0;
    if (old && S.maxHp > old) this.hp = Math.min(S.maxHp, this.hp + (S.maxHp - old));
    this.hp = Math.min(this.hp ?? S.maxHp, S.maxHp);
  }

  // ---------------------------------------------------------------- afterimages
  _ghosts() {
    this.srcNodes = [];
    this.model.traverse(o => this.srcNodes.push(o));
    this.ghosts = [];
    for (let i = 0; i < 8; i++) {
      const g = this.model.clone(true);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(...this.pal.main) }, uAlpha: { value: 0 } },
        vertexShader: GHOST_VERT, fragmentShader: GHOST_FRAG, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      });
      const nodes = [];
      g.traverse(o => { nodes.push(o); if (o.isMesh) { o.material = mat; o.castShadow = false; o.receiveShadow = false; } });
      g.visible = false;
      this.G.scene.add(g);
      this.ghosts.push({ g, nodes, mat, t: 1, life: 1 });
    }
    this.ghosts[0].g.visible = true;
    this.ghosts[0].g.position.set(6000, 0, 6000);
  }
  spawnGhost(color = this.pal.main, life = 0.3, alpha = 0.7, pos = null, yaw = null) {
    let best = this.ghosts[0];
    for (const gh of this.ghosts) if (gh.t / gh.life > best.t / best.life) best = gh;
    for (let i = 0; i < best.nodes.length; i++) {
      const s = this.srcNodes[i], d = best.nodes[i];
      d.position.copy(s.position); d.quaternion.copy(s.quaternion); d.scale.copy(s.scale);
    }
    if (pos) best.g.position.set(pos.x, pos.y || 0, pos.z);
    if (yaw !== null) best.g.rotation.set(0, yaw, 0);
    best.t = 0; best.life = life; best.alpha = alpha;
    best.mat.uniforms.uColor.value.setRGB(...color);
    best.g.visible = true;
  }

  dispose() {
    const G = this.G;
    G.scene.remove(this.model);
    for (const gh of this.ghosts) { G.scene.remove(gh.g); gh.mat.dispose(); }
    if (this.weaponTrail) this.weaponTrail.dispose();
  }

  get dashing() { return false; }
  get airborne() { return !!this.air; }
  // place the hero (new island)
  place(p) {
    this.pos.set(p.x, 0, p.z);
    this.vel.set(0, 0, 0); this.knock.set(0, 0, 0);
    this.model.position.set(p.x, 0, p.z);
    this.facing = this.yaw = Math.PI;
    this.act = null; this.still = 0;
    this.slowK = 1; this.slowT = 0;
  }

  // play an animation; prio animations are not interrupted by the auto attack
  play(kind, yaw, dur, opts = {}) {
    if (this.act && this.act.prio && !opts.prio && this.act.t < this.act.dur) return;
    this.act = Object.assign({ kind, t: 0, dur, yaw }, opts);
  }

  hurt(amount, from) {
    if (this.dead || this.invuln > 0 || this.air || !this.controls) return false;
    const G = this.G;
    const dmg = Math.max(1, Math.round(amount - this.stats.armor));
    this.hp = Math.max(0, this.hp - dmg);
    G.run.taken += dmg;
    this.hitThisIsland++;
    this.invuln = 0.75; this.hurtT = 0.3; this.flash = 1;
    if (from) {
      this.knock.set(this.pos.x - from.x, 0, this.pos.z - from.z);
      if (this.knock.lengthSq() < 1e-4) this.knock.set(0, 0, 1);
      this.knock.normalize().multiplyScalar(7);
    }
    G.shake(0.3); G.hurtFx(0.8);
    G.hud.number({ x: this.pos.x, y: 2.2, z: this.pos.z }, dmg, '#ff6070', 1.1);
    G.audio.play('hurt');
    G.fx.spark({ x: this.pos.x, y: 1.1, z: this.pos.z }, 10, C.blood, { speed: 8, size: 0.06, life: 0.35 });
    if (this.hp <= 0) {
      if (this.revives > 0) this._revive();
      else {
        this.dead = true; this.deadT = 0;
        G.fx.smoke({ x: this.pos.x, y: 0.4, z: this.pos.z }, 8, { size: 1.0, spread: 0.5, rise: 1.2, life: 1.8, opacity: 0.6 });
        G.fx.spark({ x: this.pos.x, y: 1.0, z: this.pos.z }, 24, this.pal.main, { speed: 8, up: 4, size: 0.05, life: 0.6 });
        G.fx.shock(this.pos, 3, this.pal.main, { life: 0.5, thick: 0.06, color2: this.pal.core });
        G.onHeroDeath();
      }
    }
    return true;
  }
  _revive() {
    const G = this.G;
    this.revives--;
    this.hp = Math.round(this.stats.maxHp * (this.reviveHp || 0.5));
    this.invuln = 2.5;
    G.hud.toast('SECOND WIND', 'the islands are not done with you');
    G.audio.play('level');
    G.skills.nova(this.pos, 7, PAL.sigil, 0);
  }
  // the later worlds' frost, mud and webs slow the hero for a moment (the strongest slow wins)
  slow(k, dur, color = null) {
    if (this.dead) return;
    this.slowK = this.slowT > 0 ? Math.min(this.slowK, k) : k;
    this.slowT = Math.max(this.slowT, dur);
    this.slowColor = color;
  }
  heal(n, show = true) {
    const before = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + n);
    if (show && this.hp - before >= 1) this.G.hud.number({ x: this.pos.x, y: 2.3, z: this.pos.z }, '+' + Math.round(this.hp - before), '#7dffb0', 0.9);
  }

  // ---------------------------------------------------------------- per frame
  update(dt, input) {
    const G = this.G;
    this.t += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.flash = Math.max(0, this.flash - dt * 6);

    if (!this.dead && this.controls) input.moveVector(this.moveDir);
    else this.moveDir.set(0, 0, 0);
    this.moving = this.moveDir.lengthSq() > 0.01;
    this.still = this.moving ? 0 : this.still + dt;

    // ---------------- movement (snappy: Archero heroes stop dead to shoot)
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (this.slowT <= 0) this.slowK = 1;
      else if (Math.random() < dt * 8) G.fx.motes({ x: this.pos.x, y: 0.3, z: this.pos.z }, 1, this.slowColor || PAL.frost.main, { radius: 0.5, rise: 0.9, life: 0.6, size: 0.05 });
    }
    const spdNow = this.stats.speed * (this.slowT > 0 ? this.slowK : 1);
    const tx = this.moveDir.x * spdNow, tz = this.moveDir.z * spdNow;
    const k = this.moving ? 18 : 22;
    this.vel.x = damp(this.vel.x, tx, k, dt);
    this.vel.z = damp(this.vel.z, tz, k, dt);
    this.knock.multiplyScalar(Math.exp(-9 * dt));
    if (!this.air) {
      this.pos.x += (this.vel.x + this.knock.x) * dt;
      this.pos.z += (this.vel.z + this.knock.z) * dt;
      G.world.resolve(this.pos, this.radius);
    }

    // ---------------- facing: run direction while moving, the target while shooting
    const spd = Math.hypot(this.vel.x, this.vel.z);
    if (this.act) {
      this.act.t += dt;
      if (this.act.t >= this.act.dur || (this.moving && !this.act.prio)) this.act = null;
    }
    if (this.moving) {
      this.facing = Math.atan2(this.moveDir.x, this.moveDir.z);
      this.yaw = angleDamp(this.yaw, this.facing, 18, dt);
    } else if (this.act) {
      this.yaw = angleDamp(this.yaw, this.act.yaw, 26, dt);
      this.facing = this.act.yaw;
    } else if (this.aimYaw != null) {
      this.yaw = angleDamp(this.yaw, this.aimYaw, 14, dt);
    }

    this.model.position.x = this.pos.x; this.model.position.z = this.pos.z;
    if (this.dead) this.deadT = (this.deadT || 0) + dt;
    this.rig.pose(dt, { run: this.dead ? 0 : spd / this.stats.speed, act: this.dead ? null : this.act, dashing: false, hurt: this.hurtT > 0 ? this.hurtT / 0.3 : 0, yaw: this.yaw, dead: this.dead ? this.deadT : 0, twist: 0 });

    // ---------------- trails
    if (this.weaponTrail) {
      if (this.rig.p.weapon) { this.model.updateMatrixWorld(true); this.rig.p.weapon.localToWorld(this.tip.set(0, 0, 1.15)); }
      const swinging = this.act && (this.act.kind === 'swing' || this.act.kind === 'spin' || this.act.kind === 'cleave');
      this.weaponTrail.push(swinging ? this.tip : null, dt);
    }

    for (const gh of this.ghosts) {
      if (!gh.g.visible) continue;
      gh.t += dt;
      const kk = 1 - gh.t / gh.life;
      gh.mat.uniforms.uAlpha.value = Math.max(0, kk * kk * (gh.alpha || 0.6));
      if (kk <= 0) gh.g.visible = false;
    }

    const blink = this.invuln > 0 && this.hurtT <= 0 && !this.air ? (Math.sin(this.t * 40) > 0 ? 0.18 : 0) : 0;
    setFlash(this.mats, Math.max(this.flash * 0.7, blink), this.flash > 0 ? FLASH_HURT : FLASH_WHITE);
  }

  muzzle() { return this.rig.muzzle(this.muzzlePos); }
}

// =====================================================================================
//  Lineup: the four heroes standing on the island for the select screen
// =====================================================================================
export class Lineup {
  constructor(G, ids) {
    this.G = G;
    this.ids = ids;
    this.rigs = ids.map(id => new Rig(G, id));
    const P = G.world.poly;
    this.center = new THREE.Vector3(P.cx, 0, P.cz + 2.2);
    this.rigs.forEach((r, i) => {
      r.home = new THREE.Vector3(this.center.x + (i - 1.5) * 2.15, 0, this.center.z - Math.abs(i - 1.5) * 0.25);
      r.model.position.copy(r.home);
      r.act = null; r.cool = rand(1.5, 4);
      G.scene.add(r.model);
    });
    this.sel = 0;
    this.ring = null;
    this.visible = true;
  }
  // stand each hero above its card: xs are world x positions
  layout(xs) {
    this.rigs.forEach((r, i) => { r.home.x = xs[i]; });
    if (this.ring) { const r = this.rigs[this.sel]; this.ring.mesh.position.x = r.home.x; }
  }
  select(i) {
    if (i === this.sel && this.ring) return;
    this.sel = i;
    const r = this.rigs[i];
    r.act = { kind: 'flourish', t: 0, dur: r.id === 'ninja' ? 0.7 : 0.9 };
    const fx = this.G.fx;
    if (this.ring) fx.releaseDecal(this.ring);
    const pal = HERO_PAL[r.id];
    this.ring = fx.decal(DECAL.sigil, r.home.x, r.home.z + 0.35, 1.25, { color: pal.main, color2: pal.core, manual: true, alpha: 0.75, pull: 0.4, gain: 0.5 });
    fx.shock({ x: r.home.x, z: r.home.z + 0.35 }, 2.2, pal.main, { life: 0.5, thick: 0.08, color2: pal.core });
    fx.motes({ x: r.home.x, y: 0.2, z: r.home.z + 0.35 }, 14, pal.main, { radius: 0.9, rise: 2.2, life: 1.1, size: 0.05 });
  }
  setVisible(v) {
    this.visible = v;
    for (const r of this.rigs) r.model.visible = v;
    if (!v && this.ring) { this.G.fx.releaseDecal(this.ring); this.ring = null; }
  }
  update(dt) {
    if (!this.visible) return;
    this.rigs.forEach((r, i) => {
      const sel = i === this.sel;
      const target = sel ? 0.55 : 0;
      r.fwd = damp(r.fwd || 0, target, 8, dt);
      r.model.position.set(r.home.x, 0, r.home.z + r.fwd);
      if (r.act) { r.act.t += dt; if (r.act.t >= r.act.dur) r.act = null; }
      else if (sel) { r.cool -= dt; if (r.cool <= 0) { r.cool = rand(3, 5); r.act = { kind: 'flourish', t: 0, dur: r.id === 'ninja' ? 0.7 : 0.9 }; } }
      r.pose(dt, { run: 0, act: r.act, yaw: (i - 1.5) * -0.08 });
    });
  }
  dispose() {
    for (const r of this.rigs) this.G.scene.remove(r.model);
    if (this.ring) this.G.fx.releaseDecal(this.ring);
  }
}
