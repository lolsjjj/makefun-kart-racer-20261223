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

## Controls

- ↑ / W accelerate · ↓ / S brake & reverse · ← → / A D steer
- Shift / Space — hold through a corner to drift, release to boost
- E / Enter / click — use item · P pause · M mute · Esc menu
- Mouse/touch pedals along the bottom edge work too.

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
`telemetry.js` (sectors, delta, gaps, report card).

Author: lolsjjj. MIT licensed.
