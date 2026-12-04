// =====================================================================================
//  The local save. Everything the player keeps lives in one JSON document on the device:
//  meta progress (gold, upgrades, unlocked worlds, bests), the run in progress (a snapshot
//  taken as each island starts), settings, and room for items later.
//
//  `backend` is the only part that touches storage. On the web it is localStorage; an app
//  wrapper (Capacitor Preferences, a native file) can swap it without touching the game.
// =====================================================================================

const KEY = 'driftfall.save';
const VERSION = 1;

export const backend = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage unavailable */ } },
};

function blank() {
  return {
    v: VERSION,
    meta: { gold: 0, ranks: {}, best: {}, runs: 0, unlocked: 1, worlds: {} },
    run: null,
    settings: { muted: false, hero: 'archer', world: 1 },
    // items: drops, rarity upgrades and gear slots come later
    inventory: { items: [], equipped: {} },
  };
}

function parse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }

function load() {
  const S = blank();
  let j = parse(backend.get(KEY));
  if (!j) {
    // first time with this save format: carry over the older progress keys
    const m2 = parse(backend.get('driftfall.meta.v2')), m1 = parse(backend.get('driftfall.meta.v1'));
    j = { meta: m2 || (m1 ? { gold: m1.gold || 0, runs: m1.runs || 0 } : {}) };
  }
  Object.assign(S.meta, j.meta || {});
  S.meta.ranks = S.meta.ranks || {};
  S.meta.best = S.meta.best || {};
  S.meta.worlds = S.meta.worlds || {};
  S.meta.unlocked = Math.max(1, S.meta.unlocked || 1);
  Object.assign(S.settings, j.settings || {});
  if (j.inventory) S.inventory = { items: j.inventory.items || [], equipped: j.inventory.equipped || {} };
  // a run snapshot must at least name its hero, section, island and seed
  const r = j.run;
  S.run = r && r.hero && r.section && r.island && r.seed != null ? r : null;
  return S;
}

export const SAVE = load();

let dirty = false;
export function persist() {
  SAVE.v = VERSION;
  SAVE.time = Date.now();
  dirty = !backend.set(KEY, JSON.stringify(SAVE));
  return !dirty;
}
export const saveFailed = () => dirty;

// per-world record: furthest island reached (11 = cleared), clears, best clear time
export function worldRecord(n) {
  const W = SAVE.meta.worlds;
  return W[n] || (W[n] = { best: 0, clears: 0, time: 0, hero: null });
}

// wipe everything (settings menu, tests)
export function resetSave() {
  const S = blank();
  for (const k of Object.keys(SAVE)) delete SAVE[k];
  Object.assign(SAVE, S);
  persist();
}
