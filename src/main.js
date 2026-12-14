import * as THREE from 'three';
import { loadAssets, cloneRoot, loadPack, packReady } from './assets.js';
import { Hazards } from './hazards.js';
import { U_TIME, styleShared } from './materials.js';
import { FX, DECAL } from './vfx.js';
import { World } from './world.js';
import { Hero, Lineup } from './heroes.js';
import { Enemies } from './enemies.js';
import { Build } from './abilities.js';
import { Skills } from './skills.js';
import { Projectiles, PAL } from './combat.js';
import { Pickups } from './pickups.js';
import { Runner } from './run.js';
import { HUD } from './hud.js';
import { Screens } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { makePost } from './post.js';
import { HEROES, HERO_ORDER, META, ABILITIES, loadMeta, saveMeta } from './data.js';
import { SAVE, persist, worldRecord } from './save.js';
import { Diorama } from './home.js';
import { WORLDS, worldFor } from './worlds.js';
import './w/index.js';
import { Guide } from './guide.js';
import { damp, clamp, lerp, vnoise, rand } from './util.js';

const $ = id => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const MOBILE = QS.has('mobile') || matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
const OPT = {
  msaa: +(QS.get('msaa') ?? (MOBILE ? 0 : 4)), nopost: QS.has('nopost'), pr: +(QS.get('pr') ?? (MOBILE ? 1.6 : 1.5)),
  nobloom: QS.has('nobloom'), nograde: QS.has('nograde'),
};
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, OPT.pr));
renderer.setSize(innerWidth, innerHeight);
// the final pass tone maps by hand; this only applies to the ?nopost fallback
renderer.toneMapping = OPT.nopost ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
renderer.toneMappingExposure = 0.7;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.5, 1400);
camera.position.set(0, 30, 40);

window.THREE = THREE;
const G = window.G = {
  renderer, scene, camera, time: 0, frame: 0, state: 'loading', mobile: MOBILE,
  run: null, level: 1, xp: 0, xpNext: 8, xpStreak: 0, xpStreakT: 0, pendingLevels: 0, rerolls: 0,
  trauma: 0, stopT: 0, stopScale: 0.05, flashA: 0, caA: 0, hurtA: 0, endT: 0, fadeA: 0,
  meta: loadMeta(), lastHero: SAVE.settings.hero || 'archer', hero: null, build: null, lineup: null,
};
document.body.classList.toggle('touch', MOBILE);
G.fx = new FX(scene, camera);
G.audio = new Audio();
G.audio.muted = !!SAVE.settings.muted;
G.input = new Input(canvas, camera);
const post = makePost(renderer, scene, camera, OPT.msaa);
const grade = post.grade.uniforms;
G.post = post;
if (OPT.nobloom) post.bloom.enabled = false;
if (OPT.nograde) post.grade.enabled = false;

// ------------------------------------------------------------------ feel
G.shake = a => { G.trauma = Math.min(1.1, G.trauma + a); };
G.hitstop = (d, s = 0.06) => { G.stopT = Math.max(G.stopT, d); G.stopScale = s; };
G.flash = (color, a) => { grade.uFlashColor.value.setRGB(...color); G.flashA = Math.max(G.flashA, a); };
G.aberration = a => { G.caA = Math.max(G.caA, a); };
G.hurtFx = a => { G.hurtA = Math.max(G.hurtA, a); };

// ------------------------------------------------------------------ combat routing
G.dealDamage = (e, base, src, opts = {}) => {
  const S = G.hero.stats;
  const crit = Math.random() < S.crit;
  const dmg = Math.max(1, Math.round(base * S.might * (crit ? S.critMult : 1) * rand(0.92, 1.08)));
  G.run.damage[src] = (G.run.damage[src] || 0) + Math.min(dmg, Math.max(0, e.hp));
  G.enemies.damage(e, dmg, { ...opts, crit });
};

// ------------------------------------------------------------------ progression
const xpFor = L => 10 + 9 * (L - 1);
G.addXP = n => {
  G.xp += n;
  G.xpStreak = Math.min(14, G.xpStreak + 1); G.xpStreakT = 0.5;
  while (G.xp >= G.xpNext) {
    G.xp -= G.xpNext;
    G.level++;
    G.xpNext = xpFor(G.level);
    G.pendingLevels++;
  }
};
G.addGold = n => { if (G.run) G.run.gold += Math.max(1, Math.round(n * (G.hero ? G.hero.stats.greed : 1))); };

function levelBurst() {
  const H = G.hero, p = H.pos;
  G.fx.shock(p, 3.2, PAL.sigil.main, { life: 0.5, thick: 0.07, color2: PAL.sigil.core });
  G.fx.motes({ x: p.x, y: 0.2, z: p.z }, 22, PAL.sigil.main, { radius: 0.9, rise: 3, life: 1.0, size: 0.05 });
  G.fx.light(p.x, 2, p.z, PAL.sigil.main, 6, 8, 0.5);
  G.audio.play('level');
}
// level-ups wait for a calm moment (end of a wave), like Archero
G.tryLevelUp = () => { if (G.state === 'play' && G.pendingLevels > 0) openLevelUp(); };
function openLevelUp() {
  G.pendingLevels--;
  G.state = 'levelup';
  G.input.setEnabled(false);
  G.choices = G.build.choices(3, 'level');
  levelBurst();
  // every level heals a little
  G.hero.heal(G.hero.stats.maxHp * 0.06, false);
  G.ui.cards('level', G.choices, { level: G.level, rerolls: G.rerolls });
  if (G.guide) G.guide.onLevelUp();
}
G.choose = i => {
  const st = G.state;
  if (!['levelup', 'chest', 'shrine'].includes(st) || !G.choices[i]) return;
  const c = G.choices[i];
  if (c.id === 'refuse') { closeCards(); return; }
  G.build.apply(c);
  G.audio.play('select');
  G.hud.refreshBuild();
  if (G.guide) G.guide.onPick();
  closeCards();
  if (st === 'levelup' && G.pendingLevels > 0) setTimeout(() => { if (G.state === 'play') G.tryLevelUp(); }, 140);
};
function closeCards() {
  G.ui.hideAll();
  G.state = 'play';
  G.input.setEnabled(true);
}
G.reroll = () => {
  if (G.state !== 'levelup' || G.rerolls <= 0) return;
  G.rerolls--;
  G.choices = G.build.choices(3, 'level');
  G.audio.play('click');
  G.ui.cards('level', G.choices, { level: G.level, rerolls: G.rerolls });
};
// treasure chest from an elite: pick one of three stronger abilities
G.openChest = () => {
  if (G.state !== 'play') { setTimeout(G.openChest, 300); return; }
  G.state = 'chest';
  G.input.setEnabled(false);
  G.choices = G.build.choices(3, 'chest');
  G.ui.cards('chest', G.choices, {});
};
// the angel heals or blesses; the devil trades max HP for power
G.openShrine = kind => {
  if (G.state !== 'play') return;
  G.state = 'shrine';
  G.input.setEnabled(false);
  if (kind === 'angel') {
    G.choices = [{ id: 'angelHeal', kind: 'heal', name: 'Healing Light', icon: 'heart', color: '#7dffb0', desc: 'Restore 50% HP.', level: 0, src: 'angel' }, ...G.build.choices(1, 'angel')];
  } else {
    const c = G.build.choices(1, 'devil');
    G.choices = [...c, { id: 'refuse', kind: 'refuse', name: 'Walk Away', icon: 'skull', color: '#9aa4b0', desc: 'Keep your health.', level: 0 }];
  }
  G.ui.cards(kind, G.choices, {});
  G.audio.play(kind === 'angel' ? 'level' : 'roar');
};
G.pause = () => { if (G.state === 'play') { G.state = 'pause'; G.input.setEnabled(false); G.ui.pause(); } };
G.resume = () => { if (G.state === 'pause') { G.ui.hideAll(); G.state = 'play'; G.input.setEnabled(true); } };
G.abandon = () => { if (G.state === 'pause') { G.ui.hideAll(); endRun(false); } };

// ------------------------------------------------------------------ run flow
// the world map (home screen): the selected section's island and monsters behind the menu
G.toTitle = () => {
  teardownRun();
  G.state = 'title';
  if (G.lineup) G.lineup.setVisible(false);
  G.hud.show(false);
  G.ui.title();
};
// show section n's diorama (the map calls this as the player browses)
G.showWorld = async n => {
  const W = WORLDS[n - 1];
  if (!W || !G.diorama) return;
  titleIsland = false;
  const shown = await G.diorama.show(W);
  if (shown && G.state === 'select') G.diorama.setVisible(false);
};
G.toSelect = () => {
  teardownRun();
  G.state = 'select';
  G.hud.show(false);
  if (G.diorama) G.diorama.setVisible(false);
  // the heroes stand on the island of the section they are about to enter
  if (!G.lineup || G.lineupIsland !== G.world.isl) {
    if (G.lineup) G.lineup.dispose();
    G.lineup = new Lineup(G, HERO_ORDER);
    G.lineupIsland = G.world.isl;
  }
  G.lineup.setVisible(true);
  G.ui.select(Math.max(0, HERO_ORDER.indexOf(G.lastHero)));
  layoutLineup();
};
let titleIsland = false;
function showTitleIsland() {
  if (titleIsland && G.world.isl) return;
  G.world.setIsland({ seed: 9100 + 131, biome: WORLDS[0], kind: 'normal', rx: 10.2, rz: 12.6, preset: 'oval', layout: 'showcase' });
  titleIsland = true;
  if (G.lineup) { G.lineup.dispose(); G.lineup = null; }
}
// place the lineup so each hero stands above its card on screen
const SELECT_CAM = { h: 2.6, look: -0.25 };
function selectDist() { const a = innerWidth / innerHeight; return a < 0.8 ? 21 : a < 1.5 ? 14 : 12; }
function layoutLineup() {
  if (!G.lineup) return;
  const cards = [...document.querySelectorAll('#heroCards .hcard')];
  if (cards.length !== 4) return;
  const d = selectDist();
  const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (innerWidth / innerHeight) * d;
  const portrait = innerWidth < innerHeight;
  const xs = cards.map((c, i) => {
    if (portrait) return G.lineup.center.x + (i - 1.5) * 1.6;
    const r = c.getBoundingClientRect(); const ndc = ((r.left + r.width / 2) / innerWidth) * 2 - 1; return G.lineup.center.x + ndc * halfW;
  });
  G.lineup.layout(xs);
}
G.layoutLineup = layoutLineup;

// a world's models must be loaded before its islands are built, and a few of its monsters
// are built ahead of time so the first wave does not hitch
const worldKeys = W => [...Object.keys(W.roster || {}), ...(W.bosses || []).map(b => b.model).filter(Boolean)];
async function prepareWorld(W) {
  if (W.pack && !packReady(W.pack)) {
    G.ui.busy(`ENTERING ${W.name.toUpperCase()}`);
    try { await loadPack(G.assets, W.pack); } finally { G.ui.busy(null); }
  }
  G.enemies.prewarm(worldKeys(W));
}

// start section `section` with hero `id`. `snap` resumes a saved run at its island.
let starting = false;
G.startRun = async (id, section = G.meta.unlocked || 1, snap = null) => {
  const W = worldFor(section);
  if (starting || !W.ready) return;
  starting = true;
  try { await prepareWorld(W); } catch (err) {
    console.error(err);
    starting = false;
    G.ui.busy(`COULD NOT LOAD ${W.name.toUpperCase()}`); setTimeout(() => G.ui.busy(null), 2500);
    return;
  }
  starting = false;
  // a fresh start ends any saved run; its gold is banked
  if (!snap && SAVE.run) { G.meta.gold += SAVE.run.gold || 0; SAVE.run = null; }
  teardownRun();
  titleIsland = false;
  if (G.diorama) { G.diorama.clear(); G.diorama.world = null; }
  G.lastHero = id;
  SAVE.settings.hero = id;
  if (G.lineup) G.lineup.setVisible(false);
  G.ui.hideAll();
  G.run = { time: 0, kills: 0, gold: 0, damage: {}, taken: 0, hero: id, section, island: 1, cleared: 0, hpMul: 1, dmgMul: 1 };
  G.level = 1; G.xp = 0; G.xpNext = xpFor(1); G.pendingLevels = 0;
  G.rerolls = G.meta.ranks.reroll || 0;
  G.build = null;
  G.hero = new Hero(G, id);
  G.build = new Build(G, id);
  G.hero.recalc(); G.hero.hp = G.hero.stats.maxHp;
  G.runner.startSection(section, snap ? snap.seed : null);
  G.runner.resumed = !!snap;
  G.hud.setup(id);
  G.hud.show(true);
  if (snap) restoreRun(snap);
  else {
    // Head Start: random abilities before the first island
    for (let i = 0; i < (G.meta.ranks.glory || 0); i++) { const c = G.build.choices(1, 'glory')[0]; if (c) G.build.apply(c); }
  }
  G.hud.refreshBuild();
  // the first-run guide starts before the island so it can hold the first wave
  if (G.guide) G.guide.begin(!snap);
  G.runner.enterIsland(snap ? snap.island : 1);
};
G.continueRun = () => { const r = SAVE.run; if (r && worldFor(r.section).ready) G.startRun(r.hero, r.section, r); };

// ------------------------------------------------------------------ the saved run
// a snapshot is taken as each island starts; resuming rebuilds that island with the
// same hero, level, build, health and gold
G.saveRun = () => {
  const R = G.run, B = G.build, H = G.hero;
  if (!R || !B || !H) return;
  SAVE.run = {
    hero: R.hero, section: R.section, island: R.island, seed: G.runner.seed,
    time: R.time, kills: R.kills, gold: R.gold, damage: { ...R.damage }, taken: R.taken, cleared: R.cleared,
    level: G.level, xp: G.xp, pending: G.pendingLevels, rerolls: G.rerolls,
    hp: Math.round(H.hp), revives: H.revives,
    build: { order: [...B.order], levels: { ...B.levels }, hpCut: B.hpCut },
    at: Date.now(),
  };
  const rec = worldRecord(R.section);
  rec.best = Math.max(rec.best || 0, R.island);
  persist();
};
function restoreRun(s) {
  const R = G.run, B = G.build, H = G.hero;
  Object.assign(R, { time: s.time || 0, kills: s.kills || 0, gold: s.gold || 0, damage: { ...(s.damage || {}) }, taken: s.taken || 0, cleared: s.cleared || 0 });
  G.level = s.level || 1; G.xp = s.xp || 0; G.xpNext = xpFor(G.level); G.pendingLevels = s.pending || 0;
  if (s.rerolls != null) G.rerolls = s.rerolls;
  const lv = (s.build && s.build.levels) || {};
  for (const id of (s.build && s.build.order) || []) {
    const d = ABILITIES[id];
    if (!d) continue;
    for (let k = 0; k < (lv[id] || 1); k++) B.apply({ id, kind: d.kind, src: 'save' });
  }
  B.levels = { ...B.levels, ...lv };
  B.hpCut = (s.build && s.build.hpCut) || 0;
  if (s.revives != null) H.revives = s.revives;
  H.recalc();
  H.hp = clamp(s.hp || H.stats.maxHp, 1, H.stats.maxHp);
}
// pause menu: leave now, pick up at the start of this island later
G.saveQuit = () => { if (G.state !== 'pause') return; G.audio.play('click'); G.ui.hideAll(); G.toTitle(); };

G.beginDrop = () => {
  const H = G.hero;
  G.state = 'drop';
  G.dropT = 0;
  H.controls = false;
  H.model.visible = true;
  H.model.position.y = 26;
  G.input.setEnabled(false);
  G.world.lanternBase = 18;
  G.audio.play('meteorIn');
};
function landHero() {
  const H = G.hero, p = H.pos;
  H.model.position.y = 0;
  G.fx.shock(p, 4, H.pal.main, { life: 0.45, thick: 0.08, color2: H.pal.core });
  G.fx.dust(p, 14, 1, { size: 0.7, speed: 6, opacity: 0.4, life: 0.8 });
  G.fx.spark({ x: p.x, y: 0.4, z: p.z }, 16, H.pal.main, { speed: 8, up: 4, size: 0.05, life: 0.4 });
  G.fx.light(p.x, 1.5, p.z, H.pal.main, 6, 8, 0.4);
  G.world.grassWave(p.x, p.z, 1.3);
  G.shake(0.3);
  G.audio.play('land', 1.2);
  G.state = 'play';
  H.controls = true;
  H.invuln = Math.max(H.invuln, 0.8);
  G.input.setEnabled(true);
  const R = G.runner;
  if (R.island === 1) G.hud.toast(`SECTION ${R.section}`, R.biome.name);
  else if (R.resumed) G.hud.toast(`ISLAND ${R.section}-${R.island}`, 'resumed');
  R.resumed = false;
}
G.onHeroDeath = () => {
  if (G.state !== 'play') return;
  G.state = 'dying'; G.endT = 0; G.victory = false;
  G.hero.controls = false;
  G.input.setEnabled(false);
  G.audio.play('defeat');
  G.flash([0.6, 0.05, 0.1], 0.4);
};
// the last boss of a section is down and its loot collected
G.sectionCleared = () => {
  const r = G.run, M = G.meta, s = r.section;
  const bonus = Math.round((40 + 25 * s) * G.hero.stats.greed);
  r.gold += bonus;
  M.gold += r.gold;
  M.runs++;
  M.unlocked = Math.max(M.unlocked || 1, s + 1);
  const best = M.best[r.hero];
  if (!best || s > best.section || (s === best.section && best.island < 11)) M.best[r.hero] = { section: s, island: 11 };
  const rec = worldRecord(s);
  rec.best = 11; rec.clears = (rec.clears || 0) + 1; rec.hero = r.hero;
  rec.time = rec.time ? Math.min(rec.time, r.time) : r.time;
  SAVE.run = null;
  // the next section is the one to show on the map
  if (WORLDS[s] && WORLDS[s].ready) SAVE.settings.world = s + 1;
  saveMeta(M);
  G.state = 'section';
  G.input.setEnabled(false);
  G.hud.show(false);
  G.ui.sectionClear({ section: s, biome: G.runner.biome.name, time: r.time, kills: r.kills, level: G.level, gold: r.gold, bonus, damage: r.damage, taken: r.taken });
};
G.nextSection = () => {
  const s = G.run ? G.run.section + 1 : (G.meta.unlocked || 1);
  if (!worldFor(s).ready || s > WORLDS.length) return;
  G.audio.play('select');
  G.startRun(G.lastHero, s);
};
function endRun() {
  const r = G.run, M = G.meta;
  M.gold += r.gold;
  M.runs++;
  const best = M.best[r.hero];
  if (!best || r.section > best.section || (r.section === best.section && r.island > best.island)) M.best[r.hero] = { section: r.section, island: r.island };
  const rec = worldRecord(r.section);
  rec.best = Math.max(rec.best || 0, r.island);
  SAVE.run = null;
  saveMeta(M);
  G.state = 'results';
  G.hud.show(false);
  G.ui.results({ section: r.section, island: r.island, time: r.time, kills: r.kills, level: G.level, gold: r.gold, damage: r.damage, taken: r.taken });
}
function teardownRun() {
  if (G.guide) G.guide.stop();
  G.fx.clearTransient();
  if (G.runner) G.runner.dispose();
  if (G.enemies) G.enemies.clear();
  if (G.hazards) G.hazards.clear();
  if (G.proj) G.proj.clear();
  if (G.pickups) G.pickups.clear();
  if (G.skills) G.skills.clear();
  if (G.build) { G.build.dispose(); G.build = null; }
  if (G.hero) { G.hero.dispose(); G.hero = null; }
  G.run = null;
  G.input.setEnabled(false);
  G.fadeA = 0;
  G.hud && G.hud.boss([]);
}

// ------------------------------------------------------------------ boot
async function boot() {
  G.ui = new Screens(G);
  try {
    const assets = await loadAssets((k, label) => G.ui.progress(`LOADING ${label.toUpperCase()} · ${Math.round(k * 100)}%`));
    G.assets = assets;
    G.world = new World(G, assets);
    G.fx.world = G.world;
    showTitleIsland();
    fitIsland();
    G.enemies = new Enemies(G);
    G.hazards = new Hazards(G);
    G.proj = new Projectiles(G);
    G.pickups = new Pickups(G);
    G.skills = new Skills(G);
    G.hud = new HUD(G);
    G.guide = new Guide(G);
    G.runner = new Runner(G);
    G.diorama = new Diorama(G);
    G.lineup = new Lineup(G, HERO_ORDER);
    G.lineupIsland = G.world.isl;
    G.ui.progress('COMPILING SHADERS');
    await new Promise(r => setTimeout(r, 30));
    const tmp = warmup();
    await renderer.compileAsync(scene, camera).catch(() => renderer.compile(scene, camera));
    if (OPT.nopost) renderer.render(scene, camera); else post.composer.render(0.016);
    tmp();
    G.enemies.hidePool();
    G.lineup.setVisible(false);
    G.ui.loaded();
    G.state = 'title';
    G.ui.title();
    // fetch the models of the worlds the player can reach in the background, one at a time
    // (the map loads any other world when it is browsed to)
    setTimeout(async () => {
      const reach = Math.max(G.meta.unlocked || 1, SAVE.run ? SAVE.run.section : 1) + 1;
      for (const W of WORLDS) {
        if (!W.ready || !W.pack || W.n > reach) continue;
        try { await loadPack(G.assets, W.pack); } catch (err) { console.warn(err); }
      }
    }, 400);
  } catch (err) {
    console.error(err);
    G.ui.progress('ERROR: ' + err.message);
  }
}

// make every effect shader exist once so the first use does not hitch
function warmup() {
  const far = 6000, fx = G.fx, v = new THREE.Vector3(far, 0, far);
  const made = [];
  for (const k of Object.values(DECAL)) made.push(fx.decal(k, far, far, 1, { manual: true }));
  fx.slash(v, 0, { dur: 0.01, linger: 0.01 });
  const w = fx.wave([1, 1, 1], [1, 1, 1]); w.mesh.position.copy(v);
  fx.beam(far, far, { life: 0.05 }); fx.ring3D(far, far, { life: 0.05 }); fx.dome(far, far, { life: 0.05 });
  fx.bolt(new THREE.Vector3(far, 5, far), new THREE.Vector3(far, 0, far), { life: 0.05, branches: 1 });
  fx.splat(far, far, 1, [0, 0, 0, 0.5], 0.1);
  const props = ['Meteor', 'Fruit', 'Chest', 'OrbitBlade'].map(n => { const m = cloneRoot(G.assets, n); styleShared(m, { cast: true }); m.position.copy(v); scene.add(m); return m; });
  return () => {
    for (const d of made) fx.releaseDecal(d);
    fx.releaseWave(w);
    for (const m of props) scene.remove(m);
  };
}

// ------------------------------------------------------------------ camera
const camPos = new THREE.Vector3(0, 30, 40), camLook = new THREE.Vector3();
const tgtPos = new THREE.Vector3(), tgtLook = new THREE.Vector3();
// the play camera frames the whole island; it only leans a little toward the hero
const CAM_DIR = new THREE.Vector3(0, 21, 14).normalize();
const PLAY_FOV = 28;
const ISLAND = { c: new THREE.Vector3(), dist: 45, follow: 0.12 };
function fitIsland() {
  const P = G.world.poly;
  if (!P) return;
  ISLAND.c.set((P.minX + P.maxX) / 2, 0, (P.minZ + P.maxZ) / 2 + 0.4);
  const c = ISLAND.c;
  // the outline sits at 91.5% of the rim; frame the rim
  const pts = P.p.map(q => new THREE.Vector3(c.x + (q.x - c.x) / 0.915, 0, c.z + (q.z - c.z) / 0.915));
  const cam = new THREE.PerspectiveCamera(PLAY_FOV, innerWidth / innerHeight, 0.5, 2000);
  // leave room for the HUD bar at the top
  const top = innerWidth < innerHeight ? 0.74 : 0.8;
  let lo = 10, hi = 220;
  const v = new THREE.Vector3();
  for (let i = 0; i < 26; i++) {
    const D = (lo + hi) / 2;
    cam.position.copy(c).addScaledVector(CAM_DIR, D); cam.lookAt(c); cam.updateMatrixWorld();
    let ok = true;
    for (const p of pts) { v.copy(p).project(cam); if (Math.abs(v.x) > 0.97 || v.y > top || v.y < -0.84) { ok = false; break; } }
    if (ok) hi = D; else lo = D;
  }
  ISLAND.dist = hi;
}
G.fitIsland = fitIsland;
G.snapCamera = () => {
  const H = G.hero, c = ISLAND.c, f = ISLAND.follow;
  const fx = H ? c.x + (H.pos.x - c.x) * f : c.x, fz = H ? c.z + (H.pos.z - c.z) * f : c.z;
  camLook.set(fx, 0, fz);
  camPos.copy(camLook).addScaledVector(CAM_DIR, ISLAND.dist);
  camera.fov = PLAY_FOV; camera.updateProjectionMatrix();
};
let titleAng = 0.6;
const VIEW = { x: 0, y: 0 };
function updateCamera(rdt) {
  const P = G.world.poly;
  let k = 3.5, vx = 0, vy = 0;
  const home = G.state === 'title' || G.state === 'loading' || (G.state === 'results' && !G.hero) || (G.state === 'armory' && !G.hero);
  if (G.camOverride) {
    // tests: no menu shift
  } else if (home) {
    // the map: a slow sway in front of the diorama; the picture shifts clear of the menu
    titleAng += rdt;
    const portrait = innerWidth <= 760 || innerWidth / innerHeight < 0.8;
    const yaw = Math.sin(titleAng * 0.06) * 0.3;
    const a = innerWidth / innerHeight;
    const R = portrait ? 60 + Math.max(0, 0.62 - a) * 60 : 41;
    tgtPos.set(P.cx + Math.sin(yaw) * R, portrait ? 29 : 18.5, P.cz + Math.cos(yaw) * R);
    tgtLook.set(P.cx, portrait ? 0.5 : 0, P.cz - 0.8);
    if (portrait) vy = 0.22; else vx = -0.17;
    k = 1.6;
  } else if (G.state === 'select') {
    const c = G.lineup.center;
    const dist = selectDist();
    tgtPos.set(c.x, SELECT_CAM.h + (innerWidth < innerHeight ? 1.2 : 0), c.z + dist);
    tgtLook.set(c.x, SELECT_CAM.look + (innerWidth < innerHeight ? 0.6 : 0), c.z);
    k = 3.4;
  } else if (G.hero) {
    const H = G.hero, c = ISLAND.c, f = ISLAND.follow;
    tgtLook.set(c.x + (H.pos.x - c.x) * f, 0, c.z + (H.pos.z - c.z) * f);
    tgtPos.copy(tgtLook).addScaledVector(CAM_DIR, ISLAND.dist);
    k = 4;
  }
  VIEW.x = damp(VIEW.x, vx, 3, rdt || 0.016); VIEW.y = damp(VIEW.y, vy, 3, rdt || 0.016);
  if (Math.abs(VIEW.x) > 1e-3 || Math.abs(VIEW.y) > 1e-3) camera.setViewOffset(innerWidth, innerHeight, VIEW.x * innerWidth, VIEW.y * innerHeight, innerWidth, innerHeight);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (G.camOverride) { camera.position.copy(G.camOverride.pos); camera.lookAt(G.camOverride.look); return; }
  // menus use the wider lens, play uses the narrow one that frames the island
  const fovT = G.hero && G.state !== 'select' ? PLAY_FOV : 34;
  if (Math.abs(camera.fov - fovT) > 0.01) { camera.fov = damp(camera.fov, fovT, 3, rdt || 0.016); camera.updateProjectionMatrix(); }
  const a = 1 - Math.exp(-k * rdt);
  camPos.lerp(tgtPos, a); camLook.lerp(tgtLook, a);
  G.trauma = Math.max(0, G.trauma - rdt * 1.6);
  const s = G.trauma * G.trauma, t = G.time;
  const sx = (vnoise(t * 24, 1.3) * 2 - 1) * s * 0.9, sy = (vnoise(t * 24, 4.7) * 2 - 1) * s * 0.9, sz = (vnoise(t * 24, 9.1) * 2 - 1) * s * 0.6;
  camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z + sz);
  camera.lookAt(camLook.x + sx * 0.3, camLook.y, camLook.z + sz * 0.3);
  camera.rotateZ((vnoise(t * 20, 6.6) * 2 - 1) * s * 0.025);
}

// ------------------------------------------------------------------ dynamic resolution
const DRS = { pr: renderer.getPixelRatio(), max: renderer.getPixelRatio(), acc: 0, n: 0, cool: 2 };
function setPixelRatio(pr) {
  DRS.pr = pr;
  renderer.setPixelRatio(pr);
  post.composer.setPixelRatio(pr);
  post.resize();
  G.hud && G.hud.resize();
}
function drs(rdt) {
  if (QS.has('nodrs')) return;
  DRS.acc += rdt; DRS.n++; DRS.cool -= rdt;
  if (DRS.acc < 1.5) return;
  const ms = (DRS.acc / DRS.n) * 1000;
  DRS.acc = 0; DRS.n = 0;
  if (DRS.cool > 0) return;
  if (ms > 19 && DRS.pr > 0.7) { setPixelRatio(Math.max(0.7, +(DRS.pr - 0.15).toFixed(2))); DRS.cool = 2; }
  else if (ms < 12.5 && DRS.pr < DRS.max) { setPixelRatio(Math.min(DRS.max, +(DRS.pr + 0.1).toFixed(2))); DRS.cool = 4; }
}
G.drs = DRS;

// ------------------------------------------------------------------ loop
const pushers = [];
const idleFocus = new THREE.Vector3();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.state === 'loading') { renderer.render(scene, camera); return; }
  if (G.manual) { renderFrame(0); G.input.endFrame(); return; }
  simulate(rdt);
  renderFrame(rdt);
  if (G.state === 'play' || G.state === 'title' || G.state === 'select') drs(rdt);
  G.input.endFrame();
}
// test hook: advance the simulation by fixed steps (used by the headless harness)
G.advance = (secs, step = 1 / 60) => { for (let t = 0; t < secs - 1e-6; t += step) simulate(step); renderFrame(step); };
G.sim = step => simulate(step);

const FROZEN = new Set(['levelup', 'chest', 'shrine', 'pause', 'results', 'section', 'armory']);
// the whole fight runs this much faster than real time: movement, attacks, projectiles,
// warnings and timers all scale together, so the balance between them is unchanged.
// Menus and the map run at normal speed.
const GAME_SPEED = 1.3;
function simulate(rdt) {
  const inp = G.input;
  handleKeys(inp);

  let scale = 1;
  if (G.stopT > 0) { G.stopT -= rdt; scale = G.stopScale; }
  if (G.state === 'dying') { G.endT += rdt; scale *= lerp(0.3, 1, clamp(G.endT / 2.2, 0, 1)); }
  const frozen = FROZEN.has(G.state);
  const dt = frozen ? 0 : rdt * scale * (G.hero ? GAME_SPEED : 1);
  G.time += dt;
  G.frame++;
  U_TIME.value = G.time;
  // run time is wall-clock time
  if (G.state === 'play' && G.run) G.run.time += rdt;
  G.xpStreakT -= dt; if (G.xpStreakT <= 0) G.xpStreak = 0;

  if (!frozen) {
    const H = G.hero;
    if (G.state === 'drop' && H) {
      G.dropT += dt;
      const k = clamp(G.dropT / 0.55, 0, 1);
      H.model.position.y = 26 * (1 - k * k);
      if (Math.random() < 0.8) G.fx.add.emit(H.pos.x, H.model.position.y + 1, H.pos.z, 0, -20, 0, 0.12, 0.7, 0.2, [...H.pal.main, 0.8], null, 0, 0);
      if (k >= 1) landHero();
    }
    if (H) {
      H.update(dt, inp);
      if (G.state === 'drop') H.model.position.y = 26 * (1 - clamp(G.dropT / 0.55, 0, 1) ** 2);
    }
    if (G.build && G.state === 'play') G.build.update(dt);
    G.skills.update(dt);
    if (H && G.world.nav) G.world.updateNav(dt, H.pos.x, H.pos.z);
    G.enemies.update(dt);
    G.hazards.update(dt);
    G.proj.update(dt);
    G.pickups.update(dt);
    if (G.runner) G.runner.update(dt);
    if (G.lineup) G.lineup.update(dt);
    if (G.diorama && (G.state === 'title' || G.state === 'armory')) G.diorama.update(dt);
    const focus = H ? H.pos : (G.state === 'select' ? G.lineup.center : idleFocus.set(G.world.poly.cx, 0, G.world.poly.cz));
    G.world.update(dt, focus, G.enemies.pushers(pushers));
    G.fx.update(dt);
    if (G.state === 'dying') G.world.lanternBase = damp(G.world.lanternBase, 3, 1.5, rdt);
    if (G.state === 'dying' && G.endT > 2.4) endRun();
  }
  updateCamera(frozen ? 0 : rdt);
  if (!frozen) {
    G.flashA = Math.max(0, G.flashA - rdt * 3.5);
    G.caA = Math.max(0, G.caA - rdt * 2.5);
    G.hurtA = Math.max(0, G.hurtA - rdt * 2.2);
  }
  G._frozen = frozen;
}

function renderFrame(rdt) {
  const frozen = G._frozen;
  grade.uFlash.value = G.flashA;
  grade.uCA.value = 0.0012 + G.caA * 0.01 + G.trauma * G.trauma * 0.004;
  if (grade.uFade) grade.uFade.value = G.fadeA;
  const low = G.hero && G.state === 'play' && G.hero.hp / G.hero.stats.maxHp < 0.3;
  grade.uHurt.value = Math.max(G.hurtA, low ? 0.22 + Math.sin(G.time * 5) * 0.08 : 0);
  grade.uTime.value = G.time;
  if (G.hero && G.state !== 'results' && G.state !== 'section') G.hud.update(frozen ? 0 : rdt);
  else G.hud.clearCanvas();
  if (OPT.nopost) renderer.render(scene, camera); else post.composer.render(rdt);
  if (G.guide) G.guide.frame(rdt);
}

function handleKeys(inp) {
  if (inp.wasPressed('KeyM')) {
    const m = G.audio.toggle();
    SAVE.settings.muted = m; persist(); G.ui._sound();
    if (G.hud && G.state === 'play') G.hud.toast(m ? 'SOUND OFF' : 'SOUND ON');
  }
  switch (G.state) {
    case 'title':
      if (G.ui.howOpen) { if (inp.wasPressed('Escape', 'Enter')) G.ui.howTo(false); break; }
      if (G.ui.current === 'title') {
        if (inp.wasPressed('ArrowLeft', 'KeyA')) G.ui.pickWorld(G.ui.world - 1);
        if (inp.wasPressed('ArrowRight', 'KeyD')) G.ui.pickWorld(G.ui.world + 1);
        if (inp.wasPressed('Enter', 'Space')) { G.audio.start(); G.ui.homeEnter(); }
      }
      break;
    case 'select': {
      const ui = G.ui;
      if (inp.wasPressed('ArrowLeft', 'KeyA')) ui.pick(ui.selIndex - 1);
      if (inp.wasPressed('ArrowRight', 'KeyD')) ui.pick(ui.selIndex + 1);
      ['Digit1', 'Digit2', 'Digit3', 'Digit4'].forEach((k, i) => { if (inp.wasPressed(k)) ui.pick(i); });
      if (inp.wasPressed('Enter', 'Space')) { G.audio.play('select'); G.startRun(HERO_ORDER[ui.selIndex], ui.section); }
      if (inp.wasPressed('Escape')) G.toTitle();
      break;
    }
    case 'play':
      if (inp.wasPressed('Escape', 'KeyP')) G.pause();
      break;
    case 'pause':
      if (inp.wasPressed('Escape', 'KeyP')) G.resume();
      break;
    case 'levelup': case 'chest': case 'shrine':
      ['Digit1', 'Digit2', 'Digit3'].forEach((k, i) => { if (inp.wasPressed(k)) G.choose(i); });
      if (G.state === 'levelup' && inp.wasPressed('KeyR')) G.reroll();
      break;
    case 'section':
      if (G.ui.current === 'section' && inp.wasPressed('Enter')) G.nextSection();
      break;
    case 'results':
      if (G.ui.current !== 'results') break;
      if (inp.wasPressed('Enter')) { G.audio.play('select'); G.startRun(G.lastHero, G.run ? G.run.section : 1); }
      if (inp.wasPressed('Escape')) G.toSelect();
      break;
  }
}

// the UI grows on big screens (1440p, ultrawide) so text and cards stay readable; phones and
// laptops keep the 1:1 layout
function uiScale() {
  const k = Math.max(1, Math.min(1.6, innerWidth / 1600, innerHeight / 900));
  document.documentElement.style.setProperty('--ui', k.toFixed(3));
  G.uiK = k;
}
uiScale();
addEventListener('resize', uiScale);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.resize();
  if (G.world) fitIsland();
  if (G.state === 'select') layoutLineup();
});

boot();
requestAnimationFrame(frame);
