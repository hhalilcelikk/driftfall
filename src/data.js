import { SAVE, persist } from './save.js';
// =====================================================================================
//  Game data: heroes, abilities, biomes, sections, upgrades, icons
// =====================================================================================

export const ICONS = {
  sword: '<path d="M6 30 L26 10 M22 8 L28 14 M9 24 L14 29 M4 32 L8 28"/>',
  lash: '<path d="M6 26 C12 12 24 8 32 10"/><path d="M4 31 C10 20 20 15 30 16" opacity=".6"/><path d="M28 6 L32 10 L27 13"/>',
  staff: '<path d="M10 33 L22 13"/><circle cx="25" cy="9" r="4.5"/><path d="M25 2 V4 M32 9 H30 M30 4 L28.5 5.5" opacity=".7"/>',
  bow: '<path d="M10 4 C26 10 26 26 10 32"/><path d="M10 4 V32" opacity=".55"/><path d="M6 18 H31 M27 14 L31 18 L27 22"/>',
  shuriken: '<path d="M18 3 L21 15 L33 18 L21 21 L18 33 L15 21 L3 18 L15 15 Z"/><circle cx="18" cy="18" r="2.5"/>',
  bomb: '<circle cx="16" cy="21" r="10"/><path d="M22 12 L26 8 C28 6 30 7 31 5"/><path d="M31 2 V4 M34 5 H32" opacity=".7"/>',
  kunai: '<path d="M18 3 L22 17 L18 21 L14 17 Z"/><path d="M18 21 V29"/><circle cx="18" cy="31.5" r="2.5"/>',
  sigil: '<circle cx="18" cy="18" r="14"/><circle cx="18" cy="18" r="9" opacity=".6"/><path d="M18 9 L26 23 H10 Z"/>',
  blades: '<circle cx="18" cy="18" r="3"/><path d="M18 4 L21 11 L18 13 L15 11 Z M30 25 L23 23 L23 20 L28 18 Z M6 25 L8 18 L13 20 L13 23 Z"/>',
  beam: '<path d="M15 2 H21 V24 H15 Z"/><ellipse cx="18" cy="28" rx="12" ry="4"/>',
  chain: '<path d="M21 3 L9 20 L17 20 L13 33 L27 14 L19 14 Z"/>',
  might: '<path d="M8 28 L20 16 M14 10 L26 22 M20 6 L30 16 L26 20 L16 10 Z"/><path d="M6 30 L10 26" opacity=".6"/>',
  haste: '<path d="M10 4 H26 M10 32 H26 M12 4 C12 14 24 14 24 18 C24 22 12 22 12 32 M24 4 C24 14 12 14 12 18" opacity=".9"/>',
  swift: '<path d="M4 24 C12 22 18 14 30 8 C24 18 20 24 8 28 Z"/><path d="M8 18 C12 16 16 12 20 10" opacity=".6"/>',
  vitality: '<path d="M18 31 C6 22 4 15 8 10 C12 5 17 8 18 12 C19 8 24 5 28 10 C32 15 30 22 18 31 Z"/>',
  magnet: '<path d="M8 6 V18 C8 24 13 29 18 29 C23 29 28 24 28 18 V6 M8 6 H14 V18 C14 21 16 23 18 23 C20 23 22 21 22 18 V6 H28"/>',
  reach: '<circle cx="18" cy="18" r="5"/><path d="M18 2 V8 M18 28 V34 M2 18 H8 M28 18 H34 M15 5 L18 2 L21 5 M15 31 L18 34 L21 31"/>',
  ward: '<path d="M18 3 L30 8 V17 C30 25 24 30 18 33 C12 30 6 25 6 17 V8 Z"/><path d="M18 9 V26" opacity=".5"/>',
  fortune: '<path d="M18 3 L22 13 L33 14 L24 21 L27 32 L18 26 L9 32 L12 21 L3 14 L14 13 Z"/>',
  dash: '<path d="M6 10 L16 18 L6 26 M16 10 L26 18 L16 26"/><path d="M28 12 L32 18 L28 24" opacity=".5"/>',
  cleave: '<path d="M4 26 C8 10 28 10 32 26"/><path d="M8 26 C11 15 25 15 28 26" opacity=".55"/><path d="M18 30 V20"/>',
  leap: '<path d="M6 30 C10 12 22 6 30 10"/><path d="M26 6 L30 10 L25 13"/><path d="M4 32 H14" opacity=".6"/>',
  frost: '<path d="M18 3 V33 M5 10.5 L31 25.5 M5 25.5 L31 10.5 M14 6 L18 9 L22 6 M14 30 L18 27 L22 30"/>',
  meteor: '<circle cx="22" cy="22" r="7"/><path d="M4 4 L16 16 M8 3 L17 12 M3 8 L12 17"/>',
  pierce: '<path d="M3 18 H33 M27 12 L33 18 L27 24"/><path d="M3 13 L8 18 L3 23" opacity=".7"/><circle cx="16" cy="18" r="4" opacity=".55"/>',
  rain: '<path d="M8 4 L5 14 M16 2 L13 12 M24 4 L21 14 M31 3 L28 13"/><ellipse cx="18" cy="28" rx="13" ry="4"/><path d="M12 20 L10 26 M20 19 L18 25" opacity=".6"/>',
  shadowstep: '<path d="M4 22 C10 22 12 12 20 12 C26 12 28 18 32 18"/><circle cx="26" cy="8" r="3"/><path d="M4 28 H14 M8 32 H20" opacity=".6"/>',
  smoke: '<path d="M8 26 C3 26 3 18 9 18 C9 12 17 10 20 15 C23 11 31 13 30 19 C35 20 34 27 29 27 Z"/><path d="M12 31 H24" opacity=".6"/>',
  chest: '<path d="M5 15 H31 V30 H5 Z M5 15 C5 7 31 7 31 15"/><path d="M16 15 V20 H20 V15" /><path d="M5 21 H31" opacity=".5"/>',
  coin: '<circle cx="18" cy="18" r="12"/><path d="M18 11 V25 M14 14 H20 C22 14 22 18 20 18 H16 C14 18 14 22 16 22 H22"/>',
  gem: '<path d="M18 3 L28 14 L18 33 L8 14 Z"/><path d="M8 14 H28 M18 3 L14 14 L18 33 L22 14 Z" opacity=".6"/>',
  fruit: '<circle cx="18" cy="21" r="10"/><path d="M18 11 C18 7 20 5 23 4 M18 11 C14 7 10 8 9 10" />',
  skull: '<path d="M8 17 C8 9 13 5 18 5 C23 5 28 9 28 17 C28 21 26 23 25 24 V29 H11 V24 C10 23 8 21 8 17 Z"/><circle cx="14" cy="17" r="2.5"/><circle cx="22" cy="17" r="2.5"/>',
  revive: '<path d="M18 4 C10 4 5 10 5 17 C5 24 10 30 18 30 C24 30 29 26 30 20"/><path d="M30 8 V16 H22"/><path d="M18 12 V22 M13 17 H23"/>',
  tempest: '<circle cx="18" cy="18" r="4"/><path d="M18 4 C26 4 32 10 32 18 M18 32 C10 32 4 26 4 18 M6 9 C9 6 12 5 15 4 M30 27 C27 30 24 31 21 32"/>',
  starfall: '<circle cx="24" cy="25" r="5"/><path d="M6 4 L17 17 M14 3 L21 13 M3 12 L13 20"/><circle cx="9" cy="28" r="2.5"/>',
  barrage: '<path d="M6 3 L4 13 M12 3 L10 13 M18 3 L16 13 M24 3 L22 13 M30 3 L28 13"/><path d="M8 18 L6 28 M16 18 L14 28 M24 18 L22 28" opacity=".7"/><path d="M3 32 H33"/>',
  cuts: '<path d="M5 8 L31 28 M5 28 L31 8 M18 3 L18 33" /><circle cx="18" cy="18" r="3"/>',
  wisps: '<circle cx="12" cy="20" r="4"/><circle cx="25" cy="12" r="3"/><circle cx="24" cy="27" r="2.5"/><path d="M4 30 C8 26 9 24 12 24 M18 6 C22 8 23 9 25 9" opacity=".6"/>',
  glaive: '<path d="M18 4 C24 10 24 14 18 18 C12 22 12 26 18 32"/><path d="M4 18 C10 12 14 12 18 18 C22 24 26 24 32 18"/>',
  totem: '<path d="M14 33 L14 14 L18 6 L22 14 L22 33 Z"/><path d="M8 12 L4 8 M28 12 L32 8 M18 2 V0" opacity=".7"/><path d="M14 22 H22"/>',
  trail: '<path d="M4 30 C10 30 12 22 18 22 C24 22 26 14 32 14"/><path d="M8 26 C8 22 11 21 11 18 C13 21 13 24 11 26 Z M22 18 C22 14 25 13 25 10 C27 13 27 16 25 18 Z"/>',
  echo: '<path d="M6 12 H24 M19 7 L24 12 L19 17"/><path d="M6 24 H30 M25 19 L30 24 L25 29"/>',
  pod: '<path d="M18 3 L27 12 L24 30 H12 L9 12 Z"/><path d="M18 3 V30 M9 12 H27" opacity=".55"/>',
  reroll: '<path d="M28 12 C26 7 22 5 18 5 C11 5 6 10 6 17"/><path d="M8 24 C10 29 14 31 18 31 C25 31 30 26 30 19"/><path d="M28 4 V12 H20 M8 32 V24 H16"/>',
  front: '<path d="M12 32 V8 M24 32 V8 M8 12 L12 6 L16 12 M20 12 L24 6 L28 12"/>',
  multi: '<path d="M6 30 L24 12 M12 32 L30 14" /><path d="M18 10 L24 12 L22 18 M24 12 L30 14 L28 20" opacity=".8"/>',
  diag: '<path d="M18 32 V6 M14 10 L18 5 L22 10"/><path d="M18 22 L6 8 M18 22 L30 8" opacity=".75"/><path d="M5 13 L6 7 L11 8 M31 13 L30 7 L25 8" opacity=".75"/>',
  side: '<path d="M18 32 V6 M14 10 L18 5 L22 10"/><path d="M4 20 H32 M8 16 L4 20 L8 24 M28 16 L32 20 L28 24" opacity=".75"/>',
  rear: '<path d="M18 4 V32 M14 8 L18 4 L22 8 M14 28 L18 32 L22 28"/><circle cx="18" cy="18" r="3" opacity=".6"/>',
  ricochet: '<path d="M4 30 L14 12 L22 24 L32 6"/><path d="M27 7 L32 6 L32 11"/><circle cx="14" cy="12" r="2.2" opacity=".7"/><circle cx="22" cy="24" r="2.2" opacity=".7"/>',
  bounce: '<path d="M4 6 V32 M32 6 V32" opacity=".55"/><path d="M8 28 L28 14 L10 8"/><path d="M14 6 L10 8 L13 12"/>',
  blaze: '<path d="M18 33 C10 33 7 27 9 21 C11 16 15 15 15 9 C19 12 21 16 20 21 C22 19 23 17 23 14 C27 18 29 23 27 27 C25 31 22 33 18 33 Z"/>',
  poison: '<path d="M18 4 C18 4 9 15 9 22 C9 28 13 32 18 32 C23 32 27 28 27 22 C27 15 18 4 18 4 Z"/><circle cx="15" cy="23" r="2.2" opacity=".7"/><circle cx="21" cy="19" r="1.5" opacity=".7"/>',
  bolt: '<path d="M21 3 L9 20 L17 20 L13 33 L27 14 L19 14 Z"/>',
  speed: '<circle cx="18" cy="19" r="12"/><path d="M18 19 L24 12"/><path d="M14 4 H22 M18 4 V7" />',
  crit: '<circle cx="18" cy="18" r="13"/><circle cx="18" cy="18" r="7" opacity=".6"/><path d="M18 2 V9 M18 27 V34 M2 18 H9 M27 18 H34"/>',
  heart: '<path d="M18 31 C6 22 4 15 8 10 C12 5 17 8 18 12 C19 8 24 5 28 10 C32 15 30 22 18 31 Z"/><path d="M18 15 V24 M13.5 19.5 H22.5" opacity=".7"/>',
  rage: '<path d="M6 30 L12 18 L16 24 L22 8 L26 20 L30 14"/><path d="M4 33 H32" opacity=".5"/>',
  life: '<path d="M18 31 C6 22 4 15 8 10 C12 5 17 8 18 12 C19 8 24 5 28 10 C32 15 30 22 18 31 Z"/><path d="M18 3 V7 M11 5 L13 8 M25 5 L23 8" opacity=".7"/>',
  phase: '<path d="M14 4 V32 M22 4 V32" opacity=".45"/><path d="M3 18 H33 M27 12 L33 18 L27 24"/>',
  angel: '<circle cx="18" cy="8" r="4"/><path d="M18 14 V30 M18 18 C12 14 6 14 3 18 C8 20 12 22 18 24 M18 18 C24 14 30 14 33 18 C28 20 24 22 18 24"/>',
  devil: '<path d="M9 4 L12 12 M27 4 L24 12"/><path d="M8 18 C8 10 13 8 18 8 C23 8 28 10 28 18 C28 26 23 31 18 31 C13 31 8 26 8 18 Z"/><path d="M13 18 L16 20 M23 18 L20 20 M14 25 H22"/>',
  portal: '<ellipse cx="18" cy="18" rx="10" ry="14"/><ellipse cx="18" cy="18" rx="5" ry="8" opacity=".6"/>',
  wave: '<path d="M4 26 C10 12 26 12 32 26"/><path d="M8 26 C12 17 24 17 28 26" opacity=".55"/>',
  recovery: '<path d="M18 31 C6 22 4 15 8 10 C12 5 17 8 18 12 C19 8 24 5 28 10 C32 15 30 22 18 31 Z"/><path d="M26 4 C30 4 32 7 32 10" opacity=".7"/>',
  wisdom: '<path d="M18 3 L28 14 L18 33 L8 14 Z"/><path d="M8 14 H28" opacity=".6"/><path d="M18 9 V20" opacity=".6"/>',
  glory: '<path d="M18 3 L22 13 L33 14 L24 21 L27 32 L18 26 L9 32 L12 21 L3 14 L14 13 Z"/><circle cx="18" cy="19" r="3" opacity=".7"/>',
  nova: '<path d="M18 3 V33 M5 10.5 L31 25.5 M5 25.5 L31 10.5"/><circle cx="18" cy="18" r="6" opacity=".6"/>',
};

export function svgIcon(name, color, size = 34) {
  return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${ICONS[name] || ICONS.gem}</svg>`;
}

// =====================================================================================
//  Heroes. Every hero auto-fires a basic shot while standing still (stop to shoot).
//  atk: damage per shot, rate: shots per second, speed: m/s
// =====================================================================================
export const HEROES = {
  warrior: {
    id: 'warrior', name: 'WARRIOR', title: 'Ashguard Blade', root: 'Hero_Warrior', color: '#8fd8ff', icon: 'wave',
    blurb: 'Throws sweeping blade waves that cut through every enemy in their path. The toughest hero.',
    perk: 'Blade waves pierce every enemy.',
    stats: { maxHp: 150, speed: 7.2, atk: 30, rate: 0.95, crit: 0.05, armor: 2 },
    shot: 'lash', rim: [0.1, 0.42, 0.55],
  },
  mage: {
    id: 'mage', name: 'MAGE', title: 'Voidbound Seer', root: 'Hero_Mage', color: '#c39bff', icon: 'staff',
    blurb: 'Arcane bolts that curve into their target and burst on impact. Fragile, deadly.',
    perk: 'Bolts home in and burst for splash damage.',
    stats: { maxHp: 100, speed: 7.0, atk: 25, rate: 1.15, crit: 0.05, armor: 0 },
    shot: 'bolt', rim: [0.38, 0.18, 0.6],
  },
  archer: {
    id: 'archer', name: 'ARCHER', title: 'Gloamwood Ranger', root: 'Hero_Archer', color: '#b6e67a', icon: 'bow',
    blurb: 'Fast, long-range arrows and a sharp eye for weak spots. Quick on her feet.',
    perk: '+12% crit chance, longest range.',
    stats: { maxHp: 110, speed: 7.6, atk: 22, rate: 1.45, crit: 0.12, armor: 0 },
    shot: 'arrow', rim: [0.3, 0.5, 0.18],
  },
  ninja: {
    id: 'ninja', name: 'NINJA', title: 'Crimson Veil', root: 'Hero_Ninja', color: '#ff6b7d', icon: 'shuriken',
    blurb: 'A rapid stream of shuriken that bounce between enemies. The fastest hero.',
    perk: 'Shuriken bounce to one more enemy.',
    stats: { maxHp: 100, speed: 7.9, atk: 14, rate: 2.1, crit: 0.08, armor: 0 },
    shot: 'shuriken', rim: [0.55, 0.1, 0.16],
  },
};
export const HERO_ORDER = ['warrior', 'mage', 'archer', 'ninja'];

// =====================================================================================
//  Abilities, picked on level-up (1 of 3), from chests, the angel and the devil.
//  kind: mod (changes the basic shot), elem (on-hit effect), stat, auto (fires by itself), heal
//  desc: one string, or one per level (desc[i] = reaching level i + 1)
// =====================================================================================
export const ABILITIES = {
  // ---- shot modifiers
  frontShot: { name: 'Front Shot +1', icon: 'front', color: '#ffe08a', kind: 'mod', max: 2, w: 1.4, desc: 'One more shot, fired side by side.' },
  multishot: { name: 'Multishot', icon: 'multi', color: '#ffd36b', kind: 'mod', max: 2, w: 1.3, desc: 'Every attack fires a second volley right after. (-10% damage)' },
  diagonal: { name: 'Diagonal Shots', icon: 'diag', color: '#ffe8b0', kind: 'mod', max: 2, w: 1.2, desc: 'Two extra shots angled to the sides.' },
  sideShots: { name: 'Side Shots', icon: 'side', color: '#f0e0c0', kind: 'mod', max: 1, w: 0.8, desc: 'Two extra shots straight to the left and right.' },
  rearShot: { name: 'Rear Shot', icon: 'rear', color: '#e8d8c0', kind: 'mod', max: 1, w: 0.7, desc: 'An extra shot behind you.' },
  ricochet: { name: 'Ricochet', icon: 'ricochet', color: '#9fe8ff', kind: 'mod', max: 2, w: 1.2, desc: 'Shots bounce on to 2 more enemies.' },
  piercing: { name: 'Piercing', icon: 'pierce', color: '#d8ff9a', kind: 'mod', max: 1, w: 1.0, not: ['warrior'], desc: 'Shots pass through enemies. (-25% damage per enemy)' },
  bouncy: { name: 'Bouncing Shots', icon: 'bounce', color: '#a8c8ff', kind: 'mod', max: 1, w: 0.8, desc: 'Shots rebound off walls and the island edge twice.' },
  // ---- elemental hits
  blaze: { name: 'Blaze', icon: 'blaze', color: '#ffa25c', kind: 'elem', max: 2, w: 1.0, desc: ['Hits set enemies on fire.', 'Fire burns twice as hot.'] },
  frost: { name: 'Frost Touch', icon: 'frost', color: '#8fe8ff', kind: 'elem', max: 2, w: 1.0, desc: ['Hits chill enemies; often freezes them.', 'Longer, more frequent freezes.'] },
  bolt: { name: 'Bolt', icon: 'bolt', color: '#9fc8ff', kind: 'elem', max: 2, w: 1.0, desc: ['Hits arc lightning to 2 nearby enemies.', 'Lightning jumps to 4 enemies.'] },
  poison: { name: 'Venom', icon: 'poison', color: '#9aff8a', kind: 'elem', max: 2, w: 0.9, desc: ['Hits poison enemies; poison stacks.', 'Stronger poison.'] },
  // ---- stats
  attack: { name: 'Attack Boost', icon: 'might', color: '#ff9a6b', kind: 'stat', max: 4, w: 1.1, desc: '+20% damage.' },
  attackSpeed: { name: 'Attack Speed', icon: 'speed', color: '#ffe08a', kind: 'stat', max: 4, w: 1.1, desc: '+15% attack speed.' },
  crit: { name: 'Crit Master', icon: 'crit', color: '#ffd36b', kind: 'stat', max: 3, w: 0.9, desc: '+10% crit chance, +30% crit damage.' },
  hpBoost: { name: 'HP Boost', icon: 'vitality', color: '#ff6b81', kind: 'stat', max: 4, w: 0.9, desc: '+20% max HP, healed at once.' },
  rage: { name: 'Rage', icon: 'rage', color: '#ff5a6e', kind: 'stat', max: 1, w: 0.6, desc: 'The lower your HP, the more damage you deal (up to +70%).' },
  swift: { name: 'Swift Feet', icon: 'swift', color: '#9affd8', kind: 'stat', max: 2, w: 0.7, desc: '+10% move speed.' },
  heal: { name: 'Heal', icon: 'heart', color: '#7dffb0', kind: 'heal', max: 99, w: 1.0, desc: 'Restore 40% HP.' },
  // ---- auto abilities (fire on their own; levels I-III)
  nova: { name: 'Frost Nova', icon: 'nova', color: '#8fe8ff', kind: 'auto', max: 3, w: 0.9,
    desc: ['A frost burst around you every 6 s; freezes nearby enemies.', 'Bigger, harder burst every 5 s.', 'A second burst follows each one.'] },
  meteor: { name: 'Meteor', icon: 'meteor', color: '#ffb35c', kind: 'auto', max: 3, w: 0.9,
    desc: ['A meteor hits the biggest group every 7 s.', 'Two meteors, harder impacts.', 'Three meteors that leave burning ground.'] },
  blades: { name: 'Orbit Blades', icon: 'blades', color: '#8fe7ff', kind: 'auto', max: 3, w: 1.0,
    desc: ['Two blades circle you.', 'Four faster, sharper blades.', 'Six blades on a wider orbit.'] },
  sigil: { name: 'Ward Sigil', icon: 'sigil', color: '#5ff2dc', kind: 'auto', max: 3, w: 0.8,
    desc: ['A sigil under you hurts nearby enemies.', 'Wider, faster pulses.', 'The sigil also slows enemies.'] },
  orbital: { name: 'Orbital Strike', icon: 'beam', color: '#a8c8ff', kind: 'auto', max: 3, w: 0.8,
    desc: ['A beam from the sky strikes an enemy every few seconds.', 'Three beams, harder hits.', 'Five wide beams, more often.'] },
  chain: { name: 'Chain Spark', icon: 'chain', color: '#7fb6ff', kind: 'auto', max: 3, w: 0.8,
    desc: ['Lightning leaps from you through 3 enemies.', 'More jumps, more damage.', 'Two chains at once.'] },
  wisps: { name: 'Spirit Wisps', icon: 'wisps', color: '#7dffe0', kind: 'auto', max: 3, w: 0.8,
    desc: ['Spirits fly out and home in on enemies.', 'More spirits, harder hits.', 'A swarm of spirits, launched often.'] },
  glaive: { name: 'Moon Glaive', icon: 'glaive', color: '#d8e6ff', kind: 'auto', max: 3, w: 0.8,
    desc: ['A glaive flies out and returns, cutting everything twice.', 'Two glaives, harder hits.', 'Three huge glaives.'] },
  totem: { name: 'Storm Totem', icon: 'totem', color: '#9fc8ff', kind: 'auto', max: 3, w: 0.7,
    desc: ['Plant a totem that zaps nearby enemies.', 'Totems last longer and hit harder.', 'Two totems, each zapping two enemies.'] },
  trail: { name: 'Ember Trail', icon: 'trail', color: '#ffa25c', kind: 'auto', max: 3, w: 0.7,
    desc: ['You leave burning ground as you move.', 'Wider, hotter flames.', 'Flames linger longer and burn harder.'] },
  rain: { name: 'Arrow Rain', icon: 'rain', color: '#ffd36b', kind: 'auto', max: 3, w: 0.8,
    desc: ['Arrows rain on the biggest group every 8 s.', 'A denser, wider rain.', 'Burning arrows, more often.'] },
  // ---- devil only
  extraLife: { name: 'Extra Life', icon: 'life', color: '#ff6b81', kind: 'devil', max: 1, w: 1, devil: true, desc: 'Rise again once with 60% HP.' },
  phase: { name: 'Phase Shots', icon: 'phase', color: '#c8a8ff', kind: 'mod', max: 1, w: 1, devil: true, desc: 'Shots fly through walls and obstacles.' },
  starfall: { name: 'Starfall', icon: 'starfall', color: '#c39bff', kind: 'auto', max: 1, w: 1, devil: true, desc: 'Every 12 s, meteors rain on every enemy in sight.' },
};
// auto abilities map their card level (1-3) onto the effect level (1-5)
export const AUTO_LEVEL = [0, 1, 3, 5];

// =====================================================================================
//  Sections: 10 islands each. Bosses on 5 and 10, elites on 3 and 8.
// =====================================================================================
export const ISLANDS_PER_SECTION = 10;
export const ISLAND_KIND = ['normal', 'normal', 'elite', 'normal', 'boss', 'normal', 'normal', 'elite', 'normal', 'boss'];

// =====================================================================================
//  Upgrades bought with gold between sections (and from the title screen)
// =====================================================================================
export const META = {
  might:    { name: 'Damage', icon: 'might', color: '#ff9a6b', max: 8, cost: [40, 80, 130, 190, 260, 340, 430, 530], desc: '+6% damage per rank.' },
  vitality: { name: 'Max HP', icon: 'vitality', color: '#ff6b81', max: 8, cost: [40, 80, 130, 190, 260, 340, 430, 530], desc: '+10% max HP per rank.' },
  recovery: { name: 'Recovery', icon: 'recovery', color: '#7dffb0', max: 5, cost: [60, 120, 200, 300, 420], desc: 'Heal 5% more HP per rank when an island is cleared (base 8%).' },
  haste:    { name: 'Attack Speed', icon: 'speed', color: '#ffe08a', max: 5, cost: [70, 140, 230, 340, 470], desc: '+5% attack speed per rank.' },
  greed:    { name: 'Gold Gain', icon: 'coin', color: '#ffd36b', max: 5, cost: [50, 100, 170, 260, 380], desc: '+12% gold per rank.' },
  wisdom:   { name: 'XP Gain', icon: 'wisdom', color: '#7ffff0', max: 5, cost: [50, 100, 170, 260, 380], desc: '+12% XP per rank.' },
  swift:    { name: 'Move Speed', icon: 'swift', color: '#9affd8', max: 3, cost: [80, 160, 280], desc: '+4% move speed per rank.' },
  fortune:  { name: 'Crit Chance', icon: 'crit', color: '#ffd36b', max: 5, cost: [60, 120, 200, 300, 420], desc: '+3% crit chance per rank.' },
  glory:    { name: 'Head Start', icon: 'glory', color: '#ffb35c', max: 2, cost: [220, 480], desc: 'Start each section with one random ability per rank.' },
  reroll:   { name: 'Reroll', icon: 'reroll', color: '#c8a8ff', max: 3, cost: [120, 240, 400], desc: '+1 level-up reroll per section.' },
  revive:   { name: 'Second Wind', icon: 'revive', color: '#5ff2dc', max: 1, cost: [450], desc: 'Revive once per section with half HP.' },
};
export const META_ORDER = ['might', 'vitality', 'recovery', 'haste', 'greed', 'wisdom', 'swift', 'fortune', 'glory', 'reroll', 'revive'];

// progress lives in the save document (save.js); these keep the old call sites working
export function loadMeta() { return SAVE.meta; }
export function saveMeta() { persist(); }

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
