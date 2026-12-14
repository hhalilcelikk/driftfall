import * as THREE from 'three';
import { SAVE, persist } from './save.js';
import { DECAL } from './vfx.js';

// =====================================================================================
//  The first-run guide. The first island of a player's first run teaches the game one step
//  at a time, each with a big animated card and a marker in the world:
//    move → red means danger (slow motion as the first monsters fall) → stop to shoot →
//    level up → walk into the portal → a few tips on island 2.
//  It runs once (SAVE.settings.guideDone); the map's HOW TO PLAY panel shows the same cards
//  and can turn the guide on again.
// =====================================================================================

const $ = id => document.getElementById(id);

// small animated illustrations, pure CSS (style.css .ga-*)
const ART = {
  keys: '<div class="ga ga-keys"><i class="k kw">W</i><i class="k ka">A</i><i class="k ks">S</i><i class="k kd">D</i></div>',
  drag: '<div class="ga ga-drag"><i class="base"></i><i class="thumb"></i></div>',
  danger: '<div class="ga ga-danger"><i class="zone"></i><i class="fill"></i><i class="dude"></i></div>',
  shoot: '<div class="ga ga-shoot"><i class="me"></i><i class="shot s1"></i><i class="shot s2"></i><i class="shot s3"></i><i class="foe"></i></div>',
  cards: '<div class="ga ga-cards"><i></i><i></i><i></i></div>',
  portal: '<div class="ga ga-portal"><i class="swirl"></i><i class="me"></i></div>',
  tips: '<div class="ga ga-tips"><i class="pip"></i><i class="pip"></i><i class="pip elite"></i><i class="pip"></i><i class="pip boss"></i><i class="pip"></i><i class="pip"></i><i class="pip elite"></i><i class="pip"></i><i class="pip boss"></i></div>',
};

export function guideCards(touch) {
  return {
    move: { art: touch ? ART.drag : ART.keys, title: 'MOVE', text: touch ? 'Put your thumb anywhere on the screen and drag.' : 'W A S D or the arrow keys. You can also hold the mouse button and drag.' },
    danger: { art: ART.danger, title: 'RED MEANS DANGER', text: 'Monsters land on the red circles, and every attack is marked in red first. Step out before it fills up.' },
    shoot: { art: ART.shoot, title: 'STOP TO SHOOT', text: touch ? 'Lift your thumb and stand still: your hero aims at the nearest monster and fires on its own.' : 'Let go of the keys and stand still: your hero aims at the nearest monster and fires on its own.' },
    level: { art: ART.cards, title: 'LEVEL UP', text: 'Monsters drop experience. Each level, pick one ability: they stack, and picking one again makes it stronger.' },
    portal: { art: ART.portal, title: 'ISLAND CLEARED', text: 'Walk into the portal to drop onto the next island.' },
    tips: { art: ART.tips, title: 'TEN ISLANDS PER SECTION', text: touch ? 'Gold elites on islands 3 and 8 carry chests. Bosses guard islands 5 and 10. Fruit heals. The button at the top right pauses.' : 'Gold elites on islands 3 and 8 carry chests. Bosses guard islands 5 and 10. Fruit heals. ESC pauses.' },
  };
}
const ORDER = ['move', 'danger', 'shoot', 'level', 'portal', 'tips'];

export class Guide {
  constructor(G) {
    this.G = G;
    this.active = false;
    this.step = null;
    this.v = new THREE.Vector3();
    const root = document.createElement('div');
    root.id = 'guide';
    root.className = 'guide hidden';
    root.innerHTML = `
      <div class="g-dim" id="gDim"></div>
      <div class="g-ring" id="gRing"></div>
      <div class="g-tag" id="gTag">YOU</div>
      <div class="g-reticle" id="gReticle"></div>
      <div class="g-arrow" id="gArrow"><i></i></div>
      <div class="g-card" id="gCard">
        <div class="g-head"><div class="g-dots" id="gDots"></div><button class="g-skip" id="gSkip">SKIP GUIDE</button></div>
        <div class="g-body"><div class="g-art" id="gArt"></div><div class="g-text"><b id="gTitle"></b><span id="gText"></span></div></div>
      </div>`;
    document.body.appendChild(root);
    this.el = { root, dim: $('gDim'), ring: $('gRing'), tag: $('gTag'), reticle: $('gReticle'), arrow: $('gArrow'), card: $('gCard'), dots: $('gDots'), art: $('gArt'), title: $('gTitle'), text: $('gText') };
    $('gSkip').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); G.audio.play('click'); this.end(true); });
    // the level-up screen gets its own banner
    const lu = document.querySelector('#levelup .modal');
    if (lu) {
      const b = document.createElement('div');
      b.id = 'luGuide';
      b.className = 'lu-guide hidden';
      lu.insertBefore(b, lu.firstChild);
      this.luBanner = b;
    }
  }

  get touch() { return this.G.input.touch; }

  // a run starts: the guide runs on its first island if the player has not seen it
  begin(fresh) {
    this.stop();
    if (!fresh || SAVE.settings.guideDone || this.G.manual || /[?&]noguide/.test(location.search)) return;
    this.active = true;
    this.cards = guideCards(this.touch);
    this.moved = 0; this.t = 0; this.seen = new Set(); this.p0 = null; this.dangerT = 0; this.dealt0 = null;
    this.show('move');
  }
  stop() {
    this.active = false;
    this.step = null;
    this.el.root.classList.add('hidden');
    this.el.dim.classList.remove('on');
    if (this.luBanner) this.luBanner.classList.add('hidden');
  }
  // finished or skipped: never again (until HOW TO PLAY turns it back on)
  end(save = true) {
    if (save) { SAVE.settings.guideDone = true; persist(); }
    this.stop();
  }

  show(step) {
    this.step = step;
    this.t = 0;
    this.seen.add(step);
    const c = this.cards[step], E = this.el;
    if (!c) { this.hideCard(); return; }
    E.root.classList.remove('hidden');
    E.card.classList.remove('show');
    void E.card.offsetWidth;
    E.art.innerHTML = c.art;
    E.title.textContent = c.title;
    E.text.textContent = c.text;
    const i = ORDER.indexOf(step);
    E.dots.innerHTML = ORDER.map((s, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('');
    E.card.classList.add('show');
    E.card.dataset.step = step;
    this.G.audio.play('select');
  }
  hideCard() { this.el.card.classList.remove('show'); }

  // ---------------------------------------------------------------- hooks from the run
  // the first wave waits until the player has tried moving (or a while has passed)
  holdWave(runner) {
    if (!this.active || this.step !== 'move') return false;
    return this.moved < 1.0 && runner.t < 14;
  }
  onWave() {
    if (!this.active || this.seen.has('danger')) return;
    // the first monsters are falling: slow motion while the red circles fill
    this.show('danger');
    this.G.hitstop(1.6, 0.22);
    this.el.dim.classList.add('on');
  }
  onLevelUp() {
    if (!this.active || this.seen.has('level')) return;
    this.show('level');
    this.hideCard();
    const c = this.cards.level;
    if (this.luBanner) {
      this.luBanner.innerHTML = `${c.art}<div><b>${c.title}</b><span>${c.text}</span></div>`;
      this.luBanner.classList.remove('hidden');
    }
  }
  onPick() { if (this.luBanner) this.luBanner.classList.add('hidden'); }
  onCleared(runner) {
    if (!this.active) return;
    if (runner.island === 1) this.show('portal');
  }
  onIsland(n) {
    if (!this.active) return;
    if (n === 2 && this.seen.has('portal')) { this.show('tips'); this.tipsT = 0; }
    else if (n !== 1) this.end(true);   // past the tips (or skipped ahead): the guide is over for good
  }

  // ---------------------------------------------------------------- per frame (real time)
  frame(rdt) {
    if (!this.active) return;
    const G = this.G, H = G.hero, E = this.el;
    if (G.manual || !H) { this.stop(); return; }
    if (!['play', 'drop', 'portal'].includes(G.state)) { E.root.classList.add('hidden'); return; }
    E.root.classList.remove('hidden');
    this.t += rdt;
    const R = G.runner;
    let ring = null, tag = null, reticle = null, arrow = null;
    switch (this.step) {
      case 'move':
        // moving for a second, or a few steps away from the landing spot, counts
        if (G.state === 'play') {
          if (!this.p0) this.p0 = { x: H.pos.x, z: H.pos.z };
          if (H.moving) this.moved += rdt;
          if (Math.hypot(H.pos.x - this.p0.x, H.pos.z - this.p0.z) > 2.2) this.moved = Math.max(this.moved, 1);
        }
        ring = H.pos; tag = H.pos;
        break;
      case 'danger': {
        ring = H.pos;
        // point away from the nearest red mark
        const d = this._nearestMark(H.pos, 9);
        if (d) arrow = { from: H.pos, dx: H.pos.x - d.x, dz: H.pos.z - d.z, len: 2.2 };
        const landed = G.enemies.list.some(e => e.landed);
        if (this.t > 1.2 && landed) this.dangerT = (this.dangerT || 0) + rdt;
        if (this.t > 1.7) E.dim.classList.remove('on');
        if ((this.dangerT || 0) > 1.3 || this.t > 7) this.show('shoot');
        break;
      }
      case 'shoot': {
        const foe = G.enemies.nearest(H.pos.x, H.pos.z, 30);
        if (foe) reticle = foe;
        const dealt = Object.values(G.run.damage).reduce((a, b) => a + b, 0);
        if (this.dealt0 == null) this.dealt0 = dealt;
        if ((this.t > 3.5 && dealt - this.dealt0 > 120) || this.t > 11) { this.hideCard(); this.step = 'free'; }
        break;
      }
      case 'level':
        if (G.state === 'play' && this.t > 0.5) { this.step = 'free'; this.onPick(); }
        break;
      case 'portal': {
        const P = R && R.portal;
        if (P && P.p) {
          ring = { x: P.p.x, z: P.p.z, big: true };
          arrow = { from: H.pos, dx: P.p.x - H.pos.x, dz: P.p.z - H.pos.z, len: 2.7 };
        }
        break;
      }
      case 'tips':
        this.tipsT = (this.tipsT || 0) + rdt;
        if (this.tipsT > 9) this.end(true);
        break;
      default:
        break;
    }
    this._place(E.ring, ring, ring && ring.big ? 1.7 : 1.15);
    this._place(E.tag, tag, 0, 2.9);
    this._place(E.reticle, reticle ? reticle.pos : null, reticle ? Math.max(0.8, reticle.radius * 1.3) : 0, reticle ? (reticle.type.hitH || 1) * 0.5 : 0);
    this._arrow(arrow);
  }
  _nearestMark(p, maxD) {
    let best = null, bd = maxD;
    for (const d of this.G.fx.decals) {
      if (!d.active || (d.kind !== DECAL.telegraph && d.kind !== DECAL.strip)) continue;
      const q = d.mesh.position, dd = Math.hypot(q.x - p.x, q.z - p.z);
      if (dd < bd) { bd = dd; best = q; }
    }
    return best;
  }
  // put a DOM marker over a world point; size = world radius (0 keeps CSS size)
  _place(el, p, size, y = 0) {
    if (!p) { el.classList.remove('on'); return; }
    const cam = this.G.camera, v = this.v;
    v.set(p.x, y, p.z).project(cam);
    if (v.z > 1) { el.classList.remove('on'); return; }
    const x = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
    el.classList.add('on');
    if (size) {
      v.set(p.x + size, y, p.z).project(cam);
      const r = Math.abs((v.x * 0.5 + 0.5) * innerWidth - x);
      el.style.width = el.style.height = Math.round(r * 2) + 'px';
    }
    el.style.transform = `translate(${x}px, ${sy}px) translate(-50%, -50%)`;
  }
  _arrow(a) {
    const el = this.el.arrow;
    if (!a) { el.classList.remove('on'); return; }
    const L = Math.hypot(a.dx, a.dz) || 1, ux = a.dx / L, uz = a.dz / L;
    const cam = this.G.camera, v = this.v;
    v.set(a.from.x + ux * a.len, 0.1, a.from.z + uz * a.len).project(cam);
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    v.set(a.from.x + ux * (a.len + 1), 0.1, a.from.z + uz * (a.len + 1)).project(cam);
    const x2 = (v.x * 0.5 + 0.5) * innerWidth, y2 = (-v.y * 0.5 + 0.5) * innerHeight;
    const ang = Math.atan2(y2 - y, x2 - x);
    el.classList.add('on');
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${ang}rad)`;
  }
}
