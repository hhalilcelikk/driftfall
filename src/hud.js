import * as THREE from 'three';
import { HEROES, ABILITIES, ISLAND_KIND, svgIcon } from './data.js';

const $ = id => document.getElementById(id);

// =====================================================================================
//  In-game HUD: level + XP bar, island progress, gold, pause, boss bar, toasts.
//  The hero's HP bar, damage numbers and the touch stick are drawn on a 2D canvas.
// =====================================================================================
export class HUD {
  constructor(G) {
    this.G = G;
    this.root = $('hud');
    this.xpFill = $('xpFill'); this.lvl = $('lvl');
    this.goldNum = $('goldNum');
    this.islLabel = $('islLabel'); this.islPips = $('islPips'); this.biomeName = $('biomeName');
    this.toastEl = $('toast');
    this.bossBar = $('bossBar'); this.bossName = $('bossName'); this.bossFill = $('bossFill'); this.bossGhost = $('bossGhost');
    this.buildEl = $('buildBar');
    $('pauseBtn').addEventListener('pointerdown', e => { e.stopPropagation(); G.audio.play('click'); G.pause(); });
    this.canvas = $('fx2d');
    this.ctx = this.canvas.getContext('2d');
    this.nums = [];
    this._v = new THREE.Vector3();
    this.bosses = [];
    this.hpShow = 1; this.hpGhost = 1;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  setup(heroId) {
    this.heroId = heroId;
    this.boss([]);
    this.nums.length = 0;
    this.hpGhost = 1;
    this.refreshBuild();
  }
  show(v) { this.root.classList.toggle('hidden', !v); }
  resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = innerWidth * dpr; this.canvas.height = innerHeight * dpr;
    this.dpr = dpr;
  }
  clearCanvas() { this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  // ---------------------------------------------------------------- island progress
  setIsland(section, n, biome) {
    this.islLabel.textContent = `${section}-${n}`;
    this.biomeName.textContent = biome;
    this.islPips.innerHTML = ISLAND_KIND.map((k, i) => `<i class="${k}${i + 1 < n ? ' done' : i + 1 === n ? ' now' : ''}"></i>`).join('');
  }
  markIsland(n) {
    const pip = this.islPips.children[n - 1];
    if (pip) { pip.classList.remove('now'); pip.classList.add('done'); }
  }

  // ---------------------------------------------------------------- owned abilities strip
  refreshBuild() {
    const B = this.G.build;
    if (!B) { this.buildEl.innerHTML = ''; return; }
    this.buildEl.innerHTML = B.order.map(id => {
      const d = ABILITIES[id], lv = B.levels[id];
      return `<div class="bi" style="--c:${d.color}" title="${d.name}">${svgIcon(d.icon, d.color, 18)}${d.max > 1 && lv > 1 ? `<b>${lv}</b>` : ''}</div>`;
    }).join('');
  }

  toast(title, sub = '', ms = 1900) {
    this.toastEl.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
    this.toastEl.classList.add('show');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }
  boss(list) {
    this.bosses = list.slice();
    this.bossBar.classList.toggle('hidden', !list.length);
    if (list.length) this.bossName.textContent = list[0].boss.name;
  }
  number(p, v, color = '#fff', scale = 1) {
    if (this.nums.length > 60) this.nums.shift();
    this.nums.push({ x: p.x, y: p.y, z: p.z, v, color, scale, t: 0, life: 0.6 + scale * 0.1, dx: (Math.random() - 0.5) * 30 });
  }

  update(dt) {
    const G = this.G, H = G.hero;
    if (H) {
      this.xpFill.style.width = Math.min(100, (G.xp / G.xpNext) * 100) + '%';
      this.lvl.textContent = G.level;
      this.goldNum.textContent = G.run ? G.run.gold : 0;
    }
    if (this.bosses.length) {
      let hp = 0, max = 0;
      for (const b of this.bosses) { hp += Math.max(0, b.hp); max += b.maxHp; }
      const k = (hp / max) * 100;
      this.bossFill.style.width = k + '%';
      this.bossGhost.style.width = k + '%';
    }
    this._draw(dt);
  }

  _draw(dt) {
    const c = this.ctx, cam = this.G.camera, W = this.canvas.width, Hh = this.canvas.height, G = this.G, H = G.hero;
    // sizes follow the UI scale on big screens; the touch stick below uses the plain pixel ratio
    const dpr = this.dpr * (G.uiK || 1);
    c.clearRect(0, 0, W, Hh);
    // ---- hero HP bar over the head
    if (H && !H.dead && G.state !== 'portal' && H.model.visible) {
      this._v.set(H.pos.x, H.model.position.y + 2.75, H.pos.z).project(cam);
      if (this._v.z < 1) {
        const x = (this._v.x * 0.5 + 0.5) * W, y = (-this._v.y * 0.5 + 0.5) * Hh;
        const k = Math.max(0, H.hp / H.stats.maxHp);
        this.hpGhost = Math.max(k, this.hpGhost - dt * 0.6);
        const bw = 58 * dpr, bh = 6 * dpr, bx = x - bw / 2, by = y;
        c.fillStyle = 'rgba(6, 8, 14, 0.75)';
        roundRect(c, bx - 2 * dpr, by - 2 * dpr, bw + 4 * dpr, bh + 4 * dpr, 4 * dpr); c.fill();
        c.fillStyle = 'rgba(255, 210, 220, 0.55)';
        roundRect(c, bx, by, bw * this.hpGhost, bh, 3 * dpr); c.fill();
        c.fillStyle = k < 0.3 ? '#ff4d6a' : '#5df08c';
        roundRect(c, bx, by, bw * k, bh, 3 * dpr); c.fill();
        c.font = `500 ${11 * dpr}px Jost, sans-serif`;
        c.textAlign = 'center'; c.textBaseline = 'bottom';
        c.lineWidth = 3 * dpr; c.strokeStyle = 'rgba(4, 2, 8, 0.85)';
        const t = String(Math.ceil(H.hp));
        c.strokeText(t, x, by - 3 * dpr);
        c.fillStyle = '#eef6ff'; c.fillText(t, x, by - 3 * dpr);
      }
    }
    // ---- damage numbers
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.t += dt;
      if (n.t >= n.life) { this.nums.splice(i, 1); continue; }
      const k = n.t / n.life;
      this._v.set(n.x, n.y + k * 1.1, n.z).project(cam);
      if (this._v.z > 1) continue;
      const x = (this._v.x * 0.5 + 0.5) * W + n.dx * k * dpr, y = (-this._v.y * 0.5 + 0.5) * Hh;
      const pop = n.t < 0.08 ? 1 + (1 - n.t / 0.08) * 0.5 : 1;
      const size = 15 * n.scale * pop * dpr;
      c.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      c.font = `500 ${size}px Jost, sans-serif`;
      c.lineWidth = 3 * dpr * n.scale;
      c.strokeStyle = 'rgba(4, 2, 8, 0.8)';
      c.strokeText(n.v, x, y);
      c.fillStyle = n.color;
      c.fillText(n.v, x, y);
    }
    c.globalAlpha = 1;
    // ---- touch stick
    const S = G.input.stick;
    if (S.active) {
      const R = G.input.R * this.dpr;
      const ox = S.ox * this.dpr, oy = S.oy * this.dpr;
      c.beginPath(); c.arc(ox, oy, R, 0, Math.PI * 2);
      c.fillStyle = 'rgba(160, 220, 255, 0.07)'; c.fill();
      c.lineWidth = 2 * dpr; c.strokeStyle = 'rgba(170, 230, 255, 0.35)'; c.stroke();
      const kx = ox + S.dx * R * Math.min(1, S.mag / Math.max(1e-3, Math.hypot(S.dx, S.dy))), ky = oy + S.dy * R * Math.min(1, S.mag / Math.max(1e-3, Math.hypot(S.dx, S.dy)));
      c.beginPath(); c.arc(kx, ky, R * 0.42, 0, Math.PI * 2);
      c.fillStyle = 'rgba(190, 235, 255, 0.35)'; c.fill();
      c.strokeStyle = 'rgba(220, 245, 255, 0.7)'; c.stroke();
    }
  }
}

function roundRect(c, x, y, w, h, r) {
  w = Math.max(0, w);
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
