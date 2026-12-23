// pitcrew.js — tyres, wear and the pit lane for DRIFTLINE GP.
// Author: lolsjjj.
//
// Holding every drift is the fastest way around — and the fastest way to
// cook a set of tyres. This module makes that trade real: three compounds
// (soft bites hard and fades, hard lasts forever and slides, medium splits
// the difference), wear that grows with drifting, boosting, offroad trips
// and spins, grip and top speed that sag as the rubber goes away, and a
// pit box on the start straight where a stop is a little timing game —
// four wheel nuts, one swinging needle, press E in the green.
//
// The player chooses a compound on the countdown screen (keys 1/2/3) and
// again during a stop. Rivals run their own strategies: patient drivers
// stretch a hard set to the flag, gamblers burn softs and dive in late.
// A stop is never mandatory in a three-lap sprint — it is a gamble that
// fresh rubber outruns the seconds you parked. That is the strategy.
//
// Wear numbers are tuned so a clean medium set finishes a Grand Prix
// race tired but honest, while a soft set drifted at every corner is
// begging for the pit lane by the final lap.

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const COMPOUNDS = [
  {
    id: 'soft', name: 'Soft', color: '#ff5a5a', key: '1',
    blurb: 'Maximum bite, melts if you drift everything',
    gripBonus: 1.03, topBonus: 1.006, wearRate: 1.5,
  },
  {
    id: 'medium', name: 'Medium', color: '#ffd23e', key: '2',
    blurb: 'The honest all-rounder for a full race',
    gripBonus: 1.0, topBonus: 1.0, wearRate: 1.0,
  },
  {
    id: 'hard', name: 'Hard', color: '#e8f4ff', key: '3',
    blurb: 'Slides a little, lasts to the flag and beyond',
    gripBonus: 0.986, topBonus: 0.996, wearRate: 0.55,
  },
];

export function compoundById(id) {
  return COMPOUNDS.find((c) => c.id === id) ?? COMPOUNDS[1];
}

// Where the pit box lives: a painted lane beside the start straight.
// Sample indices wrap, so the window straddles the finish line; the box
// itself sits off the racing surface where only a deliberate driver goes.
export const PIT_WINDOW = { from: 452, to: 26, lateralMin: 118, lateralMax: 210 };

function inPitWindow(sampleIndex) {
  return sampleIndex >= PIT_WINDOW.from || sampleIndex <= PIT_WINDOW.to;
}

export function inPitBox(kart) {
  // One painted lane on the left of the start straight (positive
  // lateral), so running wide on the other side never triggers a stop.
  const lateral = kart.lateral ?? 0;
  return inPitWindow(kart.sampleIndex ?? 0)
    && lateral >= PIT_WINDOW.lateralMin
    && lateral <= PIT_WINDOW.lateralMax;
}

// Fresh tyre state for one kart. `strategy` is the rival's personality
// translated into pit behaviour; the player decides for themselves.
function freshTires(compoundId, strategy) {
  return {
    compound: compoundId,
    wear: 0, // 0 fresh … 1 canvas showing
    stops: 0,
    pitting: 0, // seconds remaining in an AI-style rolling stop
    stopped: false, // player parked in the box, mini-game running
    nut: 0, // which wheel nut the crew is on (0..3)
    needle: 0, // timing needle phase for the mini-game
    nutTimer: 0, // seconds spent on the current nut
    stopClock: 0, // total seconds this stop has taken
    bestStop: Infinity,
    lastStopTime: null,
    strategy,
    warned: false,
    rescueClock: 0, // seconds pinned against the barrier at walking pace
    rescues: 0,
  };
}

// Rival strategies from personality: gamblers and drifters burn rubber
// and stop; metronomes stretch one set and dare you to catch them.
function strategyFor(kart) {
  if (kart.isPlayer) return 'player';
  const p = kart.personality ?? {};
  if ((p.driftLove ?? 0) >= 0.9 || (p.aggression ?? 0) >= 0.85) return 'burner';
  if ((p.skill ?? 0) >= 0.99 && (p.lineWobble ?? 99) <= 10) return 'stretcher';
  return 'balanced';
}

function startingCompound(kart, playerChoice) {
  if (kart.isPlayer) return compoundById(playerChoice).id;
  const strategy = strategyFor(kart);
  if (strategy === 'burner') return 'soft';
  if (strategy === 'stretcher') return 'hard';
  return 'medium';
}

// Attach tyre state to every kart in the race and return the crew state
// the HUD and verifier read. Called once from createRace.
export function createPitCrew(race, playerCompound = 'medium') {
  const crew = {
    playerCompound: compoundById(playerCompound).id,
    pendingCompound: compoundById(playerCompound).id,
    stopsTotal: 0,
    fastestStop: Infinity,
    message: null,
  };
  for (const kart of race.karts) {
    kart.tires = freshTires(startingCompound(kart, playerCompound), strategyFor(kart));
  }
  return crew;
}

// Change the player's compound before the lights, or queue the compound
// the crew will fit at the next stop. Returns the chosen compound.
export function chooseCompound(crew, race, compoundId) {
  const compound = compoundById(compoundId);
  crew.pendingCompound = compound.id;
  const player = race?.player;
  if (player?.tires && race.phase === 'countdown') {
    player.tires.compound = compound.id;
    crew.playerCompound = compound.id;
  }
  return compound;
}

// Grip multiplier from compound and wear. Fresh softs bite hardest; a
// cooked set of anything slides like it is apologising.
export function pitGripFactor(kart) {
  const tires = kart.tires;
  if (!tires) return 1;
  const compound = compoundById(tires.compound);
  const wearPenalty = 0.04 * Math.pow(tires.wear, 1.5);
  return compound.gripBonus * (1 - wearPenalty);
}

// Top-speed multiplier: worn tyres drag, and a kart in a rolling AI stop
// is capped to pit-lane pace while the crew works.
export function pitTopSpeedFactor(kart) {
  const tires = kart.tires;
  if (!tires) return 1;
  if (tires.pitting > 0) return 0.55;
  if (tires.stopped) return 0.05;
  const compound = compoundById(tires.compound);
  return compound.topBonus * (1 - 0.025 * tires.wear * tires.wear);
}

export function wearLabel(wear) {
  if (wear < 0.25) return 'fresh';
  if (wear < 0.5) return 'working';
  if (wear < 0.72) return 'tired';
  if (wear < 0.88) return 'cooked';
  return 'canvas!';
}

// How fast this kart is eating its tyres right now, per second. Drifting
// is the big spender — that is the whole point of the system — followed
// by offroad scrubbing, boost heat and plain speed.
function wearRateFor(kart) {
  const compound = compoundById(kart.tires.compound);
  let rate = 0.0008; // rolling along, minding your business
  const speedFrac = Math.min(1, Math.abs(kart.speed) / 430);
  rate += 0.0011 * speedFrac;
  if (kart.drifting) rate += 0.0046 + kart.driftTier * 0.001;
  if (kart.boostTime > 0) rate += 0.0028;
  if (kart.surface === 'offroad') rate += 0.004;
  if (kart.surface === 'shortcut') rate += 0.0025;
  if (kart.spinTime > 0) rate += 0.012;
  if (kart.starTime > 0) rate += 0.003;
  return rate * compound.wearRate;
}

// Should this rival dive in? Burners stop early and often, stretchers
// only when the canvas shows, nobody stops on the final lap unless the
// tyres are truly gone, and time-trial ghosts never stop at all.
function rivalWantsStop(race, kart) {
  const tires = kart.tires;
  if (tires.pitting > 0 || kart.finished || kart.eliminated) return false;
  if (race.mode === 'timetrial') return false;
  const threshold = tires.strategy === 'burner' ? 0.5
    : tires.strategy === 'stretcher' ? 0.85 : 0.66;
  if (tires.wear < threshold) return false;
  const lapsLeft = race.lapsTotal - kart.lap;
  if (lapsLeft <= 0 && tires.wear < 0.95) return false;
  // Only on the pit straight, so the stop reads as a stop.
  return inPitWindow(kart.sampleIndex ?? 0);
}

function beginRivalStop(crew, race, kart) {
  const tires = kart.tires;
  const skill = kart.personality?.skill ?? 0.95;
  tires.pitting = 2.8 + (1 - skill) * 1.8 + race.rng() * 0.6;
  tires.stopClock = 0;
  race.events.push({ type: 'pit-in', kart });
  if (kart.position <= 4) {
    race.messages.push({ text: `${kart.name} dives into the pit lane!`, time: race.time });
  }
}

function finishStop(crew, race, kart, stopSeconds) {
  const tires = kart.tires;
  tires.wear = 0;
  tires.stops += 1;
  tires.lastStopTime = stopSeconds;
  tires.bestStop = Math.min(tires.bestStop, stopSeconds);
  tires.warned = false;
  crew.stopsTotal += 1;
  crew.fastestStop = Math.min(crew.fastestStop, stopSeconds);
  race.events.push({ type: 'pit-out', kart, stopSeconds });
  if (kart.isPlayer) {
    race.messages.push({
      text: `Pit stop ${stopSeconds.toFixed(1)}s — fresh ${compoundById(tires.compound).name.toLowerCase()}s, go go go!`,
      time: race.time,
    });
    kart.boostTime = Math.max(kart.boostTime, 0.85);
    kart.boostPower = Math.max(kart.boostPower, 1.32);
  } else if (kart.position <= 4) {
    race.messages.push({ text: `${kart.name} rejoins on fresh tyres`, time: race.time });
  }
}

// The player's stop, as a timing game: park in the painted box and the
// crew goes to work. A needle sweeps; press E (the item key) with the
// needle in the green for a fast nut, miss and the crew fumbles. Four
// nuts, then you are released. Ignore it and the crew still finishes —
// just slowly, the way real crews do when nobody helps.
function stepPlayerStop(crew, race, dt, playerInput) {
  const player = race.player;
  const tires = player.tires;
  if (!tires.stopped) {
    const slowEnough = Math.abs(player.speed) < 130;
    if (inPitBox(player) && slowEnough && race.phase === 'racing' && !player.finished) {
      tires.stopped = true;
      tires.nut = 0;
      tires.needle = 0;
      tires.nutTimer = 0;
      tires.stopClock = 0;
      tires.compound = crew.pendingCompound;
      race.messages.push({ text: 'Pit crew on it! Press E in the green — four nuts!', time: race.time });
      race.events.push({ type: 'pit-in', kart: player });
    }
    return;
  }

  player.speed *= Math.pow(0.02, dt);
  player.boostTime = 0;
  tires.stopClock += dt;
  tires.nutTimer += dt;
  tires.needle = (tires.needle + dt * 1.55) % 1;

  const pressed = Boolean(playerInput?.useItem);
  const inGreen = tires.needle > 0.38 && tires.needle < 0.62;
  const inYellow = tires.needle > 0.24 && tires.needle < 0.76;
  let nutDone = false;
  if (pressed && inGreen) {
    nutDone = true;
    race.messages.push({ text: `Nut ${tires.nut + 1} perfect!`, time: race.time });
  } else if (pressed && inYellow && tires.nutTimer > 0.45) {
    nutDone = true;
    race.messages.push({ text: `Nut ${tires.nut + 1} on.`, time: race.time });
  } else if (pressed && !inYellow) {
    tires.nutTimer = Math.max(0, tires.nutTimer - 0.35);
    race.messages.push({ text: 'Fumbled! Wait for the green…', time: race.time });
  } else if (tires.nutTimer > 2.3) {
    nutDone = true; // the crew manages without you, eventually
  }

  if (nutDone) {
    tires.nut += 1;
    tires.nutTimer = 0;
    tires.needle = (tires.nut * 0.31) % 1;
    if (tires.nut >= 4) {
      tires.stopped = false;
      finishStop(crew, race, player, tires.stopClock);
    }
  }
}

// Marshal rescue: a kart pinned against the barrier, or looping in a
// hairpin on cooked tyres, can grind there forever, which helps nobody.
// If race progress stalls for eight seconds the marshals haul the kart
// back to the road edge, pointed down the track at a rolling pace —
// the same mercy real circuits show a beached driver.
function stepMarshalRescue(race, kart, dt) {
  const tires = kart.tires;
  if (kart.finished || kart.eliminated || tires.stopped || race.time < 10) {
    tires.rescueClock = 0;
    tires.progressMark = kart.totalProgress;
    return;
  }
  if (tires.progressMark === undefined
      || kart.totalProgress > tires.progressMark + 10) {
    tires.progressMark = kart.totalProgress;
    tires.rescueClock = 0;
    return;
  }
  tires.rescueClock += dt;
  // The human gets longer to sort it out themselves before help arrives.
  if (tires.rescueClock < (kart.isPlayer ? 12 : 8)) return;
  tires.rescueClock = 0;
  tires.progressMark = kart.totalProgress;
  tires.rescues += 1;
  const sample = race.track.samples[kart.sampleIndex];
  const side = Math.sign(kart.lateral || 1);
  kart.x = sample.x + sample.nx * side * race.track.halfWidth * 0.6;
  kart.y = sample.y + sample.ny * side * race.track.halfWidth * 0.6;
  kart.angle = Math.atan2(sample.ty, sample.tx);
  kart.speed = 170;
  kart.spinTime = 0;
  race.events.push({ type: 'rescue', kart });
  if (kart.isPlayer) {
    race.messages.push({ text: 'Marshals haul you back onto the road!', time: race.time });
  }
}

// One fixed step of tyre wear and pit behaviour for the whole field.
// `playerInput` is null when the AI drives everyone (verifier, shots);
// in that case the player kart pits like a balanced rival.
export function stepPitCrew(crew, race, dt, playerInput = null) {
  if (!crew || !race || race.phase !== 'racing') return;
  for (const kart of race.karts) {
    const tires = kart.tires;
    if (!tires || kart.eliminated) continue;
    if (tires.pitting > 0) {
      tires.pitting -= dt;
      tires.stopClock += dt;
      if (tires.pitting <= 0) finishStop(crew, race, kart, tires.stopClock);
      continue;
    }
    stepMarshalRescue(race, kart, dt);
    // Grinding along a barrier at walking pace does not cook tyres;
    // wear is earned at racing speed, drifting and boosting.
    if (!tires.stopped && !kart.finished && Math.abs(kart.speed) > 50) {
      tires.wear = Math.min(1, tires.wear + wearRateFor(kart) * dt);
    }
    if (kart.isPlayer && playerInput) {
      stepPlayerStop(crew, race, dt, playerInput);
    } else if (rivalWantsStop(race, kart)) {
      beginRivalStop(crew, race, kart);
    }
    if (kart.isPlayer && tires.wear >= 0.78 && !tires.warned && !tires.stopped) {
      tires.warned = true;
      race.messages.push({
        text: 'Tyres are cooked — pit box by the start line, or nurse them home',
        time: race.time,
      });
    }
  }
}

// HUD panel: compound, wear bar, stop count, and what to press next.
// Sits under the minimap so strategy is always one glance away.
export function drawPitPanel(ctx, crew, race, x, y, w) {
  if (!crew || !race) return;
  const player = race.player;
  const tires = player.tires;
  const h = 112;
  ctx.fillStyle = 'rgba(14,16,30,0.88)';
  rounded(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('🔧 PIT WALL — TYRES', x + 16, y + 18);

  if (!tires) return;
  const compound = compoundById(tires.compound);
  ctx.fillStyle = compound.color;
  ctx.beginPath();
  ctx.arc(x + 28, y + 46, 11, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillText(`${compound.name} · ${wearLabel(tires.wear)}`, x + 48, y + 47);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(tires.stops ? `${tires.stops} stop${tires.stops > 1 ? 's' : ''}` : 'no stops', x + w - 16, y + 47);
  ctx.textAlign = 'left';

  // Wear bar: green to amber to red as the rubber goes away.
  const barX = x + 16;
  const barW = w - 32;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rounded(ctx, barX, y + 64, barW, 15, 7);
  ctx.fill();
  const wearColor = tires.wear < 0.5 ? '#7ee787' : tires.wear < 0.78 ? '#ffd23e' : '#ff5a5a';
  ctx.fillStyle = wearColor;
  if (tires.wear > 0.01) {
    rounded(ctx, barX, y + 64, Math.max(12, barW * tires.wear), 15, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `15px ${FONT}`;
  const advice = pitAdvice(crew, race);
  const adviceShort = {
    'pit-now': '⚠ PIT THIS LAP',
    'pit-soon': 'Plan a stop soon',
    consider: 'Undercut window open',
    stopping: 'Crew working — E in the green!',
    stay: 'Stay out and hunt',
  }[advice.action] ?? 'Stay out';
  const hint = tires.stopped
    ? adviceShort
    : inPitBox(player)
      ? 'In the box — slow down to stop'
      : `Wear ${Math.round(tires.wear * 100)}% · ${adviceShort}`;
  ctx.fillStyle = advice.action === 'pit-now' ? '#ff5a5a' : 'rgba(255,255,255,0.85)';
  ctx.fillText(hint, x + 16, y + 95);
}

// The stop mini-game overlay: four nuts and the swinging needle, drawn
// big in the middle of the screen because that is where your eyes are.
export function drawPitStopOverlay(ctx, crew, race, viewW = 1280, viewH = 800) {
  const tires = race?.player?.tires;
  if (!tires?.stopped) return;
  const boxW = 520;
  const boxH = 168;
  const boxX = viewW / 2 - boxW / 2;
  const boxY = viewH / 2 - 40;
  ctx.fillStyle = 'rgba(10,12,26,0.9)';
  rounded(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(`🔧 PIT STOP — ${tires.stopClock.toFixed(1)}s`, viewW / 2, boxY + 36);

  // Four wheel nuts, filled as the crew finishes each corner.
  for (let i = 0; i < 4; i++) {
    const cx = viewW / 2 - 135 + i * 90;
    const cy = boxY + 82;
    ctx.fillStyle = i < tires.nut ? '#7ee787' : i === tires.nut ? '#ffd23e' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#14141c';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(i < tires.nut ? '✓' : String(i + 1), cx, cy + 1);
  }

  // The needle track: red, yellow, green, yellow, red.
  const trackX = boxX + 50;
  const trackW = boxW - 100;
  const trackY = boxY + 128;
  const zones = [
    [0, 0.24, '#ff5a5a'], [0.24, 0.38, '#ffd23e'], [0.38, 0.62, '#7ee787'],
    [0.62, 0.76, '#ffd23e'], [0.76, 1, '#ff5a5a'],
  ];
  for (const [from, to, color] of zones) {
    ctx.fillStyle = color;
    ctx.fillRect(trackX + from * trackW, trackY, (to - from) * trackW, 16);
  }
  const needleX = trackX + tires.needle * trackW;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(needleX, trackY - 8);
  ctx.lineTo(needleX - 8, trackY - 22);
  ctx.lineTo(needleX + 8, trackY - 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 17px ${FONT}`;
  ctx.fillText('Press E in the green!', viewW / 2, boxY + boxH - 14);
}

// Countdown compound picker line, drawn by screens.js under the forecast.
export function compoundPickerText(crew) {
  const parts = COMPOUNDS.map((c) => {
    const mark = crew && crew.pendingCompound === c.id ? '▸' : ' ';
    return `${mark}${c.key} ${c.name}`;
  });
  return `Tyres: ${parts.join('   ')}   (keys 1/2/3)`;
}

// Strategy report lines for the results screen and the verifier.
export function pitReportLines(crew, race) {
  const tires = race.player.tires;
  if (!tires) return [];
  const compound = compoundById(tires.compound);
  return [
    ['Tyres', `${compound.name} · ${Math.round(tires.wear * 100)}% worn`],
    ['Pit stops', tires.stops ? `${tires.stops} (best ${tires.bestStop.toFixed(1)}s)` : 'none — ran to the flag'],
    ['Field stops', `${crew?.stopsTotal ?? 0} across ${race.karts.length} karts`],
  ];
}

function rounded(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// The pit-wall advisor: should you stop, and if so, when and onto what?
// It weighs wear against laps remaining and the compound's fade curve,
// then says so in one sentence the HUD can show verbatim. Advice, not
// orders — the gamble stays yours.
export function pitAdvice(crew, race) {
  const player = race.player;
  const tires = player.tires;
  if (!tires) return { action: 'stay', text: 'No tyre data — drive on.' };
  if (tires.stopped) return { action: 'stopping', text: 'Crew working. E in the green!' };
  const lapsLeft = Math.max(0, race.lapsTotal - player.lap + 1);
  const compound = compoundById(tires.compound);
  // Projected wear at the flag if the current pace of abuse continues.
  const wearPerLap = 0.16 * compound.wearRate;
  const projected = Math.min(1, tires.wear + wearPerLap * lapsLeft);
  if (race.mode === 'timetrial') {
    return { action: 'stay', text: 'Time trial: fresh tyres are a new run, not a stop.' };
  }
  if (tires.wear >= 0.85) {
    return {
      action: 'pit-now',
      text: `Canvas showing — pit this lap for ${crew.pendingCompound}s or nurse it home slowly.`,
    };
  }
  if (projected >= 0.92 && lapsLeft >= 2) {
    return {
      action: 'pit-soon',
      text: `${compound.name}s will not last (${Math.round(projected * 100)}% by the flag) — plan a stop.`,
    };
  }
  if (tires.wear >= 0.6 && lapsLeft >= 2) {
    return {
      action: 'consider',
      text: 'Undercut window open: fresh rubber now could steal two places.',
    };
  }
  if (lapsLeft <= 1) {
    return { action: 'stay', text: 'Final lap — whatever is left of the tyres is enough.' };
  }
  return {
    action: 'stay',
    text: `${compound.name}s healthy at ${Math.round(tires.wear * 100)}% — stay out and hunt.`,
  };
}

// One line for the verifier and the run log.
export function pitSummary(crew, race) {
  if (!crew || !race) return 'pitcrew: none';
  const tires = race.player.tires;
  const worn = race.karts.filter((k) => (k.tires?.wear ?? 0) > 0.5).length;
  return [
    `compound=${tires?.compound ?? '-'}`,
    `playerWear=${Math.round((tires?.wear ?? 0) * 100)}%`,
    `playerStops=${tires?.stops ?? 0}`,
    `fieldStops=${crew.stopsTotal}`,
    `kartsOverHalfWorn=${worn}`,
  ].join(' ');
}
