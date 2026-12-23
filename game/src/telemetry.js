// telemetry.js — the numbers behind the drive, for DRIFTLINE GP.
// Author: lolsjjj.
//
// The HUD answers "where am I?". This file answers the better questions:
// where did the lap time go, am I quicker than my best self at this exact
// corner, how many seconds is the kart ahead really worth, and what one
// habit should change before the next race?
//
// Method, in brief:
//   * The lap is cut into three equal sectors by track progress. Each
//     sector keeps its best time of the race; a sector that beats its own
//     record flashes purple, the way timing screens have always said
//     "that was the fastest anyone has done this bit".
//   * While a lap runs, elapsed time is noted into sixty progress
//     buckets. When the lap ends up the best so far, that bucket table
//     becomes the pace reference, and the live delta is simply "my clock
//     now minus my best clock at this same bucket".
//   * Gaps to neighbours are progress differences converted to seconds
//     at the trailing kart's speed, floored so a parked kart cannot
//     produce an infinite gap.
//   * Everything else — drifts banked by tier, offroad trips, spins,
//     overtakes, items — is counted from the same state and events the
//     simulation emits. No parallel model, no invented figures.
//
// race.js steps this once per tick; screens.js asks it to draw.

const SECTOR_COUNT = 3;
const PACE_BUCKETS = 60;
const TRACE_LIMIT = 180; // speed samples kept for the sparkline
const TRACE_EVERY = 1 / 15; // seconds between speed samples
const KMH_PER_UNIT = 0.42; // world units/s -> the km/h the HUD quotes
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function createTelemetry() {
  return {
    // Sector clockwork.
    sectorNow: 0,
    sectorOpenedAt: 0,
    sectorThisLap: [null, null, null],
    sectorLastLap: [null, null, null],
    bestSectors: [Infinity, Infinity, Infinity],
    sectorFlash: null,
    // Best-lap pace reference and the live delta against it.
    paceTable: null,
    paceDraft: [],
    paceBestLap: Infinity,
    delta: null,
    // Neighbour gaps in seconds.
    gapAhead: null,
    gapBehind: null,
    gapToLeader: null,
    // Speed history and extremes.
    speedTrace: [],
    traceClock: 0,
    peakSpeed: 0,
    speedSum: 0,
    speedSamples: 0,
    // Drift ledger.
    sidewaysSeconds: 0,
    driftsFinished: 0,
    tierBanked: [0, 0, 0, 0],
    boostSeconds: 0,
    slipstreamCount: 0,
    holdingDrift: false,
    bestTierThisDrift: 0,
    // Position ledger, sampled once a second (see stepTelemetry).
    placesGained: 0,
    placesLost: 0,
    positionClock: 0,
    positionBefore: null,
    highestPlace: 13,
    lowestPlace: 1,
    // Mistakes and economy.
    offroadSeconds: 0,
    offroadTrips: 0,
    offroadStreak: 0,
    countedThisTrip: false,
    spinCount: 0,
    boxesTaken: 0,
    itemsFired: 0,
    hitsScored: 0,
    shortcutEntries: 0,
    wasOnShortcut: false,
    lapsCounted: 0,
  };
}

function sectorAt(virtualIndex, samples) {
  const wrapped = ((virtualIndex % samples) + samples) % samples;
  return Math.min(SECTOR_COUNT - 1, Math.floor((wrapped / samples) * SECTOR_COUNT));
}

function secondsBetween(behind, ahead, unitsPerSample) {
  const samplesApart = ahead.totalProgress - behind.totalProgress;
  if (samplesApart <= 0) return 0;
  const closingSpeed = Math.max(90, Math.abs(behind.speed));
  return (samplesApart * unitsPerSample) / closingSpeed;
}

function closePaceLap(t, player) {
  const lapJustDone = player.lapTimes.at(-1);
  if (lapJustDone !== undefined && lapJustDone < t.paceBestLap) {
    t.paceBestLap = lapJustDone;
    t.paceTable = [...t.paceDraft];
  }
  t.paceDraft = [];
}

function stepSectors(t, race, samples) {
  const player = race.player;
  const sector = sectorAt(player.virtualIndex ?? 0, samples);
  if (sector === t.sectorNow) return;
  const steppedForward = sector === (t.sectorNow + 1) % SECTOR_COUNT;
  if (!steppedForward) {
    // Rocking back over a sector line while fighting for a place: follow
    // the kart, keep the clock, mint no impossible splits.
    t.sectorNow = sector;
    return;
  }
  const split = race.time - t.sectorOpenedAt;
  const closedSector = t.sectorNow;
  if (split > 3 && player.lap >= 1) {
    t.sectorThisLap[closedSector] = split;
    const recordBefore = t.bestSectors[closedSector];
    const isPurple = split < recordBefore;
    if (isPurple) t.bestSectors[closedSector] = split;
    t.sectorFlash = {
      sector: closedSector,
      at: race.time,
      split,
      againstRecord: Number.isFinite(recordBefore) ? split - recordBefore : 0,
      purple: isPurple,
    };
  }
  if (closedSector === SECTOR_COUNT - 1 && sector === 0) {
    t.sectorLastLap = [...t.sectorThisLap];
    t.sectorThisLap = [null, null, null];
    t.lapsCounted += 1;
    closePaceLap(t, player);
  }
  t.sectorNow = sector;
  t.sectorOpenedAt = race.time;
}

function stepPace(t, race, samples) {
  const player = race.player;
  const lapElapsed = race.time - player.lapStartTime;
  const bucket = Math.floor((((player.virtualIndex ?? 0) % samples) / samples) * PACE_BUCKETS);
  if (t.paceDraft.length <= bucket) t.paceDraft[bucket] = lapElapsed;
  const reference = t.paceTable?.[bucket];
  t.delta = reference !== undefined && player.lap > 1 ? lapElapsed - reference : null;
}

function stepGaps(t, race, unitsPerSample) {
  const order = race.standings;
  const mine = order.indexOf(race.player);
  t.gapAhead = mine > 0 ? secondsBetween(race.player, order[mine - 1], unitsPerSample) : null;
  t.gapBehind = mine >= 0 && mine < order.length - 1
    ? secondsBetween(order[mine + 1], race.player, unitsPerSample)
    : null;
  t.gapToLeader = mine > 0 ? secondsBetween(race.player, order[0], unitsPerSample) : 0;
}

function stepSpeed(t, race, dt) {
  const speed = Math.abs(race.player.speed);
  t.traceClock -= dt;
  if (t.traceClock <= 0) {
    t.traceClock = TRACE_EVERY;
    t.speedTrace.push(speed);
    if (t.speedTrace.length > TRACE_LIMIT) t.speedTrace.shift();
  }
  t.peakSpeed = Math.max(t.peakSpeed, speed);
  if (speed > 20) {
    t.speedSum += speed;
    t.speedSamples += 1;
  }
}

function stepDriftLedger(t, race, dt) {
  const player = race.player;
  if (player.drifting) {
    t.sidewaysSeconds += dt;
    t.holdingDrift = true;
    t.bestTierThisDrift = Math.max(t.bestTierThisDrift, player.driftTier);
  } else if (t.holdingDrift) {
    t.holdingDrift = false;
    t.driftsFinished += 1;
    if (t.bestTierThisDrift > 0) t.tierBanked[t.bestTierThisDrift] += 1;
    t.bestTierThisDrift = 0;
  }
  if (player.boostTime > 0) t.boostSeconds += dt;
}

function stepPositionLedger(t, race, dt) {
  const player = race.player;
  t.positionClock -= dt;
  if (t.positionClock <= 0) {
    t.positionClock = 1;
    // Once a second, not once a tick: wheel-to-wheel flicker across a
    // corner should not inflate the overtake count.
    if (t.positionBefore !== null && player.position !== t.positionBefore) {
      if (player.position < t.positionBefore) {
        t.placesGained += t.positionBefore - player.position;
      } else {
        t.placesLost += player.position - t.positionBefore;
      }
    }
    t.positionBefore = player.position;
  }
  t.highestPlace = Math.min(t.highestPlace, player.position);
  t.lowestPlace = Math.max(t.lowestPlace, player.position);
}

function stepMistakes(t, race, dt) {
  const player = race.player;
  if (player.surface === 'offroad') {
    t.offroadSeconds += dt;
    t.offroadStreak += dt;
    // Clipping a kerb is driving; living out there for 0.4 s is a trip.
    if (t.offroadStreak >= 0.4 && !t.countedThisTrip) {
      t.offroadTrips += 1;
      t.countedThisTrip = true;
    }
  } else {
    t.offroadStreak = 0;
    t.countedThisTrip = false;
  }
  if (player.onShortcut && !t.wasOnShortcut) t.shortcutEntries += 1;
  t.wasOnShortcut = player.onShortcut;

  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    if (event.type === 'spin' && kart?.isPlayer) t.spinCount += 1;
    if (event.type === 'spin' && event.source?.isPlayer) t.hitsScored += 1;
    if (event.type === 'pickup' && kart?.isPlayer) t.boxesTaken += 1;
    if (event.type === 'slipstream' && kart?.isPlayer) t.slipstreamCount += 1;
  }
  t.itemsFired = player.itemsUsed;
}

// Advance every ledger by one fixed step. `samples` is the circuit's
// sample count and `trackLength` its length in world units; together
// they convert progress differences into honest seconds.
export function stepTelemetry(t, race, dt, samples, trackLength) {
  if (!t || !race || race.phase !== 'racing') return;
  const unitsPerSample = trackLength / samples;
  stepSectors(t, race, samples);
  stepPace(t, race, samples);
  stepGaps(t, race, unitsPerSample);
  stepSpeed(t, race, dt);
  stepDriftLedger(t, race, dt);
  stepPositionLedger(t, race, dt);
  stepMistakes(t, race, dt);
}

// The lap your purple sectors promise, if you ever string them together.
export function theoreticalBest(t) {
  if (t.bestSectors.some((s) => !Number.isFinite(s))) return Infinity;
  return t.bestSectors.reduce((sum, s) => sum + s, 0);
}

export function averageSpeed(t) {
  return t.speedSamples ? t.speedSum / t.speedSamples : 0;
}

// Letter grade for the drive: finishing place does most of the talking,
// drift craft and overtakes add style marks, spins and offroad trips
// take them away. A clean win is an S, and should be.
export function gradeDrive(t, race) {
  const place = race.player.position;
  let score = Math.max(0, 14 - place) * 6;
  score += Math.min(12, t.tierBanked[3] * 3 + t.tierBanked[2] * 1.5);
  score += Math.min(8, t.placesGained * 1.2);
  score += Math.min(6, t.hitsScored * 2);
  score -= t.spinCount * 7;
  score -= Math.min(12, t.offroadTrips * 1.6);
  if (place === 1 && t.spinCount === 0) score += 8;
  const grade = score >= 92 ? 'S'
    : score >= 74 ? 'A'
      : score >= 54 ? 'B'
        : score >= 36 ? 'C' : 'D';
  return { grade, score: Math.round(score) };
}

// One sentence of coaching: the biggest leak in this drive, named.
// Ordered by how much time each habit actually costs.
export function coachingTip(t, race) {
  const player = race.player;
  if (t.spinCount >= 2) {
    return 'Two spins is the whole story — keep the bubble shield for the pack, not the straight.';
  }
  if (t.offroadTrips >= 5) {
    return `${t.offroadTrips} trips off the road. Brake before the apex and the lap comes to you.`;
  }
  if (t.tierBanked[3] === 0 && t.driftsFinished >= 4) {
    return 'No pink-spark drifts banked — hold each slide one beat longer before you let go.';
  }
  if (t.slipstreamCount === 0 && race.mode !== 'timetrial') {
    return 'No slipstream bursts: sit in a rival\'s tow for a full second, then take the place.';
  }
  if (!race.playerShortcutTaken && race.mode !== 'timetrial') {
    return `${race.track.shortcutName} went unused — drifted cleanly it is the fastest way round.`;
  }
  const promise = theoreticalBest(t);
  if (Number.isFinite(promise) && Number.isFinite(player.bestLap)
      && player.bestLap - promise > 1.2) {
    return `Your purple sectors promise ${(player.bestLap - promise).toFixed(1)}s more. One clean lap cashes it.`;
  }
  if (player.position === 1) return 'A champion\'s drive. The crown defence starts next round.';
  return 'Tidy and quick — now release drifts earlier and hunt the kart ahead.';
}

function clock(seconds) {
  return Number.isFinite(seconds) ? seconds.toFixed(2) : '--.--';
}

// Label/value rows for the results-screen report card, pre-formatted.
export function reportLines(t, race) {
  const player = race.player;
  const promise = theoreticalBest(t);
  const banked = t.tierBanked[1] + t.tierBanked[2] + t.tierBanked[3];
  return [
    ['Drive grade', gradeDrive(t, race).grade],
    ['Best lap', `${clock(player.bestLap)}s`],
    ['Purple-sector lap', Number.isFinite(promise) ? `${promise.toFixed(2)}s` : '—'],
    ['Sectors (best)', t.bestSectors
      .map((s) => (Number.isFinite(s) ? s.toFixed(1) : '—')).join(' · ')],
    ['Top speed', `${Math.round(t.peakSpeed * KMH_PER_UNIT)} km/h`],
    ['Average speed', `${Math.round(averageSpeed(t) * KMH_PER_UNIT)} km/h`],
    ['Drifts banked', `${banked} (pink ×${t.tierBanked[3]})`],
    ['Time sideways', `${t.sidewaysSeconds.toFixed(1)}s`],
    ['Overtakes', `${t.placesGained} / ${t.placesLost}`],
    ['Items', `${t.itemsFired} used · ${t.hitsScored} hits`],
    ['Offroad', `${t.offroadTrips} trips · ${t.offroadSeconds.toFixed(1)}s`],
    ['Spins', `${t.spinCount}`],
  ];
}

function roundedPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function signedDelta(delta) {
  const sign = delta <= 0 ? '−' : '+';
  return `${sign}${Math.abs(delta).toFixed(2)}`;
}

// HUD mini-panel: sector chips (purple = your best), live delta against
// best-lap pace, gaps in seconds, and the speed sparkline.
export function drawTelemetryPanel(ctx, t, race, x, y, w) {
  if (!t) return;
  const h = 118;
  ctx.fillStyle = 'rgba(14,16,30,0.88)';
  roundedPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('TELEMETRY', x + 16, y + 18);

  if (t.delta !== null) {
    ctx.fillStyle = t.delta <= 0 ? '#7ee787' : '#ff8c7a';
    ctx.font = `bold 20px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`Δ ${signedDelta(t.delta)}`, x + w - 16, y + 19);
    ctx.textAlign = 'left';
  }

  const chipW = (w - 40) / SECTOR_COUNT;
  for (let i = 0; i < SECTOR_COUNT; i++) {
    const cx = x + 16 + i * (chipW + 4);
    const cy = y + 34;
    const value = t.sectorThisLap[i] ?? t.sectorLastLap[i];
    const purple = value !== null && value !== undefined
      && Math.abs(value - t.bestSectors[i]) < 0.005;
    ctx.fillStyle = purple ? 'rgba(200,107,255,0.85)' : 'rgba(255,255,255,0.13)';
    roundedPath(ctx, cx, cy, chipW, 26, 8);
    ctx.fill();
    if (t.sectorNow === i && race.phase === 'racing') {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(value ? `S${i + 1} ${value.toFixed(1)}` : `S${i + 1} —`, cx + chipW / 2, cy + 14);
    ctx.textAlign = 'left';
  }

  ctx.font = `bold 17px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const ahead = t.gapAhead === null ? '—' : `+${t.gapAhead.toFixed(1)}s`;
  const behind = t.gapBehind === null ? '—' : `−${t.gapBehind.toFixed(1)}s`;
  ctx.fillText(`▲ ${ahead}   ▼ ${behind}`, x + 16, y + 78);

  if (t.speedTrace.length > 2) {
    const ceiling = Math.max(300, ...t.speedTrace);
    const floorY = y + h - 12;
    const roofY = y + 88;
    ctx.strokeStyle = '#5ad8f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    t.speedTrace.forEach((speed, i) => {
      const px = x + 16 + (i / (TRACE_LIMIT - 1)) * (w - 32);
      const py = floorY - (speed / ceiling) * (floorY - roofY);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
}

// Results-screen report card: the rows, the grade in gold, and the one
// coaching sentence wrapped to the card.
export function drawReportCard(ctx, t, race, x, y, w) {
  if (!t) return;
  const rows = reportLines(t, race);
  const h = 64 + rows.length * 27 + 58;
  ctx.fillStyle = 'rgba(14,16,30,0.9)';
  roundedPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText('🏁 PIT-WALL REPORT', x + 20, y + 30);

  rows.forEach(([label, value], i) => {
    const rowY = y + 66 + i * 27;
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `17px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 20, rowY);
    ctx.fillStyle = label === 'Drive grade' ? '#ffd23e' : '#ffffff';
    ctx.font = `bold ${label === 'Drive grade' ? 26 : 18}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 20, rowY);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8ce6ff';
  ctx.font = `italic 16px ${FONT}`;
  let line = '';
  let lineY = y + 66 + rows.length * 27 + 16;
  for (const word of coachingTip(t, race).split(' ')) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > w - 40 && line) {
      ctx.fillText(line, x + 20, lineY);
      lineY += 21;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x + 20, lineY);
}

// One line for the verifier and the run log.
export function telemetrySummary(t, race) {
  if (!t) return 'telemetry: none';
  const { grade, score } = gradeDrive(t, race);
  const promise = theoreticalBest(t);
  return [
    `grade=${grade}(${score})`,
    `sectors=${t.bestSectors.map((s) => (Number.isFinite(s) ? s.toFixed(1) : '-')).join('/')}`,
    `purple=${Number.isFinite(promise) ? promise.toFixed(2) : '-'}`,
    `drifts=${t.driftsFinished}`,
    `pink=${t.tierBanked[3]}`,
    `overtakes=${t.placesGained}`,
    `offroad=${t.offroadTrips}`,
    `topKmh=${Math.round(t.peakSpeed * KMH_PER_UNIT)}`,
  ].join(' ');
}
