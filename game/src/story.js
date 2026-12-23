// story.js — the season-long soap opera of DRIFTLINE GP. Author: lolsjjj.
//
// A kart race is ninety seconds of corners; a cup is a story. This module
// gives the twelve rivals memories: every close battle, item hit and
// last-corner pass between you and a rival feeds a rivalry "heat" meter,
// the hottest rival becomes your marked nemesis for the rest of the race
// (and, through the save file, into the next one), and the paddock talks —
// a short pre-race exchange on the countdown screen, a newspaper headline
// on the podium, and a ribbon in the HUD that always names who you are
// really racing.
//
// Heat is not decoration. Passing your marked rival while the rivalry is
// boiling pays a "statement boost", because settling a score should feel
// like something. Getting passed back raises the heat further. The meter
// cools when you run alone, so the story follows the fight, not the clock.
//
// Everything here is deterministic given the race seed and the event
// stream the simulation already emits; nothing touches physics directly
// except the one boost the rivalry earns.

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

// One arc per rival: where they call home, how they talk, what sets them
// off, and the line they save for the day you finally beat them properly.
// Keyed by the rival ids in racers.js.
export const RIVAL_ARCS = {
  pip: {
    home: 'coral',
    motto: 'First season, full send.',
    trait: 'the rookie who brakes latest because nobody told him not to',
    greet: 'Pip waves from the grid. "I practised this one all week!"',
    taunt: 'Pip is grinning. Rookies are dangerous when they grin.',
    respect: 'Pip asks for a photo with you after the race. Genuinely.',
    grudge: 'Pip keeps a notebook. Your name just got underlined.',
  },
  vera: {
    home: 'skyport',
    motto: 'Same lap, every lap.',
    trait: 'the metronome who has never once missed an apex on purpose',
    greet: 'Vera nods once. Her stopwatch is already running.',
    taunt: 'Vera does not look at you. The lap time is the insult.',
    respect: 'Vera shows you her sector sheet. That never happens.',
    grudge: 'Vera has recalculated. You are now a variable.',
  },
  mochi: {
    home: 'bamboo',
    motto: 'Sideways is a direction.',
    trait: 'the drifter who treats every corner as a signature',
    greet: 'Mochi is already sideways in the pit lane. Showing off.',
    taunt: 'Mochi holds the drift a beat longer than physics allows.',
    respect: 'Mochi bows from the kart. "Beautiful slide. Teach me?"',
    grudge: 'Mochi paints your number on her spoiler. As a target.',
  },
  bruno: {
    home: 'ember',
    motto: 'The racing line is wherever I am.',
    trait: 'the battering ram who thinks mirrors are for other people',
    greet: 'Bruno cracks his knuckles on the steering wheel.',
    taunt: 'Bruno leans over. The kart leans with him. So does the road.',
    respect: 'Bruno claps your shoulder hard enough to count as a hit.',
    grudge: 'Bruno has a list. You are now the whole list.',
  },
  sable: {
    home: 'neon',
    motto: 'You will not see the pass.',
    trait: 'the shadow who appears in mirrors exactly once',
    greet: 'Sable is simply there. Nobody saw her arrive.',
    taunt: 'Sable vanishes into the shortcut. Again.',
    respect: 'Sable leaves a black feather on your kart. A compliment.',
    grudge: 'Sable has started timing your pit stops. From the dark.',
  },
  tango: {
    home: 'oasis',
    motto: 'If it is not dramatic, it is not racing.',
    trait: 'the showboat who drifts for the cameras first, points second',
    greet: 'Tango bows to a crowd that is mostly seagulls.',
    taunt: 'Tango waves at the grandstand while passing you. Wave back?',
    respect: 'Tango insists the podium photo needs better lighting. For you.',
    grudge: 'Tango has choreographed a revenge pass. It has music.',
  },
  fern: {
    home: 'bamboo',
    motto: 'Grow through the gaps.',
    trait: 'the botanist who knows every mossy shortcut by Latin name',
    greet: 'Fern is watering a plant on the grid. It is winning.',
    taunt: 'Fern slips through a gap that was not there a second ago.',
    respect: 'Fern gives you a cutting from the winner\'s wreath.',
    grudge: 'Fern has planted something on your racing line. Metaphorically.',
  },
  otto: {
    home: 'skyport',
    motto: 'The kart is a spreadsheet with wheels.',
    trait: 'the engineer who tunes by ear and argues with telemetry',
    greet: 'Otto is under his kart with a wrench and strong opinions.',
    taunt: 'Otto\'s magnet coil hums. Your item boxes feel nervous.',
    respect: 'Otto offers to look at your gearing. High praise.',
    grudge: 'Otto has built a model of you. It is not flattering.',
  },
  yuki: {
    home: 'frost',
    motto: 'Cold hands, colder lines.',
    trait: 'the ice queen who is fastest exactly when the track is worst',
    greet: 'Yuki breathes fog and smiles like winter arriving.',
    taunt: 'Yuki takes the icy line nobody else dares. Cleanly.',
    respect: 'Yuki inclines her head. In her language, that is a speech.',
    grudge: 'Yuki has frozen your name into the trophy. To melt later.',
  },
  rico: {
    home: 'neon',
    motto: 'Double or nothing, every corner.',
    trait: 'the gambler who has never taken the safe line in his life',
    greet: 'Rico flips a coin for grid position. He is not even in charge.',
    taunt: 'Rico bets the shortcut on a coin toss. It lands his way.',
    respect: 'Rico pays out. "You were the long shot. I respect that."',
    grudge: 'Rico owes you one and Rico always settles. Eventually.',
  },
  hazel: {
    home: 'coral',
    motto: 'I have seen this corner before.',
    trait: 'the veteran who has raced every circuit in every weather',
    greet: 'Hazel adjusts her gloves like she has done ten thousand times.',
    taunt: 'Hazel takes the old line. The old line still works.',
    respect: 'Hazel tells you where the grip hides when it rains.',
    grudge: 'Hazel remembers. Hazel always remembers.',
  },
  zephyr: {
    home: 'magma',
    motto: 'Catch the wind or be the wind.',
    trait: 'the wind itself, fastest in the field and proud of it',
    greet: 'Zephyr arrives with the weather. The flags lean toward her.',
    taunt: 'Zephyr is gone before the slipstream even forms.',
    respect: 'Zephyr slows on the cool-down lap to ride beside you.',
    grudge: 'Zephyr has marked your kart the way storms mark coastlines.',
  },
};

// The two cups as four-chapter stories. Chapter text shows on the
// countdown screen and colours the podium headline, so a cup feels like
// a season instead of four unrelated sprints.
export const CUP_CHAPTERS = {
  sunrise: [
    { title: 'Chapter One — Salt Air', beat: 'The Sunrise Cup opens where the lighthouse watches. Everyone is friends. For now.' },
    { title: 'Chapter Two — Mirage Season', beat: 'The desert lies about distances. So do rivals who say they are happy with second.' },
    { title: 'Chapter Three — The Green Tunnel', beat: 'Bamboo Hollow swallows sound. What happens in the mist stays in the standings.' },
    { title: 'Chapter Four — Runway Nine', beat: 'One straight, one trophy, nowhere to hide. The Sunrise Cup lands here.' },
  ],
  midnight: [
    { title: 'Chapter One — Lantern Light', beat: 'The Midnight Cup starts under paper lanterns and ends under no mercy.' },
    { title: 'Chapter Two — The Long Descent', beat: 'Frostpine rewards nerve and punishes everyone else twice.' },
    { title: 'Chapter Three — The Caldera', beat: 'Ember Caldera is where championships melt or harden.' },
    { title: 'Chapter Four — Crystal Dark', beat: 'Magma Hollow. The last word of the season is written in lava.' },
  ],
};

// Heat bands, coldest to hottest. The HUD ribbon and the statement boost
// both read these thresholds, so the words and the reward always agree.
export const HEAT_BANDS = [
  { id: 'cold', label: 'watching', min: 0, color: '#8ce6ff' },
  { id: 'warm', label: 'warming up', min: 25, color: '#ffd23e' },
  { id: 'heated', label: 'heated', min: 55, color: '#ff8c42' },
  { id: 'boiling', label: 'BOILING', min: 85, color: '#ff5a5a' },
];

export function heatBand(heat) {
  let band = HEAT_BANDS[0];
  for (const candidate of HEAT_BANDS) {
    if (heat >= candidate.min) band = candidate;
  }
  return band;
}

// Persistent story state carried in the save file between visits: who
// your nemesis is, how the head-to-head stands, and which paddock
// milestones you have already collected.
export function defaultStorySave() {
  return {
    nemesisId: null,
    headToHead: {}, // rivalId -> { beaten: n, lostTo: n, battles: n }
    milestones: [],
    headlines: 0,
  };
}

function arcOf(kart) {
  return RIVAL_ARCS[kart?.id] ?? null;
}

function pickBySeed(list, seed) {
  if (!list.length) return '';
  return list[Math.abs(Math.floor(seed)) % list.length];
}

// Create the story state for one race. `context` may carry the cup id,
// the round index, championship points and the persistent story save, so
// the pre-race exchange can talk about the season, not just the circuit.
export function createStory(context = {}) {
  const saved = context.storySave ?? defaultStorySave();
  return {
    cupId: context.cupId ?? null,
    round: context.round ?? 0,
    mode: context.mode ?? 'quick',
    trackId: context.trackId ?? null,
    focusId: saved.nemesisId ?? null, // rival the story is watching
    heat: saved.nemesisId ? 30 : 0, // an old grudge starts warm
    battles: {}, // rivalId -> seconds spent wheel-to-wheel this race
    passesFor: 0, // times you passed the focus rival
    passesAgainst: 0, // times the focus rival passed you
    hitsFor: 0,
    hitsAgainst: 0,
    statementBoosts: 0,
    closestGap: Infinity, // metres-ish (world units) to the focus rival
    timeNearFocus: 0,
    lastFocusChange: -99,
    prevPositions: new Map(),
    milestonesEarned: [],
    headline: null,
    quote: null,
    settled: false,
    savedNemesisId: saved.nemesisId ?? null,
  };
}

// The two or three lines on the countdown screen: chapter beat first (in
// a cup), then the focus rival's greeting, then the stakes in numbers.
export function preRaceLines(story, race, championship = null) {
  const lines = [];
  if (story.cupId && CUP_CHAPTERS[story.cupId]) {
    const chapter = CUP_CHAPTERS[story.cupId][Math.min(3, story.round)];
    lines.push(`${chapter.title} — ${chapter.beat}`);
  }
  const focus = race.karts.find((k) => k.id === story.focusId);
  if (focus && arcOf(focus)) {
    lines.push(arcOf(focus).greet);
    if (story.savedNemesisId === focus.id) {
      lines.push(`${focus.name} ${focus.title ?? ''} is your marked nemesis. Settle it today.`.replace('  ', ' '));
    }
  } else if (race.mode === 'elimination') {
    lines.push('Twelve rivals, one survivor. Friendships are paused.');
  } else if (race.mode === 'timetrial') {
    lines.push('No rivals, no excuses — just you and the ghost of your best lap.');
  } else {
    lines.push('The paddock is watching for a rivalry. Give them one.');
  }
  if (championship && championship.points) {
    const mine = championship.points.player ?? 0;
    const leader = Math.max(0, ...Object.values(championship.points));
    if (leader > 0) {
      lines.push(mine >= leader
        ? `You lead the cup on ${mine} points. Everyone else is hunting you.`
        : `Cup leader has ${leader} points; you have ${mine}. This round matters.`);
    }
  }
  return lines.slice(0, 3);
}

function nearestRival(race) {
  const player = race.player;
  let best = null;
  let bestDist = Infinity;
  for (const kart of race.karts) {
    if (kart.isPlayer || kart.eliminated || kart.finished) continue;
    const dist = Math.hypot(kart.x - player.x, kart.y - player.y);
    if (dist < bestDist) { bestDist = dist; best = kart; }
  }
  return { kart: best, dist: bestDist };
}

// Move the spotlight when a different rival is clearly the story now:
// much closer, much longer, and not in the middle of a boiling feud.
function maybeRefocus(story, race) {
  const { kart, dist } = nearestRival(race);
  if (!kart) return;
  if (!story.focusId) {
    story.focusId = kart.id;
    story.lastFocusChange = race.time;
    return;
  }
  if (kart.id === story.focusId) return;
  if (story.heat >= 85) return; // boiling feuds do not change channel
  if (race.time - story.lastFocusChange < 12) return;
  const focus = race.karts.find((k) => k.id === story.focusId);
  const focusDist = focus ? Math.hypot(focus.x - race.player.x, focus.y - race.player.y) : Infinity;
  const battleTime = story.battles[kart.id] ?? 0;
  if (dist < 130 && focusDist > 420 && battleTime > 4) {
    story.focusId = kart.id;
    story.heat = Math.max(20, story.heat * 0.55);
    story.lastFocusChange = race.time;
    race.messages.push({ text: `Rivalry spotlight: ${kart.name} ${kart.title ?? ''}`.trim(), time: race.time });
  }
}

function awardMilestone(story, race, id, text) {
  if (story.milestonesEarned.includes(id)) return;
  story.milestonesEarned.push(id);
  race.messages.push({ text, time: race.time });
  race.events.push({ type: 'story', kart: race.player, milestone: id });
}

// Step the story one fixed tick. Reads positions and the event stream;
// writes heat, focus, milestones, and — once in a while — a boost.
export function stepStory(story, race, dt) {
  if (!story || !race || race.phase !== 'racing') return;
  const player = race.player;
  maybeRefocus(story, race);
  const focus = race.karts.find((k) => k.id === story.focusId) ?? null;

  // Wheel-to-wheel time with anyone builds their battle ledger; time
  // near the focus rival is what keeps the heat alive.
  let nearAnyone = false;
  for (const kart of race.karts) {
    if (kart.isPlayer || kart.eliminated) continue;
    const dist = Math.hypot(kart.x - player.x, kart.y - player.y);
    if (dist < 150) {
      nearAnyone = true;
      story.battles[kart.id] = (story.battles[kart.id] ?? 0) + dt;
    }
    if (focus && kart === focus) {
      story.closestGap = Math.min(story.closestGap, dist);
      if (dist < 190) {
        story.timeNearFocus += dt;
        story.heat = Math.min(100, story.heat + dt * (dist < 90 ? 3.2 : 1.4));
      }
    }
  }
  if (!nearAnyone) story.heat = Math.max(0, story.heat - dt * 1.1);

  // Passes between you and the focus rival are the plot twists.
  const prevPlayer = story.prevPositions.get(player.id);
  const prevFocus = focus ? story.prevPositions.get(focus.id) : undefined;
  if (focus && prevPlayer !== undefined && prevFocus !== undefined) {
    const wasAhead = prevPlayer < prevFocus;
    const isAhead = player.position < focus.position;
    if (!wasAhead && isAhead) {
      story.passesFor += 1;
      story.heat = Math.min(100, story.heat + 14);
      if (story.heat >= 85 && player.boostTime < 0.4) {
        // The statement boost: settling a boiling score pays speed.
        player.boostTime = Math.max(player.boostTime, 1.05);
        player.boostPower = Math.max(player.boostPower, 1.38);
        story.statementBoosts += 1;
        race.messages.push({ text: `Statement pass on ${focus.name}! Rivalry boost!`, time: race.time });
        race.events.push({ type: 'statement', kart: player, rival: focus });
        awardMilestone(story, race, 'statement-pass', '★ Milestone: statement pass');
      } else {
        race.messages.push({ text: `You take the place off ${focus.name}. The paddock notices.`, time: race.time });
      }
    } else if (wasAhead && !isAhead) {
      story.passesAgainst += 1;
      story.heat = Math.min(100, story.heat + 11);
      const arc = arcOf(focus);
      if (arc && story.heat >= 55) {
        race.messages.push({ text: arc.taunt, time: race.time });
      }
    }
  }

  // Item violence between the pair pours fuel on it.
  for (const event of race.events) {
    if (event.type !== 'spin') continue;
    const victim = event.kart ?? event.a;
    const attacker = event.source;
    if (!victim || !attacker) continue;
    if (attacker.isPlayer && focus && victim === focus) {
      story.hitsFor += 1;
      story.heat = Math.min(100, story.heat + 18);
      awardMilestone(story, race, 'nemesis-tag', `★ Milestone: tagged your nemesis ${focus.name}`);
    }
    if (victim.isPlayer && focus && attacker === focus) {
      story.hitsAgainst += 1;
      story.heat = Math.min(100, story.heat + 18);
      race.messages.push({ text: `${focus.name} sends you spinning. This is personal now.`, time: race.time });
    }
  }

  if (story.heat >= 100) {
    awardMilestone(story, race, 'boiling-point', '★ Milestone: rivalry at boiling point');
  }
  if (story.timeNearFocus >= 25) {
    awardMilestone(story, race, 'long-duel', '★ Milestone: 25 seconds wheel-to-wheel');
  }

  for (const kart of race.karts) story.prevPositions.set(kart.id, kart.position);
}

// The podium newspaper: one headline, one quote, chosen from what
// actually happened between you and the focus rival.
export function settleStory(story, race) {
  if (!story || story.settled) return story;
  story.settled = true;
  const player = race.player;
  const focus = race.karts.find((k) => k.id === story.focusId) ?? null;
  const arc = focus ? arcOf(focus) : null;
  const seed = race.time * 7 + player.position * 13 + story.passesFor * 29;

  if (player.position === 1 && focus && focus.position === 2) {
    story.headline = pickBySeed([
      `Photo finish at ${race.track.name}: you edge ${focus.name} for the win`,
      `${focus.name} threw everything at it — you still took ${race.track.name}`,
    ], seed);
  } else if (player.position === 1) {
    story.headline = pickBySeed([
      `Masterclass at ${race.track.name}: nobody lived with your drift pace`,
      `You win ${race.track.name} and the paddock runs out of excuses`,
    ], seed);
  } else if (focus && player.position < focus.position) {
    story.headline = pickBySeed([
      `You finish ahead of ${focus.name} — the rivalry tilts your way`,
      `${focus.name} beaten at ${race.track.name}; the grudge deepens`,
    ], seed);
  } else if (focus && focus.position < player.position) {
    story.headline = pickBySeed([
      `${focus.name} wins the duel at ${race.track.name}. Rematch demanded`,
      `Advantage ${focus.name}: the story is not finished with you`,
    ], seed);
  } else {
    story.headline = `${race.track.name} delivers another classic in the Driftline season`;
  }

  if (arc && focus) {
    story.quote = player.position < focus.position ? arc.respect : arc.grudge;
  } else {
    story.quote = 'The paddock agrees: hold the drift, steal the place.';
  }
  return story;
}

// Fold a finished race into the persistent story save: nemesis follows
// the hottest battle, head-to-head tallies move, milestones collect.
export function foldStoryIntoSave(storySave, story, race) {
  const save = { ...defaultStorySave(), ...(storySave ?? {}) };
  save.headToHead = { ...(save.headToHead ?? {}) };
  save.milestones = [...(save.milestones ?? [])];
  settleStory(story, race);
  const player = race.player;

  let hottestId = story.focusId;
  let hottestTime = 0;
  for (const [id, seconds] of Object.entries(story.battles)) {
    if (seconds > hottestTime) { hottestTime = seconds; hottestId = id; }
  }
  if (hottestId && (hottestTime >= 6 || story.heat >= 55)) {
    save.nemesisId = hottestId;
  }
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    const entry = save.headToHead[kart.id] ?? { beaten: 0, lostTo: 0, battles: 0 };
    if (player.position < kart.position) entry.beaten += 1;
    else entry.lostTo += 1;
    if ((story.battles[kart.id] ?? 0) >= 4) entry.battles += 1;
    save.headToHead[kart.id] = entry;
  }
  for (const id of story.milestonesEarned) {
    if (!save.milestones.includes(id)) save.milestones.push(id);
  }
  save.headlines = (save.headlines ?? 0) + 1;
  return save;
}

// HUD ribbon: who the story is about, how hot it is, and the score.
export function drawStoryRibbon(ctx, story, race, x, y, w) {
  if (!story || !race) return;
  const focus = race.karts.find((k) => k.id === story.focusId);
  const h = 40;
  ctx.fillStyle = 'rgba(14,16,30,0.72)';
  rounded(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  if (!focus) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `bold 17px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('📖 No rivalry yet — get close to someone', x + w / 2, y + h / 2 + 1);
    return;
  }
  const band = heatBand(story.heat);
  ctx.fillStyle = focus.color;
  ctx.beginPath();
  ctx.arc(x + 24, y + h / 2, 10, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(`📖 Rival: ${focus.name} · ${story.passesFor}–${story.passesAgainst}`, x + 44, y + h / 2 + 1);
  // Heat meter on the right of the ribbon, its label above the bar.
  const meterW = 104;
  const meterX = x + w - meterW - 14;
  ctx.fillStyle = band.color;
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(band.label.toUpperCase(), x + w - 14, y + 10);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rounded(ctx, meterX, y + h / 2 + 2, meterW, 12, 6);
  ctx.fill();
  ctx.fillStyle = band.color;
  if (story.heat > 1) {
    rounded(ctx, meterX, y + h / 2 + 2, Math.max(10, meterW * story.heat / 100), 12, 6);
    ctx.fill();
  }
}

// Podium card: the headline and the quote, under the trophy.
export function drawStoryCard(ctx, story, race, x, y, w) {
  if (!story || !race) return;
  settleStory(story, race);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 21px ${FONT}`;
  const headlineLines = wrapText(ctx, `🗞 ${story.headline}`, x + w / 2, y, w - 24, 25, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = `italic 17px ${FONT}`;
  wrapText(ctx, story.quote, x + w / 2, y + 14 + headlineLines * 25, w - 60, 21, 2);
}

function wrapText(ctx, textValue, cx, y, maxWidth, lineHeight, maxLines) {
  const words = String(textValue).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  lines.forEach((entry, i) => ctx.fillText(entry, cx, y + i * lineHeight));
  return lines.length;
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

// The season journal: every rival's head-to-head ledger against you,
// sorted by how much unfinished business there is. Shown on the cup
// select screen so choosing a championship feels like choosing a story.
export function rivalDossier(storySave) {
  const save = { ...defaultStorySave(), ...(storySave ?? {}) };
  const rows = Object.entries(RIVAL_ARCS).map(([id, arc]) => {
    const tally = save.headToHead?.[id] ?? { beaten: 0, lostTo: 0, battles: 0 };
    return {
      id,
      name: id[0].toUpperCase() + id.slice(1),
      motto: arc.motto,
      trait: arc.trait,
      beaten: tally.beaten,
      lostTo: tally.lostTo,
      battles: tally.battles,
      isNemesis: save.nemesisId === id,
      unfinished: tally.lostTo * 2 + tally.battles - tally.beaten,
    };
  });
  rows.sort((a, b) => b.unfinished - a.unfinished || b.battles - a.battles);
  return rows;
}

export function drawSeasonJournal(ctx, storySave, x, y, w) {
  const rows = rivalDossier(storySave).slice(0, 3);
  const raced = rows.some((r) => r.beaten + r.lostTo > 0);
  ctx.fillStyle = 'rgba(14,16,30,0.78)';
  rounded(ctx, x, y, w, 80, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `bold 17px ${FONT}`;
  ctx.fillText('📖 SEASON JOURNAL — unfinished business', x + 18, y + 20);
  ctx.font = `16px ${FONT}`;
  if (!raced) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('No grudges yet. Finish a race close to someone and the journal starts writing itself.', x + 18, y + 52);
    return;
  }
  rows.forEach((row, i) => {
    const label = `${row.isNemesis ? '★ ' : ''}${row.name} — beaten ${row.beaten}×, lost to ${row.lostTo}×, ${row.battles} close battles`;
    ctx.fillStyle = row.isNemesis ? '#ff8c42' : 'rgba(255,255,255,0.9)';
    ctx.fillText(label, x + 18 + i * (w / 3), y + 52);
  });
  const nemesis = rows.find((r) => r.isNemesis);
  if (nemesis) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `italic 15px ${FONT}`;
    ctx.fillText(`“${nemesis.motto}” — ${nemesis.name}, ${nemesis.trait}`, x + 18, y + 68);
  }
}

// One line for the verifier and the run log.
export function storySummary(story, race) {
  if (!story) return 'story: none';
  const focus = race?.karts.find((k) => k.id === story.focusId);
  return [
    `focus=${focus ? focus.name : '-'}`,
    `heat=${Math.round(story.heat)}(${heatBand(story.heat).id})`,
    `passes=${story.passesFor}-${story.passesAgainst}`,
    `hits=${story.hitsFor}-${story.hitsAgainst}`,
    `statementBoosts=${story.statementBoosts}`,
    `milestones=${story.milestonesEarned.join(',') || '-'}`,
  ].join(' ');
}
