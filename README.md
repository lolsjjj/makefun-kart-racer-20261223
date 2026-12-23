# DRIFTLINE GP — hold every drift to charge the boost that steals first place

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/lolsjjj/makefun-kart-racer-20261223/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/lolsjjj/makefun-kart-racer-20261223/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)

**8 tracks, 12 rivals, 10 items, 3 modes, 2 cups, 12 achievements** — a complete
kart racer that runs offline in a desktop browser from its own files.

Every drift you hold charges a three-tier boost; release it to fire. Tuck in
behind a rival to build a slipstream burst. Each circuit hides one shortcut
with a name and a boost pad at its mouth — faster only if you drift it cleanly.

## What's inside

- **8 themed circuits**, each with its own layout, surface and hidden shortcut:
  Coral Coast GP (Lighthouse Cut), Ember Caldera (Lava Tube), Frostpine Descent
  (Frozen Falls), Oasis Mirage (Camel Alley), Neon Night Market (Lantern Alley),
  Bamboo Hollow (Panda Path), Skyport Runway 9 (Hangar Hop), Magma Hollow
  (Crystal Chute).
- **12 rival drivers** with distinct colours and personalities — Vera the
  metronome, Mochi the drifter, Bruno the battering ram, Sable the shadow,
  Rico the gambler… — each with their own pace, aggression, drift love, item
  taste and shortcut curiosity.
- **10 items** that read before they hit and spin you exactly once: Turbo
  Pepper, Bubble Shield, Seeker Spark, Slick Peel, Grease Glob, Magnet Coil,
  Storm Bell, Ghost Veil, Twin Crate, Starfruit Surge. The draw is weighted by
  position, so items create comebacks.
- **3 modes**: Grand Prix (2 cups × 4 rounds, championship points, trophies),
  Time Trial (race your own ghost), Elimination (last place is out every 18 s).
  Quick Race on any circuit too.
- **Garage**: 8 paints, 3 tires, 3 engines, 3 spoilers — every part trades one
  stat against another and the physics reads the numbers directly.
- **Progression**: best laps per track, cup trophies, 12 achievements, lifetime
  stats, all saved in localStorage.
- **Sound**: fully synthesized WebAudio — engine, drift squeal, boost whoosh,
  item chimes, countdown, fanfare and a synthwave loop. No audio files.
- **Living skies**: every circuit rolls a weather mood — sea-spray rain,
  ember fall, snow squall, sand haze, market steam, leaf drift, runway
  crosswind, crystal motes. Weather seasons grip (offroad suffers first),
  gusts push the whole field sideways, particles and a visibility vignette
  fill the screen, and the sky may clear or dig in once mid-race. The HUD
  badge and countdown forecast always name what you are driving through.
- **Broadcast booth**: a live commentary ticker calls overtakes, item hits,
  shield pops, pink-spark drifts, slipstream bursts, shortcut dives, the
  final lap, eliminations and weather shifts — named rivals, priority
  queue, no line repeated back-to-back.
- **Pit-wall telemetry**: three sector splits with purple bests, a live
  delta against your best lap's pace, gaps ahead/behind in seconds, a speed
  trace, and a post-race report card that grades the drive S–D, sums your
  purple-sector lap, accounts every drift and offroad trip, and names the
  one thing to fix next race.
- **Season story**: the 12 rivals remember you. Close battles, passes and
  item hits feed a rivalry heat meter in the HUD; the hottest rival becomes
  your marked nemesis across races (saved between visits), passing them
  while the feud boils pays a statement boost, each cup is told in four
  chapters with pre-race paddock talk on the countdown screen, and the
  podium prints the morning headline plus your nemesis's verdict. A season
  journal on the cup screen keeps the head-to-head ledger.
- **Tyres & pit strategy**: three compounds (soft bites and fades, hard
  lasts, medium splits it — keys 1/2/3), wear that grows with every drift
  you hold, grip and top speed that sag as the rubber goes, a pit-wall
  advisor calling the stop, and a pit box by the start line where the stop
  is a timing game: four wheel nuts, press E with the needle in the green.
  Rivals run their own strategies, and marshals rescue beached karts.
- **Replay & photo mode**: every race is recorded at 10 Hz with highlights
  bookmarked (statement passes, pink drifts, slipstream pounces, shortcut
  dives, the win). Press F any time to freeze time: scrub the reel, jump
  between highlights, orbit and zoom, cycle four film filters, run the
  auto-director's cut (R), and save the frame as a PNG postcard (S).

## Controls

- ↑ / W accelerate · ↓ / S brake & reverse · ← → / A D steer
- Shift / Space — hold through a corner to drift, release to boost
- E / Enter / click — use item (in the pit box, E works the wheel nuts)
- 1/2/3 — tyre compound (soft/medium/hard), on the grid or queued for a stop
- F — photo mode (←/→ scrub, Space play, R director cut, C filter, S save PNG)
- P pause · M mute · Esc menu · mouse/touch pedals along the bottom edge

## Run it

Serve the `game/` folder with any static HTTP server and open `index.html`.
No build step, no network requests. Screenshot scenes live behind
`?shot=cover|grid|tracks|podium` and run the real simulation to each frame.

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory and writes `dossier.json` with the vendored
`vendor/makefun-game.ts`:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Source layout

One file, one job: `tracks.js` (circuits + spline geometry), `racers.js`
(rivals + garage parts), `items.js` (the 10 pickups), `physics.js` (kart
movement, drift, slipstream), `ai.js` (rival drivers), `race.js` (laps,
checkpoints, modes, championship), `render.js` (track and karts),
`screens.js` (HUD, menus, podium), `audio.js`, `input.js`, `save.js`,
`shots.js`, `main.js`, plus the living systems: `weather.js` (skies that
change grip, wind and visibility), `commentary.js` (the broadcast booth),
`telemetry.js` (sectors, delta, gaps, report card), `story.js` (rivalry
heat, nemesis, cup chapters, headlines), `pitcrew.js` (compounds, tyre
wear, pit-stop timing game, marshal rescue), `photomode.js` (replay
recorder, highlight reel, photo mode).

Author: lolsjjj. MIT licensed.
