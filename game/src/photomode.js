// photomode.js — replay recorder, highlight reel and photo mode for
// DRIFTLINE GP. Author: lolsjjj.
//
// Every race deserves a souvenir. While you drive, this module quietly
// records the whole field ten times a second into a rolling replay and
// bookmarks the moments worth keeping: the pass into the top three, the
// pink-spark drift, the spin you caused, the slipstream pounce, the
// statement pass on your nemesis, the chequered flag. Press F at any
// point — mid-race or on the podium — and time stops: scrub the replay
// with the arrow keys, orbit and zoom the camera, cycle four film
// filters, read the auto-written caption, and press S to save the frame
// as a PNG postcard.
//
// The recorder stores plain snapshots, never references, so scrubbing
// cannot disturb the live simulation. Drawing a replay frame builds a
// shallow copy of the race with snapshot karts, which means the real
// renderer draws the memory exactly as it drew the moment.

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const REPLAY_HZ = 10;
export const REPLAY_SECONDS = 180; // a full Grand Prix race, kept whole
const MAX_FRAMES = REPLAY_HZ * REPLAY_SECONDS;
const MAX_HIGHLIGHTS = 24;

// Film filters, applied as a colour wash plus vignette over the frame.
// Each one is a mood the circuits already suggest: market neon, caldera
// dusk, frostpine silver, and the honest broadcast look.
export const FILTERS = [
  { id: 'broadcast', name: 'Broadcast', wash: null, vignette: 0.12 },
  { id: 'vivid', name: 'Neon Vivid', wash: 'rgba(255,90,158,0.10)', vignette: 0.2 },
  { id: 'sunset', name: 'Caldera Sunset', wash: 'rgba(255,140,66,0.16)', vignette: 0.3 },
  { id: 'silver', name: 'Frostpine Silver', wash: 'rgba(160,200,230,0.14)', vignette: 0.26 },
];

export function filterById(id) {
  return FILTERS.find((f) => f.id === id) ?? FILTERS[0];
}

// What counts as a highlight, and how the reel labels it. Priority
// decides which moments survive when the reel is full.
export const HIGHLIGHT_KINDS = {
  win: { label: '🏆 The win', priority: 10 },
  statement: { label: '📖 Statement pass', priority: 9 },
  podiumPass: { label: '🥉 Into the top three', priority: 8 },
  spinCaused: { label: '✦ You spun a rival', priority: 7 },
  pinkDrift: { label: '💗 Pink-spark drift', priority: 6 },
  slipstream: { label: '💨 Slipstream pounce', priority: 6 },
  shortcut: { label: '🗺 Shortcut dive', priority: 5 },
  spun: { label: '🌀 You got spun', priority: 4 },
  pitStop: { label: '🔧 Pit stop', priority: 4 },
  finalLap: { label: '🔔 Final lap', priority: 5 },
};

export function createReplay() {
  return {
    frames: [], // {t, karts: [snapshot…], playerIndex}
    highlights: [], // {t, kind, label, frameIndex}
    timer: 0,
    prevPlayerPosition: null,
    prevDriftTier: 0,
    wasOnShortcut: false,
    recordedSeconds: 0,
  };
}

function snapshotKart(kart) {
  return {
    id: kart.id,
    x: kart.x,
    y: kart.y,
    angle: kart.angle,
    speed: kart.speed,
    position: kart.position,
    drifting: kart.drifting,
    driftTier: kart.driftTier,
    boostTime: kart.boostTime,
    shield: kart.shield,
    ghostTime: kart.ghostTime,
    starTime: kart.starTime,
    shrinkTime: kart.shrinkTime,
    slipstream: kart.slipstream,
    steerVisual: kart.steerVisual,
    eliminated: kart.eliminated,
    finished: kart.finished,
  };
}

function addHighlight(replay, race, kind) {
  const meta = HIGHLIGHT_KINDS[kind];
  if (!meta) return;
  const last = replay.highlights.at(-1);
  if (last && last.kind === kind && race.time - last.t < 4) return;
  replay.highlights.push({
    t: race.time,
    kind,
    label: meta.label,
    priority: meta.priority,
    frameIndex: Math.max(0, replay.frames.length - 1),
  });
  if (replay.highlights.length > MAX_HIGHLIGHTS) {
    // Keep the best moments, in the order they happened.
    const ranked = [...replay.highlights].sort((a, b) => b.priority - a.priority);
    const keep = new Set(ranked.slice(0, MAX_HIGHLIGHTS));
    replay.highlights = replay.highlights.filter((h) => keep.has(h));
  }
}

// Record one fixed step. Cheap by design: a snapshot at 10 Hz, event
// checks every step, nothing allocated on the steps in between.
export function stepReplay(replay, race, dt) {
  if (!replay || !race || race.phase !== 'racing') return;
  const player = race.player;

  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    if (event.type === 'statement' && kart?.isPlayer) addHighlight(replay, race, 'statement');
    if (event.type === 'slipstream' && kart?.isPlayer) addHighlight(replay, race, 'slipstream');
    if (event.type === 'spin' && event.source?.isPlayer) addHighlight(replay, race, 'spinCaused');
    if (event.type === 'spin' && kart?.isPlayer) addHighlight(replay, race, 'spun');
    if (event.type === 'pit-out' && kart?.isPlayer) addHighlight(replay, race, 'pitStop');
    if (event.type === 'lap' && kart?.isPlayer && player.lap === race.lapsTotal
        && race.mode !== 'elimination') {
      addHighlight(replay, race, 'finalLap');
    }
    if (event.type === 'finish' && kart?.isPlayer && player.position === 1) {
      addHighlight(replay, race, 'win');
    }
  }

  if (replay.prevPlayerPosition !== null
      && replay.prevPlayerPosition > 3 && player.position <= 3 && race.time > 8) {
    addHighlight(replay, race, 'podiumPass');
  }
  replay.prevPlayerPosition = player.position;

  if (player.drifting && player.driftTier >= 3 && replay.prevDriftTier < 3) {
    addHighlight(replay, race, 'pinkDrift');
  }
  replay.prevDriftTier = player.drifting ? player.driftTier : 0;

  if (player.onShortcut && !replay.wasOnShortcut) {
    addHighlight(replay, race, 'shortcut');
  }
  replay.wasOnShortcut = player.onShortcut;

  replay.timer -= dt;
  if (replay.timer <= 0) {
    replay.timer = 1 / REPLAY_HZ;
    replay.frames.push({
      t: race.time,
      karts: race.karts.map(snapshotKart),
    });
    if (replay.frames.length > MAX_FRAMES) replay.frames.shift();
    replay.recordedSeconds = replay.frames.length / REPLAY_HZ;
  }
}

// Interpolated frame at a fractional index, so scrubbing and slow-motion
// playback glide instead of stepping at the recording rate.
export function frameAt(replay, indexFloat) {
  const frames = replay.frames;
  if (!frames.length) return null;
  const clamped = Math.max(0, Math.min(frames.length - 1, indexFloat));
  const low = Math.floor(clamped);
  const high = Math.min(frames.length - 1, low + 1);
  const frac = clamped - low;
  const a = frames[low];
  const b = frames[high];
  if (frac === 0 || a === b) return a;
  const karts = a.karts.map((ka, i) => {
    const kb = b.karts[i] ?? ka;
    let angleDiff = kb.angle - ka.angle;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    return {
      ...ka,
      x: ka.x + (kb.x - ka.x) * frac,
      y: ka.y + (kb.y - ka.y) * frac,
      angle: ka.angle + angleDiff * frac,
      speed: ka.speed + (kb.speed - ka.speed) * frac,
    };
  });
  return { t: a.t + (b.t - a.t) * frac, karts };
}

// Build the race-shaped object the renderer draws for a replay frame:
// same track, same weather, snapshot karts wearing their real colours.
export function raceAtFrame(race, frame) {
  if (!frame) return race;
  const byId = new Map(frame.karts.map((k) => [k.id, k]));
  const karts = race.karts.map((kart) => {
    const snap = byId.get(kart.id);
    return snap ? { ...kart, ...snap, hideName: false } : kart;
  });
  return {
    ...race,
    time: frame.t,
    karts,
    player: karts.find((k) => k.isPlayer) ?? race.player,
    projectiles: [],
    hazards: [],
    messages: [],
  };
}

// Photo-mode state: where in the reel you are, whether it plays, and how
// the camera frames it. Opening photo mode jumps to the best highlight.
export function createPhotoState(replay) {
  const best = [...replay.highlights].sort((a, b) => b.priority - a.priority)[0];
  return {
    index: best ? best.frameIndex : Math.max(0, replay.frames.length - 1),
    playing: false,
    speed: 1, // replay seconds per real second
    filter: 'broadcast',
    zoom: 0.95,
    orbit: 0, // extra camera rotation, radians
    follow: true, // camera follows the player kart
    savedCount: 0,
    flash: 0, // shutter flash timer
    director: null, // auto-director montage state (R key)
  };
}

export function stepPhoto(photo, replay, dt) {
  if (!photo || !replay.frames.length) return;
  photo.flash = Math.max(0, photo.flash - dt * 2.4);
  if (photo.playing) {
    photo.index += dt * REPLAY_HZ * photo.speed;
    if (photo.index >= replay.frames.length - 1) {
      photo.index = replay.frames.length - 1;
      photo.playing = false;
    }
  }
}

export function scrubPhoto(photo, replay, deltaFrames) {
  photo.index = Math.max(0, Math.min(replay.frames.length - 1, photo.index + deltaFrames));
  photo.playing = false;
  return photo.index;
}

export function jumpToHighlight(photo, replay, direction = 1) {
  if (!replay.highlights.length) return null;
  const sorted = [...replay.highlights].sort((a, b) => a.frameIndex - b.frameIndex);
  let target = null;
  if (direction > 0) {
    target = sorted.find((h) => h.frameIndex > photo.index + 2) ?? sorted[0];
  } else {
    target = [...sorted].reverse().find((h) => h.frameIndex < photo.index - 2)
      ?? sorted.at(-1);
  }
  photo.index = target.frameIndex;
  photo.playing = false;
  return target;
}

export function cycleFilter(photo, direction = 1) {
  const index = FILTERS.findIndex((f) => f.id === photo.filter);
  const next = FILTERS[(index + direction + FILTERS.length) % FILTERS.length];
  photo.filter = next.id;
  return next;
}

export function cycleSpeed(photo) {
  const speeds = [0.25, 0.5, 1, 2];
  const index = speeds.indexOf(photo.speed);
  photo.speed = speeds[(index + 1) % speeds.length];
  return photo.speed;
}

// The caption written under the postcard: where, when, what place, and
// the nearest highlight's name if this frame is one of the moments.
export function photoCaption(photo, replay, race) {
  const frame = frameAt(replay, photo.index);
  if (!frame) return 'DRIFTLINE GP — no replay yet';
  const playerSnap = frame.karts.find((k) => k.id === 'player');
  const place = playerSnap ? ordinal(playerSnap.position) : '—';
  const near = replay.highlights.find(
    (h) => Math.abs(h.frameIndex - photo.index) <= REPLAY_HZ,
  );
  const parts = [
    `DRIFTLINE GP · ${race.track.name}`,
    `${place} at ${formatClock(frame.t)}`,
  ];
  if (near) parts.push(near.label.replace(/^\S+\s/, ''));
  if (playerSnap?.drifting) parts.push('mid-drift');
  else if ((playerSnap?.boostTime ?? 0) > 0) parts.push('on the boost');
  return parts.join(' — ');
}

function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]}`;
}

function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// Camera for a photo frame: follow the player (or hold the whole pack),
// with the player's orbit and zoom applied on top.
export function photoCamera(photo, replay, race) {
  const frame = frameAt(replay, photo.index);
  if (!frame) return { x: 0, y: 0, angle: 0, zoom: photo.zoom };
  const playerSnap = frame.karts.find((k) => k.id === 'player') ?? frame.karts[0];
  let cx = playerSnap.x;
  let cy = playerSnap.y;
  if (!photo.follow && frame.karts.length) {
    cx = frame.karts.reduce((sum, k) => sum + k.x, 0) / frame.karts.length;
    cy = frame.karts.reduce((sum, k) => sum + k.y, 0) / frame.karts.length;
  }
  return {
    x: cx + Math.cos(playerSnap.angle) * 60,
    y: cy + Math.sin(playerSnap.angle) * 60,
    angle: -playerSnap.angle - Math.PI / 2 + photo.orbit,
    zoom: photo.zoom,
  };
}

// Save the current canvas as a PNG postcard. Browser-only and guarded,
// so the headless verifier can import this module safely.
export function downloadPhoto(canvas, caption) {
  if (!canvas || typeof document === 'undefined') return false;
  try {
    const link = document.createElement('a');
    link.download = `driftline-gp-${caption.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    return true;
  } catch {
    return false;
  }
}

// The photo-mode frame furniture: filter wash, vignette, corner marks,
// timeline with highlight ticks, caption and the control legend.
export function drawPhotoOverlay(ctx, photo, replay, race, viewW = 1280, viewH = 800) {
  const filter = filterById(photo.filter);
  if (filter.wash) {
    ctx.fillStyle = filter.wash;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  if (filter.vignette > 0) {
    const grad = ctx.createRadialGradient(
      viewW / 2, viewH / 2, viewH * 0.42, viewW / 2, viewH / 2, viewH * 0.95,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${filter.vignette})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  if (photo.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${photo.flash * 0.85})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Viewfinder corner marks.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  const inset = 34;
  const arm = 54;
  const corners = [
    [inset, inset, 1, 1], [viewW - inset, inset, -1, 1],
    [inset, viewH - inset, 1, -1], [viewW - inset, viewH - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + arm * sx, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + arm * sy);
    ctx.stroke();
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText('📸 PHOTO MODE', 56, 62);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillText(
    `${filter.name} filter · ${photo.playing ? `playing ${photo.speed}×` : 'paused'} · zoom ${photo.zoom.toFixed(2)}`,
    56, 98,
  );

  // Timeline: the whole reel, highlight ticks, and the playhead.
  const barX = 120;
  const barW = viewW - 240;
  const barY = viewH - 118;
  ctx.fillStyle = 'rgba(10,12,26,0.78)';
  rounded(ctx, barX - 18, barY - 34, barW + 36, 104, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  rounded(ctx, barX, barY, barW, 12, 6);
  ctx.fill();
  const total = Math.max(1, replay.frames.length - 1);
  for (const highlight of replay.highlights) {
    const hx = barX + (highlight.frameIndex / total) * barW;
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(hx - 2, barY - 8, 4, 28);
  }
  const playX = barX + (photo.index / total) * barW;
  ctx.fillStyle = '#ff5a9e';
  ctx.beginPath();
  ctx.arc(playX, barY + 6, 11, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(photoCaption(photo, replay, race), viewW / 2, barY + 38);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `16px ${FONT}`;
  ctx.fillText(
    '←/→ scrub · Space play · R director cut · [ ] highlights · C filter · ,/. orbit · +/− zoom · S save PNG · F/Esc back',
    viewW / 2, barY + 62,
  );
}

// Highlight list for the results screen: the reel's table of contents.
export function drawHighlightList(ctx, replay, x, y, w, maxRows = 5) {
  if (!replay?.highlights.length) return 0;
  const rows = [...replay.highlights]
    .sort((a, b) => b.priority - a.priority || a.t - b.t)
    .slice(0, maxRows);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText('🎬 HIGHLIGHT REEL — F for photo mode', x, y);
  rows.forEach((highlight, i) => {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `17px ${FONT}`;
    ctx.fillText(`${highlight.label} · ${formatClock(highlight.t)}`, x, y + 28 + i * 24);
  });
  return 28 + rows.length * 24;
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

// The auto-director: press R in photo mode and the reel plays itself —
// each highlight in turn, a breath before the moment, slow motion
// through it, then a cut to the next. A trailer for the race you just
// drove, cut by the same priorities that chose the highlights.
export function startDirector(photo, replay) {
  const cuts = [...replay.highlights]
    .sort((a, b) => a.frameIndex - b.frameIndex)
    .map((h) => ({
      from: Math.max(0, h.frameIndex - REPLAY_HZ * 1.2),
      to: Math.min(replay.frames.length - 1, h.frameIndex + REPLAY_HZ * 1.8),
      label: h.label,
    }));
  photo.director = cuts.length ? { cuts, at: 0, hold: 0 } : null;
  if (photo.director) {
    photo.index = cuts[0].from;
    photo.playing = true;
    photo.speed = 0.5;
  }
  return photo.director;
}

export function stepDirector(photo, replay, dt) {
  const director = photo.director;
  if (!director) return null;
  const cut = director.cuts[director.at];
  if (!cut) {
    photo.director = null;
    photo.playing = false;
    return null;
  }
  if (photo.index >= cut.to) {
    director.hold += dt;
    photo.playing = false;
    if (director.hold > 0.7) {
      director.at += 1;
      director.hold = 0;
      const next = director.cuts[director.at];
      if (next) {
        photo.index = next.from;
        photo.playing = true;
      } else {
        photo.director = null;
      }
    }
  }
  return director.cuts[director.at]?.label ?? null;
}

export function stopDirector(photo) {
  photo.director = null;
  photo.playing = false;
}

// One line for the verifier and the run log.
export function replaySummary(replay) {
  if (!replay) return 'replay: none';
  const kinds = replay.highlights.map((h) => h.kind).join(',');
  return [
    `frames=${replay.frames.length}`,
    `seconds=${replay.recordedSeconds.toFixed(0)}`,
    `highlights=${replay.highlights.length}`,
    `kinds=${kinds || '-'}`,
  ].join(' ');
}
