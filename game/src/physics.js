// physics.js — how a kart moves in DRIFTLINE GP. Arcade model with intent:
// steering bites harder the faster you go, holding drift through a corner
// charges a three-tier boost you release by letting go, tucking in behind a
// rival builds a slipstream, and every surface (road, shortcut dirt, offroad,
// grease) has its own grip and drag. Pure functions of kart + input + dt, so
// the headless verifier drives exactly the code the player feels.

export const BASE_TOP_SPEED = 430; // world units per second
export const BASE_ACCEL = 340;

export function makeKartState(def, stats) {
  return {
    ...def,
    stats,
    x: 0, y: 0, angle: 0, speed: 0,
    steerVisual: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    boostTime: 0, boostPower: 1,
    slipstream: 0, slipBoostReady: false,
    spinTime: 0, spinDir: 1,
    shield: false, ghostTime: 0, starTime: 0, shrinkTime: 0,
    magnetTime: 0, greaseTime: 0,
    item: null, queuedItem: null, rouletteTime: 0,
    sampleIndex: 0, lateral: 0, onShortcut: false, surface: 'road',
    lap: 1, checkpointsHit: new Set(), totalProgress: 0, position: 1,
    lapStartTime: 0, lapTimes: [], bestLap: Infinity,
    finished: false, finishTime: 0, eliminated: false,
    itemsUsed: 0, timesSpun: 0, driftsHeld: 0, topSpeedSeen: 0,
    // Seeded by the race rng when provided, so a seeded race (verifier,
    // screenshot staging) replays identically every time.
    aiSeed: def.aiSeed ?? Math.random() * 1000,
  };
}

export function driftTierOf(charge) {
  if (charge >= 2.2) return 3;
  if (charge >= 1.3) return 2;
  if (charge >= 0.45) return 1;
  return 0;
}

const TIER_BOOST = [0, 0.7, 1.15, 1.7]; // seconds of boost per drift tier
const TIER_POWER = [1, 1.28, 1.42, 1.58];

// Advance one kart. input: {throttle -1..1, steer -1..1, drift bool}.
// env: {surface, gripScale, dragScale} from the race's surface lookup.
export function stepKart(kart, input, dt, env) {
  const stats = kart.stats;
  const spinning = kart.spinTime > 0;
  if (spinning) {
    kart.spinTime = Math.max(0, kart.spinTime - dt);
    kart.angle += kart.spinDir * (Math.PI * 2 / 0.9) * dt; // exactly one turn
    kart.speed *= Math.pow(0.12, dt);
  }

  for (const key of ['boostTime', 'ghostTime', 'starTime', 'shrinkTime', 'magnetTime', 'greaseTime']) {
    if (kart[key] > 0) kart[key] = Math.max(0, kart[key] - dt);
  }
  if (kart.rouletteTime > 0) kart.rouletteTime = Math.max(0, kart.rouletteTime - dt);

  const shrinkScale = kart.shrinkTime > 0 ? 0.62 : 1;
  const boostScale = kart.boostTime > 0 ? kart.boostPower : 1;
  const topSpeed = BASE_TOP_SPEED * stats.topSpeed * shrinkScale * boostScale * env.topSpeedScale;

  // --- drift state machine: hold + steer to charge, release to fire ---
  const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && kart.speed > 150 && !spinning;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!input.drift || kart.speed < 110 || spinning) {
      const tier = driftTierOf(kart.driftCharge);
      if (tier > 0 && !spinning) {
        kart.boostTime = Math.max(kart.boostTime, TIER_BOOST[tier]);
        kart.boostPower = Math.max(kart.boostPower, TIER_POWER[tier]);
        kart.driftsHeld += 1;
      }
      kart.drifting = false;
      kart.driftCharge = 0;
      kart.driftTier = 0;
    } else {
      kart.driftCharge += dt * stats.driftCharge;
      kart.driftTier = driftTierOf(kart.driftCharge);
    }
  }

  // --- steering: authority grows with speed, drift turns sharper ---
  const grip = stats.grip * env.gripScale * (kart.greaseTime > 0 ? 0.35 : 1);
  // Steering authority grows with speed but never vanishes: a stopped kart
  // can still turn itself around instead of parking facing the barrier.
  const speedFactor = Math.max(0.42, Math.min(1, Math.abs(kart.speed) / 220));
  let turnRate = 2.05 * speedFactor * Math.min(1.25, grip);
  if (kart.drifting) turnRate = 2.9 * speedFactor * stats.driftStability;
  if (!spinning) {
    const steer = kart.drifting
      ? kart.driftDir * (0.72 + 0.28 * input.steer * kart.driftDir)
      : input.steer;
    kart.angle += steer * turnRate * dt * Math.sign(kart.speed || 1);
    kart.steerVisual += ((kart.drifting ? kart.driftDir : input.steer) - kart.steerVisual) * Math.min(1, dt * 10);
  }

  // --- longitudinal: throttle, brake/reverse, drag toward top speed ---
  if (!spinning) {
    if (input.throttle > 0) {
      kart.speed += BASE_ACCEL * stats.accel * input.throttle * dt * (kart.boostTime > 0 ? 1.5 : 1);
    } else if (input.throttle < 0) {
      kart.speed += (kart.speed > 30 ? -620 : -190) * dt;
    }
  }
  const drag = kart.drifting ? 0.16 : 0.055;
  kart.speed -= kart.speed * drag * env.dragScale * dt * 3.2;
  if (kart.speed > topSpeed) kart.speed = Math.max(topSpeed, kart.speed - 520 * dt);
  kart.speed = Math.max(-130, kart.speed);
  kart.topSpeedSeen = Math.max(kart.topSpeedSeen, kart.speed);

  kart.x += Math.cos(kart.angle) * kart.speed * dt;
  kart.y += Math.sin(kart.angle) * kart.speed * dt;
}

// Slipstream: sitting in the cone behind a rival charges a burst. Returns
// true on the step the burst fires.
export function updateSlipstream(kart, rivals, dt) {
  let tucked = false;
  if (kart.speed > 240 && kart.spinTime <= 0) {
    for (const other of rivals) {
      if (other === kart || other.finished || other.eliminated) continue;
      const dx = other.x - kart.x;
      const dy = other.y - kart.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 46 || dist > 150) continue;
      const ahead = (dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle)) / dist;
      if (ahead > 0.93 && Math.abs(other.speed - kart.speed) < 190) { tucked = true; break; }
    }
  }
  if (tucked) {
    kart.slipstream = Math.min(1, kart.slipstream + dt / 1.1);
    if (kart.slipstream >= 1) {
      kart.slipstream = 0;
      kart.boostTime = Math.max(kart.boostTime, 0.9);
      kart.boostPower = Math.max(kart.boostPower, 1.34);
      return true;
    }
  } else {
    kart.slipstream = Math.max(0, kart.slipstream - dt * 0.7);
  }
  return false;
}
