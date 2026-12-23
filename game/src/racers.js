// racers.js — the 12 rival drivers of DRIFTLINE GP. Each has a name, a kart
// colour you can pick out at a glance, and a personality the AI actually
// drives with: top-speed bias, aggression (how hard they fight for a line),
// drift love (how often they hold a drift for the boost), item taste and
// shortcut curiosity. No two rivals race the same way twice.

export const RIVALS = [
  { id: 'pip',    name: 'Pip',    title: 'the rookie',        color: '#ffd23e', dark: '#c89a1e', skill: 0.90, aggression: 0.35, driftLove: 0.4, itemTaste: 'boost',  shortcutLove: 0.3, lineWobble: 26 },
  { id: 'vera',   name: 'Vera',   title: 'the metronome',     color: '#e8452c', dark: '#a82c1a', skill: 1.00, aggression: 0.55, driftLove: 0.8, itemTaste: 'seeker', shortcutLove: 0.6, lineWobble: 8 },
  { id: 'mochi',  name: 'Mochi',  title: 'the drifter',       color: '#ff9ec8', dark: '#c86a96', skill: 0.96, aggression: 0.45, driftLove: 1.0, itemTaste: 'boost',  shortcutLove: 0.8, lineWobble: 18 },
  { id: 'bruno',  name: 'Bruno',  title: 'the battering ram', color: '#7a4a2e', dark: '#54321e', skill: 0.94, aggression: 1.0,  driftLove: 0.3, itemTaste: 'hazard', shortcutLove: 0.2, lineWobble: 14 },
  { id: 'sable',  name: 'Sable',  title: 'the shadow',        color: '#3a3a4a', dark: '#22222e', skill: 0.99, aggression: 0.65, driftLove: 0.7, itemTaste: 'ghost',  shortcutLove: 0.9, lineWobble: 10 },
  { id: 'tango',  name: 'Tango',  title: 'the showboat',      color: '#ff8c42', dark: '#c86428', skill: 0.95, aggression: 0.7,  driftLove: 0.9, itemTaste: 'star',   shortcutLove: 0.5, lineWobble: 22 },
  { id: 'fern',   name: 'Fern',   title: 'the botanist',      color: '#3e9e4f', dark: '#2a6e37', skill: 0.92, aggression: 0.3,  driftLove: 0.5, itemTaste: 'shield', shortcutLove: 0.7, lineWobble: 16 },
  { id: 'otto',   name: 'Otto',   title: 'the engineer',      color: '#2e7fc8', dark: '#1e5a92', skill: 0.98, aggression: 0.5,  driftLove: 0.6, itemTaste: 'magnet', shortcutLove: 0.4, lineWobble: 6 },
  { id: 'yuki',   name: 'Yuki',   title: 'the ice queen',     color: '#bfe8ff', dark: '#7ab8d8', skill: 1.01, aggression: 0.6,  driftLove: 0.85, itemTaste: 'storm', shortcutLove: 0.65, lineWobble: 9 },
  { id: 'rico',   name: 'Rico',   title: 'the gambler',       color: '#9b4dca', dark: '#6e3496', skill: 0.93, aggression: 0.85, driftLove: 0.75, itemTaste: 'twin',  shortcutLove: 1.0, lineWobble: 28 },
  { id: 'hazel',  name: 'Hazel',  title: 'the veteran',       color: '#c8a86a', dark: '#967a44', skill: 0.97, aggression: 0.45, driftLove: 0.55, itemTaste: 'shield', shortcutLove: 0.45, lineWobble: 12 },
  { id: 'zephyr', name: 'Zephyr', title: 'the wind',          color: '#37c8b8', dark: '#249686', skill: 1.02, aggression: 0.75, driftLove: 0.95, itemTaste: 'seeker', shortcutLove: 0.75, lineWobble: 11 },
];

export const PLAYER_COLORS = [
  { name: 'Signal Red', color: '#e8452c', dark: '#a82c1a' },
  { name: 'Cobalt', color: '#2e6fe8', dark: '#1e4ea8' },
  { name: 'Lime Bolt', color: '#8ed83e', dark: '#5e9a24' },
  { name: 'Sunbeam', color: '#ffd23e', dark: '#c89a1e' },
  { name: 'Orchid', color: '#c86bff', dark: '#8e44c8' },
  { name: 'Tangerine', color: '#ff8c42', dark: '#c86428' },
  { name: 'Glacier', color: '#5ad8f0', dark: '#329ab2' },
  { name: 'Bubblegum', color: '#ff6ba8', dark: '#c8437a' },
];

// Garage parts: every choice trades one stat against another, and the
// physics reads these numbers directly.
export const TIRES = [
  { id: 'slick', name: 'Slicks', blurb: 'Fast, loose in the drift', grip: 0.92, topSpeed: 1.05, driftCharge: 1.15 },
  { id: 'touring', name: 'Touring', blurb: 'Balanced everywhere', grip: 1.0, topSpeed: 1.0, driftCharge: 1.0 },
  { id: 'grip', name: 'Grip Stars', blurb: 'Planted, a touch slower', grip: 1.12, topSpeed: 0.96, driftCharge: 0.9 },
];

export const ENGINES = [
  { id: 'sprint', name: 'Sprint 125', blurb: 'Snappy off every corner', accel: 1.14, topSpeed: 0.97 },
  { id: 'tourer', name: 'Tourer 150', blurb: 'The honest all-rounder', accel: 1.0, topSpeed: 1.0 },
  { id: 'rocket', name: 'Rocket 200', blurb: 'Slow to wake, hard to catch', accel: 0.9, topSpeed: 1.07 },
];

export const SPOILERS = [
  { id: 'none', name: 'Clean Tail', blurb: 'Less drag on the straights', topSpeed: 1.03, driftStability: 0.94 },
  { id: 'wing', name: 'Drift Wing', blurb: 'Holds long drifts steady', topSpeed: 0.99, driftStability: 1.12 },
  { id: 'fin', name: 'Shark Fin', blurb: 'A little of both', topSpeed: 1.01, driftStability: 1.04 },
];

export function garageStats(garage) {
  const tire = TIRES.find((t) => t.id === garage.tire) ?? TIRES[1];
  const engine = ENGINES.find((e) => e.id === garage.engine) ?? ENGINES[1];
  const spoiler = SPOILERS.find((s) => s.id === garage.spoiler) ?? SPOILERS[2];
  return {
    grip: tire.grip,
    topSpeed: tire.topSpeed * engine.topSpeed * spoiler.topSpeed,
    accel: engine.accel,
    driftCharge: tire.driftCharge,
    driftStability: spoiler.driftStability,
  };
}
