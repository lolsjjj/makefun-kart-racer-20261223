// race.js — one race of DRIFTLINE GP, headless and deterministic under a
// seeded rng: grid placement, countdown, laps and checkpoints, positions,
// item boxes and boost pads, projectiles and hazards, and the three modes
// (Grand Prix championship race, Time Trial with a ghost, Elimination).
// The browser drives it with real input; the verifier drives it with AI.

import { SAMPLES, nearestSample, sampleAt, shortcutProgress, trackById } from './tracks.js';
import { RIVALS, garageStats } from './racers.js';
import { drawItem, hitKart, useItem } from './items.js';
import { makeKartState, stepKart, updateSlipstream } from './physics.js';
import { aiInput, aiWantsItem, rubberBandScale } from './ai.js';
import { createWeather, stepWeather, weatherGrip, weatherDrag } from './weather.js';
import { createCommentary, observeRace } from './commentary.js';
import { createTelemetry, stepTelemetry } from './telemetry.js';
import { createStory, stepStory } from './story.js';
import { createPitCrew, stepPitCrew, pitGripFactor, pitTopSpeedFactor } from './pitcrew.js';
import { createReplay, stepReplay } from './photomode.js';

export function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const POINTS_TABLE = [15, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1];

export function createRace({ trackId, mode = 'gp', seed = 1, garage, playerColor, playerName = 'You', rivalCount = 12, storyContext = null, compound = 'medium' }) {
  const track = trackById(trackId);
  const rng = seededRng(seed);
  const stats = garageStats(garage ?? { tire: 'touring', engine: 'tourer', spoiler: 'fin' });
  const karts = [];

  const player = makeKartState(
    { id: 'player', name: playerName, isPlayer: true, color: playerColor?.color ?? '#e8452c', dark: playerColor?.dark ?? '#a82c1a', taste: null,
      // Autopilot personality, used when the AI drives the player kart
      // (verifier, screenshot staging); a human's input overrides it.
      personality: { skill: 0.98, aggression: 0.6, driftLove: 0.85, itemTaste: null, shortcutLove: 0.55, lineWobble: 10 },
      aiSeed: rng() * 1000 },
    stats,
  );
  karts.push(player);
  const field = mode === 'timetrial' ? [] : RIVALS.slice(0, rivalCount);
  for (const rival of field) {
    const rivalStats = {
      grip: 1, accel: 0.97 + rival.skill * 0.06,
      topSpeed: 0.93 + rival.skill * 0.075,
      driftCharge: 0.9 + rival.driftLove * 0.3, driftStability: 1,
    };
    karts.push(makeKartState(
      { id: rival.id, name: rival.name, isPlayer: false, color: rival.color, dark: rival.dark, taste: rival.itemTaste, personality: rival, aiSeed: rng() * 1000 },
      rivalStats,
    ));
  }

  // Starting grid: two columns behind the finish line, player mid-pack.
  const order = [...karts];
  const playerSlot = mode === 'timetrial' ? 0 : 6;
  order.splice(0, 1);
  order.splice(playerSlot, 0, player);
  order.forEach((kart, slot) => {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const back = 70 + row * 64;
    const s = sampleAt(track, SAMPLES - back / (track.length / SAMPLES));
    kart.x = s.x + s.nx * col * 42;
    kart.y = s.y + s.ny * col * 42;
    kart.angle = Math.atan2(s.ty, s.tx);
    kart.sampleIndex = Math.round(SAMPLES - back / (track.length / SAMPLES)) % SAMPLES;
    kart.gridSlot = slot;
    kart.position = slot + 1;
    kart.totalProgress = -back / (track.length / SAMPLES);
  });

  const itemBoxes = [];
  for (const frac of track.itemRows) {
    const idx = Math.floor(frac * SAMPLES);
    const s = track.samples[idx];
    for (const off of [-52, 0, 52]) {
      itemBoxes.push({ x: s.x + s.nx * off, y: s.y + s.ny * off, index: idx, active: true, respawn: 0, spin: rng() * 6 });
    }
  }
  const boostPads = track.boostPads.map((frac) => {
    const idx = Math.floor(frac * SAMPLES);
    const s = track.samples[idx];
    return { x: s.x, y: s.y, angle: Math.atan2(s.ty, s.tx), index: idx };
  });
  // A boost pad at the shortcut mouth rewards committing to the cut.
  const mouth = track.samples[track.shortcut.from];
  boostPads.push({ x: mouth.x, y: mouth.y, angle: Math.atan2(mouth.ty, mouth.tx), index: track.shortcut.from, shortcut: true });

  const race = {
    track, mode, rng, karts, player, itemBoxes, boostPads,
    projectiles: [], hazards: [], events: [], messages: [],
    time: 0, countdown: 3.2, phase: 'countdown', // countdown | racing | finished
    lapsTotal: mode === 'elimination' ? 99 : track.laps,
    eliminationTimer: 18, eliminationInterval: 18,
    ghost: [], ghostRecording: [], ghostIndex: 0,
    playerBestPosition: 13, playerWorstPosition: 1, playerShortcutTaken: false,
    finishOrder: [], standings: order,
    // Living systems (Author: lolsjjj): the sky over this circuit, the
    // broadcast booth calling the race, and the pit-wall telemetry that
    // grades the drive afterwards. All seeded from the race rng, all
    // stepped inside stepRace so headless and browser agree.
    weather: createWeather(trackId, rng),
    commentary: createCommentary(),
    telemetry: createTelemetry(),
    // Season story (rivalry heat, nemesis, headlines), tyre wear with a
    // pit-lane timing game, and the replay recorder behind photo mode.
    // Author: lolsjjj.
    story: createStory({ ...(storyContext ?? {}), mode, trackId }),
    replay: createReplay(),
    pitcrew: null, // attached below, once the karts exist to wear tyres
  };
  race.pitcrew = createPitCrew(race, compound);
  return race;
}

function surfaceFor(race, kart) {
  const track = race.track;
  const near = nearestSample(track, kart.x, kart.y, kart.sampleIndex);
  kart.sampleIndex = near.index;
  kart.lateral = near.lateral;
  const scT = shortcutProgress(track, kart.x, kart.y);
  kart.onShortcut = scT >= 0 && Math.abs(near.lateral) > track.halfWidth * 0.55;
  // Weather seasons every surface: the road keeps most of its bite, the
  // dirt and the shortcut suffer first, so a turning sky rewards the
  // clean line without ever ruining a race (see weather.js).
  const sky = race.weather;
  if (Math.abs(near.lateral) <= track.halfWidth) {
    kart.surface = 'road';
    return {
      gripScale: weatherGrip(sky, 'road') * pitGripFactor(kart),
      dragScale: weatherDrag(sky),
      topSpeedScale: pitTopSpeedFactor(kart),
    };
  }
  if (scT >= 0) {
    kart.surface = 'shortcut';
    if (kart.isPlayer) race.playerShortcutTaken = true;
    return {
      gripScale: 0.92 * weatherGrip(sky, 'shortcut') * pitGripFactor(kart),
      dragScale: 1.5 * weatherDrag(sky),
      topSpeedScale: 0.9 * pitTopSpeedFactor(kart),
    };
  }
  kart.surface = 'offroad';
  return {
    gripScale: (track.offroadGrip + 0.35) * weatherGrip(sky, 'offroad') * pitGripFactor(kart),
    dragScale: 2.6 * weatherDrag(sky),
    topSpeedScale: track.offroadGrip * pitTopSpeedFactor(kart),
  };
}

// Progress in sample units, unwrapped across laps. Checkpoints at the four
// quarters must be hit in order before a lap counts, so cutting across the
// infield never fakes a lap; the shortcut rejoins past its own quarter and
// still passes the remaining checkpoints honestly.
function updateProgress(race, kart) {
  const idx = kart.sampleIndex;
  const quarter = Math.floor(idx / (SAMPLES / 4)) % 4;
  if (kart.onShortcut) {
    const sc = race.track.shortcut;
    const t = shortcutProgress(race.track, kart.x, kart.y);
    const span = ((sc.to - sc.from) % SAMPLES + SAMPLES) % SAMPLES;
    const virtual = sc.from + span * Math.max(0, t);
    kart.virtualIndex = virtual % SAMPLES;
  } else {
    kart.virtualIndex = idx;
  }
  const vQuarter = Math.floor(kart.virtualIndex / (SAMPLES / 4)) % 4;
  kart.checkpointsHit.add(vQuarter);
  const prev = kart.prevVirtual ?? kart.virtualIndex;
  // Crossing the line forward: virtual index wraps from high to low.
  if (!kart.finished && prev > SAMPLES * 0.82 && kart.virtualIndex < SAMPLES * 0.18 && kart.checkpointsHit.size >= 3) {
    const lapTime = race.time - kart.lapStartTime;
    if (kart.lap >= 1 && race.phase === 'racing' && lapTime > 8) {
      kart.lapTimes.push(lapTime);
      kart.bestLap = Math.min(kart.bestLap, lapTime);
      if (kart.isPlayer) {
        race.messages.push({ text: kart.lap >= race.lapsTotal ? 'Finish!' : kart.lap === race.lapsTotal - 1 ? 'Final lap!' : `Lap ${kart.lap + 1} — ${lapTime.toFixed(2)}s`, time: race.time });
        race.events.push({ type: 'lap', kart, lapTime });
      }
    }
    kart.lap += 1;
    kart.lapStartTime = race.time;
    kart.checkpointsHit = new Set([0]);
    if (kart.lap > race.lapsTotal && !kart.finished) {
      kart.finished = true;
      kart.finishTime = race.time;
      race.finishOrder.push(kart);
      race.events.push({ type: 'finish', kart });
    }
  }
  kart.prevVirtual = kart.virtualIndex;
  kart.totalProgress = (kart.lap - 1) * SAMPLES + kart.virtualIndex;
}

function updatePositions(race) {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (a.eliminated && !b.eliminated) return 1;
    if (b.eliminated && !a.eliminated) return -1;
    return b.totalProgress - a.totalProgress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  race.standings = sorted;
  if (race.phase === 'racing') {
    race.playerBestPosition = Math.min(race.playerBestPosition, race.player.position);
    race.playerWorstPosition = Math.max(race.playerWorstPosition, race.player.position);
  }
}

function collideKarts(race) {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      if (a.finished || b.finished || a.eliminated || b.eliminated) continue;
      if (a.ghostTime > 0 || b.ghostTime > 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 44) {
        const push = (44 - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const aAggro = a.personality?.aggression ?? 0.5;
        const bAggro = b.personality?.aggression ?? 0.5;
        a.speed -= (bAggro - 0.4) * 15;
        b.speed -= (aAggro - 0.4) * 15;
        if (a.starTime > 0) hitKart(race, b, a);
        if (b.starTime > 0) hitKart(race, a, b);
        race.events.push({ type: 'bump', a, b });
      }
    }
  }
}

function updatePickups(race, dt) {
  for (const box of race.itemBoxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of race.karts) {
      if (kart.finished || kart.eliminated || kart.item || kart.rouletteTime > 0) continue;
      const reach = kart.magnetTime > 0 ? 130 : 40;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < reach) {
        box.active = false;
        box.respawn = 6;
        kart.rouletteTime = 0.9;
        kart.pendingItem = drawItem(kart.position, race.karts.length, race.rng, kart.taste);
        race.events.push({ type: 'pickup', kart });
        break;
      }
    }
  }
  for (const kart of race.karts) {
    if (kart.pendingItem && kart.rouletteTime <= 0) {
      kart.item = kart.pendingItem;
      kart.pendingItem = null;
    }
    for (const pad of race.boostPads) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 46 && kart.speed > 60) {
        if (kart.boostTime < 0.55) race.events.push({ type: 'pad', kart });
        kart.boostTime = Math.max(kart.boostTime, 0.85);
        kart.boostPower = Math.max(kart.boostPower, 1.4);
      }
    }
  }
}

function updateProjectilesAndHazards(race, dt) {
  for (const p of race.projectiles) {
    p.life -= dt;
    if (p.target && !p.target.finished && !p.target.eliminated) {
      const desired = Math.atan2(p.target.y - p.y, p.target.x - p.x);
      let diff = desired - p.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
    }
    p.x += Math.cos(p.angle) * p.speed * dt;
    p.y += Math.sin(p.angle) * p.speed * dt;
    for (const kart of race.karts) {
      if (kart === p.owner || kart.finished || kart.eliminated) continue;
      if (Math.hypot(kart.x - p.x, kart.y - p.y) < 40) {
        hitKart(race, kart, p.owner);
        p.life = 0;
        break;
      }
    }
  }
  race.projectiles = race.projectiles.filter((p) => p.life > 0);

  for (const h of race.hazards) {
    h.life -= dt;
    h.armTime -= dt;
    if (h.armTime > 0) continue;
    for (const kart of race.karts) {
      if (kart.finished || kart.eliminated) continue;
      if (Math.hypot(kart.x - h.x, kart.y - h.y) < 38) {
        if (h.kind === 'peel') {
          if (hitKart(race, kart, h.owner) === 'spun') h.life = 0;
        } else if (kart.greaseTime <= 0 && kart.ghostTime <= 0 && kart.starTime <= 0) {
          kart.greaseTime = 2;
          race.events.push({ type: 'grease', kart });
        }
      }
    }
  }
  race.hazards = race.hazards.filter((h) => h.life > 0);
}

// One fixed step. playerInput is null when the AI drives everyone (verifier,
// attract mode, screenshot staging).
export function stepRace(race, playerInput, dt) {
  race.events = [];
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const kart of race.karts) kart.lapStartTime = 0;
      race.messages.push({ text: 'GO!', time: 0 });
    }
    return;
  }
  if (race.phase === 'finished') return;
  race.time += dt;

  for (const kart of race.karts) {
    if (kart.eliminated) continue;
    let input;
    if (kart.finished) {
      input = aiInput(race, kart, dt);
      input.throttle = Math.min(input.throttle, 0.55);
    } else if (kart.isPlayer && playerInput) {
      input = playerInput;
      if (input.useItem && kart.item && kart.rouletteTime <= 0 && !kart.tires?.stopped) {
        const msg = useItem(race, kart);
        if (msg) race.messages.push({ text: msg, time: race.time });
        if (!kart.item && kart.queuedItem) { kart.item = kart.queuedItem; kart.queuedItem = null; }
      }
    } else {
      input = aiInput(race, kart, dt);
      if (aiWantsItem(race, kart)) {
        const msg = useItem(race, kart);
        if (msg && kart.position <= 5) race.messages.push({ text: msg, time: race.time });
        if (!kart.item && kart.queuedItem) { kart.item = kart.queuedItem; kart.queuedItem = null; }
      }
    }
    const env = surfaceFor(race, kart);
    if (!kart.isPlayer && race.mode !== 'timetrial') {
      env.topSpeedScale *= rubberBandScale(kart, race.player.totalProgress);
    }
    // Magnet pull toward the kart ahead.
    if (kart.magnetTime > 0) {
      const ahead = race.karts
        .filter((k) => k !== kart && k.totalProgress > kart.totalProgress && !k.eliminated)
        .sort((a, b) => a.totalProgress - b.totalProgress)[0];
      if (ahead) {
        const dx = ahead.x - kart.x;
        const dy = ahead.y - kart.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 60) { kart.x += (dx / dist) * 120 * dt; kart.y += (dy / dist) * 120 * dt; }
      }
    }
    stepKart(kart, input, dt, env);
    // Barrier: the world edge pushes you back onto the course, never traps.
    const near = nearestSample(race.track, kart.x, kart.y, kart.sampleIndex);
    const limit = race.track.halfWidth + 150;
    if (Math.abs(near.lateral) > limit && shortcutProgress(race.track, kart.x, kart.y) < 0) {
      const s = race.track.samples[near.index];
      const clamped = Math.sign(near.lateral) * limit;
      kart.x = s.x + s.nx * clamped;
      kart.y = s.y + s.ny * clamped;
      kart.speed *= 0.72;
      // Scrape along the barrier: bleed the outward heading into the tangent
      // so a kart slides back toward the course instead of pinning itself.
      const outward = Math.cos(kart.angle) * s.nx * Math.sign(near.lateral) +
        Math.sin(kart.angle) * s.ny * Math.sign(near.lateral);
      if (outward > 0.15) {
        const tangentAngle = Math.atan2(s.ty, s.tx);
        let d = tangentAngle - kart.angle;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        kart.angle += d * 0.35;
      }
    }
    updateProgress(race, kart);
  }

  collideKarts(race);
  updatePickups(race, dt);
  updateProjectilesAndHazards(race, dt);
  for (const kart of race.karts) {
    if (updateSlipstream(kart, race.karts, dt) && kart.isPlayer) {
      race.messages.push({ text: 'Slipstream burst!', time: race.time });
      race.events.push({ type: 'slipstream', kart });
    }
  }
  updatePositions(race);

  // Time Trial ghost: record the player's line, replay the stored best.
  if (race.mode === 'timetrial') {
    race.ghostRecording.push({ t: race.time, x: race.player.x, y: race.player.y, angle: race.player.angle });
  }

  // Elimination: the last kart standing on the timer is out.
  if (race.mode === 'elimination' && race.phase === 'racing') {
    const alive = race.karts.filter((k) => !k.eliminated);
    if (alive.length > 1) {
      race.eliminationTimer -= dt;
      if (race.eliminationTimer <= 0) {
        race.eliminationTimer = race.eliminationInterval;
        const last = race.standings.filter((k) => !k.eliminated).at(-1);
        last.eliminated = true;
        last.finishTime = race.time;
        race.finishOrder.push(last);
        race.messages.push({ text: `${last.name} is eliminated! ${alive.length - 1} remain`, time: race.time });
        race.events.push({ type: 'eliminated', kart: last });
        updatePositions(race);
      }
    }
  }

  // Living systems step last, reading the settled state of this tick:
  // the sky breathes and pushes, telemetry samples sectors/gaps/drifts,
  // and the booth calls whatever just happened.
  stepWeather(race.weather, race, dt, race.rng);
  stepTelemetry(race.telemetry, race, dt, SAMPLES, race.track.length);
  // Tyres wear and pit stops resolve, the rivalry story reads the tick,
  // and the replay recorder bookmarks it — all before the booth speaks,
  // so statement passes and pit dives are called the moment they happen.
  stepPitCrew(race.pitcrew, race, dt, playerInput);
  stepStory(race.story, race, dt);
  stepReplay(race.replay, race, dt);
  observeRace(race.commentary, race, dt);

  const playerDone = race.player.finished || race.player.eliminated;
  const allDone = race.karts.every((k) => k.finished || k.eliminated);
  const eliminationDone = race.mode === 'elimination' &&
    (race.karts.filter((k) => !k.eliminated).length <= 1 || race.player.eliminated);
  if (!race.keepGoing && (allDone || eliminationDone || (playerDone && race.finishOrder.length >= Math.min(6, race.karts.length)))) {
    race.phase = 'finished';
    updatePositions(race);
  }
}

// Championship bookkeeping across a cup's four rounds.
export function createChampionship(cup) {
  return { cupId: cup.id, round: 0, points: {}, wins: {}, trophies: [] };
}

export function applyRaceToChampionship(champ, race) {
  race.standings.forEach((kart, i) => {
    champ.points[kart.id] = (champ.points[kart.id] ?? 0) + (POINTS_TABLE[i] ?? 0);
    if (i === 0) champ.wins[kart.id] = (champ.wins[kart.id] ?? 0) + 1;
  });
  champ.round += 1;
  return champ;
}

export function championshipStandings(champ, names) {
  return Object.entries(champ.points)
    .map(([id, points]) => ({ id, name: names[id] ?? id, points, wins: champ.wins[id] ?? 0 }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
}
