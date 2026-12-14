// =====================================================================================
//  The ten worlds. Section n is world n: its own island palette, props, pools, sky, light,
//  weather, monsters and two bosses. Worlds 1-3 are defined here; worlds 4-10 keep their
//  names and colours here and bring everything else from their own modules in src/w/.
// =====================================================================================

// layouts each world favours (island.js); boss islands pick from bossLayouts
const L_ALL = ['pillars', 'center', 'wall', 'ruins', 'grove', 'diamond', 'lanes', 'scatter', 'pond', 'twinPools', 'river', 'rivers', 'gate', 'ring', 'corridor', 'puddles'];

export const WORLDS = [
  {
    id: 'mossfall', n: 1, ready: true, name: 'Mossfall Reach', tag: 'Mossy forest',
    blurb: 'Soft moss, giant mushrooms and still ponds under a teal nebula. Mites hop in packs while wisps drift overhead.',
    color: '#5ff2dc',
    top: ['#1d3a2c', '#2a5240', '#417553', '#66727f'],
    cliff: { a: '#4f5a6c', b: '#3d4658', moss: '#30523f', deep: '#221d31', vein: '#2f8078', lip: '#6f7b8b' },
    grass: [[0.035, 0.1, 0.06], [0.045, 0.13, 0.075], [0.05, 0.16, 0.1], [0.03, 0.12, 0.1], [0.07, 0.16, 0.07]],
    tip: [0.12, 0.75, 0.62], density: 1.0,
    obstacles: [['Pillar_Tall', 1], ['Pillar_Short', 1.2], ['Rock_A', 1.4], ['Rock_C', 1.2], ['Crystal_Teal', 0.8], ['GiantShroom', 0.8]],
    edge: [['Rock_A', 0.13], ['Rock_B', 0.1], ['Rock_C', 0.1], ['Fern', 0.18], ['Fern_Teal', 0.12], ['Mushrooms_Teal', 0.12], ['Bulbs', 0.08], ['Crystal_Teal', 0.05]],
    poolEdge: [['Fern', 0.3], ['Fern_Teal', 0.25], ['Rock_C', 0.2], ['Mushrooms_Teal', 0.15], ['Bulbs', 0.1]],
    inner: [['Mushrooms_Teal', 0.3], ['Bulbs', 0.25], ['Fern', 0.25], ['Mushrooms_Violet', 0.2]],
    crystals: ['Crystal_Teal', 'Crystal_Violet'], braziers: 2, enemyRim: [0.66, 0.13, 0.52],
    pool: { kind: 'water', deep: [0.003, 0.013, 0.02], surf: [0.02, 0.075, 0.08], glow: [0.45, 1.0, 0.92], bank: '#16231d' },
    layouts: ['pond', 'river', 'grove', 'twinPools', 'pillars', 'ruins', 'puddles', 'ring', 'diamond', 'scatter', 'lanes', 'center'],
    bossLayouts: ['arena', 'arenaPools'],
    sky: { lo: [0.002, 0.004, 0.01], mid: [0.006, 0.016, 0.026], n1: [0.03, 0.22, 0.24], n2: [0.17, 0.05, 0.28], n3: [0.34, 0.06, 0.2], glow: [0.12, 0.5, 0.45] },
    fog: 0x040a10, env: { lo: [0.05, 0.03, 0.08], hi: [0.08, 0.22, 0.3], key: [0.25, 0.6, 0.55], fill: [0.45, 0.2, 0.6] },
    light: { hemi: [0x86a2d2, 0x342c40, 2.3], moon: [0xccd8ff, 2.5], back: [0x4fe0cc, 0.75], lantern: 0xffb878 },
    clouds: [[[0.012, 0.09, 0.1], [0.07, 0.022, 0.12]], [[0.035, 0.018, 0.075], [0.012, 0.07, 0.075]], [[0.03, 0.012, 0.05], [0.008, 0.035, 0.045]]],
    weather: { a: [0.22, 1.0, 0.82], b: [1.0, 0.8, 0.3], rise: 0, sway: 1, size: 1 },
    roster: { mite: [1, 3], ravager: [2, 2], wisp: [3, 2], spitter: [4, 1.6], colossus: [6, 1] },
    elites: ['ravager', 'colossus', 'spitter'],
    bosses: [
      { name: 'MOSSBACK COLOSSUS', model: 'colossus', hp: 4500, scale: 1.7, summon: ['mite', 'mite', 'wisp'],
        phases: [['leap', 'charge', 'fan', 'rings', 'summon'], ['leap', 'charge', 'fan', 'rings', 'spiral', 'summon']] },
      { name: 'COLOSSUS PRIME', model: 'colossus', hp: 16000, scale: 2.2, final: true, summon: ['mite', 'ravager', 'wisp'],
        phases: [['leap', 'charge', 'fan', 'rings', 'meteorWalk', 'summon'], ['leap', 'charge', 'spiral', 'rings', 'meteorWalk', 'fan', 'summon']] },
    ],
    foes: ['Mites', 'Ravagers', 'Wisps', 'Spitters', 'Colossi'],
    foeInfo: [['Mites', 'Hop at you in fast packs.'], ['Ravagers', 'Mark a lane, then lunge down it.'], ['Wisps', 'Float out of reach and shoot orbs.'],
      ['Spitters', 'Fire rings of orbs in every direction.'], ['Colossi', 'Slow giants that slam the ground.']],
  },
  {
    id: 'amethyst', n: 2, ready: true, pack: 'w2', name: 'Amethyst Hollow', tag: 'Crystal caves',
    blurb: 'A hollow of violet crystal and glowing pools. Crawlers skitter between the shards while prism turrets cut the air with light.',
    color: '#c08bff',
    top: ['#2c2244', '#41345e', '#5c4880', '#8a7fa6'],
    cliff: { a: '#4a4466', b: '#38324f', moss: '#4a3366', deep: '#1c1528', vein: '#b070ff', lip: '#7d7698' },
    grass: [[0.09, 0.055, 0.15], [0.11, 0.07, 0.19], [0.08, 0.065, 0.16], [0.13, 0.075, 0.15], [0.07, 0.09, 0.15]],
    tip: [0.75, 0.38, 1.2], density: 0.75,
    obstacles: [['Crystal_Violet_Big', 1.6], ['Crystal_Violet', 1.2], ['Block', 0.9], ['Pillar_Short', 0.8], ['Rock_B', 1.0]],
    edge: [['Crystal_Violet', 0.2], ['Rock_B', 0.12], ['Rock_D', 0.1], ['Mushrooms_Violet', 0.16], ['Bulbs', 0.08], ['Crystal_Teal', 0.04]],
    poolEdge: [['Crystal_Violet', 0.45], ['Rock_D', 0.25], ['Mushrooms_Violet', 0.3]],
    inner: [['Mushrooms_Violet', 0.4], ['Bulbs', 0.2], ['Crystal_Violet', 0.4]],
    crystals: ['Crystal_Violet', 'Crystal_Violet'], braziers: 0, enemyRim: [0.45, 0.35, 1.1],
    pool: { kind: 'crystal', deep: [0.012, 0.004, 0.03], surf: [0.06, 0.02, 0.12], glow: [1.0, 0.4, 1.5], bank: '#211830' },
    layouts: ['wall', 'ring', 'puddles', 'gate', 'corridor', 'twinPools', 'diamond', 'center', 'pond', 'lanes', 'scatter', 'ruins'],
    bossLayouts: ['arena', 'arenaPools'],
    sky: { lo: [0.006, 0.002, 0.012], mid: [0.016, 0.006, 0.03], n1: [0.16, 0.05, 0.3], n2: [0.34, 0.08, 0.38], n3: [0.08, 0.1, 0.32], glow: [0.55, 0.25, 0.7] },
    fog: 0x0a0614, env: { lo: [0.06, 0.03, 0.1], hi: [0.18, 0.1, 0.3], key: [0.6, 0.35, 0.9], fill: [0.3, 0.2, 0.7] },
    light: { hemi: [0xa694e0, 0x2c2040, 2.3], moon: [0xd8c8ff, 2.4], back: [0xc070ff, 0.8], lantern: 0xffc0e8 },
    clouds: [[[0.06, 0.02, 0.1], [0.02, 0.03, 0.1]], [[0.05, 0.015, 0.08], [0.03, 0.01, 0.07]], [[0.04, 0.01, 0.06], [0.02, 0.01, 0.05]]],
    weather: { a: [0.85, 0.5, 1.3], b: [0.5, 0.9, 1.3], rise: 0.15, sway: 0.6, size: 0.8 },
    roster: { crawler: [1, 3], geodeBat: [2, 1.5], shardGolem: [3, 1.6], prism: [4, 1.3] },
    elites: ['shardGolem', 'geodeBat', 'prism'],
    bosses: [
      { name: 'CRYSTAL MATRIARCH', model: 'matriarch', hp: 4400, scale: 1.6, summon: ['crawler', 'crawler', 'geodeBat'],
        phases: [['leap', 'spikes', 'fan', 'rings', 'summon'], ['leap', 'spikes', 'fan', 'rings', 'spiral', 'summon']] },
      { name: 'THE PRISM HEART', model: 'prismHeart', hp: 17000, scale: 2.0, final: true, summon: ['crawler', 'geodeBat', 'prism'],
        phases: [['sweep', 'spiral', 'rings', 'spikes', 'summon'], ['sweep', 'spiral', 'rings', 'spikes', 'fan', 'summon']] },
    ],
    foes: ['Crystal Crawlers', 'Geode Bats', 'Shard Golems', 'Prism Turrets'],
    foeInfo: [['Crystal Crawlers', 'Dart in zig-zags, then pause.'], ['Geode Bats', 'Circle you, spit shards and swoop.'],
      ['Shard Golems', 'Lob crystals where you stand.'], ['Prism Turrets', 'Rooted. Mark a lane, then fire a beam.']],
  },
  {
    id: 'cinder', n: 3, ready: true, pack: 'w3', name: 'Cinder Shelf', tag: 'Lava rivers and ash',
    blurb: 'Black basalt split by rivers of lava, ash falling upward into a red sky. Slugs leave fire in their wake and imps blink through the smoke.',
    color: '#ff8a4c',
    top: ['#2e221c', '#413026', '#5c4030', '#857466'],
    cliff: { a: '#4a403c', b: '#362e2b', moss: '#4a2a1e', deep: '#1c1210', vein: '#ff6a1e', lip: '#7a6e66' },
    grass: [[0.09, 0.06, 0.03], [0.11, 0.07, 0.035], [0.08, 0.05, 0.035], [0.12, 0.08, 0.04], [0.07, 0.06, 0.04]],
    tip: [1.4, 0.5, 0.1], density: 0.45,
    obstacles: [['Basalt', 1.6], ['Obsidian', 1.2], ['Block', 0.8], ['Rock_B', 1.0], ['Rock_D', 0.8], ['DeadTree', 0.6]],
    edge: [['Rock_B', 0.18], ['Rock_D', 0.16], ['Rock_A', 0.12], ['Obsidian', 0.08], ['DeadTree', 0.05], ['Fern', 0.04]],
    poolEdge: [['Rock_D', 0.35], ['Rock_B', 0.35], ['Obsidian', 0.3]],
    inner: [['Rock_D', 0.5], ['Obsidian', 0.3], ['DeadTree', 0.2]],
    crystals: ['Crystal_Violet', 'Crystal_Teal'], braziers: 3, cinder: true, enemyRim: [1.1, 0.4, 0.1],
    pool: { kind: 'lava', deep: [0.03, 0.008, 0.004], surf: [1.4, 0.32, 0.04], glow: [2.0, 0.9, 0.2], bank: '#1a110d' },
    layouts: ['river', 'rivers', 'puddles', 'gate', 'corridor', 'pond', 'ruins', 'lanes', 'center', 'diamond', 'scatter', 'pillars'],
    bossLayouts: ['arena', 'arenaPools'],
    sky: { lo: [0.01, 0.003, 0.002], mid: [0.035, 0.01, 0.006], n1: [0.3, 0.08, 0.03], n2: [0.22, 0.04, 0.06], n3: [0.45, 0.14, 0.03], glow: [0.7, 0.25, 0.06] },
    fog: 0x120604, env: { lo: [0.08, 0.03, 0.02], hi: [0.25, 0.1, 0.05], key: [0.9, 0.45, 0.2], fill: [0.5, 0.15, 0.1] },
    light: { hemi: [0xd8a088, 0x3a2018, 2.1], moon: [0xffd8c0, 2.3], back: [0xff7a30, 0.9], lantern: 0xffa060 },
    clouds: [[[0.1, 0.03, 0.01], [0.06, 0.02, 0.02]], [[0.08, 0.02, 0.01], [0.04, 0.015, 0.01]], [[0.05, 0.015, 0.008], [0.03, 0.01, 0.008]]],
    weather: { a: [1.6, 0.6, 0.12], b: [1.2, 0.3, 0.05], rise: 0.9, sway: 0.5, size: 0.75 },
    roster: { slug: [1, 3], imp: [2, 2], bomb: [3, 1.6], brute: [4, 1.2] },
    elites: ['brute', 'imp', 'slug'],
    bosses: [
      { name: 'THE MOLTEN WYRM', model: 'wyrm', hp: 4600, scale: 1.5, summon: ['slug', 'bomb'],
        phases: [['burrow', 'breath', 'fan', 'meteorWalk', 'summon'], ['burrow', 'breath', 'fan', 'meteorWalk', 'rings', 'summon']] },
      { name: 'THE ASHEN KING', model: 'ashKing', hp: 18000, scale: 2.1, final: true, summon: ['imp', 'bomb', 'slug'],
        phases: [['charge', 'meteorWalk', 'breath', 'rings', 'summon', 'leap'], ['charge', 'meteorWalk', 'breath', 'rings', 'spiral', 'leap', 'summon']] },
    ],
    foes: ['Magma Slugs', 'Fire Imps', 'Cinder Bombs', 'Obsidian Brutes'],
    foeInfo: [['Magma Slugs', 'Leave burning ground behind them.'], ['Fire Imps', 'Blink close and throw fireballs.'],
      ['Cinder Bombs', 'Roll in and explode. Shoot them early.'], ['Obsidian Brutes', 'Charge a long lane. Rocks stun them.']],
  },
  // ---------------------------------------------------------------- worlds 4-10 (completed by src/w/w4.js ... w10.js)
  { id: 'frostveil', n: 4, ready: false, name: 'Frostveil Peaks', tag: 'Snow, ice and pines', color: '#9fe4ff',
    blurb: 'Snowbound peaks with frozen pines and ice that cracks underfoot. Wolves hunt in packs; yetis throw boulders of ice.',
    top: ['#5a6878', '#7d8ea0', '#a8b8c8', '#d8e2ea'], cliff: { a: '#5a6678', b: '#46505f', moss: '#6a7d90', deep: '#1c2230', vein: '#8fe8ff', lip: '#c0ccd8' },
    sky: { lo: [0.004, 0.008, 0.014], mid: [0.02, 0.035, 0.05], n1: [0.1, 0.25, 0.35], n2: [0.2, 0.28, 0.4], n3: [0.3, 0.35, 0.45], glow: [0.4, 0.7, 0.8] },
    foes: ['Frost Wolves', 'Yetis', 'Ice Sprites', 'Frozen Golems'], bossNames: ['THE GLACIER TITAN', 'THE FROST WYRM'] },
  { id: 'tidebreak', n: 5, ready: false, name: 'Tidebreak Atoll', tag: 'Beach, coral and tide pools', color: '#4fd6ff',
    blurb: 'Sand and coral islands ringed by tide pools. Crabs scuttle sideways, pufferfish burst, jellyfish crackle.',
    top: ['#8a7a5a', '#a8946a', '#c8b48a', '#e0d0a8'], cliff: { a: '#7a6a58', b: '#5e5246', moss: '#3a6a60', deep: '#14202a', vein: '#40d0e0', lip: '#b0a080' },
    sky: { lo: [0.002, 0.01, 0.016], mid: [0.01, 0.04, 0.06], n1: [0.04, 0.25, 0.35], n2: [0.05, 0.18, 0.3], n3: [0.2, 0.3, 0.35], glow: [0.2, 0.7, 0.8] },
    foes: ['Crabs', 'Pufferfish', 'Jellyfish', 'Sirens'], bossNames: ['THE CORAL LEVIATHAN', 'THE KRAKEN'] },
  { id: 'sunscorch', n: 6, ready: false, name: 'Sunscorch Dunes', tag: 'Desert ruins', color: '#ffc85a',
    blurb: 'Wind-carved dunes and half-buried temples. Scorpions strike from range and sandworms surface under your feet.',
    top: ['#8a6a3a', '#a8844a', '#c8a060', '#e0c088'], cliff: { a: '#8a6a4a', b: '#6a503a', moss: '#7a5a30', deep: '#2a1a10', vein: '#ffb040', lip: '#c8a880' },
    sky: { lo: [0.014, 0.008, 0.004], mid: [0.05, 0.03, 0.012], n1: [0.4, 0.25, 0.08], n2: [0.35, 0.15, 0.08], n3: [0.5, 0.3, 0.1], glow: [0.8, 0.5, 0.2] },
    foes: ['Scorpions', 'Sandworms', 'Mummies', 'Dust Devils'], bossNames: ['THE SPHINX', 'THE SAND WYRM'] },
  { id: 'rotbloom', n: 7, ready: false, name: 'Rotbloom Mire', tag: 'Toxic swamp', color: '#9aff6a',
    blurb: 'A rotting swamp of giant flowers and bubbling bog. Toads spit spores, snapping plants wait in the reeds.',
    top: ['#24301a', '#364424', '#4a5a2c', '#6a7a4a'], cliff: { a: '#3e4434', b: '#2e3428', moss: '#4a5a24', deep: '#141a10', vein: '#9aff4a', lip: '#5e6a4a' },
    sky: { lo: [0.004, 0.008, 0.002], mid: [0.012, 0.025, 0.008], n1: [0.15, 0.3, 0.05], n2: [0.25, 0.1, 0.3], n3: [0.3, 0.35, 0.05], glow: [0.5, 0.8, 0.2] },
    foes: ['Spore Toads', 'Snapping Plants', 'Bog Zombies', 'Swarm Flies'], bossNames: ['MOTHER BLOOM', 'THE BOG HAG'] },
  { id: 'brassfoundry', n: 8, ready: false, name: 'Brass Foundry', tag: 'Gears, pipes and steam', color: '#ffb36b',
    blurb: 'An old machine-island of gears, pipes and steam vents. Drones swarm, cogs roll, golems hiss.',
    top: ['#3a3028', '#4a3e32', '#6a5640', '#8a7a64'], cliff: { a: '#5a4e44', b: '#443a32', moss: '#6a5030', deep: '#1a1410', vein: '#ffb040', lip: '#8a7a6a' },
    sky: { lo: [0.008, 0.006, 0.004], mid: [0.03, 0.022, 0.014], n1: [0.3, 0.2, 0.08], n2: [0.15, 0.12, 0.1], n3: [0.4, 0.25, 0.1], glow: [0.6, 0.4, 0.15] },
    foes: ['Drones', 'Rolling Cogs', 'Turrets', 'Steam Golems'], bossNames: ['THE ENGINE', 'THE CLOCKWORK TITAN'] },
  { id: 'gravewind', n: 9, ready: false, name: 'Gravewind Hollow', tag: 'Haunted graveyard', color: '#b7a8ff',
    blurb: 'Tombstones and dead trees in a violet fog. Ghosts drift through walls and skeleton archers never miss twice.',
    top: ['#1e1e2a', '#2a2a3a', '#3a3a4e', '#5a5a6e'], cliff: { a: '#3e3e4a', b: '#2e2e3a', moss: '#3a3050', deep: '#100e18', vein: '#a890ff', lip: '#5e5e6e' },
    sky: { lo: [0.004, 0.003, 0.01], mid: [0.012, 0.01, 0.026], n1: [0.12, 0.1, 0.3], n2: [0.2, 0.08, 0.25], n3: [0.08, 0.15, 0.25], glow: [0.4, 0.35, 0.7] },
    foes: ['Ghosts', 'Skeleton Archers', 'Bats', 'Gargoyles'], bossNames: ['THE LICH', 'THE BONE DRAGON'] },
  { id: 'voidheart', n: 10, ready: false, name: 'Voidheart', tag: 'Shattered void rock', color: '#ff6bd8',
    blurb: 'Shattered rock floating in the heart of the void. Eyes watch from the dark, stalkers blink in, rifts spill monsters.',
    top: ['#1a1020', '#26182e', '#3a2448', '#5a4068'], cliff: { a: '#2e2438', b: '#221a2a', moss: '#3a1a40', deep: '#0a060e', vein: '#ff50d0', lip: '#4e3e5e' },
    sky: { lo: [0.002, 0.001, 0.004], mid: [0.008, 0.003, 0.014], n1: [0.3, 0.04, 0.3], n2: [0.1, 0.03, 0.35], n3: [0.4, 0.05, 0.2], glow: [0.7, 0.15, 0.6] },
    foes: ['Void Eyes', 'Shadow Stalkers', 'Star Wraiths', 'Rift Spawners'], bossNames: ['THE VOID HERALD', 'THE DEVOURER'] },
];
export const SECTIONS = WORLDS.length;
export const bossNames = W => W.bosses ? W.bosses.map(b => b.name) : (W.bossNames || []);

// a world whose module did not load still gets a look-alike island on the map: its palette
// and sky, neutral rock props and a pool in its colour
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = c => c.map(v => Math.pow(v, 2.2));
const mul = (c, k) => c.map(v => v * k);
const toInt = c => (Math.round(Math.min(1, c[0]) * 255) << 16) | (Math.round(Math.min(1, c[1]) * 255) << 8) | Math.round(Math.min(1, c[2]) * 255);
const cache = {};
export function previewBiome(W) {
  if (W.ready) return W;
  if (cache[W.id]) return cache[W.id];
  const base = WORLDS[0], S = W.sky, col = lin(hex(W.color));
  const t1 = lin(hex(W.top[1])), t2 = lin(hex(W.top[2]));
  const g = (a, b) => t1.map((v, i) => v * a + t2[i] * b);
  return (cache[W.id] = {
    ...base, ...W, ready: false,
    grass: [g(0.32, 0.05), g(0.4, 0.06), g(0.28, 0.12), g(0.36, 0.1), g(0.44, 0.04)],
    tip: mul(col, 1.1), density: 0.3,
    obstacles: [['Rock_A', 1.2], ['Rock_B', 1.2], ['Rock_C', 1], ['Pillar_Short', 1], ['Block', 0.8]],
    edge: [['Rock_A', 0.25], ['Rock_B', 0.25], ['Rock_C', 0.25], ['Rock_D', 0.25]],
    poolEdge: [['Rock_C', 0.5], ['Rock_D', 0.5]], inner: [['Rock_D', 1]],
    braziers: 0, cinder: false,
    pool: { kind: 'water', deep: [0.004, 0.006, 0.01], surf: mul(col, 0.07), glow: mul(col, 1.1), bank: W.cliff.deep },
    fog: toInt(mul(S.mid, 2.5)),
    env: { lo: mul(S.n2, 0.3), hi: mul(S.glow, 0.5), key: mul(S.glow, 1.2), fill: mul(S.n2, 2) },
    light: { ...base.light, back: [parseInt(W.color.slice(1), 16), 0.8] },
    clouds: [[mul(S.n1, 0.35), mul(S.n2, 0.35)], [mul(S.n2, 0.25), mul(S.n1, 0.25)], [mul(S.n3, 0.18), mul(S.n1, 0.15)]],
    weather: { a: col, b: S.glow, rise: 0.1, sway: 0.8, size: 0.9 },
  });
}
export const worldFor = section => WORLDS[Math.max(0, Math.min(WORLDS.length - 1, section - 1))];
export { L_ALL };
