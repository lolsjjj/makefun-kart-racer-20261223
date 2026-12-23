// main.js — DRIFTLINE GP boot and state machine. Wires input, audio, save,
// screens and the race simulation together: title → cup/track/garage → race
// (fixed-step simulation, follow camera, particles, event sounds) → podium
// → next championship round. ?shot=cover|grid|tracks|podium stages the
// screenshot scenes from shots.js instead of opening the title.

import { createRace, stepRace, createChampionship, applyRaceToChampionship, championshipStandings } from './race.js';
import { CUPS, trackById } from './tracks.js';
import { PLAYER_COLORS, RIVALS } from './racers.js';
import { loadSave, storeSave, recordRace } from './save.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { VIEW_W, VIEW_H, Particles, drawRaceWorld } from './render.js';
import {
  drawTitle, drawTrackSelect, drawGarage, drawHelp, drawCupSelect,
  drawResults, drawPause, drawHud,
} from './screens.js';
import { stageShot } from './shots.js';
import { weatherLabel } from './weather.js';
import { COMPOUNDS, chooseCompound } from './pitcrew.js';
import {
  createPhotoState, stepPhoto, scrubPhoto, jumpToHighlight, cycleFilter,
  cycleSpeed, frameAt, raceAtFrame, photoCamera, photoCaption,
  drawPhotoOverlay, downloadPhoto, startDirector, stepDirector, stopDirector,
} from './photomode.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = new Input(canvas);
const audio = new GameAudio();

const app = {
  screen: 'title',
  pendingMode: 'quick',
  race: null,
  championship: null,
  save: loadSave(),
  buttons: [],
  mouse: { x: -1, y: -1 },
  time: 0,
  paused: false,
  newAchievements: [],
  cameraZoom: null,
  cameraLift: 0,
  shotMode: false,
  photo: null, // photo-mode state while time is frozen (photomode.js)
  photoReturn: 'race', // screen to come back to when photo mode closes
  openPhoto() {
    if (!app.race?.replay?.frames.length) {
      status.textContent = 'Photo mode needs a few seconds of racing first.';
      return;
    }
    app.photoReturn = app.screen;
    app.photo = createPhotoState(app.race.replay);
    app.paused = false;
    audio.click();
  },
  closePhoto() {
    app.photo = null;
    app.screen = app.photoReturn === 'results' || app.photoReturn === 'cupdone'
      ? app.photoReturn : 'race';
  },
  persist() { storeSave(app.save); },
  startCupFlow() { app.screen = 'cups'; },
  startCup(cupId) {
    const cup = CUPS.find((c) => c.id === cupId);
    app.championship = { ...createChampionship(cup), cupName: cup.name, cupId: cup.id, tracks: cup.tracks };
    app.save.championship = app.championship;
    app.persist();
    app.startRace(cup.tracks[0], 'gp');
  },
  nextCupRound() {
    const champ = app.championship;
    app.startRace(champ.tracks[champ.round], 'gp');
  },
  finishCup() {
    const champ = app.championship;
    const names = { player: 'You', ...Object.fromEntries(RIVALS.map((r) => [r.id, r.name])) };
    const standings = championshipStandings(champ, names);
    app.cupStandings = standings;
    app.cupWon = standings[0]?.id === 'player';
    if (app.cupWon && !app.save.trophies.includes(champ.cupId)) {
      app.save.trophies.push(champ.cupId);
      if (!app.save.achievements.includes('cup-champion')) app.save.achievements.push('cup-champion');
    }
    app.championship = null;
    app.save.championship = null;
    app.persist();
    app.screen = 'cupdone';
    audio.fanfare();
  },
  startRace(trackId, mode) {
    const garage = app.save.garage;
    app.photo = null;
    app.race = createRace({
      trackId, mode,
      seed: Math.floor(Math.random() * 1e9),
      garage,
      playerColor: PLAYER_COLORS[garage.color],
      compound: app.save.compound ?? 'medium',
      storyContext: {
        cupId: app.championship?.cupId ?? null,
        round: app.championship?.round ?? 0,
        storySave: app.save.story,
      },
    });
    if (mode === 'timetrial') {
      try {
        const ghost = JSON.parse(localStorage.getItem(`driftline-ghost-${trackId}`) ?? '[]');
        app.race.ghost = ghost;
      } catch { app.race.ghost = []; }
    }
    app.screen = 'race';
    app.paused = false;
    app.cameraZoom = null;
    app.cameraLift = 0;
    app.raceFlags = { slipstream: false, sniper: false, recorded: false };
    particles.list = [];
    // Screen-reader status names the circuit and the sky over it, the
    // same weather badge sighted players read in the HUD.
    status.textContent = `Racing ${trackById(trackId).name}. Weather: ${weatherLabel(app.race.weather)}.`;
    audio.ensure();
    audio.startMusic();
  },
};

const particles = new Particles();
let camera = { x: 0, y: 0, angle: 0, zoom: 0.9 };
let lastCountdownBeep = 99;

function resize() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.width = Math.round(VIEW_W * scale * (window.devicePixelRatio || 1));
  canvas.height = Math.round(VIEW_H * scale * (window.devicePixelRatio || 1));
  canvas.style.width = `${Math.round(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.round(VIEW_H * scale)}px`;
  canvas.style.left = `${Math.round((window.innerWidth - VIEW_W * scale) / 2)}px`;
  canvas.style.top = `${Math.round((window.innerHeight - VIEW_H * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', resize);
resize();

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  app.mouse.x = (e.clientX - rect.left) / rect.width * VIEW_W;
  app.mouse.y = (e.clientY - rect.top) / rect.height * VIEW_H;
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  audio.setMuted(app.save.muted);
  if (app.screen !== 'race' || app.paused) {
    const hit = [...app.buttons].reverse().find((b) =>
      app.mouse.x >= b.x && app.mouse.x <= b.x + b.w && app.mouse.y >= b.y && app.mouse.y <= b.y + b.h);
    if (hit) { audio.click(); hit.action(); }
  }
});

function handlePhotoKeys() {
  const photo = app.photo;
  const replay = app.race.replay;
  if (input.wasPressed('f') || input.wasPressed('escape')) { app.closePhoto(); return; }
  if (input.wasPressed('arrowleft') || input.wasPressed('a')) scrubPhoto(photo, replay, -5);
  if (input.wasPressed('arrowright') || input.wasPressed('d')) scrubPhoto(photo, replay, 5);
  if (input.wasPressed('arrowdown')) scrubPhoto(photo, replay, -30);
  if (input.wasPressed('arrowup')) scrubPhoto(photo, replay, 30);
  if (input.wasPressed(' ')) { stopDirector(photo); photo.playing = !photo.playing; }
  if (input.wasPressed('r')) {
    if (photo.director) stopDirector(photo);
    else startDirector(photo, replay);
  }
  if (input.wasPressed('[')) jumpToHighlight(photo, replay, -1);
  if (input.wasPressed(']')) jumpToHighlight(photo, replay, 1);
  if (input.wasPressed('c')) cycleFilter(photo, 1);
  if (input.wasPressed('v')) cycleSpeed(photo);
  if (input.wasPressed(',')) photo.orbit -= 0.18;
  if (input.wasPressed('.')) photo.orbit += 0.18;
  if (input.wasPressed('=') || input.wasPressed('+')) photo.zoom = Math.min(1.9, photo.zoom + 0.12);
  if (input.wasPressed('-') || input.wasPressed('_')) photo.zoom = Math.max(0.45, photo.zoom - 0.12);
  if (input.wasPressed('g')) photo.follow = !photo.follow;
  if (input.wasPressed('s')) {
    // Shutter: save the framed moment as a PNG postcard.
    photo.flash = 1;
    if (downloadPhoto(canvas, photoCaption(photo, replay, app.race))) {
      photo.savedCount += 1;
      app.save.stats.photosSaved = (app.save.stats.photosSaved ?? 0) + 1;
      app.persist();
      status.textContent = 'Photo saved.';
    }
  }
}

function handleKeys() {
  if (app.photo) { handlePhotoKeys(); return; }
  if (input.wasPressed('m')) {
    app.save.muted = !app.save.muted;
    audio.ensure();
    audio.setMuted(app.save.muted);
    app.persist();
  }
  if (app.screen === 'race') {
    if (input.wasPressed('p') || input.wasPressed('escape')) app.paused = !app.paused;
    if (input.wasPressed('f')) app.openPhoto();
    // Tyre compound: 1 soft, 2 medium, 3 hard — fitted now on the grid,
    // queued for the next pit stop once racing.
    for (const compound of COMPOUNDS) {
      if (input.wasPressed(compound.key) && app.race) {
        chooseCompound(app.race.pitcrew, app.race, compound.id);
        app.save.compound = compound.id;
        app.persist();
        audio.click();
      }
    }
  } else if (app.screen === 'results' && input.wasPressed('f')) {
    app.openPhoto();
  } else if (input.wasPressed('escape')) {
    app.screen = 'title';
  }
  if (app.screen === 'title' && input.wasPressed('enter')) app.screen = 'cups';
}

function raceEvents() {
  const race = app.race;
  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    if (!kart) continue;
    switch (event.type) {
      case 'spin':
        particles.burst(kart.x, kart.y, '#ffd23e', 16, 220);
        if (kart.isPlayer) audio.spin();
        if (event.source?.isPlayer) app.raceFlags.sniper = true;
        break;
      case 'shieldpop':
        particles.burst(kart.x, kart.y, '#5ad8f0', 18, 200);
        if (kart.isPlayer) audio.shieldPop();
        break;
      case 'pickup':
        particles.burst(kart.x, kart.y, '#ffd23e', 10, 140);
        if (kart.isPlayer) audio.pickup();
        break;
      case 'pad':
        if (kart.isPlayer) audio.boost();
        break;
      case 'bump':
        if (event.a.isPlayer || event.b.isPlayer) audio.bump();
        break;
      case 'lap':
        audio.lap();
        break;
      case 'slipstream':
        app.raceFlags.slipstream = true;
        audio.boost();
        break;
      case 'eliminated':
        particles.burst(kart.x, kart.y, '#ff5a5a', 26, 260);
        break;
      case 'statement':
        particles.confetti(kart.x, kart.y);
        audio.boost();
        break;
      case 'pit-in':
        if (kart.isPlayer) audio.click();
        break;
      case 'pit-out':
        particles.burst(kart.x, kart.y, '#7ee787', 18, 200);
        if (kart.isPlayer) audio.boost();
        break;
      case 'story':
        if (kart.isPlayer) audio.pickup();
        break;
      case 'finish':
        if (kart.isPlayer) {
          particles.confetti(kart.x, kart.y);
          audio.fanfare();
        }
        break;
      default:
        break;
    }
  }
  // Drift tier-up chime for the player.
  const player = race.player;
  if (player.drifting && player.driftTier > (app.lastDriftTier ?? 0)) audio.driftTier(player.driftTier);
  app.lastDriftTier = player.drifting ? player.driftTier : 0;
  if (player.boostTime > 0 && !app.wasBoosting) audio.boost();
  app.wasBoosting = player.boostTime > 0;
}

function finishRaceIfDone() {
  const race = app.race;
  if (!race || race.phase !== 'finished' || app.raceFlags?.recorded) return;
  app.raceFlags.recorded = true;
  let cupWon = null;
  if (app.championship) {
    applyRaceToChampionship(app.championship, race);
    app.save.championship = app.championship;
  }
  app.newAchievements = recordRace(app.save, race, {
    slipstream: app.raceFlags.slipstream,
    sniper: app.raceFlags.sniper,
    cupWon,
  });
  if (race.mode === 'timetrial' && Number.isFinite(race.player.bestLap)) {
    try {
      const prev = app.save.bestLaps[race.track.id];
      if (!prev || race.player.bestLap <= prev) {
        localStorage.setItem(`driftline-ghost-${race.track.id}`,
          JSON.stringify(race.ghostRecording.filter((_, i) => i % 1 === 0).slice(0, 60 * 240)));
      }
    } catch { /* ghost is a bonus, never a blocker */ }
  }
  app.persist();
  audio.engineOff();
  setTimeout(() => { if (app.screen === 'race') app.screen = 'results'; }, app.shotMode ? 0 : 1600);
}

const STEP = 1 / 60;
let accumulator = 0;
let lastTimestamp = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  app.time += dt;
  handleKeys();
  app.buttons = [];

  const scaleX = canvas.width / VIEW_W;
  const scaleY = canvas.height / VIEW_H;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  if (app.photo && app.race) {
    // Time is frozen: draw the recorded moment with the real renderer,
    // then the viewfinder furniture over it. The live race waits.
    audio.engineOff();
    stepPhoto(app.photo, app.race.replay, dt);
    stepDirector(app.photo, app.race.replay, dt);
    const frame = frameAt(app.race.replay, app.photo.index);
    const replayRace = raceAtFrame(app.race, frame);
    drawRaceWorld(ctx, replayRace, photoCamera(app.photo, app.race.replay, app.race),
      particles, app.time);
    drawPhotoOverlay(ctx, app.photo, app.race.replay, app.race, VIEW_W, VIEW_H);
  } else if (app.screen === 'race' && app.race) {
    const race = app.race;
    if (!app.paused && !app.shotMode) {
      accumulator += dt;
      const drive = input.drive();
      while (accumulator >= STEP) {
        stepRace(race, drive, STEP);
        raceEvents();
        accumulator -= STEP;
      }
      particles.step(dt);
      finishRaceIfDone();
      // Countdown beeps.
      if (race.phase === 'countdown') {
        const n = Math.ceil(race.countdown - 0.2);
        if (n !== lastCountdownBeep && n >= 0) { audio.countdown(n === 0); lastCountdownBeep = n; }
      }
      const player = race.player;
      audio.engine(Math.min(1, Math.abs(player.speed) / 560), player.drifting, player.boostTime > 0);
    }
    // Camera: heading up, look ahead with speed, ease everything.
    const player = race.player;
    const targetZoom = app.cameraZoom ?? Math.max(0.78, 1.02 - Math.abs(player.speed) / 2600);
    const ahead = 90 + Math.abs(player.speed) * 0.16 + app.cameraLift;
    const tx = player.x + Math.cos(player.angle) * ahead;
    const ty = player.y + Math.sin(player.angle) * ahead;
    const targetAngle = -player.angle - Math.PI / 2;
    let angleDiff = targetAngle - camera.angle;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    const ease = app.shotMode ? 1 : Math.min(1, dt * 5.5);
    camera.x += (tx - camera.x) * ease;
    camera.y += (ty - camera.y) * ease;
    camera.angle += angleDiff * (app.shotMode ? 1 : Math.min(1, dt * 4.2));
    camera.zoom += (targetZoom - camera.zoom) * ease;
    if (app.shotMode) { camera.x = tx; camera.y = ty; camera.angle = targetAngle; camera.zoom = targetZoom; }
    drawRaceWorld(ctx, race, camera, particles, app.time);
    drawHud(ctx, app);
    if (app.paused) drawPause(ctx, app);
  } else if (app.screen === 'title') {
    audio.engineOff();
    drawTitle(ctx, app);
  } else if (app.screen === 'cups') {
    drawCupSelect(ctx, app);
  } else if (app.screen === 'tracks') {
    drawTrackSelect(ctx, app);
  } else if (app.screen === 'garage') {
    drawGarage(ctx, app);
  } else if (app.screen === 'help') {
    drawHelp(ctx, app);
  } else if (app.screen === 'results') {
    drawResults(ctx, app);
  } else if (app.screen === 'cupdone') {
    drawResults(ctx, app);
  }

  input.endFrame();
}

// Screenshot staging: ?shot=cover|grid|tracks|podium freezes a real moment.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  app.shotMode = true;
  app.time = 12.5;
  stageShot(shot, app);
  if (app.race) {
    const player = app.race.player;
    camera = {
      x: player.x + Math.cos(player.angle) * (90 + app.cameraLift),
      y: player.y + Math.sin(player.angle) * (90 + app.cameraLift),
      angle: -player.angle - Math.PI / 2,
      zoom: app.cameraZoom ?? 0.92,
    };
  }
}

requestAnimationFrame(frame);
