// tracks.js — the 8 circuits of DRIFTLINE GP: control-point layouts, themes,
// shortcuts, item-box rows and boost pads, plus the spline geometry every
// other system (physics, AI, minimap, track cards) reads from.
//
// A track is a closed Catmull-Rom spline through hand-placed control points.
// It is sampled once into SAMPLES points with tangents and normals; a kart's
// race progress is its nearest sample, its lateral offset the distance from
// the centre line. Every track also hides one shortcut: a narrower chord
// between two samples with a slower surface and a boost pad at its mouth, so
// finding it by trying is faster only if you drift it cleanly.

export const SAMPLES = 480;

function splinePoint(points, t) {
  const n = points.length;
  const seg = Math.floor(t * n) % n;
  const u = t * n - Math.floor(t * n);
  const p0 = points[(seg + n - 1) % n];
  const p1 = points[seg];
  const p2 = points[(seg + 1) % n];
  const p3 = points[(seg + 2) % n];
  const u2 = u * u;
  const u3 = u2 * u;
  const mix = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
  return { x: mix(p0[0], p1[0], p2[0], p3[0]), y: mix(p0[1], p1[1], p2[1], p3[1]) };
}

export function buildTrackGeometry(def) {
  const pts = [];
  for (let i = 0; i < SAMPLES; i++) pts.push(splinePoint(def.points, i / SAMPLES));
  const samples = pts.map((p, i) => {
    const prev = pts[(i + SAMPLES - 1) % SAMPLES];
    const next = pts[(i + 1) % SAMPLES];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    return { x: p.x, y: p.y, tx, ty, nx: -ty, ny: tx };
  });
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % SAMPLES];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const shortcut = {
    from: Math.floor(def.shortcut[0] * SAMPLES),
    to: Math.floor(def.shortcut[1] * SAMPLES),
    width: def.shortcutWidth ?? 64,
    name: def.shortcutName,
  };
  shortcut.ax = samples[shortcut.from].x;
  shortcut.ay = samples[shortcut.from].y;
  shortcut.bx = samples[shortcut.to].x;
  shortcut.by = samples[shortcut.to].y;
  return { ...def, samples, length, shortcut };
}

// Nearest centre-line sample to (x, y), searching a window around `hint` so a
// kart can never teleport its progress to a parallel straight. Returns the
// sample index, lateral offset (signed, + is left of travel) and distance.
export function nearestSample(track, x, y, hint) {
  let best = hint;
  let bestDist = Infinity;
  for (let d = -28; d <= 56; d++) {
    const i = ((hint + d) % SAMPLES + SAMPLES) % SAMPLES;
    const s = track.samples[i];
    const dist = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y);
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  const s = track.samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, dist: Math.sqrt(bestDist) };
}

// If (x, y) is inside the shortcut corridor, where along it (0..1), else -1.
export function shortcutProgress(track, x, y) {
  const sc = track.shortcut;
  const dx = sc.bx - sc.ax;
  const dy = sc.by - sc.ay;
  const len2 = dx * dx + dy * dy;
  const t = ((x - sc.ax) * dx + (y - sc.ay) * dy) / len2;
  if (t < -0.02 || t > 1.02) return -1;
  const px = sc.ax + dx * Math.max(0, Math.min(1, t));
  const py = sc.ay + dy * Math.max(0, Math.min(1, t));
  if (Math.hypot(x - px, y - py) > sc.width) return -1;
  return Math.max(0, Math.min(1, t));
}

export function sampleAt(track, indexFloat) {
  const i = ((Math.floor(indexFloat) % SAMPLES) + SAMPLES) % SAMPLES;
  const j = (i + 1) % SAMPLES;
  const f = indexFloat - Math.floor(indexFloat);
  const a = track.samples[i];
  const b = track.samples[j];
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
  };
}

const T = (id, name, tagline, points, theme, shortcut, shortcutName, extra = {}) => ({
  id, name, tagline, points, theme, shortcut, shortcutName,
  halfWidth: extra.halfWidth ?? 92,
  laps: extra.laps ?? 3,
  itemRows: extra.itemRows ?? [0.14, 0.38, 0.62, 0.86],
  boostPads: extra.boostPads ?? [0.28, 0.74],
  decor: extra.decor ?? 'tree',
  offroadName: extra.offroadName ?? 'grass',
  offroadGrip: extra.offroadGrip ?? 0.55,
  shortcutWidth: extra.shortcutWidth ?? 64,
});

export const TRACK_DEFS = [
  T('coral', 'Coral Coast GP', 'Sun, salt and a lighthouse hairpin',
    [[0, -620], [520, -560], [760, -240], [560, 60], [780, 340], [480, 640], [40, 560], [-300, 700], [-640, 420], [-520, 60], [-760, -260], [-420, -560]],
    { sky: '#7fd4e8', ground: '#f2dfae', groundAlt: '#ecd29a', road: '#4a4f5e', roadEdge: '#ffffff', kerbA: '#e8452c', kerbB: '#ffffff', accent: '#ff8c42', water: '#2ea8c8' },
    // Coral Coast also runs an item row just past the line, so every
    // lap begins with a fresh argument over the boxes.
    [0.30, 0.44], 'Lighthouse Cut', { decor: 'palm', offroadName: 'sand', offroadGrip: 0.5, itemRows: [0.02, 0.14, 0.38, 0.62, 0.86] }),
  T('ember', 'Ember Caldera', 'Drift the rim of a sleeping volcano',
    [[0, -700], [460, -620], [700, -300], [420, -40], [660, 280], [380, 620], [-60, 500], [-420, 660], [-700, 300], [-460, -60], [-680, -420], [-360, -640]],
    { sky: '#3a2332', ground: '#4a3230', groundAlt: '#543a36', road: '#33313d', roadEdge: '#ffb347', kerbA: '#ff6b35', kerbB: '#2b2b33', accent: '#ffb347', water: '#ff5a1f' },
    [0.55, 0.70], 'Lava Tube', { decor: 'rock', offroadName: 'ash', offroadGrip: 0.6, halfWidth: 88 }),
  T('frost', 'Frostpine Descent', 'Ice-slick switchbacks under the aurora',
    [[-80, -680], [420, -600], [720, -360], [380, -120], [700, 160], [420, 480], [60, 380], [-260, 640], [-660, 460], [-480, 80], [-720, -240], [-420, -560]],
    { sky: '#bfe8ff', ground: '#eaf6ff', groundAlt: '#d8ecfa', road: '#5b6b82', roadEdge: '#ffffff', kerbA: '#2e7fc8', kerbB: '#ffffff', accent: '#37c8a3', water: '#9fd8f2' },
    [0.08, 0.22], 'Frozen Falls', { decor: 'pine', offroadName: 'deep snow', offroadGrip: 0.45 }),
  T('oasis', 'Oasis Mirage', 'Dunes, palms and one very smug camel',
    [[0, -640], [560, -520], [640, -120], [360, 180], [640, 520], [200, 680], [-240, 520], [-620, 620], [-720, 220], [-420, -80], [-680, -440], [-320, -620]],
    { sky: '#ffd98a', ground: '#f0cf8e', groundAlt: '#e6c078', road: '#6b5a4a', roadEdge: '#fff3d6', kerbA: '#c86b2e', kerbB: '#fff3d6', accent: '#2ea87a', water: '#37b8c8' },
    [0.66, 0.80], 'Camel Alley', { decor: 'cactus', offroadName: 'soft dune', offroadGrip: 0.48 }),
  T('neon', 'Neon Night Market', 'Lanterns, steam and midnight straights',
    [[-40, -660], [480, -580], [760, -280], [500, 20], [760, 360], [440, 660], [-20, 540], [-380, 680], [-700, 380], [-500, 20], [-740, -320], [-400, -600]],
    { sky: '#1c1a3a', ground: '#2c2a4a', groundAlt: '#35325a', road: '#3d3a55', roadEdge: '#ff5a9e', kerbA: '#ff5a9e', kerbB: '#37e0c8', accent: '#ffd23e', water: '#37e0c8' },
    [0.36, 0.50], 'Lantern Alley', { decor: 'lantern', offroadName: 'market stalls', offroadGrip: 0.58, halfWidth: 86 }),
  T('bamboo', 'Bamboo Hollow', 'A green tunnel of hairpins and mist',
    [[0, -700], [400, -640], [720, -420], [460, -140], [720, 120], [460, 420], [120, 620], [-300, 480], [-680, 560], [-560, 140], [-740, -200], [-380, -580]],
    { sky: '#cfe8c8', ground: '#7ab86a', groundAlt: '#6da85e', road: '#55504a', roadEdge: '#f2ecd8', kerbA: '#3e8e4f', kerbB: '#f2ecd8', accent: '#ffd23e', water: '#5ab8a8' },
    [0.80, 0.93], 'Panda Path', { decor: 'bamboo', offroadName: 'moss', offroadGrip: 0.55 }),
  T('skyport', 'Skyport Runway 9', 'Take off down the apron, land the drift',
    [[0, -680], [620, -600], [780, -200], [520, 120], [760, 460], [360, 680], [-120, 560], [-520, 680], [-760, 320], [-540, -40], [-720, -420], [-360, -640]],
    { sky: '#a8d8f0', ground: '#9aa5ad', groundAlt: '#8b959e', road: '#43484f', roadEdge: '#ffd23e', kerbA: '#ffd23e', kerbB: '#2b2b33', accent: '#ff8c42', water: '#5aa8d8' },
    [0.18, 0.32], 'Hangar Hop', { decor: 'cone', offroadName: 'apron gravel', offroadGrip: 0.62, halfWidth: 98 }),
  T('magma', 'Magma Hollow', 'The final: crystal caves and lava falls',
    [[-60, -700], [440, -660], [740, -380], [440, -100], [700, 220], [400, 600], [-40, 480], [-440, 640], [-720, 340], [-480, -20], [-700, -400], [-380, -660]],
    { sky: '#241428', ground: '#3a2438', groundAlt: '#452c42', road: '#2e2a38', roadEdge: '#c86bff', kerbA: '#c86bff', kerbB: '#1c1a26', accent: '#ff7a3e', water: '#ff5a1f' },
    [0.46, 0.61], 'Crystal Chute', { decor: 'crystal', offroadName: 'basalt', offroadGrip: 0.6, halfWidth: 88 }),
];

export const TRACKS = TRACK_DEFS.map(buildTrackGeometry);

// Two cups of four: the championship calendar, in order.
export const CUPS = [
  { id: 'sunrise', name: 'Sunrise Cup', tracks: ['coral', 'oasis', 'bamboo', 'skyport'] },
  { id: 'midnight', name: 'Midnight Cup', tracks: ['neon', 'frost', 'ember', 'magma'] },
];

export function trackById(id) {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}
