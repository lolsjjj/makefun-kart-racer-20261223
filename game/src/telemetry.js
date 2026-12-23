// telemetry.js — the pit wall for DRIFTLINE GP. Author: lolsjjj.
//
// The HUD already tells you where you are. Telemetry tells you how you got
// there and where the time went: three sector splits per lap with purple
// bests, a live delta against your best lap's ghost pace, gap-to-kart-ahead
// in honest seconds, a speed trace sparkline, drift accounting (time spent
// sideways, tiers banked, boost seconds earned), item economy, offroad
// excursions, and a post-race report card that grades the drive and names
// the one thing to fix next race.
//
// Everything is sampled from the same race state the simulation produces —
// no parallel model, no invented numbers. Sectors are the three thirds of
// the lap by virtual index, so the shortcut (which maps onto virtual
// progress) times honestly against the long way round. The delta compares
// elapsed lap time at the same virtual index on the best lap, recorded as
// a pace table the first time a lap completes.
//
// The race layer steps telemetry once per fixed step; screens.js draws the
// mini panel in the HUD and the report on the results screen.

const SECTORS = 3;
const TRACE_POINTS = 180; // ~12 s of speed history at 15 Hz sampling
const TRACE_INTERVAL = 1 / 15;

function formatSeconds(seconds) {
  if (!Number.isFinite(seconds)) return '--.--';
  return seconds.toFixed(2);
}

function formatDelta(delta) {
  if (!Number.isFinite(delta)) return '—';
  const sign = delta <= 0 ? '−' : '+';
  return `${sign}${Math.abs(delta).toFixed(2)}`;
}

export function createTelemetry() {
  return {
    // Sector timing for the player.
    sector: 0, // sector the player is currently in (0..2)
    sectorStart: 0, // race time the current sector began
    currentSectors: [null, null, null], // this lap
    lastSectors: [null, null, null], // last completed lap
    bestSectors: [Infinity, Infinity, Infinity],
    sectorFlash: null, // {sector, time, delta, best} for HUD colour
    // Pace table of the best lap: virtualIndex bucket -> elapsed seconds.
    paceTable: null,
    paceRecording: [],
    bestLapSeen: Infinity,
    delta: null, // seconds vs best-lap pace at this point, - is ahead
    // Gaps.
    gapAhead: null, // seconds to the kart in front (progress / speed)
    gapBehind: null,
    leaderGap: null,
    // Speed trace + extremes.
    trace: [],
    traceTimer: 0,
    topSpeed: 0,
    avgSpeedSum: 0,
    avgSpeedSamples: 0,
    // Drift accounting.
    driftTime: 0,
    driftCount: 0,
    wasDrifting: false,
    tierCounts: [0, 0, 0, 0], // boosts banked per tier (index = tier)
    boostTimeTotal: 0,
    slipstreamBursts: 0,
    // Racecraft accounting.
    overtakes: 0,
    overtaken: 0,
    prevPosition: null,
    bestPosition: 13,
    worstPosition: 1,
    positionTrace: [],
    // Mistakes and economy.
    offroadTime: 0,
    offroadExcursions: 0,
    wasOffroad: false,
    spins: 0,
    itemsPicked: 0,
    itemsUsed: 0,
    hitsLanded: 0,
    shortcutLaps: 0,
    wasOnShortcut: false,
    lapCounted: 0,
  };
}

function sectorOf(virtualIndex, samples) {
  const frac = ((virtualIndex % samples) + samples) % samples / samples;
  return Math.min(SECTORS - 1, Math.floor(frac * SECTORS));
}

// Seconds between two karts along the track, using the trailing kart's
// speed (floored, so a stopped kart does not produce infinity).
function gapSeconds(behind, ahead, samplesPerUnit) {
  const progressGap = ahead.totalProgress - behind.totalProgress;
  if (progressGap <= 0) return 0;
  const unitsPerSecond = Math.max(90, Math.abs(behind.speed));
  return (progressGap * samplesPerUnit) / unitsPerSecond;
}

// Step telemetry one fixed step. `samples` is the track sample count and
// `trackLength` its length in world units, for gap conversion.
export function stepTelemetry(telemetry, race, dt, samples, trackLength) {
  if (!telemetry || !race || race.phase !== 'racing') return;
  const player = race.player;
  const time = race.time;
  const samplesPerUnit = trackLength / samples;

  // --- sectors ---
  const sector = sectorOf(player.virtualIndex ?? 0, samples);
  // Only a forward crossing counts: straddling a sector line while
  // fighting for position must not mint impossible purple splits.
  const forward = sector === (telemetry.sector + 1) % SECTORS;
  if (sector !== telemetry.sector && forward) {
    const split = time - telemetry.sectorStart;
    const finishedSector = telemetry.sector;
    if (split > 3 && player.lap >= 1) {
      telemetry.currentSectors[finishedSector] = split;
      const previousBest = telemetry.bestSectors[finishedSector];
      const isBest = split < previousBest;
      if (isBest) telemetry.bestSectors[finishedSector] = split;
      telemetry.sectorFlash = {
        sector: finishedSector,
        time,
        split,
        delta: Number.isFinite(previousBest) ? split - previousBest : 0,
        best: isBest,
      };
    }
    // Wrapping from sector 2 to sector 0 closes the lap's sector set.
    if (finishedSector === SECTORS - 1 && sector === 0) {
      telemetry.lastSectors = [...telemetry.currentSectors];
      telemetry.currentSectors = [null, null, null];
      telemetry.lapCounted += 1;
      finishPaceLap(telemetry, player);
    }
    telemetry.sector = sector;
    telemetry.sectorStart = time;
  } else if (sector !== telemetry.sector && !forward) {
    // Backward jitter across a line: resync silently, keep the clock.
    telemetry.sector = sector;
  }

  // --- best-lap pace recording + live delta ---
  const lapElapsed = time - player.lapStartTime;
  const bucket = Math.floor(((player.virtualIndex ?? 0) % samples) / (samples / 60));
  if (telemetry.paceRecording.length <= bucket) {
    telemetry.paceRecording[bucket] = lapElapsed;
  }
  if (telemetry.paceTable && telemetry.paceTable[bucket] !== undefined && player.lap > 1) {
    telemetry.delta = lapElapsed - telemetry.paceTable[bucket];
  } else {
    telemetry.delta = null;
  }

  // --- gaps to neighbours and the leader ---
  const standings = race.standings;
  const idx = standings.indexOf(player);
  telemetry.gapAhead = idx > 0 ? gapSeconds(player, standings[idx - 1], samplesPerUnit) : null;
  telemetry.gapBehind = idx >= 0 && idx < standings.length - 1
    ? gapSeconds(standings[idx + 1], player, samplesPerUnit) : null;
  telemetry.leaderGap = idx > 0 ? gapSeconds(player, standings[0], samplesPerUnit) : 0;

  // --- speed trace and averages ---
  telemetry.traceTimer -= dt;
  if (telemetry.traceTimer <= 0) {
    telemetry.traceTimer = TRACE_INTERVAL;
    telemetry.trace.push(Math.abs(player.speed));
    if (telemetry.trace.length > TRACE_POINTS) telemetry.trace.shift();
    telemetry.positionTrace.push(player.position);
    if (telemetry.positionTrace.length > TRACE_POINTS) telemetry.positionTrace.shift();
  }
  telemetry.topSpeed = Math.max(telemetry.topSpeed, Math.abs(player.speed));
  if (Math.abs(player.speed) > 20) {
    telemetry.avgSpeedSum += Math.abs(player.speed);
    telemetry.avgSpeedSamples += 1;
  }

  // --- drift accounting: count a drift when it ends, grade its tier ---
  if (player.drifting) {
    telemetry.driftTime += dt;
    telemetry.wasDrifting = true;
    telemetry.driftTierHeld = Math.max(telemetry.driftTierHeld ?? 0, player.driftTier);
  } else if (telemetry.wasDrifting) {
    telemetry.wasDrifting = false;
    telemetry.driftCount += 1;
    const tier = telemetry.driftTierHeld ?? 0;
    if (tier > 0) telemetry.tierCounts[tier] += 1;
    telemetry.driftTierHeld = 0;
  }
  if (player.boostTime > 0) telemetry.boostTimeTotal += dt;

  // --- position bookkeeping, sampled once a second so wheel-to-wheel
  // flicker does not inflate the overtake count ---
  telemetry.positionTimer = (telemetry.positionTimer ?? 0) - dt;
  if (telemetry.positionTimer <= 0) {
    telemetry.positionTimer = 1;
    if (telemetry.prevPosition !== null && player.position !== telemetry.prevPosition) {
      if (player.position < telemetry.prevPosition) {
        telemetry.overtakes += telemetry.prevPosition - player.position;
      } else {
        telemetry.overtaken += player.position - telemetry.prevPosition;
      }
    }
    telemetry.prevPosition = player.position;
  }
  telemetry.bestPosition = Math.min(telemetry.bestPosition, player.position);
  telemetry.worstPosition = Math.max(telemetry.worstPosition, player.position);

  // --- surface mistakes ---
  const offroad = player.surface === 'offroad';
  if (offroad) {
    telemetry.offroadTime += dt;
    // An excursion must last 0.4 s: clipping a kerb is not a mistake.
    telemetry.offroadStreak = (telemetry.offroadStreak ?? 0) + dt;
    if (telemetry.offroadStreak >= 0.4 && !telemetry.wasOffroad) {
      telemetry.offroadExcursions += 1;
      telemetry.wasOffroad = true;
    }
  } else {
    telemetry.offroadStreak = 0;
    telemetry.wasOffroad = false;
  }
  if (player.onShortcut && !telemetry.wasOnShortcut) telemetry.shortcutLaps += 1;
  telemetry.wasOnShortcut = player.onShortcut;

  // --- event-fed counters ---
  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    if (event.type === 'spin' && kart?.isPlayer) telemetry.spins += 1;
    if (event.type === 'spin' && event.source?.isPlayer) telemetry.hitsLanded += 1;
    if (event.type === 'pickup' && kart?.isPlayer) telemetry.itemsPicked += 1;
    if (event.type === 'slipstream' && kart?.isPlayer) telemetry.slipstreamBursts += 1;
  }
  telemetry.itemsUsed = player.itemsUsed;
}

function finishPaceLap(telemetry, player) {
  const lastLap = player.lapTimes.at(-1);
  if (lastLap !== undefined && lastLap < telemetry.bestLapSeen) {
    telemetry.bestLapSeen = lastLap;
    telemetry.paceTable = [...telemetry.paceRecording];
  }
  telemetry.paceRecording = [];
}

// Theoretical best lap: the sum of purple sectors. The gap between it and
// the actual best lap is the time still on the table.
export function theoreticalBest(telemetry) {
  if (telemetry.bestSectors.some((s) => !Number.isFinite(s))) return Infinity;
  return telemetry.bestSectors.reduce((a, b) => a + b, 0);
}

export function averageSpeed(telemetry) {
  if (!telemetry.avgSpeedSamples) return 0;
  return telemetry.avgSpeedSum / telemetry.avgSpeedSamples;
}

// Grade the drive S/A/B/C/D from position, cleanliness and drift craft.
// Deliberately generous at the top: a win with style is an S.
export function gradeDrive(telemetry, race) {
  const player = race.player;
  let score = 0;
  score += Math.max(0, 14 - player.position) * 6; // 1st = 78 … 13th = 6
  score += Math.min(12, telemetry.tierCounts[3] * 3 + telemetry.tierCounts[2] * 1.5);
  score += Math.min(8, telemetry.overtakes * 1.2);
  score += Math.min(6, telemetry.hitsLanded * 2);
  score -= telemetry.spins * 7;
  score -= Math.min(12, telemetry.offroadExcursions * 1.6);
  if (player.position === 1 && telemetry.spins === 0) score += 8;
  const grade = score >= 92 ? 'S' : score >= 74 ? 'A' : score >= 54 ? 'B'
    : score >= 36 ? 'C' : 'D';
  return { grade, score: Math.round(score) };
}

// The one coaching line: the biggest leak in this drive, named plainly.
export function coachingTip(telemetry, race) {
  const player = race.player;
  if (telemetry.spins >= 2) {
    return 'You spun twice — save the bubble shield for the pack, not the straight.';
  }
  if (telemetry.offroadExcursions >= 5) {
    return `${telemetry.offroadExcursions} offroad trips cost real seconds. Brake before the apex, not on it.`;
  }
  if (telemetry.tierCounts[3] === 0 && telemetry.driftCount >= 4) {
    return 'No tier-three drifts banked — hold the slide one beat longer for pink sparks.';
  }
  if (telemetry.slipstreamBursts === 0 && race.mode !== 'timetrial') {
    return 'No slipstream bursts: tuck behind a rival for a full second, then pounce.';
  }
  if (!race.playerShortcutTaken && race.mode !== 'timetrial') {
    return `The ${race.track.shortcutName} shortcut went unused — it is faster drifted cleanly.`;
  }
  const theory = theoreticalBest(telemetry);
  if (Number.isFinite(theory) && Number.isFinite(player.bestLap)
      && player.bestLap - theory > 1.2) {
    return `Your purple sectors promise ${(player.bestLap - theory).toFixed(1)}s more. String one clean lap together.`;
  }
  if (player.position === 1) return 'A champion\'s drive. Defend the crown in the next round.';
  return 'Clean and quick — now hunt the kart ahead with earlier drift releases.';
}

// Report lines for the results screen: label/value pairs, already formatted.
export function reportLines(telemetry, race) {
  const player = race.player;
  const theory = theoreticalBest(telemetry);
  const { grade } = gradeDrive(telemetry, race);
  const lines = [
    ['Drive grade', grade],
    ['Best lap', `${formatSeconds(player.bestLap)}s`],
    ['Purple-sector lap', Number.isFinite(theory) ? `${theory.toFixed(2)}s` : '—'],
    ['Sectors (best)', telemetry.bestSectors
      .map((s) => (Number.isFinite(s) ? s.toFixed(1) : '—')).join(' · ')],
    ['Top speed', `${Math.round(telemetry.topSpeed * 0.42)} km/h`],
    ['Average speed', `${Math.round(averageSpeed(telemetry) * 0.42)} km/h`],
    ['Drifts banked', `${telemetry.tierCounts[1] + telemetry.tierCounts[2] + telemetry.tierCounts[3]}`
      + ` (pink ×${telemetry.tierCounts[3]})`],
    ['Time sideways', `${telemetry.driftTime.toFixed(1)}s`],
    ['Overtakes', `${telemetry.overtakes} / ${telemetry.overtaken}`],
    ['Items', `${telemetry.itemsUsed} used · ${telemetry.hitsLanded} hits`],
    ['Offroad', `${telemetry.offroadExcursions} trips · ${telemetry.offroadTime.toFixed(1)}s`],
    ['Spins', `${telemetry.spins}`],
  ];
  return lines;
}

// Draw the HUD mini-panel: sector chips, live delta, gaps, speed sparkline.
// Positioned by the caller (screens.js) under the standings strip.
export function drawTelemetryPanel(ctx, telemetry, race, x, y, w) {
  if (!telemetry) return;
  const h = 118;
  ctx.fillStyle = 'rgba(14,16,30,0.88)';
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = `bold 15px ${font}`;
  ctx.fillText('TELEMETRY', x + 16, y + 18);

  // Live delta vs best-lap pace, green when ahead of yourself.
  if (telemetry.delta !== null) {
    ctx.fillStyle = telemetry.delta <= 0 ? '#7ee787' : '#ff8c7a';
    ctx.font = `bold 20px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(`Δ ${formatDelta(telemetry.delta)}`, x + w - 16, y + 19);
    ctx.textAlign = 'left';
  }

  // Sector chips: current sector outlined, purple when it is your best.
  const chipW = (w - 40) / SECTORS;
  for (let i = 0; i < SECTORS; i++) {
    const cx = x + 16 + i * (chipW + 4);
    const cy = y + 34;
    const value = telemetry.currentSectors[i] ?? telemetry.lastSectors[i];
    const isBest = value !== null && value !== undefined
      && Math.abs(value - telemetry.bestSectors[i]) < 0.005;
    ctx.fillStyle = isBest ? 'rgba(200,107,255,0.85)' : 'rgba(255,255,255,0.13)';
    roundRectPath(ctx, cx, cy, chipW, 26, 8);
    ctx.fill();
    if (telemetry.sector === i && race.phase === 'racing') {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 16px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(value ? `S${i + 1} ${value.toFixed(1)}` : `S${i + 1} —`, cx + chipW / 2, cy + 14);
    ctx.textAlign = 'left';
  }

  // Gaps line.
  ctx.font = `bold 17px ${font}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const ahead = telemetry.gapAhead === null ? '—' : `+${telemetry.gapAhead.toFixed(1)}s`;
  const behind = telemetry.gapBehind === null ? '—' : `−${telemetry.gapBehind.toFixed(1)}s`;
  ctx.fillText(`▲ ${ahead}   ▼ ${behind}`, x + 16, y + 78);

  // Speed sparkline along the panel floor.
  const trace = telemetry.trace;
  if (trace.length > 2) {
    const maxSpeed = Math.max(300, ...trace);
    const baseY = y + h - 12;
    const topY = y + 88;
    ctx.strokeStyle = '#5ad8f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    trace.forEach((speed, i) => {
      const px = x + 16 + (i / (TRACE_POINTS - 1)) * (w - 32);
      const py = baseY - (speed / maxSpeed) * (baseY - topY);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
}

// Draw the post-race report card (results screen, left column).
export function drawReportCard(ctx, telemetry, race, x, y, w) {
  if (!telemetry) return;
  const lines = reportLines(telemetry, race);
  const h = 64 + lines.length * 27 + 58;
  ctx.fillStyle = 'rgba(14,16,30,0.9)';
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 21px ${font}`;
  ctx.fillText('🏁 PIT-WALL REPORT', x + 20, y + 30);

  lines.forEach(([label, value], i) => {
    const ly = y + 66 + i * 27;
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `17px ${font}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 20, ly);
    ctx.fillStyle = label === 'Drive grade' ? '#ffd23e' : '#ffffff';
    ctx.font = `bold ${label === 'Drive grade' ? 26 : 18}px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 20, ly);
  });

  // Coaching tip, wrapped by hand to the card width.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8ce6ff';
  ctx.font = `italic 16px ${font}`;
  const tip = coachingTip(telemetry, race);
  const words = tip.split(' ');
  let line = '';
  let ly = y + 66 + lines.length * 27 + 16;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > w - 40 && line) {
      ctx.fillText(line, x + 20, ly);
      ly += 21;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x + 20, ly);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Summary for the verifier / run log.
export function telemetrySummary(telemetry, race) {
  if (!telemetry) return 'telemetry: none';
  const { grade, score } = gradeDrive(telemetry, race);
  return [
    `grade=${grade}(${score})`,
    `sectors=${telemetry.bestSectors.map((s) => (Number.isFinite(s) ? s.toFixed(1) : '-')).join('/')}`,
    `purple=${Number.isFinite(theoreticalBest(telemetry)) ? theoreticalBest(telemetry).toFixed(2) : '-'}`,
    `drifts=${telemetry.driftCount}`,
    `pink=${telemetry.tierCounts[3]}`,
    `overtakes=${telemetry.overtakes}`,
    `offroad=${telemetry.offroadExcursions}`,
    `topKmh=${Math.round(telemetry.topSpeed * 0.42)}`,
  ].join(' ');
}
