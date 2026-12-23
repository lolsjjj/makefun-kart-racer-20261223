// ai.js — rival drivers. Each rival steers for a point on the racing line
// ahead of its own progress, offset by its personality's line wobble, brakes
// for curvature it cannot hold, drifts corners it loves, sometimes dives for
// the shortcut, fights for position when aggressive, and spends items the
// way its taste dictates. Rubber-banding is gentle and capped: the pack
// stays in the race, nobody teleports.

import { SAMPLES, sampleAt } from './tracks.js';
import { itemById } from './items.js';

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Curvature ahead: how much the centre line bends over the next stretch.
export function curvatureAhead(track, index, span = 42) {
  const a = track.samples[((index % SAMPLES) + SAMPLES) % SAMPLES];
  const b = track.samples[(((index + span) % SAMPLES) + SAMPLES) % SAMPLES];
  return Math.abs(angleDelta(Math.atan2(b.ty, b.tx), Math.atan2(a.ty, a.tx)));
}

export function aiInput(race, kart, dt) {
  const track = race.track;
  const personality = kart.personality;
  const lookahead = 26 + Math.abs(kart.speed) * 0.11;
  const wobble = Math.sin(race.time * 0.35 + kart.aiSeed) * personality.lineWobble;
  let targetIndex = kart.sampleIndex + lookahead;
  let lateralTarget = wobble;

  // Shortcut dive: when the mouth is near and this driver is curious, aim
  // through the chord instead of around the bend.
  const sc = track.shortcut;
  const toMouth = ((sc.from - kart.sampleIndex) % SAMPLES + SAMPLES) % SAMPLES;
  if (!kart.onShortcut && toMouth < 90 && kart.shortcutDecision === undefined) {
    kart.shortcutDecision = race.rng() < personality.shortcutLove * 0.75;
  }
  if (kart.sampleIndex > sc.to && kart.sampleIndex < sc.to + 120) kart.shortcutDecision = undefined;
  let target;
  if (kart.onShortcut || (kart.shortcutDecision && toMouth < 70)) {
    const exit = track.samples[(sc.to + 14) % SAMPLES];
    target = { x: exit.x, y: exit.y };
    if (kart.onShortcut) target = { x: sc.bx, y: sc.by };
  } else {
    const s = sampleAt(track, targetIndex);
    target = { x: s.x + s.nx * lateralTarget, y: s.y + s.ny * lateralTarget };
  }

  // Aggression: if a rival is just ahead and offset, lean toward their line
  // to attempt the pass instead of following politely.
  if (personality.aggression > 0.6) {
    for (const other of race.karts) {
      if (other === kart || other.finished || other.eliminated) continue;
      const gap = other.totalProgress - kart.totalProgress;
      if (gap > 4 && gap < 60) {
        target.x = target.x * 0.55 + other.x * 0.45;
        target.y = target.y * 0.55 + other.y * 0.45;
        break;
      }
    }
  }

  // Recovery: beached offroad or facing the barrier, aim back at the centre
  // line and three-point-turn if needed — a rival must never park for good.
  const beached = Math.abs(kart.lateral) > track.halfWidth + 26 && !kart.onShortcut;
  if (beached) {
    const s = sampleAt(track, kart.sampleIndex + 12);
    target = { x: s.x, y: s.y };
  }
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleDelta(desired, kart.angle);
  if (beached && Math.abs(diff) > 1.15 && Math.abs(kart.speed) < 90) {
    // Turn around in place, nose toward the course, then drive out.
    return { throttle: 0.35, steer: diff > 0 ? 1 : -1, drift: false };
  }
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed: brake for bends beyond this driver's nerve.
  const bend = curvatureAhead(track, kart.sampleIndex, 64);
  const nerve = 0.62 + personality.skill * 0.5;
  let throttle = 1;
  const cornerSpeed = 430 * Math.max(0.36, 1.06 - bend * nerve * 1.18);
  if (kart.speed > cornerSpeed + 26) throttle = kart.speed > cornerSpeed + 110 ? -0.7 : 0.15;
  if (Math.abs(diff) > 1.9) throttle = 0.3; // pointing the wrong way: turn around

  // Drift the corners they love, hold for the tier they can afford. The
  // bend's sign tells the driver which way to throw the kart; once drifting
  // they keep steering into it until the charge is worth releasing.
  const a = track.samples[((kart.sampleIndex % SAMPLES) + SAMPLES) % SAMPLES];
  const b = track.samples[(((kart.sampleIndex + 52) % SAMPLES) + SAMPLES) % SAMPLES];
  const bendSigned = angleDelta(Math.atan2(b.ty, b.tx), Math.atan2(a.ty, a.tx));
  const wantDrift = kart.speed > 235 && personality.driftLove > 0.4 &&
    Math.abs(bendSigned) > 0.42 && Math.abs(diff) > 0.16 &&
    Math.sign(diff) === Math.sign(bendSigned);
  const drift = (wantDrift || (kart.drifting && Math.abs(bendSigned) > 0.28)) &&
    kart.driftCharge < 0.55 + personality.driftLove * 1.6;

  return { throttle, steer, drift };
}

// When a rival spends its item. Taste shapes timing: boosters fire on
// straights, seekers wait for a target in range, hazards drop when chased.
export function aiWantsItem(race, kart) {
  if (!kart.item || kart.rouletteTime > 0 || kart.spinTime > 0) return false;
  const kind = itemById(kart.item).kind;
  const ahead = race.karts.filter((k) => k !== kart && k.totalProgress > kart.totalProgress);
  const behind = race.karts.filter((k) => k !== kart && k.totalProgress < kart.totalProgress);
  const gapAhead = ahead.length ? Math.min(...ahead.map((k) => k.totalProgress - kart.totalProgress)) : Infinity;
  const gapBehind = behind.length ? Math.min(...behind.map((k) => kart.totalProgress - k.totalProgress)) : Infinity;
  switch (kind) {
    case 'boost': return curvatureAhead(race.track, kart.sampleIndex, 60) < 0.5;
    case 'seeker': return gapAhead < 260;
    case 'hazard': case 'grease': return gapBehind < 200;
    case 'shield': return gapBehind < 320 || race.rng() < 0.01;
    case 'storm': return kart.position >= 6 && ahead.length >= 4;
    case 'star': case 'ghost': case 'magnet': return gapAhead < 420;
    case 'twin': return true;
    default: return race.rng() < 0.02;
  }
}

// Gentle pack-keeping: rivals far behind the player gain a little pace,
// leaders ease off a touch. Capped at ±6% so skill still decides.
export function rubberBandScale(kart, playerProgress) {
  const gap = (playerProgress - kart.totalProgress) / 480; // in laps-ish
  return Math.max(0.94, Math.min(1.06, 1 + gap * 0.05));
}
