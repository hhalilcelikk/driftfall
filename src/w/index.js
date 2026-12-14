// =====================================================================================
//  Worlds 4-10 live in their own modules (w4.js ... w10.js). Each one brings its world
//  definition, monsters, behaviours, poses, boss moves, colours and hazards; this file
//  merges them into the shared tables before the game starts.
//
//  A world module may export:
//    WORLD     the world's full definition (completes its entry in worlds.js)
//    TYPES     monster and boss stats (merged into enemies.js TYPES)
//    AI        behaviours, POSES poses, ON_DEATH death effects (merged into foes.js tables)
//    MOVES     new boss moves (merged into bosses.js MOVES)
//    PALS      new colour palettes (merged into combat.js PAL)
//    HAZARDS   hazard systems ({ update, clear, dropOwner, zones, lanes }) added to hazards.js EXTRA
// =====================================================================================
import { TYPES } from '../enemies.js';
import { AI, POSES, ON_DEATH } from '../foes.js';
import { MOVES } from '../bosses.js';
import { PAL } from '../combat.js';
import { EXTRA } from '../hazards.js';
import { WORLDS } from '../worlds.js';
import * as W4 from './w4.js';
import * as W5 from './w5.js';
import * as W6 from './w6.js';
import * as W7 from './w7.js';
import * as W8 from './w8.js';
import * as W9 from './w9.js';
import * as W10 from './w10.js';

export const MODS = [W4, W5, W6, W7, W8, W9, W10];

function merge(into, from, what, mod) {
  if (!from) return;
  for (const k of Object.keys(from)) {
    if (k in into) console.error(`[worlds] ${mod}: ${what} "${k}" is already defined`);
    into[k] = from[k];
  }
}

for (const M of MODS) {
  const W = M.WORLD;
  if (!W) continue;
  const tag = 'w' + W.n;
  try {
    merge(PAL, M.PALS, 'palette', tag);
    merge(TYPES, M.TYPES, 'monster', tag);
    merge(AI, M.AI, 'behaviour', tag);
    merge(POSES, M.POSES, 'pose', tag);
    merge(ON_DEATH, M.ON_DEATH, 'death effect', tag);
    merge(MOVES, M.MOVES, 'boss move', tag);
    if (M.HAZARDS) for (const h of M.HAZARDS) EXTRA.push(h);
    const i = W.n - 1;
    WORLDS[i] = Object.assign({}, WORLDS[i], W);
  } catch (err) {
    console.error(`[worlds] could not add world ${W.n}`, err);
  }
}
