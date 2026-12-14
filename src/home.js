import * as THREE from 'three';
import { loadPack, packReady } from './assets.js';
import { previewBiome } from './worlds.js';
import { TYPES } from './enemies.js';
import { rand, angleDamp } from './util.js';

// =====================================================================================
//  The world map's diorama: the selected section's island under its own sky, with its
//  monsters and both bosses standing on it.
// =====================================================================================

// where the monsters stand, as fractions of the island's half-sizes (the camera is at +z):
// bosses and the heaviest monster at the back, the rest in a row in front
const FRONT = { 1: [[0, 0.4]], 2: [[-0.22, 0.4], [0.22, 0.4]], 3: [[-0.38, 0.36], [0, 0.44], [0.38, 0.36]], 4: [[-0.52, 0.3], [-0.18, 0.44], [0.18, 0.44], [0.52, 0.3]] };
const BOSS_SPOTS = [[-0.42, -0.16], [0.44, -0.14]];
const HEAVY = [0.02, -0.02];

export class Diorama {
  constructor(G) {
    this.G = G;
    this.puppets = [];
    this.world = null;
    this.token = 0;
  }
  // build world W's island and line up its monsters. Returns false if a newer call took over.
  async show(W, { quiet = false } = {}) {
    const G = this.G, tok = ++this.token;
    // already standing: just show the cast again
    if (this.world === W && this.isl && this.isl === G.world.isl) { this.setVisible(true); return true; }
    if (W.ready && W.pack && !packReady(W.pack)) {
      if (!quiet) G.ui.busy(`LOADING ${W.name.toUpperCase()}`);
      try { await loadPack(G.assets, W.pack); } catch (err) { console.error(err); }
      if (!quiet) G.ui.busy(null);
      if (tok !== this.token) return false;
    }
    this.clear();
    G.world.setIsland({ seed: 9100 + W.n * 131, biome: previewBiome(W), kind: 'normal', rx: 10.2, rz: 12.6, preset: 'oval', layout: 'showcase' });
    this.world = W;
    this.isl = G.world.isl;
    if (W.ready) this._cast(W);
    G.fitIsland && G.fitIsland();
    return true;
  }
  _cast(W) {
    const G = this.G, P = G.world.poly, isl = G.world.isl;
    const rx = isl ? isl.rx : 10, rz = isl ? isl.rz : 12.5;
    const keys = Object.keys(W.roster || {});
    const spot = (u, v, r) => {
      // nudge the spot off rocks and pools
      let x = P.cx + u * rx, z = P.cz + v * rz;
      for (let i = 0; i < 24 && (G.world.obstacleAt(x, z, r) || !P.contains(x, z)); i++) {
        const a = rand(0, Math.PI * 2), d = 0.6 + i * 0.18;
        x = P.cx + u * rx + Math.cos(a) * d; z = P.cz + v * rz + Math.sin(a) * d;
      }
      return { x, z };
    };
    const heavy = keys.find(k => TYPES[k].big);
    const front = keys.filter(k => k !== heavy).slice(0, 4);
    front.forEach((k, i) => { const [u, v] = FRONT[front.length][i]; const q = spot(u, v, 0.8); this._add(k, q.x, q.z, 1, false, W); });
    if (heavy) { const q = spot(HEAVY[0], HEAVY[1], 1.4); this._add(heavy, q.x, q.z, 1, false, W); }
    (W.bosses || []).forEach((b, i) => {
      const q = spot(BOSS_SPOTS[i][0], BOSS_SPOTS[i][1], 1.6);
      // big enough to read as bosses, small enough to share the island
      this._add(b.model || 'colossus', q.x, q.z, b.final ? 1.12 : 1.0, true, W);
    });
  }
  _add(key, x, z, scale, boss, W) {
    const e = this.G.enemies.puppet(key, x, z, { scale, boss, world: W });
    e.face = rand(-0.25, 0.25);
    e.facing = e.face;
    if (key === 'wyrm') {
      // lay its body out behind it in a lazy curve
      e.trail = [];
      for (let i = 40; i >= 0; i--) e.trail.push({ x: x + Math.sin(i * 0.22) * 0.9, z: z - i * 0.2 });
    }
    // the later worlds' monsters can set themselves up for the map (a pose, a trail, a glow)
    if (TYPES[key] && TYPES[key].onPuppet) { try { TYPES[key].onPuppet(e, x, z, this.G); } catch (err) { console.error(err); } }
    this.puppets.push(e);
  }
  clear() {
    for (const e of this.puppets) this.G.enemies.unpuppet(e);
    this.puppets.length = 0;
  }
  setVisible(v) { for (const e of this.puppets) e.model.visible = v; }
  update(dt) {
    if (!this.puppets.length) return;
    const G = this.G, cam = G.camera.position, E = G.enemies;
    for (const e of this.puppets) {
      if (!e.model.visible) continue;
      // each one turns to keep an eye on the camera
      const want = Math.atan2(cam.x - e.pos.x, cam.z - e.pos.z) + e.face;
      e.facing = angleDamp(e.facing, want, 1.2, dt);
      E._place(e, dt, 0);
      // and breathes
      const b = 1 + Math.sin(G.time * 1.6 + e.wob) * 0.015;
      if (e.type.pose !== 'imp' && !e.type.noBreath) e.model.scale.set(e.scale * (2 - b), e.scale * b, e.scale * (2 - b));
    }
  }
}
