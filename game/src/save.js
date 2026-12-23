// save.js — everything DRIFTLINE GP remembers between visits: garage build,
// best laps per track, cup trophies, championship in progress, achievements
// and lifetime stats. Stored in localStorage; every read is defensive so a
// corrupt or absent save simply starts fresh (and node tests get defaults).
// The season story (nemesis, head-to-head tallies, milestones) and the
// chosen starting tyre compound live here too, so grudges and strategy
// survive closing the tab. Author: lolsjjj.

import { defaultStorySave, foldStoryIntoSave } from './story.js';

const KEY = 'driftline-gp-save-v1';

export const ACHIEVEMENTS = [
  { id: 'first-win', name: 'First Gold', blurb: 'Win any race' },
  { id: 'drift-master', name: 'Drift Master', blurb: 'Fire 10 charged drift boosts in one race' },
  { id: 'comeback', name: 'Comeback Kid', blurb: 'Finish top 3 after running last' },
  { id: 'shortcut', name: 'Shortcut Finder', blurb: 'Take a hidden shortcut' },
  { id: 'cup-champion', name: 'Cup Champion', blurb: 'Win a Grand Prix cup' },
  { id: 'lap-record', name: 'Lap Record', blurb: 'Set a best lap on any track' },
  { id: 'sniper', name: 'Spark Sniper', blurb: 'Spin a rival with a Seeker Spark' },
  { id: 'clean', name: 'Clean Sheet', blurb: 'Finish a race without spinning' },
  { id: 'survivor', name: 'Last Kart Standing', blurb: 'Win an Elimination race' },
  { id: 'collector', name: 'Item Collector', blurb: 'Use 8 items in one race' },
  { id: 'slipstream', name: 'Tailwind', blurb: 'Trigger a slipstream burst' },
  { id: 'photo', name: 'Photo Finish', blurb: 'Win by less than one second' },
];

export function defaultSave() {
  return {
    garage: { color: 0, tire: 'touring', engine: 'tourer', spoiler: 'fin' },
    bestLaps: {},
    trophies: [],
    achievements: [],
    championship: null,
    stats: { races: 0, wins: 0, podiums: 0, itemsUsed: 0, drifts: 0, pitStops: 0, statementBoosts: 0, photosSaved: 0 },
    muted: false,
    compound: 'medium',
    story: defaultStorySave(),
  };
}

export function loadSave(storage) {
  try {
    const raw = (storage ?? globalThis.localStorage)?.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    return {
      ...defaultSave(),
      ...parsed,
      garage: { ...defaultSave().garage, ...parsed.garage },
      stats: { ...defaultSave().stats, ...parsed.stats },
      story: { ...defaultStorySave(), ...(parsed.story ?? {}) },
    };
  } catch {
    return defaultSave();
  }
}

export function storeSave(save, storage) {
  try {
    (storage ?? globalThis.localStorage)?.setItem(KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

// Fold a finished race into the save; returns newly unlocked achievements.
export function recordRace(save, race, extra = {}) {
  const player = race.player;
  const unlocked = [];
  const unlock = (id) => {
    if (!save.achievements.includes(id)) {
      save.achievements.push(id);
      unlocked.push(ACHIEVEMENTS.find((a) => a.id === id));
    }
  };
  save.stats.races += 1;
  save.stats.itemsUsed += player.itemsUsed;
  save.stats.drifts += player.driftsHeld;
  save.stats.pitStops = (save.stats.pitStops ?? 0) + (player.tires?.stops ?? 0);
  save.stats.statementBoosts = (save.stats.statementBoosts ?? 0)
    + (race.story?.statementBoosts ?? 0);
  // The rivalry outlives the race: nemesis, tallies and milestones fold
  // into the persistent story save for the next grid.
  if (race.story) save.story = foldStoryIntoSave(save.story, race.story, race);
  if (player.position === 1) { save.stats.wins += 1; unlock('first-win'); }
  if (player.position <= 3) save.stats.podiums += 1;
  if (player.driftsHeld >= 10) unlock('drift-master');
  if (race.playerWorstPosition >= race.karts.length && player.position <= 3 && race.karts.length > 3) unlock('comeback');
  if (race.playerShortcutTaken) unlock('shortcut');
  if (player.timesSpun === 0 && player.finished) unlock('clean');
  if (player.itemsUsed >= 8) unlock('collector');
  if (race.mode === 'elimination' && player.position === 1) unlock('survivor');
  if (extra.slipstream) unlock('slipstream');
  if (extra.sniper) unlock('sniper');
  if (player.position === 1 && race.standings[1] && race.standings[1].finishTime - player.finishTime < 1 && race.standings[1].finishTime > 0) unlock('photo');
  if (Number.isFinite(player.bestLap)) {
    const prev = save.bestLaps[race.track.id];
    if (!prev || player.bestLap < prev) {
      save.bestLaps[race.track.id] = player.bestLap;
      unlock('lap-record');
    }
  }
  if (extra.cupWon) {
    unlock('cup-champion');
    if (!save.trophies.includes(extra.cupWon)) save.trophies.push(extra.cupWon);
  }
  return unlocked;
}
