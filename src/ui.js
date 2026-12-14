import { HEROES, HERO_ORDER, ABILITIES, META, META_ORDER, svgIcon, ROMAN, saveMeta, ISLAND_KIND } from './data.js';
import { guideCards } from './guide.js';
import { WORLDS, bossNames } from './worlds.js';
import { SAVE, persist, worldRecord } from './save.js';
import { fmtTime } from './util.js';

const $ = id => document.getElementById(id);
const OVERLAYS = ['title', 'select', 'levelup', 'pause', 'results', 'section', 'armory'];
const SHOT_NAME = { warrior: 'Blade Waves', mage: 'Arcane Bolts', archer: 'Gloam Arrows', ninja: 'Shuriken' };
const LOCK = '<svg viewBox="0 0 12 12"><rect x="2" y="5.4" width="8" height="5.6" rx="1.3" fill="currentColor"/><path d="M4 5.4V4a2 2 0 0 1 4 0v1.4" stroke="currentColor" stroke-width="1.3" fill="none"/></svg>';
const CHECK = '<svg viewBox="0 0 12 12"><path d="M2.2 6.4l2.5 2.4 5-5.4" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SPEAKER = on => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8v4h3l4 3.5v-11l-4 3.5z" fill="currentColor" fill-opacity="0.25"/>${on
  ? '<path d="M13.5 7.2a4 4 0 0 1 0 5.6M15.6 5.2a7 7 0 0 1 0 9.6"/>' : '<path d="M13.6 7.6l4 4.8M17.6 7.6l-4 4.8"/>'}</svg>`;
const pad = n => String(n).padStart(2, '0');

// names and icons for the damage breakdown
function sourceInfo(src, hero) {
  if (src === 'basic') { const h = HEROES[hero]; return { name: SHOT_NAME[hero] || 'Basic shot', icon: h.icon, color: h.color }; }
  if (ABILITIES[src]) return { name: ABILITIES[src].name, icon: ABILITIES[src].icon, color: ABILITIES[src].color };
  if (src === 'burn') return { name: 'Burning', icon: 'blaze', color: '#ffb35c' };
  return { name: src, icon: 'gem', color: '#cccccc' };
}

export class Screens {
  constructor(G) {
    this.G = G;
    this.current = null;
    this.selIndex = HERO_ORDER.indexOf(G.lastHero);
    this.section = G.meta.unlocked || 1;
    this.choices = [];
    // the section shown on the map: the saved run's, else the last one looked at
    const unlocked = Math.max(1, G.meta.unlocked || 1);
    this.world = SAVE.run ? SAVE.run.section : Math.min(SAVE.settings.world || unlocked, WORLDS.length);
    this.section = this.world;
    const tap = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); G.audio.start(); fn(); });
    tap('playBtn', () => this.homePlay());
    tap('continueBtn', () => { G.audio.play('select'); G.continueRun(); });
    tap('armoryBtn', () => { G.audio.play('click'); this.armory('title'); });
    tap('soundBtn', () => { const m = G.audio.toggle(); SAVE.settings.muted = m; persist(); this._sound(); if (!m) G.audio.play('click'); });
    tap('wPrev', () => this.pickWorld(this.world - 1));
    tap('wNext', () => this.pickWorld(this.world + 1));
    tap('selBack', () => { G.audio.play('click'); G.toTitle(); });
    tap('selGo', () => { G.audio.play('select'); G.startRun(HERO_ORDER[this.selIndex], this.world); });
    tap('rerollBtn', () => G.reroll());
    tap('resumeBtn', () => G.resume());
    tap('saveQuitBtn', () => G.saveQuit());
    tap('quitBtn', () => G.abandon());
    tap('againBtn', () => { G.audio.play('select'); G.startRun(G.lastHero, G.run ? G.run.section : this.world); });
    tap('heroesBtn', () => { G.audio.play('click'); G.toTitle(); });
    tap('resArmoryBtn', () => { G.audio.play('click'); this.armory('results'); });
    tap('nextBtn', () => G.nextSection());
    tap('secTitleBtn', () => { G.audio.play('click'); G.toTitle(); });
    tap('armBack', () => { G.audio.play('click'); this.closeArmory(); });
    tap('howBtn', () => { G.audio.play('click'); this.howTo(true); });
    tap('howOk', () => { G.audio.play('click'); this.howTo(false); });
    tap('howGuide', () => { SAVE.settings.guideDone = false; persist(); G.audio.play('select'); this._howGuide(); });
    this._worldCards();
    this._sound();
    // swipe across the map to change section
    const home = $('title');
    let sw = null;
    home.addEventListener('pointerdown', e => { if (!e.target.closest('button, .world-strip')) sw = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    home.addEventListener('pointerup', e => {
      if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y, dt = performance.now() - sw.t;
      sw = null;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 700) this.pickWorld(this.world - Math.sign(dx));
    });
    home.addEventListener('pointercancel', () => { sw = null; });
  }

  show(name) {
    this.current = name;
    for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== name);
  }
  // HOW TO PLAY: the guide's cards on one page, and a switch to play the guide again
  howTo(open) {
    this.howOpen = open;
    if (open) {
      const C = guideCards(this.G.input.touch);
      $('howCards').innerHTML = ['move', 'danger', 'shoot', 'level', 'portal', 'tips']
        .map(k => `<div class="how-card ${k}">${C[k].art}<b>${C[k].title}</b><span>${C[k].text}</span></div>`).join('');
      this._howGuide();
    }
    $('howto').classList.toggle('hidden', !open);
  }
  _howGuide() {
    const on = !SAVE.settings.guideDone;
    $('howGuide').textContent = on ? 'GUIDE ON FOR YOUR NEXT RUN' : 'REPLAY THE GUIDE';
    $('howGuide').disabled = on;
  }
  hideAll() { this.current = null; for (const o of OVERLAYS) $(o).classList.add('hidden'); this.howOpen = false; $('howto').classList.add('hidden'); }

  // ---------------------------------------------------------------- title
  loaded() {
    $('playBtn').disabled = false; $('playBtn').textContent = 'PLAY';
    $('armoryBtn').disabled = false;
    $('loadInfo').textContent = '';
  }
  progress(text) { $('loadInfo').textContent = text; }
  busy(text) { const b = $('busy'); b.textContent = text || ''; b.classList.toggle('hidden', !text); }
  _sound() { $('soundBtn').innerHTML = SPEAKER(!this.G.audio.muted); }

  // ---------------------------------------------------------------- home: the section map
  title() {
    this.show('title');
    this.renderHome();
    this.G.showWorld(this.world);
  }
  _worldCards() {
    const wrap = $('worldCards');
    wrap.innerHTML = '';
    for (const W of WORLDS) {
      const b = document.createElement('button');
      b.className = 'wcard';
      b.style.setProperty('--c', W.color);
      b.innerHTML = `<span class="wc-n">${pad(W.n)}</span><span class="wc-name">${W.name.split(' ')[0]}</span><i class="wc-st"></i>`;
      b.addEventListener('click', e => { e.stopPropagation(); this.G.audio.start(); this.pickWorld(W.n); });
      wrap.appendChild(b);
    }
  }
  pickWorld(n) {
    n = Math.max(1, Math.min(WORLDS.length, n));
    if (n === this.world) return;
    this.world = n;
    this.section = n;
    SAVE.settings.world = n;
    persist();
    this.G.audio.play('click');
    this.confirmNew = 0;
    this.renderHome();
    // browsing quickly only builds the island the player stops on
    clearTimeout(this.showT);
    this.showT = setTimeout(() => { if (this.current === 'title') this.G.showWorld(this.world); }, 140);
  }
  renderHome() {
    const G = this.G, M = G.meta, W = WORLDS[this.world - 1], run = SAVE.run;
    const unlocked = Math.max(1, M.unlocked || 1);
    $('bankGold').textContent = M.gold;
    $('title').style.setProperty('--wc', W.color);
    // the strip of sections
    [...$('worldCards').children].forEach((c, i) => {
      const V = WORLDS[i], rec = M.worlds[V.n] || {};
      const locked = !V.ready || V.n > unlocked, cleared = (rec.clears || 0) > 0;
      c.className = 'wcard' + (V.n === this.world ? ' sel' : '') + (locked ? ' locked' : '') + (cleared ? ' cleared' : '');
      c.querySelector('.wc-st').innerHTML = locked ? LOCK : cleared ? CHECK : run && run.section === V.n ? '●' : '';
    });
    const sel = $('worldCards').children[this.world - 1];
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center', behavior: this.homeShown ? 'smooth' : 'auto' });
    this.homeShown = true;
    // the panel
    const locked = !W.ready || W.n > unlocked;
    const rec = M.worlds[W.n] || {};
    $('wEyebrow').innerHTML = `SECTION ${W.n} OF ${WORLDS.length}${locked ? '<span class="w-lock">LOCKED</span>' : ''}`;
    $('wName').textContent = W.name;
    $('wTag').textContent = W.tag;
    $('wBlurb').textContent = W.blurb;
    const info = W.foeInfo || W.foes.map(f => [f, '']);
    $('wFoes').innerHTML = info.map(([n, d]) => `<div class="foe"><i></i><b>${n}</b><span>${d}</span></div>`).join('');
    const bn = bossNames(W);
    $('wBosses').innerHTML = bn.map((n, i) => `<div class="bossrow">${n}<small>ISLAND ${i ? 10 : 5}</small></div>`).join('');
    // progress pips: islands cleared on the best attempt, and where a saved run stands
    const best = rec.best || 0, done = best > 10 ? 10 : Math.max(0, best - 1);
    const here = run && run.section === W.n ? run.island : 0;
    $('wPips').innerHTML = ISLAND_KIND.map((k, i) => `<i class="${k === 'boss' ? 'boss' : k === 'elite' ? 'elite' : ''}${i < done ? ' done' : ''}${i + 1 === here ? ' now' : ''}"></i>`).join('');
    $('wBest').textContent = rec.clears ? `CLEARED ×${rec.clears} · BEST ${fmtTime(rec.time)}` : best ? `REACHED ISLAND ${W.n}-${Math.min(10, best)}` : locked ? '' : 'NOT EXPLORED YET';
    // buttons
    const cont = $('continueBtn'), play = $('playBtn');
    cont.classList.toggle('hidden', !run);
    if (run) {
      const h = HEROES[run.hero];
      $('contInfo').textContent = `SECTION ${run.section}-${run.island} · ${h ? h.name : run.hero} LV ${run.level || 1}`;
    }
    play.disabled = locked;
    play.classList.toggle('ghost', !!run && !this.confirmNew);
    play.classList.toggle('primary', !run || !!this.confirmNew);
    play.classList.toggle('warn', !!this.confirmNew);
    play.textContent = locked ? 'LOCKED' : this.confirmNew ? 'START OVER?' : run ? 'NEW RUN' : 'PLAY';
    $('wNote').textContent = locked ? `CLEAR SECTION ${W.n - 1} TO UNLOCK`
      : this.confirmNew ? `TAP AGAIN · ENDS YOUR RUN ON ${run.section}-${run.island}` : '';
  }
  homePlay() {
    const G = this.G, W = WORLDS[this.world - 1];
    if (!W.ready || W.n > Math.max(1, G.meta.unlocked || 1)) return;
    // a saved run is only thrown away on a second tap
    if (SAVE.run && !this.confirmNew) {
      this.confirmNew = performance.now();
      G.audio.play('warn');
      this.renderHome();
      clearTimeout(this.confirmT);
      this.confirmT = setTimeout(() => { this.confirmNew = 0; if (this.current === 'title') this.renderHome(); }, 3500);
      return;
    }
    this.confirmNew = 0;
    G.audio.play('click');
    G.toSelect();
  }
  // Enter on the map: continue a saved run, else play the selected section
  homeEnter() { if (SAVE.run) { this.G.audio.play('select'); this.G.continueRun(); } else this.homePlay(); }

  // ---------------------------------------------------------------- hero select
  select(index = this.selIndex) {
    const G = this.G, wrap = $('heroCards');
    wrap.innerHTML = '';
    HERO_ORDER.forEach((id, i) => {
      const h = HEROES[id], s = h.stats;
      const d = document.createElement('div');
      d.className = 'hcard';
      d.style.setProperty('--c', h.color);
      const bar = (v, max) => `<i style="width:${Math.round(Math.min(1, v / max) * 100)}%"></i>`;
      d.innerHTML = `<div class="hc-top"><span class="hc-num">${i + 1}</span>${svgIcon(h.icon, h.color, 22)}</div>
        <div class="hc-name">${h.name}</div><div class="hc-title">${h.title}</div>
        <div class="hc-blurb">${h.blurb}</div>
        <div class="hc-stats"><span>HP</span><b>${bar(s.maxHp, 150)}</b><span>DMG</span><b>${bar(s.atk * s.rate * (id === 'warrior' ? 1.4 : id === 'ninja' ? 1.15 : 1), 40)}</b><span>SPD</span><b>${bar(s.speed, 8)}</b></div>
        <div class="hc-perk">${h.perk}</div>`;
      d.addEventListener('click', () => { G.audio.start(); if (this.selIndex === i && G.mobile) { G.audio.play('select'); G.startRun(id, this.world); } else this.pick(i); });
      wrap.appendChild(d);
    });
    // the section was picked on the map
    const W = WORLDS[this.world - 1];
    $('selWorld').textContent = `SECTION ${W.n} · ${W.name}`;
    $('secRow').classList.add('hidden');
    this.show('select');
    this.pick(index, true);
  }
  pick(i, silent = false) {
    i = (i + HERO_ORDER.length) % HERO_ORDER.length;
    this.selIndex = i;
    [...$('heroCards').children].forEach((c, k) => c.classList.toggle('sel', k === i));
    if (this.G.lineup) this.G.lineup.select(i);
    if (!silent) this.G.audio.play('click');
  }

  // ---------------------------------------------------------------- ability cards (level up / chest / angel / devil)
  cards(src, choices, { level = 0, rerolls = 0 } = {}) {
    const G = this.G;
    this.choices = choices;
    const head = {
      level: ['LEVEL ' + level, 'CHOOSE AN ABILITY'],
      chest: ['TREASURE', 'THE CHEST OPENS'],
      angel: ['ANGEL', 'A GIFT OF LIGHT'],
      devil: ['DEVIL', 'POWER, FOR A PRICE'],
    }[src];
    $('luEyebrow').textContent = head[0];
    $('luTitle').textContent = head[1];
    $('levelup').dataset.src = src;
    const wrap = $('luCards');
    wrap.innerHTML = '';
    choices.forEach((c, i) => {
      const d = document.createElement('div');
      d.className = 'ucard' + (c.kind === 'refuse' ? ' refuse' : '');
      d.style.setProperty('--c', c.color);
      const lvl = c.level && ABILITIES[c.id] && ABILITIES[c.id].max > 1 && ABILITIES[c.id].max < 90
        ? (c.isNew ? 'NEW' : 'LEVEL ' + (ROMAN[c.level] || c.level)) : c.isNew ? 'NEW' : '';
      const kindTag = { mod: 'SHOT', elem: 'ON HIT', stat: 'STAT', auto: 'AUTO', heal: 'HEAL', devil: 'DEVIL' }[c.kind] || '';
      const cost = src === 'devil' && c.kind !== 'refuse' ? '<div class="ucost">COSTS 20% MAX HP</div>' : '';
      d.innerHTML = `<div class="ukey">${i + 1}</div><div class="uicon">${svgIcon(c.icon, c.color, 40)}</div>
        <div class="ubody"><div class="uname">${c.name}</div><div class="ulvl">${lvl}${lvl && kindTag ? ' · ' : ''}${kindTag}</div>
        <div class="ud">${c.desc}</div>${cost}</div>`;
      d.addEventListener('click', e => { e.stopPropagation(); G.choose(i); });
      wrap.appendChild(d);
    });
    const rb = $('rerollBtn');
    rb.classList.toggle('hidden', src !== 'level' || rerolls <= 0);
    $('rerollN').textContent = rerolls > 0 ? `(${rerolls})` : '';
    this.show('levelup');
  }

  // ---------------------------------------------------------------- pause
  pause() {
    const G = this.G, B = G.build, R = G.run;
    $('pauseWhere').textContent = R ? `SECTION ${R.section} · ISLAND ${R.island} OF 10` : '';
    const rows = [];
    if (B) for (const id of B.order) {
      const d = ABILITIES[id];
      rows.push(`<div class="brow" style="--c:${d.color}">${svgIcon(d.icon, d.color, 22)}<span>${d.name}</span><span class="lv">${d.max > 1 && d.max < 90 ? 'LV ' + B.levels[id] : ''}</span></div>`);
    }
    $('pauseBuild').innerHTML = rows.length ? rows.join('') : '<div class="empty">No abilities yet. Level up by clearing waves.</div>';
    this.show('pause');
  }

  // ---------------------------------------------------------------- end screens
  _stats(r, extra = '') {
    const stat = (v, l, cls = '') => `<div class="rs ${cls}"><b>${v}</b><span>${l}</span></div>`;
    return stat(fmtTime(r.time), 'TIME') + stat(r.kills, 'FALLEN') + stat(r.level, 'LEVEL') + stat(Math.round(r.taken), 'DAMAGE TAKEN') + extra + stat('+' + r.gold, 'GOLD', 'gold');
  }
  _damage(r) {
    const hero = this.G.run ? this.G.run.hero : this.G.lastHero;
    const dmg = Object.entries(r.damage).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const top = dmg.length ? dmg[0][1] : 1;
    return dmg.map(([src, v]) => {
      const info = sourceInfo(src, hero);
      return `<div class="drow">${svgIcon(info.icon, info.color, 18)}<span class="dn">${info.name}</span><div class="dbar"><i style="width:${(v / top) * 100}%;background:${info.color}"></i></div><span class="dv">${Math.round(v)}</span></div>`;
    }).join('');
  }
  results(r) {
    this.lastResult = r;
    $('resEyebrow').textContent = `FELL ON ISLAND ${r.section}-${r.island}`;
    $('resTitle').textContent = 'THE SKY TOOK YOU';
    $('resStats').innerHTML = this._stats(r);
    $('resDamage').innerHTML = this._damage(r);
    $('againBtn').textContent = `RETRY SECTION ${r.section}`;
    this.show('results');
  }
  sectionClear(r) {
    this.lastSection = r;
    $('secEyebrow').textContent = `SECTION ${r.section} · ${r.biome.toUpperCase()}`;
    $('secStats').innerHTML = this._stats(r);
    const N = WORLDS[r.section], nb = $('nextBtn');
    nb.classList.toggle('hidden', !N);
    nb.disabled = !N;
    nb.textContent = N ? `ENTER SECTION ${N.n}` : '';
    $('secNext').textContent = N ? `NEXT · ${N.name.toUpperCase()}` : 'ALL TEN SECTIONS CLEARED · THE VOID FALLS SILENT';
    $('secTitle').textContent = !N ? 'DRIFTFALL CLEARED' : 'SECTION CLEARED';
    $('secArmHead').textContent = N ? 'UPGRADE BEFORE THE NEXT SECTION' : 'SPEND YOUR GOLD';
    if (N && N.ready) { this.world = N.n; this.section = N.n; }
    this._armList($('secArm'), $('secGold'));
    this.show('section');
  }

  // ---------------------------------------------------------------- armory (permanent upgrades)
  armory(from) {
    this.armoryFrom = from;
    this._armList($('armList'), $('armGold'));
    this.show('armory');
  }
  closeArmory() {
    const f = this.armoryFrom;
    if (f === 'results') this.show('results');
    else this.title();
  }
  _armList(wrap, goldEl) {
    const G = this.G, M = G.meta;
    goldEl.textContent = M.gold;
    wrap.innerHTML = '';
    for (const id of META_ORDER) {
      const u = META[id], rank = M.ranks[id] || 0, maxed = rank >= u.max, cost = maxed ? 0 : u.cost[rank];
      const d = document.createElement('div');
      d.className = 'arm' + (maxed ? ' maxed' : '') + (!maxed && M.gold < cost ? ' poor' : '');
      d.style.setProperty('--c', u.color);
      d.innerHTML = `${svgIcon(u.icon, u.color, 26)}<div class="ab"><div class="an">${u.name}</div><div class="ad">${u.desc}</div>
        <div class="apips">${Array.from({ length: u.max }, (_, k) => `<i class="${k < rank ? 'on' : ''}"></i>`).join('')}</div></div>
        <button class="btn small ${maxed ? 'ghost' : 'primary'}" ${maxed || M.gold < cost ? 'disabled' : ''}>${maxed ? 'MAX' : cost + ' G'}</button>`;
      d.querySelector('button').addEventListener('click', e => {
        e.stopPropagation();
        if (maxed || M.gold < cost) return;
        M.gold -= cost;
        M.ranks[id] = rank + 1;
        saveMeta(M);
        G.audio.play('select');
        this._armList(wrap, goldEl);
      });
      wrap.appendChild(d);
    }
  }
}
