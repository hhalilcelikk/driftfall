# Driftfall

**Play it in your browser: https://hhalilcelikk.github.io/driftfall/**

A three.js sky-island roguelite in the style of Archero. Windblown-style floating islands, Voidlight-style effects. Clear an island, step through the portal, and fight your way across a section of ten islands. It is built mobile first: one thumb moves, and your hero shoots by itself whenever you stand still.

## Run it

The game loads ES modules and `.glb` files, so open it through a local web server rather than by double-clicking `index.html`:

```bash
cd Driftfall
python3 -m http.server 8765
# then open http://127.0.0.1:8765/
```

It also works as-is on GitHub Pages, because three.js is bundled in `lib/` with no CDN needed.

## The loop

- **Move to dodge, stand still to shoot.** Your hero fires at the nearest enemy, preferring one with a clear line of fire, only while you stand still. There are no aimed skills and no dash: every ability is passive or fires on its own.
- **Islands.** Each island drops 3 or 4 waves of monsters out of the nebula. A wave arrives in groups: the next group falls when the last one is nearly dead. Loot flies to you at the end of every wave, and level-ups wait for the gap between waves. When the island is clear, a portal opens at the far end; walk into it. An island takes about 45 to 70 seconds. Fights run at 1.3x speed (movement, attacks, projectiles and warnings all together); menus run at normal speed.
- **A section is 10 islands**, each with its own shape and obstacle layout:

  | Island | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | Type | normal | normal | elite | normal | boss | normal | normal | elite | normal | final boss |

  Elites drop a chest: pick one of three abilities, weighted toward shot modifiers and auto abilities. After the island-5 boss a shrine waits by the portal: usually an **angel** (heal 50% or an ability), but a **devil** if the boss never hit you (or 1 time in 4). The devil offers rare abilities for 20% of your max HP.
- **Sections.** Clearing island 10 ends the section. You bank its gold, buy upgrades, then start the next section fresh at island 1 with a new build. Every section is its own world, with its own islands, sky, props, pools, monsters and two bosses, and each is tougher than the last (monsters get +25% HP and +15% damage per section, so upgrades bought with gold carry you forward). If you fall, you can retry the same section.
- **Healing.** Every level-up heals 6%, clearing an island heals 8%, and monsters sometimes drop heart fruit (20%). A Heal card shows up among the choices when you are below 75% HP.

## Heroes

| Hero | Shot | HP | Perk |
| --- | --- | --- | --- |
| Warrior | sweeping blade waves | 150, armor 2 | waves pierce every enemy |
| Mage | homing arcane bolts | 100 | bolts burst for splash damage |
| Archer | fast long-range arrows | 110 | +12% crit chance, longest range |
| Ninja | rapid shuriken | 100 | shuriken bounce to one more enemy |

## Abilities

You choose 1 of 3 on every level-up. Chests, the angel and the devil also give them.

- **Shot modifiers:** Front Shot +1 (x2), Multishot (x2), Diagonal Shots (x2), Side Shots, Rear Shot, Ricochet (x2), Piercing (not the Warrior, whose waves already pierce), Bouncing Shots.
- **On-hit elements:** Blaze, Frost Touch, Bolt, Venom (2 levels each).
- **Stats:** Attack Boost, Attack Speed, Crit Master, HP Boost, Rage, Swift Feet, Heal.
- **Auto abilities (levels I to III):** Frost Nova, Meteor, Orbit Blades, Ward Sigil, Orbital Strike, Chain Spark, Spirit Wisps, Moon Glaive, Storm Totem, Ember Trail, Arrow Rain.
- **Devil only:** Extra Life, Phase Shots (fly through obstacles), Starfall.

## Sections

Ten sections are planned. The first three are playable; the rest are on the map, marked "in the making".

| # | Section | Look | Monsters | Bosses (island 5 / island 10) |
| --- | --- | --- | --- | --- |
| 1 | Mossfall Reach | mossy forest, still ponds, teal nebula | Mites, Ravagers, Wisps, Spitters, Colossi | Mossback Colossus / Colossus Prime |
| 2 | Amethyst Hollow | violet crystal caves, glowing crystal pools | Crystal Crawlers, Geode Bats, Shard Golems, Prism Turrets | Crystal Matriarch / The Prism Heart |
| 3 | Cinder Shelf | black basalt, lava rivers, rising ash | Magma Slugs, Fire Imps, Cinder Bombs, Obsidian Brutes | The Molten Wyrm / The Ashen King |
| 4 | Frostveil Peaks | snow, ice and pines | in the making | |
| 5 | Tidebreak Atoll | beach, coral and tide pools | in the making | |
| 6 | Sunscorch Dunes | desert ruins | in the making | |
| 7 | Rotbloom Mire | toxic swamp | in the making | |
| 8 | Brass Foundry | gears, pipes and steam | in the making | |
| 9 | Gravewind Hollow | haunted graveyard | in the making | |
| 10 | Voidheart | shattered void rock | in the making | |

Water, crystal and lava pools block walking but not shots.

## Monsters

**Mossfall Reach**
- **Mite:** closes in with short hops and rests between them. That rest is your window to shoot.
- **Ravager:** marks a lane on the ground, then lunges down it. Step out of the lane.
- **Wisp:** floats at range and fires aimed orbs.
- **Spitter:** slow; fires rings of orbs in every direction.
- **Colossus:** heavy; slams the ground around itself after a red warning circle.

**Amethyst Hollow**
- **Crystal Crawler:** darts in zig-zags, then pauses.
- **Geode Bat:** circles at range, spits a spread of shards, and every other attack swoops through your spot along a marked lane.
- **Shard Golem:** keeps its distance and lobs crystals at where you are standing (the landing spot is marked).
- **Prism Turret:** rooted. It marks a lane, then fires a beam down it. Elites fire three.

**Cinder Shelf**
- **Magma Slug:** leaves burning ground behind it, and a bigger patch when it dies.
- **Fire Imp:** vanishes in smoke, appears near you and throws fireballs.
- **Cinder Bomb:** rolls at you and goes off next to you after a warning circle. Shoot it early: a bomb killed at range makes a smaller blast.
- **Obsidian Brute:** charges down a long marked lane. If it hits a rock it is stunned.

**Bosses.** Every boss has its own move list and gets faster and meaner below half health. Every move is marked on the ground first, and standing still gets you hit, so you have to read and dodge:
- leaps that land in a marked circle, charges down a marked lane, fans of orbs inside a cone drawn on the ground, three-armed spirals to circle with, shockwave rings whose gaps show at the boss's feet before each ring rolls out (two rings, three when enraged; they stop at the thin line drawn around the boss, so stepping beyond it is safe too), meteors that follow you, and summons;
- the Crystal Matriarch adds lines of crystal spikes that erupt toward you (step into the gap between two lines; enraged, a second volley lands in those gaps);
- the Prism Heart sweeps a laser across the island (the cone on the ground shows its path);
- the Molten Wyrm dives underground and erupts under you, and breathes a cone of fire;
- the Ashen King charges, breathes fire and calls meteors.

When a monster dies, the warnings for its attacks that have not fired yet disappear with it.

Chasers find their way around obstacles, so standing behind a rock only buys a moment.

## Upgrades

Gold from runs buys permanent upgrades, between sections or from the map. They are saved on the device.

| Upgrade | Effect per rank | Ranks |
| --- | --- | --- |
| Damage | +6% damage | 8 |
| Max HP | +10% max HP | 8 |
| Recovery | +5% heal when an island is cleared | 5 |
| Attack Speed | +5% | 5 |
| Gold Gain | +12% gold | 5 |
| XP Gain | +12% XP | 5 |
| Move Speed | +4% | 3 |
| Crit Chance | +3% | 5 |
| Head Start | start each section with a random ability | 2 |
| Reroll | +1 level-up reroll per section | 3 |
| Second Wind | revive once per section with half HP | 1 |

## The map and saving

The home screen is a map of the ten sections. Swipe (or use the arrows and the A/D keys) to browse; each section shows its island with its monsters and both bosses standing on it, what they do, and how far you have got. Pick an unlocked section and press PLAY to choose a hero.

Progress is saved on the device: gold, upgrades, unlocked sections, records per section, settings, and the run in progress. The run is saved as each island starts, so if you quit (pause, then SAVE & QUIT) or close the app, CONTINUE puts you back at the start of that island with the same hero, level, build, health and gold. Starting a new run while one is saved asks you to tap twice, and banks the saved run's gold.

The save is one JSON document (`src/save.js`). It uses the browser's local storage today; its small storage adapter is the only part to replace when the game is wrapped as a phone app (for example with Capacitor). It already has room for items and gear.

## Controls

| Input | Action |
| --- | --- |
| Touch: drag anywhere | move (a floating stick follows your thumb) |
| W A S D / arrows, or mouse drag | move |
| Let go / stand still | shoot |
| 1 2 3 or tap | pick a card (R rerolls, if you own rerolls) |
| Esc / P, or the pause button | pause and see your build |
| M | sound on/off |

The camera frames the whole island in both portrait and landscape.

## Quality switches (URL)

- `?mobile`: force the phone settings (no MSAA, lighter shadows and grass).
- `?pr=1`: render scale (default 1.5, or 1.6 on phones). Dynamic resolution lowers it automatically when frames get slow.
- `?msaa=0`: turn off anti-aliasing.
- `?nodrs`: lock the render scale.
- `?nopost`: no bloom or grading, for debugging.

## Project layout

```
index.html, style.css     HUD, the section map, hero select, ability cards, pause, results, section screen, upgrades (mobile first)
src/main.js               boot, state machine, level-ups, chests and shrines, camera, loop, dynamic resolution
src/run.js                the run: sections, island plans, waves and drop groups, portal, angel/devil shrine
src/island.js             procedural islands: shapes, cliffs, roots, obstacle layouts, braziers, portal spot
src/world.js              sky, nebula, lights, wind grass, islets, island setup, collisions, flow-field pathing
src/data.js               heroes, abilities, upgrades, icons
src/worlds.js             the ten sections: palettes, props, pools, sky, weather, rosters, bosses, map text
src/save.js               the local save (progress, run snapshot, settings, room for items) and its storage adapter
src/home.js               the map's diorama: a section's island with its monsters and bosses on show
src/abilities.js          stop-to-shoot basic attack, shot modifiers, on-hit elements, auto abilities, the build
src/heroes.js             hero rig and procedural animation, movement, lineup on the select screen
src/enemies.js            monsters: spawning, movement, Mossfall behaviours and poses, elites
src/foes.js               the Amethyst Hollow and Cinder Shelf monsters: stats, behaviours, poses
src/bosses.js             boss brains and moves (leap, charge, fan, spiral, rings, meteors, spikes, sweep, burrow, breath)
src/hazards.js            enemy hazards: beams, crystal spikes, lobbed shards, burning ground, delayed blasts
src/combat.js             palettes, layered hit and explosion effects, projectiles (swept hits)
src/skills.js             shared effects used by abilities: novas, meteors, arrow rain, lava zones
src/pickups.js            gems, coins, heart fruit, chests; end-of-wave vacuum
src/input.js              keyboard and the floating touch stick
src/vfx.js                GPU particles, debris, decals, slashes, ribbons
src/post.js               bloom and a hand-made tone map and grade
src/hud.js, src/ui.js     HUD and screens
src/audio.js              procedural sound effects (no music)
blender/build_assets.py   builds the shared models (heroes, Mossfall monsters, props) and exports assets/models/*.glb
blender/build_worlds.py   builds the Amethyst Hollow (w2.glb) and Cinder Shelf (w3.glb) packs; uses blender/lib_build.py
_t/island.html            island preview page for checking shapes and layouts
```

## Rebuilding the models

Open Blender with the MCP add-on, or run headless:

```bash
blender --background --python blender/build_assets.py
blender --background --python blender/build_worlds.py
```

They write the models in `assets/models/`. Each section past the first has its own pack (`w2.glb`, `w3.glb`), loaded when it is first needed. Islands are no longer models: `src/island.js` builds them in the browser.
