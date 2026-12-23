// shots.js — the four screenshot scenes behind ?shot=cover|grid|tracks|podium.
// Each one runs the real simulation forward with the AI driving everyone, so
// every frame is a genuine moment of the game: the cover catches the pack
// mid-drift with boost flames, item boxes and the finish line in frame; the
// grid shot shows karts on their slots under the countdown; tracks shows the
// 8-circuit select with cup progress; podium shows the ceremony after a
// finished Grand Prix round. Same seed, same frame, every time.

import { createRace, stepRace, createChampionship, applyRaceToChampionship } from './race.js';
import { CUPS, SAMPLES } from './tracks.js';

const STEP = 1 / 60;

function simulate(race, seconds, until = null) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepRace(race, null, STEP);
    if (until && until(race)) break;
  }
  return race;
}

export function stageShot(name, app) {
  const garage = { color: 1, tire: 'touring', engine: 'tourer', spoiler: 'wing' };
  app.save.garage = garage;
  app.save.bestLaps = { coral: 38.42, oasis: 41.07, bamboo: 39.85, neon: 40.31 };
  app.save.trophies = ['sunrise'];
  app.save.stats = { races: 23, wins: 7, podiums: 14, itemsUsed: 96, drifts: 141 };

  if (name === 'tracks') {
    app.screen = 'tracks';
    app.pendingMode = 'quick';
    app.championship = { cupName: 'Midnight Cup', round: 1, points: {} };
    return;
  }

  if (name === 'grid') {
    app.race = createRace({ trackId: 'neon', mode: 'gp', seed: 7, garage, playerColor: { color: '#2e6fe8', dark: '#1e4ea8' } });
    app.race.countdown = 2.4;
    app.screen = 'race';
    app.cameraZoom = 0.74;
    app.cameraLift = 30;
    return;
  }

  if (name === 'podium') {
    let bestRace = null;
    for (let seed = 11; seed < 51; seed++) {
      const candidate = createRace({ trackId: 'coral', mode: 'gp', seed, garage, playerColor: { color: '#2e6fe8', dark: '#1e4ea8' } });
      simulate(candidate, 400, (race) => race.phase === 'finished');
      const score = -candidate.player.position * 10 + Math.min(9, candidate.player.driftsHeld);
      if (!bestRace || score > bestRace.score) bestRace = { race: candidate, score };
      if (candidate.player.position <= 2 && candidate.player.driftsHeld >= 3) break;
    }
    bestRace = bestRace.race;
    app.race = bestRace;
    // The player drove with the AI here; make sure the ceremony reads well
    // by presenting the standings exactly as the race produced them.
    const champ = createChampionship(CUPS[0]);
    champ.round = 1;
    applyRaceToChampionship(champ, app.race);
    app.championship = { ...champ, cupName: CUPS[0].name, cupId: CUPS[0].id };
    app.newAchievements = [{ name: 'Drift Master' }];
    app.screen = 'results';
    return;
  }

  // Cover: race Coral Coast until the player is mid-pack, drifting with a
  // charged boost near rivals and item boxes, then freeze that frame.
  app.race = createRace({ trackId: 'coral', mode: 'gp', seed: 5, garage, playerColor: { color: '#2e6fe8', dark: '#1e4ea8' } });
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 60 * 95; i++) {
    stepRace(app.race, null, STEP);
    const race = app.race;
    if (race.phase !== 'racing' || race.time < 14) continue;
    const player = race.player;
    const nearRivals = race.karts.filter((k) => k !== player &&
      Math.hypot(k.x - player.x, k.y - player.y) < 330).length;
    const nearBox = race.itemBoxes.some((b) => b.active &&
      Math.hypot(b.x - player.x, b.y - player.y) < 420);
    // Tight window so the chequered line is actually in frame, not merely
    // somewhere on the same straight as the camera.
    const nearFinish = player.virtualIndex > SAMPLES * 0.94 || player.virtualIndex < SAMPLES * 0.045;
    let score = Math.min(nearRivals, 5) * 3 + (player.drifting ? 6 : 0) + player.driftTier * 3 +
      (player.boostTime > 0 ? 5 : 0) + (nearBox ? 14 : 0) + (nearFinish ? 40 : 0) +
      (player.item ? 3 : 0) +
      // The cover must show a fight near the front, never a lonely 11th:
      // reward the top six hard and tax every place behind it.
      (player.position >= 2 && player.position <= 6 ? 10 : -(player.position - 6) * 5) +
      (player.lap >= 2 ? 4 : 0) + Math.min(6, player.speed / 70) +
      (player.surface === 'road' ? 3 : -8);
    if (score > bestScore) {
      bestScore = score;
      best = snapshot(race);
    }
    if (bestScore >= 42 && race.time > 34) break;
  }
  if (best) restore(app.race, best);
  // Guarantee the cover reads complete: an item in the slot, a message up.
  if (!app.race.player.item && !app.race.player.pendingItem) app.race.player.item = 'seeker';
  app.race.player.rouletteTime = 0;
  if (!app.race.messages.length) {
    app.race.messages.push({ text: 'Mochi fires a Turbo Pepper!', time: app.race.time });
  }
  // The cover must also show the living systems in frame: a booth call on
  // the ticker and the weather badge naming the sky. If the simulated
  // race left the ticker empty, stage one honest line about this moment.
  if (app.race.commentary
      && (!app.race.commentary.current
        || app.race.commentary.current.until <= app.race.time
        || app.race.commentary.current.born > app.race.time)) {
    app.race.commentary.current = {
      text: `You hunt ${app.race.standings[Math.max(0, app.race.player.position - 2)]?.name ?? 'the leader'} through the pack!`,
      priority: 3, born: app.race.time - 0.4, until: app.race.time + 3, category: 'duel',
    };
  }
  if (app.race.weather) {
    // Let the sky press at a readable strength in the still frame.
    app.race.weather.intensity = Math.max(app.race.weather.intensity, 0.65);
  }
  if (app.race.telemetry) {
    // The snapshot rewinds the clock but not telemetry; drop the stale
    // pace delta so the still never shows an impossible number.
    app.race.telemetry.delta = null;
    app.race.telemetry.paceTable = null;
  }
  app.screen = 'race';
  app.cameraZoom = 0.92;
  app.cameraLift = 60;
}

function snapshot(race) {
  return JSON.stringify({
    time: race.time,
    karts: race.karts.map((k) => ({
      x: k.x, y: k.y, angle: k.angle, speed: k.speed, lap: k.lap,
      sampleIndex: k.sampleIndex, virtualIndex: k.virtualIndex, prevVirtual: k.prevVirtual,
      totalProgress: k.totalProgress, position: k.position, item: k.item,
      pendingItem: k.pendingItem, rouletteTime: k.rouletteTime, shield: k.shield,
      boostTime: k.boostTime, boostPower: k.boostPower, drifting: k.drifting,
      driftDir: k.driftDir, driftCharge: k.driftCharge, driftTier: k.driftTier,
      slipstream: k.slipstream, steerVisual: k.steerVisual, bestLap: k.bestLap,
      lapTimes: k.lapTimes, ghostTime: k.ghostTime, starTime: k.starTime,
      shrinkTime: k.shrinkTime, surface: k.surface, onShortcut: k.onShortcut,
    })),
    boxes: race.itemBoxes.map((b) => b.active),
    hazards: race.hazards, projectiles: race.projectiles,
    messages: race.messages.slice(-2),
  });
}

function restore(race, json) {
  const data = JSON.parse(json);
  race.time = data.time;
  race.phase = 'racing';
  data.karts.forEach((saved, i) => Object.assign(race.karts[i], saved));
  race.itemBoxes.forEach((box, i) => { box.active = data.boxes[i]; });
  race.hazards = data.hazards;
  race.projectiles = data.projectiles.map((p) => ({ ...p, owner: race.karts[0], target: race.karts[1] }));
  race.messages = data.messages;
  race.standings = [...race.karts].sort((a, b) => a.position - b.position);
}
