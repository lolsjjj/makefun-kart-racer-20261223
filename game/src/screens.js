// screens.js — everything that is not the track: the race HUD (position, lap,
// speed, item slot, minimap, standings, drift charge), title and mode menus,
// the 8-track select with cup progress, the garage, how-to-play, pause, and
// the podium ceremony. Buttons register themselves in app.buttons each frame;
// main.js routes clicks and keys to them.

import { VIEW_W, VIEW_H, roundRect, drawKart } from './render.js';
import { TRACKS, CUPS, SAMPLES } from './tracks.js';
import { PLAYER_COLORS, TIRES, ENGINES, SPOILERS, garageStats } from './racers.js';
import { ITEMS, itemById } from './items.js';
import { ACHIEVEMENTS } from './save.js';
import { CONTROLS_TEXT } from './input.js';
import { weatherLabel, weatherForecast } from './weather.js';
import { drawCommentary } from './commentary.js';
import { drawTelemetryPanel, drawReportCard } from './telemetry.js';
import { drawStoryRibbon, drawStoryCard, preRaceLines, drawSeasonJournal } from './story.js';
import { COMPOUNDS, drawPitPanel, drawPitStopOverlay, compoundPickerText, pitReportLines } from './pitcrew.js';
import { drawHighlightList } from './photomode.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function text(ctx, str, x, y, size, color = '#ffffff', align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, fill = 'rgba(14,16,30,0.88)') {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function button(app, ctx, x, y, w, h, label, action, opts = {}) {
  const hover = app.mouse.x >= x && app.mouse.x <= x + w && app.mouse.y >= y && app.mouse.y <= y + h;
  ctx.fillStyle = opts.primary ? (hover ? '#ffb347' : '#ff8c42') : hover ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.11)';
  roundRect(ctx, x, y, w, h, 13);
  ctx.fill();
  if (opts.selected) {
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size ?? 24, opts.primary ? '#2a1600' : '#ffffff');
  app.buttons.push({ x, y, w, h, action });
}

export function ordinal(n) {
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10]}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// ---------------------------------------------------------------- HUD ------
export function drawHud(ctx, app) {
  const race = app.race;
  const player = race.player;

  // Position + lap, top left, huge enough to read at thumbnail size.
  panel(ctx, 22, 20, 252, 118);
  text(ctx, ordinal(player.position), 92, 66, 62, '#ffd23e');
  text(ctx, `/ ${race.karts.length}`, 178, 78, 30, 'rgba(255,255,255,0.75)', 'left');
  const lapLabel = race.mode === 'elimination'
    ? `LAP ${player.lap}`
    : `LAP ${Math.min(player.lap, race.lapsTotal)}/${race.lapsTotal}`;
  text(ctx, lapLabel, 92, 116, 27, '#ffffff');
  text(ctx, formatTime(race.time), 196, 116, 24, 'rgba(255,255,255,0.8)');

  // Track + mode banner, top centre.
  panel(ctx, VIEW_W / 2 - 230, 20, 460, 54);
  const modeName = { gp: 'GRAND PRIX', quick: 'QUICK RACE', timetrial: 'TIME TRIAL', elimination: 'ELIMINATION' }[race.mode] ?? 'RACE';
  text(ctx, `${race.track.name}  ·  ${modeName}`, VIEW_W / 2, 48, 25, '#ffffff');

  // Weather badge under the banner: the sky's name and strength, so the
  // driver always knows why the kart steers the way it does right now.
  if (race.weather) {
    panel(ctx, VIEW_W / 2 - 190, 82, 380, 40, 'rgba(14,16,30,0.72)');
    text(ctx, weatherLabel(race.weather), VIEW_W / 2, 103, 20, '#bfe8ff');
  }

  // Standings strip under the position panel.
  panel(ctx, 22, 150, 252, 30 + Math.min(8, race.karts.length) * 27);
  text(ctx, 'STANDINGS', 40, 170, 17, 'rgba(255,255,255,0.65)', 'left');
  race.standings.slice(0, 8).forEach((kart, i) => {
    const y = 198 + i * 27;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(46, y, 8, 0, 7); ctx.fill();
    text(ctx, `${i + 1}. ${kart.name}${kart.eliminated ? ' ✕' : ''}`, 64, y + 1, 19,
      kart.isPlayer ? '#ffd23e' : '#ffffff', 'left', kart.isPlayer ? 'bold' : 'normal');
  });

  // Item slot, top right: icon, name and how to fire it.
  panel(ctx, VIEW_W - 300, 20, 278, 118);
  if (player.rouletteTime > 0) {
    const spinning = ITEMS[Math.floor(app.time * 14) % ITEMS.length];
    text(ctx, spinning.icon, VIEW_W - 222, 62, 52);
    text(ctx, '…', VIEW_W - 140, 66, 34, 'rgba(255,255,255,0.7)');
  } else if (player.item) {
    const item = itemById(player.item);
    ctx.fillStyle = item.color;
    roundRect(ctx, VIEW_W - 282, 36, 72, 72, 14);
    ctx.fill();
    text(ctx, item.icon, VIEW_W - 246, 74, 44);
    text(ctx, item.name, VIEW_W - 196, 58, 23, '#ffffff', 'left');
    text(ctx, 'Press E to use', VIEW_W - 196, 88, 19, 'rgba(255,255,255,0.7)', 'left', 'normal');
    if (player.queuedItem) text(ctx, `+ ${itemById(player.queuedItem).name} next`, VIEW_W - 196, 114, 17, '#ffd23e', 'left');
  } else {
    text(ctx, 'ITEM', VIEW_W - 161, 58, 21, 'rgba(255,255,255,0.55)');
    text(ctx, 'drive through a ? box', VIEW_W - 161, 92, 19, 'rgba(255,255,255,0.75)', 'center', 'normal');
  }
  if (player.shield) text(ctx, '🫧 shield up', VIEW_W - 161, 152, 20, '#5ad8f0');
  if (player.starTime > 0) text(ctx, `⭐ STAR ${player.starTime.toFixed(1)}s`, VIEW_W - 161, 152, 21, '#ffd23e');
  if (player.ghostTime > 0) text(ctx, `👻 ghost ${player.ghostTime.toFixed(1)}s`, VIEW_W - 161, 152, 20, '#e8f4ff');
  if (player.shrinkTime > 0) text(ctx, '🔔 shrunk!', VIEW_W - 161, 152, 21, '#ffb347');

  // Pit-wall telemetry under the standings: sector chips with purple
  // bests, live delta against your best lap, gaps and a speed trace.
  drawTelemetryPanel(ctx, race.telemetry, race, 22, 412, 252);

  // Rivalry ribbon under the weather badge: who the story is about,
  // the pass score against them, and how hot the feud is running.
  drawStoryRibbon(ctx, race.story, race, VIEW_W / 2 - 230, 128, 460);

  drawMinimap(ctx, app);

  // Tyre wear and pit strategy, under the minimap.
  drawPitPanel(ctx, race.pitcrew, race, VIEW_W - 300, 416, 278);

  // Speedometer + drift charge, bottom right.
  panel(ctx, VIEW_W - 300, VIEW_H - 150, 278, 128);
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  text(ctx, `${kmh}`, VIEW_W - 196, VIEW_H - 104, 58, player.boostTime > 0 ? '#ffb347' : '#ffffff');
  text(ctx, 'km/h', VIEW_W - 112, VIEW_H - 90, 22, 'rgba(255,255,255,0.7)', 'left');
  const charge = Math.min(1, player.driftCharge / 2.2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, VIEW_W - 282, VIEW_H - 58, 242, 17, 8);
  ctx.fill();
  const tierColors = ['#5ad8f0', '#5ad8f0', '#ffb347', '#ff5a9e'];
  ctx.fillStyle = tierColors[player.driftTier] ?? '#5ad8f0';
  if (charge > 0) { roundRect(ctx, VIEW_W - 282, VIEW_H - 58, 242 * charge, 17, 8); ctx.fill(); }
  text(ctx, player.drifting ? `DRIFT ${'●'.repeat(player.driftTier)}${'○'.repeat(3 - player.driftTier)} — release to boost!` : 'hold Shift in corners to charge drift',
    VIEW_W - 161, VIEW_H - 30, 16, 'rgba(255,255,255,0.8)', 'center', 'normal');
  if (player.slipstream > 0.1) {
    text(ctx, `SLIPSTREAM ${Math.round(player.slipstream * 100)}%`, VIEW_W - 161, VIEW_H - 168, 20, '#8ce6ff');
  }

  // Lap times, bottom left.
  panel(ctx, 22, VIEW_H - 150, 252, 128);
  text(ctx, 'LAP TIMES', 40, VIEW_H - 128, 17, 'rgba(255,255,255,0.65)', 'left');
  const best = app.save.bestLaps[race.track.id];
  text(ctx, `Best ever  ${formatTime(best ?? Infinity)}`, 40, VIEW_H - 100, 20, '#ffd23e', 'left');
  text(ctx, `Best race  ${formatTime(player.bestLap)}`, 40, VIEW_H - 72, 20, '#ffffff', 'left');
  text(ctx, `Last lap   ${formatTime(player.lapTimes.at(-1) ?? Infinity)}`, 40, VIEW_H - 44, 20, 'rgba(255,255,255,0.85)', 'left');

  // Event messages, centre, below the rivalry ribbon.
  const messageBase = race.mode === 'elimination' ? 238 : 196;
  const fresh = race.messages.filter((m) => race.time - m.time < 2.6).slice(-2);
  fresh.forEach((m, i) => {
    const alpha = Math.min(1, (2.6 - (race.time - m.time)) / 0.5);
    ctx.globalAlpha = alpha;
    text(ctx, m.text, VIEW_W / 2, messageBase + i * 44, 32, '#ffffff');
    ctx.globalAlpha = 1;
  });

  if (race.mode === 'elimination' && race.phase === 'racing') {
    const alive = race.karts.filter((k) => !k.eliminated).length;
    panel(ctx, VIEW_W / 2 - 190, 174, 380, 48, 'rgba(90,16,24,0.82)');
    text(ctx, `⏱ ${race.eliminationTimer.toFixed(1)}s — last place is out! (${alive} left)`,
      VIEW_W / 2, 199, 22, '#ffd9d9');
  }

  if (race.phase === 'countdown') {
    const n = Math.ceil(race.countdown - 0.2);
    ctx.fillStyle = 'rgba(8,10,20,0.35)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    text(ctx, race.track.name, VIEW_W / 2, 210, 54, '#ffffff');
    text(ctx, race.track.tagline, VIEW_W / 2, 258, 26, 'rgba(255,255,255,0.85)', 'center', 'normal');
    text(ctx, `Shortcut hidden somewhere: “${race.track.shortcutName}”`, VIEW_W / 2, 296, 22, '#ffd23e', 'center', 'normal');
    // The forecast, read before the lights: mood, grip cost, advice.
    weatherForecast(race.weather).forEach((line, i) => {
      text(ctx, line, VIEW_W / 2, 332 + i * 27, 20, '#bfe8ff', 'center', 'normal');
    });
    // The paddock talks before the lights: cup chapter, the marked
    // rival's greeting, and what the standings demand today.
    panel(ctx, VIEW_W / 2 - 310, 404, 620, 108, 'rgba(14,16,30,0.78)');
    const storyLines = preRaceLines(race.story, race, app.championship);
    storyLines.forEach((line, i) => {
      const lineY = 458 - (storyLines.length - 1) * 14 + i * 28;
      text(ctx, line, VIEW_W / 2, lineY, 18.5, i === 0 ? '#ffd23e' : '#ffffff', 'center', i === 0 ? 'bold' : 'normal');
    });
    text(ctx, n > 0 ? String(n) : 'GO!', VIEW_W / 2, 652, 110, n > 0 ? '#ffffff' : '#7ee787');
    text(ctx, compoundPickerText(race.pitcrew), VIEW_W / 2, 542, 22, '#ffd23e');
    text(ctx, '↑ accelerate · Shift drift · E item · F photo mode', VIEW_W / 2, 578, 25, 'rgba(255,255,255,0.9)');
  }
  if (race.time < 1.1 && race.phase === 'racing') {
    text(ctx, 'GO!', VIEW_W / 2, 430, 130, '#7ee787');
  }

  // Broadcast ticker, bottom centre: the booth calls overtakes, hits,
  // final laps and weather shifts as they happen.
  drawCommentary(ctx, race.commentary, race.time, VIEW_W, VIEW_H);

  // Parked in the pit box, the wheel-nut timing game takes the centre.
  drawPitStopOverlay(ctx, race.pitcrew, race, VIEW_W, VIEW_H);
}

function drawMinimap(ctx, app) {
  const race = app.race;
  const track = race.track;
  const boxX = VIEW_W - 300;
  const boxY = 168;
  const boxW = 278;
  const boxH = 238;
  panel(ctx, boxX, boxY, boxW, boxH, 'rgba(14,16,30,0.66)');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min((boxW - 36) / (maxX - minX), (boxH - 36) / (maxY - minY));
  const ox = boxX + boxW / 2 - ((minX + maxX) / 2) * scale;
  const oy = boxY + boxH / 2 - ((minY + maxY) / 2) * scale;
  const px = (x) => ox + x * scale;
  const py = (y) => oy + y * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 11;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 6) {
    const s = track.samples[i % SAMPLES];
    if (i === 0) ctx.moveTo(px(s.x), py(s.y)); else ctx.lineTo(px(s.x), py(s.y));
  }
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = track.theme.accent;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  // Finish tick.
  const s0 = track.samples[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px(s0.x) - 3, py(s0.y) - 9, 6, 18);
  for (const kart of race.karts) {
    if (kart.eliminated) continue;
    ctx.fillStyle = kart.isPlayer ? '#ffd23e' : kart.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px(kart.x), py(kart.y), kart.isPlayer ? 7 : 5, 0, 7);
    ctx.fill(); ctx.stroke();
  }
  text(ctx, 'MAP', boxX + 16, boxY + 18, 15, 'rgba(255,255,255,0.6)', 'left');
}

// ------------------------------------------------------------- menus -------
export function drawBackdrop(ctx, app) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#1c2340');
  grad.addColorStop(0.55, '#2c2a55');
  grad.addColorStop(1, '#4a2a55');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Drifting confetti dots and a chequered strip along the bottom.
  for (let i = 0; i < 70; i++) {
    const x = ((i * 173 + app.time * (14 + (i % 5) * 6)) % (VIEW_W + 40)) - 20;
    const y = (i * 97) % VIEW_H;
    ctx.fillStyle = ['rgba(255,210,62,0.5)', 'rgba(90,216,240,0.45)', 'rgba(255,90,158,0.45)'][i % 3];
    ctx.beginPath(); ctx.arc(x, y, 3 + (i % 4), 0, 7); ctx.fill();
  }
  for (let i = 0; i < 32; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? '#14141c' : '#f2f2f2';
      ctx.fillRect(i * 40, VIEW_H - 40 + j * 20, 40, 20);
    }
  }
}

export function drawTitle(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, '🏁', VIEW_W / 2, 108, 64);
  text(ctx, 'DRIFTLINE GP', VIEW_W / 2, 196, 96, '#ffd23e');
  text(ctx, 'Hold every drift to charge the boost that steals first place', VIEW_W / 2, 262, 30, '#ffffff');
  text(ctx, '8 tracks · 12 rivals · 10 items · 3 modes · 2 cups · 12 achievements', VIEW_W / 2, 306, 24, 'rgba(255,255,255,0.85)');
  const bx = VIEW_W / 2 - 210;
  button(app, ctx, bx, 352, 420, 64, '🏆  Grand Prix — 2 cups, 8 rounds', () => app.startCupFlow(), { primary: true, size: 25 });
  button(app, ctx, bx, 432, 420, 58, '🏎  Quick Race / Time Trial / Elimination', () => { app.screen = 'tracks'; app.pendingMode = 'quick'; }, { size: 22 });
  button(app, ctx, bx, 506, 204, 56, '🔧  Garage', () => { app.screen = 'garage'; });
  button(app, ctx, bx + 216, 506, 204, 56, '❓  How to Play', () => { app.screen = 'help'; });
  const s = app.save.stats;
  text(ctx, `Races ${s.races} · Wins ${s.wins} · Podiums ${s.podiums} · Trophies ${app.save.trophies.length}/2 · Achievements ${app.save.achievements.length}/${ACHIEVEMENTS.length}`,
    VIEW_W / 2, 622, 22, 'rgba(255,255,255,0.85)');
  // The season so far: marked nemesis, collected milestones, and the
  // two systems waiting inside every race.
  const storySave = app.save.story ?? {};
  const nemesis = storySave.nemesisId
    ? `📖 Nemesis: ${storySave.nemesisId[0].toUpperCase()}${storySave.nemesisId.slice(1)} · ${storySave.milestones?.length ?? 0} story milestones`
    : '📖 No nemesis yet — race close, make it personal';
  text(ctx, `${nemesis} · 🔧 pit strategy · 📸 photo mode (F)`, VIEW_W / 2, 656, 21, '#ffd23e');
  text(ctx, '↑ drive · ←→ steer · Shift drift · E item · mouse works too', VIEW_W / 2, 692, 21, 'rgba(255,255,255,0.65)', 'center', 'normal');
}

export function drawTrackSelect(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, 'CHOOSE YOUR CIRCUIT', VIEW_W / 2, 62, 46, '#ffd23e');
  // Mode tabs.
  const modes = [['quick', '🏎 Quick Race'], ['timetrial', '⏱ Time Trial'], ['elimination', '💀 Elimination']];
  modes.forEach(([mode, label], i) => {
    button(app, ctx, VIEW_W / 2 - 420 + i * 288, 100, 272, 52, label,
      () => { app.pendingMode = mode; }, { selected: app.pendingMode === mode, size: 23 });
  });
  TRACKS.forEach((track, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 46 + col * 302;
    const y = 176 + row * 252;
    const w = 282;
    const h = 232;
    const hover = app.mouse.x >= x && app.mouse.x <= x + w && app.mouse.y >= y && app.mouse.y <= y + h;
    panel(ctx, x, y, w, h, hover ? 'rgba(30,34,60,0.92)' : 'rgba(14,16,30,0.82)');
    if (hover) { ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3.5; roundRect(ctx, x, y, w, h, 16); ctx.stroke(); }
    drawTrackOutline(ctx, track, x + 16, y + 12, w - 32, 118);
    text(ctx, track.name, x + w / 2, y + 152, 24, '#ffffff');
    text(ctx, track.tagline, x + w / 2, y + 180, 14.5, 'rgba(255,255,255,0.75)', 'center', 'normal');
    const best = app.save.bestLaps[track.id];
    const cup = CUPS.find((c) => c.tracks.includes(track.id));
    text(ctx, `${cup.name} · ${track.laps} laps · best ${formatTime(best ?? Infinity)}`, x + w / 2, y + 206, 17, '#ffd23e');
    app.buttons.push({ x, y, w, h, action: () => app.startRace(track.id, app.pendingMode) });
  });
  button(app, ctx, 46, VIEW_H - 108, 180, 54, '← Back', () => { app.screen = 'title'; });
  if (app.championship) {
    text(ctx, `Championship in progress: ${app.championship.cupName}, round ${app.championship.round + 1} of 4`,
      VIEW_W / 2 + 90, VIEW_H - 80, 22, '#7ee787');
  }
}

function drawTrackOutline(ctx, track, x, y, w, h) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY)) * 0.92;
  const ox = x + w / 2 - ((minX + maxX) / 2) * scale;
  const oy = y + h / 2 - ((minY + maxY) / 2) * scale;
  ctx.fillStyle = track.theme.ground;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = track.theme.road;
  ctx.lineWidth = 13;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 6) {
    const s = track.samples[i % SAMPLES];
    if (i === 0) ctx.moveTo(ox + s.x * scale, oy + s.y * scale);
    else ctx.lineTo(ox + s.x * scale, oy + s.y * scale);
  }
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = track.theme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Shortcut dashed, finish dot.
  const sc = track.shortcut;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(ox + sc.ax * scale, oy + sc.ay * scale);
  ctx.lineTo(ox + sc.bx * scale, oy + sc.by * scale);
  ctx.stroke();
  ctx.setLineDash([]);
  const s0 = track.samples[0];
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ox + s0.x * scale, oy + s0.y * scale, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#14141c';
  ctx.beginPath(); ctx.arc(ox + s0.x * scale, oy + s0.y * scale, 3, 0, 7); ctx.fill();
}

export function drawGarage(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, '🔧  THE GARAGE', VIEW_W / 2, 64, 46, '#ffd23e');
  const garage = app.save.garage;
  const color = PLAYER_COLORS[garage.color];
  // Big preview kart, slowly turning.
  panel(ctx, 70, 130, 470, 420);
  const preview = {
    x: 305, y: 320, angle: Math.sin(app.time * 0.7) * 0.5 - Math.PI / 2,
    color: color.color, dark: color.dark, isPlayer: false, name: '',
    steerVisual: Math.sin(app.time * 1.4) * 0.7, boostTime: 0, drifting: false,
    driftTier: 0, slipstream: 0, shield: false, ghostTime: 0, starTime: 0,
    shrinkTime: 0, eliminated: false, speed: 0, aiSeed: 3,
  };
  ctx.save();
  ctx.translate(305, 320);
  ctx.scale(2.6, 2.6);
  ctx.translate(-305, -320);
  drawKart(ctx, preview, app.time, 0);
  ctx.restore();
  text(ctx, color.name, 305, 512, 27, '#ffffff');
  const stats = garageStats(garage);
  const bars = [
    ['Top speed', stats.topSpeed], ['Acceleration', stats.accel],
    ['Grip', stats.grip], ['Drift charge', stats.driftCharge],
  ];
  bars.forEach(([label, value], i) => {
    const y = 584 + i * 40;
    text(ctx, label, 96, y, 20, 'rgba(255,255,255,0.85)', 'left');
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, 270, y - 9, 240, 18, 9); ctx.fill();
    ctx.fillStyle = '#ffd23e';
    roundRect(ctx, 270, y - 9, Math.max(8, Math.min(240, (value - 0.8) / 0.45 * 240)), 18, 9); ctx.fill();
  });

  // Colour swatches.
  text(ctx, 'Paint', 610, 152, 24, '#ffffff', 'left');
  PLAYER_COLORS.forEach((c, i) => {
    const x = 610 + i * 72;
    ctx.fillStyle = c.color;
    roundRect(ctx, x, 176, 60, 48, 11);
    ctx.fill();
    if (garage.color === i) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke(); }
    app.buttons.push({ x, y: 176, w: 60, h: 48, action: () => { garage.color = i; app.persist(); } });
  });

  const groups = [
    ['Tires', TIRES, 'tire', 262],
    ['Engine', ENGINES, 'engine', 402],
    ['Spoiler', SPOILERS, 'spoiler', 542],
  ];
  for (const [label, options, key, y] of groups) {
    text(ctx, label, 610, y, 24, '#ffffff', 'left');
    options.forEach((opt, i) => {
      const x = 610 + i * 200;
      button(app, ctx, x, y + 22, 188, 62, opt.name, () => { garage[key] = opt.id; app.persist(); },
        { selected: garage[key] === opt.id, size: 21 });
      text(ctx, opt.blurb, x + 94, y + 104, 15, 'rgba(255,255,255,0.7)', 'center', 'normal');
    });
  }
  // Starting tyre compound: soft bites and fades, hard lasts, medium
  // splits it. Changeable again on the countdown screen and in the pits.
  text(ctx, '🔧 Starting tyres', 430, VIEW_H - 132, 21, '#ffffff', 'left');
  COMPOUNDS.forEach((compound, i) => {
    button(app, ctx, 430 + i * 150, VIEW_H - 112, 140, 50,
      `${compound.key} ${compound.name}`,
      () => { app.save.compound = compound.id; app.persist(); },
      { selected: (app.save.compound ?? 'medium') === compound.id, size: 20 });
  });
  button(app, ctx, 70, VIEW_H - 108, 180, 54, '← Back', () => { app.screen = 'title'; });
  button(app, ctx, VIEW_W - 330, VIEW_H - 108, 260, 54, '🏎  Race!', () => { app.screen = 'tracks'; }, { primary: true });
}

export function drawHelp(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, 'HOW TO PLAY', VIEW_W / 2, 76, 48, '#ffd23e');
  panel(ctx, 190, 126, 900, 300);
  CONTROLS_TEXT.forEach((line, i) => {
    text(ctx, line, VIEW_W / 2, 166 + i * 44, 24, '#ffffff', 'center', i >= 4 ? 'bold' : 'normal');
  });
  text(ctx, 'THE 10 ITEMS — drive through a ? box, press E', VIEW_W / 2, 478, 27, '#ffd23e');
  ITEMS.forEach((item, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = 120 + col * 212;
    const y = 522 + row * 92;
    panel(ctx, x, y, 200, 80, 'rgba(14,16,30,0.66)');
    text(ctx, item.icon, x + 34, y + 40, 36);
    text(ctx, item.name, x + 66, y + 28, 18, '#ffffff', 'left');
    text(ctx, item.blurb, x + 66, y + 54, 13.5, 'rgba(255,255,255,0.72)', 'left', 'normal');
  });
  button(app, ctx, VIEW_W / 2 - 110, VIEW_H - 108, 220, 54, '← Back', () => { app.screen = 'title'; });
}

export function drawCupSelect(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, '🏆  GRAND PRIX', VIEW_W / 2, 110, 56, '#ffd23e');
  text(ctx, 'Four rounds, championship points, one trophy. Finish the cup to keep it.', VIEW_W / 2, 168, 25, '#ffffff');
  CUPS.forEach((cup, i) => {
    const x = 150 + i * 520;
    const y = 220;
    const w = 460;
    const h = 380;
    panel(ctx, x, y, w, h);
    const won = app.save.trophies.includes(cup.id);
    text(ctx, `${won ? '🏆' : '🏁'}  ${cup.name}`, x + w / 2, y + 52, 36, won ? '#ffd23e' : '#ffffff');
    cup.tracks.forEach((trackId, round) => {
      const track = TRACKS.find((t) => t.id === trackId);
      text(ctx, `Round ${round + 1} — ${track.name}`, x + w / 2, y + 118 + round * 46, 24, 'rgba(255,255,255,0.92)');
    });
    button(app, ctx, x + 60, y + 308, w - 120, 56, `Start ${cup.name}`, () => app.startCup(cup.id),
      { primary: true, size: 24 });
  });
  // The season journal under the cups: who owes you a result.
  drawSeasonJournal(ctx, app.save.story, 150, 606, VIEW_W - 300);
  button(app, ctx, 46, VIEW_H - 108, 180, 54, '← Back', () => { app.screen = 'title'; });
}

// ------------------------------------------------------------- podium ------
export function drawResults(ctx, app) {
  drawBackdrop(ctx, app);
  const race = app.race;
  const player = race.player;
  const title = race.mode === 'elimination'
    ? (player.position === 1 ? '🏆 LAST KART STANDING!' : `Eliminated — ${ordinal(player.position)} place`)
    : player.position === 1 ? '🏆 YOU WIN!' : `${ordinal(player.position)} place`;
  text(ctx, title, VIEW_W / 2, 62, 54, player.position === 1 ? '#ffd23e' : '#ffffff');
  // The morning headline: what the rivalry made of this race, and the
  // marked rival's verdict on it.
  drawStoryCard(ctx, race.story, race, VIEW_W / 2 - 350, 104, 700);

  // Pit-wall report card, left column: grade, purple sectors, drift
  // accounting and the one coaching tip for the next race.
  drawReportCard(ctx, race.telemetry, race, 22, 152, 292);

  // Podium steps with the top three karts.
  const podium = race.standings.slice(0, 3);
  const spots = [
    { x: VIEW_W / 2, h: 150, label: '1' },
    { x: VIEW_W / 2 - 230, h: 104, label: '2' },
    { x: VIEW_W / 2 + 230, h: 74, label: '3' },
  ];
  const baseY = 500;
  podium.forEach((kart, i) => {
    const spot = spots[i];
    ctx.fillStyle = ['#ffd23e', '#c8ccd8', '#d89a5a'][i];
    roundRect(ctx, spot.x - 92, baseY - spot.h, 184, spot.h, 10);
    ctx.fill();
    text(ctx, spot.label, spot.x, baseY - spot.h / 2, 54, 'rgba(20,16,0,0.55)');
    const preview = { ...kart, x: spot.x, y: baseY - spot.h - 44, angle: -Math.PI / 2, boostTime: 0, drifting: false, shield: false, ghostTime: 0, starTime: 0, hideName: true, shrinkTime: 0, slipstream: 0, steerVisual: 0, isPlayer: false };
    ctx.save();
    ctx.translate(spot.x, baseY - spot.h - 44);
    ctx.scale(1.7, 1.7);
    ctx.translate(-spot.x, -(baseY - spot.h - 44));
    drawKart(ctx, preview, app.time, 0);
    ctx.restore();
    if (i === 0) text(ctx, '🏆', spot.x, baseY - spot.h - 128, 52);
    text(ctx, kart.name, spot.x, baseY + 30, 26, kart.isPlayer ? '#ffd23e' : '#ffffff');
    text(ctx, kart.finishTime ? formatTime(kart.finishTime) : '—', spot.x, baseY + 62, 20, 'rgba(255,255,255,0.8)');
  });

  // Full standings, right side.
  panel(ctx, VIEW_W - 330, 160, 292, 44 + race.standings.length * 30);
  text(ctx, app.championship ? 'CHAMPIONSHIP POINTS' : 'FINAL STANDINGS', VIEW_W - 184, 186, 19, '#ffd23e');
  race.standings.forEach((kart, i) => {
    const y = 222 + i * 30;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(VIEW_W - 298, y, 8, 0, 7); ctx.fill();
    const points = app.championship ? `  ${app.championship.points[kart.id] ?? 0} pts` : '';
    text(ctx, `${i + 1}. ${kart.name}${points}`, VIEW_W - 278, y + 1, 20,
      kart.isPlayer ? '#ffd23e' : '#ffffff', 'left', kart.isPlayer ? 'bold' : 'normal');
  });

  if (app.newAchievements?.length) {
    text(ctx, `★ Achievement unlocked: ${app.newAchievements.map((a) => a.name).join(' · ')}`,
      VIEW_W / 2, 606, 23, '#7ee787');
  }
  // Tyre strategy verdict, under the report card.
  const pitRows = pitReportLines(race.pitcrew, race);
  const pitLine = pitRows.length
    ? `🔧 ${pitRows[0][1]} · ${pitRows[1][1]}`
    : '';
  text(ctx, pitLine, 22, 640, 16.5, 'rgba(255,255,255,0.85)', 'left', 'normal');

  const bx = VIEW_W / 2 - 450;
  if (app.championship && app.championship.round < 4) {
    button(app, ctx, bx, 656, 360, 62, `▶  Next round (${app.championship.round + 1} of 4)`,
      () => app.nextCupRound(), { primary: true, size: 24 });
  } else if (app.championship) {
    button(app, ctx, bx, 656, 360, 62, '🏆  Cup ceremony', () => app.finishCup(), { primary: true, size: 24 });
  } else {
    button(app, ctx, bx, 656, 360, 62, '↻  Race again', () => app.startRace(race.track.id, race.mode), { primary: true, size: 24 });
  }
  const highlightCount = race.replay?.highlights.length ?? 0;
  button(app, ctx, bx + 376, 656, 280, 62,
    `📸  Photo mode${highlightCount ? ` (${highlightCount})` : ''}`,
    () => app.openPhoto(), { size: 23 });
  button(app, ctx, bx + 672, 656, 228, 62, '🏁  Tracks', () => { app.screen = 'tracks'; }, { size: 24 });
}

export function drawPause(ctx, app) {
  ctx.fillStyle = 'rgba(8,10,20,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, '⏸  PAUSED', VIEW_W / 2, 250, 58, '#ffffff');
  const bx = VIEW_W / 2 - 190;
  button(app, ctx, bx, 330, 380, 60, '▶  Resume', () => { app.paused = false; }, { primary: true });
  button(app, ctx, bx, 408, 380, 60, '↻  Restart race', () => app.startRace(app.race.track.id, app.race.mode));
  button(app, ctx, bx, 486, 380, 60, '🏁  Quit to menu', () => { app.screen = 'title'; app.paused = false; });
  // The reel so far, and the door into it.
  if (app.race?.replay?.frames.length) {
    drawHighlightList(ctx, app.race.replay, bx, 584, 380, 4);
    button(app, ctx, bx + 400, 584, 240, 54, '📸  Photo mode', () => app.openPhoto(), { size: 22 });
  }
}
