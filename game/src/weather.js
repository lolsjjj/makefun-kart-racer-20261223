// weather.js — living skies for DRIFTLINE GP. Author: lolsjjj.
//
// Every circuit has a signature sky, and every race rolls one of its moods:
// Coral Coast can turn to sea-spray rain, Frostpine to a whiteout squall,
// Oasis to a sand haze that eats the horizon. Weather is not a filter laid
// over the picture — it is a system with three honest effects the driver
// feels through the wheel:
//
//   1. Grip. Wet, icy, sandy or leaf-strewn tarmac steers a little less
//      eagerly (never below 0.90, so a race is never ruined, only seasoned).
//      Offroad suffers more than the racing line, which rewards staying on
//      the clean part of the track when the sky turns.
//   2. Wind. Gusts arrive on a slow sine plus a seeded random walk and push
//      every kart sideways by the same small force, so a crosswind on the
//      Skyport straight is a shared problem, not a dice roll against you.
//   3. Visibility. Rain streaks, snow, sand, leaves, embers, petals, steam
//      and crystal motes are drawn in screen space over the world, with a
//      soft vignette whose strength tracks the mood's intensity. The HUD
//      badge names the mood so the player always knows why the kart feels
//      the way it does.
//
// Intensity breathes over the race: a mood eases in after the countdown,
// peaks somewhere in the middle laps, and may clear or deepen once, with a
// commentary-friendly announcement flag the race layer can read. All of it
// is deterministic under the race seed, so the headless verifier and the
// screenshot staging see exactly the sky a player would.

export const WEATHER_KINDS = {
  clear: {
    id: 'clear', label: 'Clear skies', icon: '☀️',
    gripRoad: 1, gripOffroad: 1, drag: 1, wind: 0, visibility: 1,
    particle: 'none', tint: 'rgba(255,244,200,0.00)', advice: 'Full grip. Send it.',
  },
  spray: {
    id: 'spray', label: 'Sea-spray rain', icon: '🌧️',
    gripRoad: 0.94, gripOffroad: 0.86, drag: 1.04, wind: 14, visibility: 0.82,
    particle: 'rain', tint: 'rgba(70,110,160,0.14)', advice: 'Wet line: brake a kart-length early.',
  },
  emberfall: {
    id: 'emberfall', label: 'Ember fall', icon: '🌋',
    gripRoad: 0.98, gripOffroad: 0.9, drag: 1.01, wind: 10, visibility: 0.88,
    particle: 'ember', tint: 'rgba(255,110,40,0.10)', advice: 'Ash on the rim: drifts run wide.',
  },
  squall: {
    id: 'squall', label: 'Snow squall', icon: '🌨️',
    gripRoad: 0.91, gripOffroad: 0.8, drag: 1.05, wind: 20, visibility: 0.74,
    particle: 'snow', tint: 'rgba(210,235,255,0.18)', advice: 'Ice-slick: feather the steering.',
  },
  sandhaze: {
    id: 'sandhaze', label: 'Sand haze', icon: '🏜️',
    gripRoad: 0.96, gripOffroad: 0.84, drag: 1.06, wind: 26, visibility: 0.78,
    particle: 'sand', tint: 'rgba(232,190,110,0.20)', advice: 'Crosswind gusts: hold your line.',
  },
  steam: {
    id: 'steam', label: 'Market steam', icon: '🏮',
    gripRoad: 0.97, gripOffroad: 0.9, drag: 1.02, wind: 6, visibility: 0.86,
    particle: 'steam', tint: 'rgba(255,150,190,0.10)', advice: 'Slick lantern alleys: short drifts.',
  },
  leafdrift: {
    id: 'leafdrift', label: 'Leaf drift', icon: '🍃',
    gripRoad: 0.95, gripOffroad: 0.87, drag: 1.02, wind: 12, visibility: 0.9,
    particle: 'leaf', tint: 'rgba(120,200,120,0.10)', advice: 'Leaves on the apex: do not clip early.',
  },
  crosswind: {
    id: 'crosswind', label: 'Runway crosswind', icon: '🛫',
    gripRoad: 0.99, gripOffroad: 0.93, drag: 1.03, wind: 34, visibility: 0.94,
    particle: 'streak', tint: 'rgba(180,220,255,0.08)', advice: 'Gusts on the apron: steer into them.',
  },
  motes: {
    id: 'motes', label: 'Crystal motes', icon: '🔮',
    gripRoad: 0.97, gripOffroad: 0.89, drag: 1.01, wind: 8, visibility: 0.87,
    particle: 'mote', tint: 'rgba(180,110,255,0.12)', advice: 'Glittering dust: the shortcut shines.',
  },
  breeze: {
    id: 'breeze', label: 'Sea breeze', icon: '🌤️',
    gripRoad: 1, gripOffroad: 0.97, drag: 1, wind: 10, visibility: 0.97,
    particle: 'petal', tint: 'rgba(255,255,255,0.04)', advice: 'A gentle push down the coast straight.',
  },
};

// Which moods each circuit can roll, weighted by repetition. The first entry
// is the circuit's postcard sky and the most likely roll.
export const WEATHER_BY_TRACK = {
  coral: ['breeze', 'breeze', 'spray', 'clear'],
  ember: ['emberfall', 'emberfall', 'clear', 'sandhaze'],
  frost: ['squall', 'squall', 'clear', 'breeze'],
  oasis: ['sandhaze', 'sandhaze', 'clear', 'breeze'],
  neon: ['steam', 'steam', 'spray', 'clear'],
  bamboo: ['leafdrift', 'leafdrift', 'spray', 'clear'],
  skyport: ['crosswind', 'crosswind', 'clear', 'breeze'],
  magma: ['motes', 'motes', 'emberfall', 'clear'],
};

const MAX_PARTICLES = 240;

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Create the weather state for one race. `rng` is the race's seeded rng so
// replays, screenshots and the verifier all agree on the sky.
export function createWeather(trackId, rng) {
  const table = WEATHER_BY_TRACK[trackId] ?? ['clear'];
  const kindId = table[Math.floor(rng() * table.length) % table.length];
  const kind = WEATHER_KINDS[kindId];
  const peak = 0.55 + rng() * 0.45; // how hard this mood will press
  const weather = {
    trackId,
    kind,
    kindId,
    // Intensity 0..1 eases in, breathes, and may shift once mid-race.
    intensity: 0,
    peak,
    phase: rng() * Math.PI * 2,
    windAngle: rng() * Math.PI * 2,
    windNow: 0,
    gust: 0,
    gustTimer: 4 + rng() * 6,
    shiftAt: 55 + rng() * 70, // race-time of the possible mid-race shift
    shifted: false,
    announcement: null, // {text, time} for the commentary layer to consume
    particles: [],
    time: 0,
    seed: Math.floor(rng() * 1e9),
  };
  seedParticles(weather, rng);
  return weather;
}

function seedParticles(weather, rng) {
  weather.particles = [];
  if (weather.kind.particle === 'none') return;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    weather.particles.push(spawnParticle(weather, rng, true));
  }
}

function spawnParticle(weather, rng, anywhere = false) {
  const kind = weather.kind.particle;
  const p = {
    x: rng() * 1280,
    y: anywhere ? rng() * 800 : -20 - rng() * 60,
    size: 1 + rng() * 3,
    speed: 0.6 + rng() * 0.8,
    sway: rng() * Math.PI * 2,
    spin: (rng() - 0.5) * 4,
    alpha: 0.25 + rng() * 0.65,
  };
  if (kind === 'rain') { p.size = 9 + rng() * 14; p.speed = 2.6 + rng() * 1.6; }
  if (kind === 'snow') { p.size = 2 + rng() * 4.5; p.speed = 0.5 + rng() * 0.7; }
  if (kind === 'sand') { p.size = 1 + rng() * 2.4; p.speed = 2.2 + rng() * 2.2; p.y = rng() * 800; p.x = anywhere ? rng() * 1280 : -30; }
  if (kind === 'leaf' || kind === 'petal') { p.size = 4 + rng() * 6; p.speed = 0.55 + rng() * 0.6; }
  if (kind === 'ember' || kind === 'mote') { p.size = 1.6 + rng() * 3.4; p.speed = 0.35 + rng() * 0.6; p.y = anywhere ? rng() * 800 : 820; }
  if (kind === 'steam') { p.size = 26 + rng() * 54; p.speed = 0.22 + rng() * 0.3; p.alpha = 0.05 + rng() * 0.09; }
  if (kind === 'streak') { p.size = 26 + rng() * 60; p.speed = 3 + rng() * 2.4; p.y = rng() * 800; p.x = anywhere ? rng() * 1280 : -90; }
  return p;
}

// Grip multiplier for a surface under the current sky. Road keeps at least
// 0.90 of its bite; offroad is where weather really punishes wandering.
export function weatherGrip(weather, surface) {
  if (!weather) return 1;
  const kind = weather.kind;
  const target = surface === 'road' ? kind.gripRoad
    : surface === 'shortcut' ? (kind.gripRoad + kind.gripOffroad) / 2
    : kind.gripOffroad;
  return lerp(1, target, weather.intensity);
}

export function weatherDrag(weather) {
  if (!weather) return 1;
  return lerp(1, weather.kind.drag, weather.intensity);
}

// Sideways wind force (world units/s^2) shared by the whole field.
export function weatherWindForce(weather) {
  if (!weather) return { x: 0, y: 0 };
  const strength = weather.windNow * weather.intensity;
  return {
    x: Math.cos(weather.windAngle) * strength,
    y: Math.sin(weather.windAngle) * strength,
  };
}

export function weatherLabel(weather) {
  if (!weather) return 'Clear skies';
  const strength = weather.intensity < 0.25 ? 'light'
    : weather.intensity < 0.6 ? 'steady'
    : weather.intensity < 0.85 ? 'strong' : 'fierce';
  return `${weather.kind.icon} ${weather.kind.label} · ${strength}`;
}

export function weatherAdvice(weather) {
  return weather ? weather.kind.advice : '';
}

// Forecast lines for the countdown / track card: what the sky is doing and
// what it will do to the kart, in plain words.
export function weatherForecast(weather) {
  if (!weather) return [];
  const kind = weather.kind;
  const gripPct = Math.round((1 - kind.gripRoad) * 100);
  const lines = [`${kind.icon} ${kind.label} over the circuit`];
  if (gripPct > 0) lines.push(`Road grip −${gripPct}% at full strength`);
  if (kind.wind >= 20) lines.push('Gusts will push every kart sideways');
  if (kind.visibility < 0.85) lines.push('Visibility down — trust the minimap');
  lines.push(kind.advice);
  return lines;
}

// Advance the sky one fixed step. Called by the race layer; also nudges
// every kart by the shared wind so the effect is real in the simulation,
// not just in the drawing.
export function stepWeather(weather, race, dt, rng) {
  if (!weather) return;
  weather.time += dt;
  const raceTime = race ? race.time : weather.time;

  // Intensity envelope: ease in over ~14 s, breathe on a slow sine, and
  // settle toward the peak. A clear sky stays a whisper.
  const easeIn = clamp(raceTime / 14, 0, 1);
  const breathe = 0.82 + 0.18 * Math.sin(weather.time * 0.11 + weather.phase);
  const target = weather.peak * easeIn * breathe;
  weather.intensity += (target - weather.intensity) * Math.min(1, dt * 0.35);

  // The one mid-race shift: the sky either clears a little or digs in.
  // Announced once so commentary can call it and the player can adapt.
  if (!weather.shifted && raceTime > weather.shiftAt && race && race.phase === 'racing') {
    weather.shifted = true;
    const clears = rng() < 0.45;
    if (clears) {
      weather.peak = Math.max(0.18, weather.peak * 0.45);
      weather.announcement = {
        text: `The ${weather.kind.label.toLowerCase()} is easing — grip is coming back`,
        time: raceTime,
      };
    } else {
      weather.peak = Math.min(1, weather.peak * 1.3 + 0.12);
      weather.announcement = {
        text: `The ${weather.kind.label.toLowerCase()} digs in — hold on out there`,
        time: raceTime,
      };
    }
  }

  // Gusts: a slow base wind plus occasional pushes that decay.
  weather.gustTimer -= dt;
  if (weather.gustTimer <= 0) {
    weather.gustTimer = 5 + rng() * 9;
    weather.gust = 0.5 + rng() * 1.1;
    weather.windAngle += (rng() - 0.5) * 0.9;
  }
  weather.gust = Math.max(0, weather.gust - dt * 0.28);
  const base = weather.kind.wind * (0.55 + 0.45 * Math.sin(weather.time * 0.23 + weather.phase));
  weather.windNow = base * (1 + weather.gust);

  // Apply the shared wind to every kart still racing. Small on purpose:
  // at full strength it is a nudge you steer against, never a shove.
  if (race && race.phase === 'racing') {
    const force = weatherWindForce(weather);
    if (force.x !== 0 || force.y !== 0) {
      for (const kart of race.karts) {
        if (kart.eliminated || kart.finished) continue;
        kart.x += force.x * dt * dt * 2.4;
        kart.y += force.y * dt * dt * 2.4;
      }
    }
  }

  stepParticles(weather, dt, rng);
}

function stepParticles(weather, dt, rng) {
  const kind = weather.kind.particle;
  if (kind === 'none') return;
  const windX = Math.cos(weather.windAngle) * weather.windNow * 2.2;
  for (const p of weather.particles) {
    p.sway += dt * (1.2 + p.speed);
    switch (kind) {
      case 'rain':
        p.y += 620 * p.speed * dt;
        p.x += (windX - 90) * dt;
        break;
      case 'snow':
        p.y += 74 * p.speed * dt;
        p.x += (windX * 0.7 + Math.sin(p.sway) * 34) * dt;
        break;
      case 'sand':
      case 'streak':
        p.x += 430 * p.speed * dt;
        p.y += Math.sin(p.sway) * 22 * dt;
        break;
      case 'leaf':
      case 'petal':
        p.y += 62 * p.speed * dt;
        p.x += (windX + Math.sin(p.sway) * 58) * dt;
        p.spin += dt * 2.2;
        break;
      case 'ember':
      case 'mote':
        p.y -= 46 * p.speed * dt;
        p.x += (windX * 0.5 + Math.sin(p.sway) * 26) * dt;
        break;
      case 'steam':
        p.y -= 30 * p.speed * dt;
        p.x += (windX * 0.4 + Math.sin(p.sway) * 14) * dt;
        break;
      default:
        break;
    }
    if (p.y > 850 || p.y < -90 || p.x > 1420 || p.x < -140) {
      Object.assign(p, spawnParticle(weather, rng, false));
      if (kind === 'sand' || kind === 'streak') { p.x = -40 - rng() * 60; p.y = rng() * 800; }
      if (kind === 'ember' || kind === 'mote' || kind === 'steam') { p.y = 830; p.x = rng() * 1280; }
    }
  }
}

// Draw the sky over the world in screen space. Called after the world and
// before the HUD, so weather never hides a HUD number.
export function drawWeather(ctx, weather, time, viewW = 1280, viewH = 800) {
  if (!weather || weather.intensity < 0.02) return;
  const kind = weather.kind;
  const alpha = clamp(weather.intensity, 0, 1);

  // Colour wash + edge vignette scaled by how hard the mood is pressing.
  ctx.fillStyle = kind.tint;
  ctx.fillRect(0, 0, viewW, viewH);
  if (kind.visibility < 0.95) {
    const grad = ctx.createRadialGradient(
      viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.34,
      viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72,
    );
    const edge = (1 - kind.visibility) * alpha * 0.85;
    grad.addColorStop(0, 'rgba(10,14,24,0)');
    grad.addColorStop(1, `rgba(10,14,24,${edge.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  const particle = kind.particle;
  if (particle === 'none') return;
  const shown = Math.floor(weather.particles.length * (0.25 + 0.75 * alpha));
  ctx.save();
  for (let i = 0; i < shown; i++) {
    const p = weather.particles[i];
    drawParticle(ctx, particle, p, alpha, time);
  }
  ctx.restore();
}

function drawParticle(ctx, particle, p, alpha, time) {
  const a = p.alpha * alpha;
  switch (particle) {
    case 'rain': {
      ctx.strokeStyle = `rgba(190,220,255,${(a * 0.75).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.size * 0.22, p.y + p.size);
      ctx.stroke();
      break;
    }
    case 'snow': {
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 7);
      ctx.fill();
      break;
    }
    case 'sand': {
      ctx.fillStyle = `rgba(240,205,140,${(a * 0.8).toFixed(3)})`;
      ctx.fillRect(p.x, p.y, p.size * 5, Math.max(1, p.size * 0.7));
      break;
    }
    case 'streak': {
      ctx.strokeStyle = `rgba(230,245,255,${(a * 0.4).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.size, p.y);
      ctx.stroke();
      break;
    }
    case 'leaf':
    case 'petal': {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin + Math.sin(p.sway) * 0.7);
      ctx.fillStyle = particle === 'leaf'
        ? `rgba(110,190,90,${a.toFixed(3)})`
        : `rgba(255,205,220,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, 7);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'ember':
    case 'mote': {
      const flicker = 0.65 + 0.35 * Math.sin(time * 6 + p.sway * 3);
      ctx.fillStyle = particle === 'ember'
        ? `rgba(255,${140 + Math.floor(60 * flicker)},60,${(a * flicker).toFixed(3)})`
        : `rgba(205,160,255,${(a * flicker).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * flicker, 0, 7);
      ctx.fill();
      break;
    }
    case 'steam': {
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      grad.addColorStop(0, `rgba(255,235,245,${(a * alpha).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,235,245,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 7);
      ctx.fill();
      break;
    }
    default:
      break;
  }
}

// One-line summary for the run log / verifier: proves the sky rolled, how
// hard it pressed, and that grip stayed inside the promised band.
export function weatherSummary(weather) {
  if (!weather) return 'weather: none';
  return [
    `weather=${weather.kindId}`,
    `peak=${weather.peak.toFixed(2)}`,
    `intensity=${weather.intensity.toFixed(2)}`,
    `roadGrip=${weatherGrip(weather, 'road').toFixed(3)}`,
    `offroadGrip=${weatherGrip(weather, 'offroad').toFixed(3)}`,
    `wind=${weather.windNow.toFixed(1)}`,
    `shifted=${weather.shifted}`,
  ].join(' ');
}
