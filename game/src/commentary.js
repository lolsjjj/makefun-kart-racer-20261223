// commentary.js — two voices in a booth above the start line, calling
// DRIFTLINE GP as it happens. Author: lolsjjj.
//
// The simulation knows positions and spin timers; the booth turns them
// into a story a spectator can follow from the sofa: who just stole
// second, whose shield saved them, when the sky turns, why the final
// lap matters. Lines appear as a broadcast lower-third — one at a time,
// never talking over the chequered flag.
//
// House rules:
//   * You are the headline. Your passes, hits and flourishes outrank
//     anything the rest of the field does, unless the lead changes or
//     somebody is eliminated.
//   * Names, places, circuit flavour — never raw numbers. "Mochi takes
//     second off Vera" is commentary; "position delta detected" is not.
//   * Every category cools down after speaking, the queue is short, and
//     stale lines are dropped rather than read late. A busy corner must
//     not produce six sentences about one drift.
//   * Variants rotate without repeating back-to-back, and the choice is
//     seeded by the race, so a staged screenshot calls the same race
//     every time it is staged.
//
// race.js feeds this module each tick; screens.js draws the ticker.

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const QUEUE_LIMIT = 5;
const ON_AIR_SECONDS = 3.4;
const STALE_AFTER = 6; // queued lines older than this are old news

// Who gets the microphone first. A verdict interrupts anything; an
// ambient filler line interrupts nothing.
export const PRIORITY = {
  ambient: 1,
  field: 2,
  player: 3,
  drama: 4,
  verdict: 5,
};

// Seconds a category must stay quiet after speaking. Drama and verdict
// lines ignore cooldowns — the flag does not wait for a timer.
const QUIET_FOR = {
  overtake: 4.5,
  overtaken: 4.5,
  lead: 7,
  hit: 3.5,
  shield: 6,
  drift: 9,
  slipstream: 10,
  shortcut: 14,
  lap: 5,
  finalLap: 30,
  weather: 20,
  elimination: 6,
  finish: 30,
  comeback: 12,
  duel: 11,
  rivalry: 13,
  pit: 12,
  ambient: 16,
};

// The phrase book. Each variant is a small function of the moment's
// context, so names and places land grammatically. Written to be read
// at speed, out loud, by someone who loves this nonsense.
const PHRASES = {
  overtake: [
    (c) => `${c.player} sweep past ${c.rival} — that is ${c.place}!`,
    (c) => `Door left open, ${c.player} walk through. ${c.place}.`,
    (c) => `Clean as you like: ${c.player} take ${c.place} off ${c.rival}.`,
    (c) => `Side by side, elbows out… ${c.player} win it. ${c.place}!`,
    (c) => `Up to ${c.place}! ${c.player} are coming through the field.`,
  ],
  overtaken: [
    (c) => `${c.rival} sneaks through — ${c.player} drop to ${c.place}.`,
    (c) => `Brave from ${c.rival}! ${c.player} now ${c.place}.`,
    (c) => `${c.place} for ${c.player}, but that drift boost is loaded.`,
    (c) => `${c.rival} steals the place. The answer had better be quick.`,
  ],
  lead: [
    (c) => `${c.leader} out front at ${c.track}. Clean air, big target.`,
    (c) => `New leader — ${c.leader}! The whole pack reshuffles.`,
    (c) => `${c.leader} leads them away. Who has an answer?`,
  ],
  hit: [
    (c) => `${c.victim} is spinning! ${c.attacker} with the tag.`,
    (c) => `Direct hit on ${c.victim} — the item draw shows no mercy.`,
    (c) => `Around goes ${c.victim}! ${c.attacker} will take that.`,
    (c) => `${c.attacker} connects. ${c.victim} pays the full price.`,
  ],
  shield: [
    (c) => `Bubble pops — ${c.kart} saved by the shield!`,
    (c) => `Blocked! ${c.kart} shrugs it off and drives on.`,
    (c) => `That shield just earned its keep for ${c.kart}.`,
  ],
  drift: [
    (c) => `Pink sparks! ${c.player} held the full three-tier drift.`,
    (c) => `${c.player} hang the tail out… and fire out of the corner!`,
    (c) => `That slide belongs in a museum. ${c.player} rocket away.`,
    (c) => `Tier three from ${c.player} — watch this boost.`,
  ],
  slipstream: [
    (c) => `Slipstream burst! ${c.player} slingshot past.`,
    (c) => `Tuck in, wait, pounce — textbook from ${c.player}.`,
    (c) => `The tow pays out and ${c.player} are launched.`,
  ],
  shortcut: [
    (c) => `${c.player} dive into ${c.shortcut}! Brave or brilliant?`,
    (c) => `Through ${c.shortcut} — ${c.player} know the secrets here.`,
    (c) => `${c.shortcut}! The crowd is on its feet for ${c.player}.`,
  ],
  lap: [
    (c) => `Lap ${c.lap} begins for ${c.player} — ${c.lapTime} last time round.`,
    (c) => `${c.lapTime} on the board. ${c.player} finding a rhythm.`,
    (c) => `Over the line, lap ${c.lap}. Steady, quick, dangerous.`,
  ],
  finalLap: [
    (c) => `FINAL LAP at ${c.track}! ${c.leader} ahead, ${c.player} in ${c.place}.`,
    (c) => `One lap to settle everything. ${c.player} need something special.`,
    (c) => `The bell rings — final lap! Nobody is lifting now.`,
  ],
  weather: [
    (c) => c.text,
  ],
  elimination: [
    (c) => `${c.kart} is out! ${c.remaining} karts still standing.`,
    (c) => `The timer claims ${c.kart}. Survival racing at its cruelest.`,
    (c) => `${c.kart} eliminated — ${c.remaining} remain. Who is next?`,
  ],
  finish: [
    (c) => `Chequered flag for ${c.winner} at ${c.track}!`,
    (c) => `It is ${c.winner}! What a drive that was.`,
    (c) => `Flag falls on ${c.winner}. The podium awaits.`,
  ],
  comeback: [
    (c) => `From ${c.from} to ${c.place} — ${c.player} refuse to stay down!`,
    (c) => `The comeback is real: ${c.player} up to ${c.place}.`,
    (c) => `Nobody told ${c.player} this race was over. ${c.place}!`,
  ],
  duel: [
    (c) => `${c.a} and ${c.b} are glued together. Nobody blink.`,
    (c) => `A proper duel for ${c.place}: ${c.a} versus ${c.b}.`,
    (c) => `Wheel to wheel, ${c.a} and ${c.b}. This is the race.`,
  ],
  rivalry: [
    (c) => `This is personal now — ${c.player} and ${c.rival}, again.`,
    (c) => `The paddock loves it: ${c.player} versus ${c.rival}, round ${c.round}.`,
    (c) => `${c.rival} has been waiting all race for that one.`,
  ],
  pit: [
    (c) => `${c.kart} in for fresh rubber — the gamble is on.`,
    (c) => `Pit lane for ${c.kart}! Strategy, or desperation?`,
    (c) => `${c.kart} stops. The undercut clock is ticking.`,
  ],
  ambient: [
    (c) => `The pack strings out through ${c.track}'s fast section.`,
    (c) => `Item boxes ahead — expect mischief in three, two…`,
    (c) => `Every drift held is a boost banked. That is the whole game.`,
    (c) => `Somewhere out there is a shortcut. Someone will try it.`,
    (c) => `Tyres, nerve and one held drift: the recipe at ${c.track}.`,
    (c) => `The gaps stretch, the plot thickens, the booth approves.`,
  ],
};

function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]}`;
}

export function createCommentary() {
  return {
    queue: [], // waiting lines, best first
    current: null, // the line on air: {text, priority, born, until, category}
    lastSpokeAt: {}, // category -> race time
    lastVariant: {}, // category -> phrase index, to avoid repeats
    positionsBefore: new Map(),
    leaderBefore: null,
    worstPlaceSeen: 1,
    duelClock: 0,
    ambientClock: 9,
    spoken: 0,
    dropped: 0,
  };
}

function choosePhrase(booth, category, context, rng) {
  const variants = PHRASES[category] ?? PHRASES.ambient;
  let index = Math.floor(rng() * variants.length) % variants.length;
  if (variants.length > 1 && index === booth.lastVariant[category]) {
    index = (index + 1) % variants.length;
  }
  booth.lastVariant[category] = index;
  return variants[index](context);
}

// Offer a line to the booth. Cooldowns and the queue cap decide whether
// it airs; drama and verdict lines cut straight to air. Returns whether
// the line was accepted.
export function say(booth, category, context, priority, raceTime, rng) {
  const quietFor = QUIET_FOR[category] ?? 6;
  const lastAt = booth.lastSpokeAt[category] ?? -Infinity;
  if (raceTime - lastAt < quietFor && priority < PRIORITY.drama) {
    booth.dropped += 1;
    return false;
  }
  const line = {
    text: choosePhrase(booth, category, context, rng),
    priority,
    born: raceTime,
    category,
  };
  booth.lastSpokeAt[category] = raceTime;
  if (booth.current && priority > booth.current.priority) {
    booth.current = { ...line, until: raceTime + ON_AIR_SECONDS };
    booth.spoken += 1;
    return true;
  }
  booth.queue.push(line);
  booth.queue.sort((a, b) => b.priority - a.priority || a.born - b.born);
  if (booth.queue.length > QUEUE_LIMIT) {
    booth.queue.length = QUEUE_LIMIT;
    booth.dropped += 1;
  }
  return true;
}

// Retire the line on air, promote the freshest waiting line, and let
// anything stale die quietly instead of describing old news.
export function stepCommentary(booth, raceTime) {
  if (booth.current && raceTime > booth.current.until) booth.current = null;
  booth.queue = booth.queue.filter((line) => raceTime - line.born < STALE_AFTER);
  if (!booth.current && booth.queue.length) {
    const next = booth.queue.shift();
    booth.current = { ...next, until: raceTime + ON_AIR_SECONDS };
    booth.spoken += 1;
  }
}

export function currentLine(booth) {
  return booth.current ? booth.current.text : null;
}

function callPlayerPositionChange(booth, race) {
  const player = race.player;
  const before = booth.positionsBefore.get(player.id);
  if (before === undefined || before === player.position || race.time <= 6) return;
  const rng = race.rng;
  const now = race.time;
  if (player.position < before) {
    const passed = race.standings[player.position] ?? race.standings.at(-1);
    if (player.position === 1) {
      say(booth, 'lead', { leader: 'You', track: race.track.name },
        PRIORITY.drama, now, rng);
    } else if (booth.worstPlaceSeen - player.position >= 5) {
      say(booth, 'comeback', {
        player: 'You',
        from: ordinal(booth.worstPlaceSeen),
        place: ordinal(player.position),
      }, PRIORITY.player, now, rng);
    } else {
      say(booth, 'overtake', {
        player: 'You',
        rival: passed ? passed.name : 'the kart ahead',
        place: ordinal(player.position),
      }, PRIORITY.player, now, rng);
    }
  } else {
    const passer = race.standings[player.position - 2];
    say(booth, 'overtaken', {
      player: 'You',
      rival: passer ? passer.name : 'A rival',
      place: ordinal(player.position),
    }, PRIORITY.player, now, rng);
  }
}

function callEvents(booth, race) {
  const player = race.player;
  const rng = race.rng;
  const now = race.time;
  const leader = race.standings[0];
  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    switch (event.type) {
      case 'spin': {
        if (!kart) break;
        const attacker = event.source;
        if (kart.isPlayer || attacker?.isPlayer || kart.position <= 3) {
          say(booth, 'hit', {
            victim: kart.isPlayer ? 'You' : kart.name,
            attacker: attacker ? (attacker.isPlayer ? 'You' : attacker.name) : 'The pack',
          }, kart.isPlayer ? PRIORITY.drama : PRIORITY.field, now, rng);
        }
        break;
      }
      case 'shieldpop':
        if (kart && (kart.isPlayer || kart.position <= 3)) {
          say(booth, 'shield', { kart: kart.isPlayer ? 'You' : kart.name },
            PRIORITY.field, now, rng);
        }
        break;
      case 'slipstream':
        if (kart?.isPlayer) {
          say(booth, 'slipstream', { player: 'You' }, PRIORITY.player, now, rng);
        }
        break;
      case 'statement':
        if (kart?.isPlayer && event.rival) {
          say(booth, 'rivalry', {
            player: 'You',
            rival: event.rival.name,
            round: (race.story?.passesFor ?? 1) + (race.story?.passesAgainst ?? 0),
          }, PRIORITY.drama, now, rng);
        }
        break;
      case 'pit-in':
        if (kart && (kart.isPlayer || kart.position <= 3)) {
          say(booth, 'pit', { kart: kart.isPlayer ? 'You' : kart.name },
            kart.isPlayer ? PRIORITY.player : PRIORITY.field, now, rng);
        }
        break;
      case 'eliminated':
        if (kart) {
          say(booth, 'elimination', {
            kart: kart.isPlayer ? 'You' : kart.name,
            remaining: race.karts.filter((k) => !k.eliminated).length,
          }, kart.isPlayer ? PRIORITY.verdict : PRIORITY.drama, now, rng);
        }
        break;
      case 'lap':
        if (kart?.isPlayer && player.lap === race.lapsTotal && race.mode !== 'elimination') {
          say(booth, 'finalLap', {
            leader: leader ? leader.name : 'The leader',
            player: 'You',
            place: ordinal(player.position),
            track: race.track.name,
          }, PRIORITY.drama, now, rng);
        } else if (kart?.isPlayer && event.lapTime) {
          say(booth, 'lap', {
            player: 'You',
            lap: Math.min(player.lap, race.lapsTotal),
            lapTime: `${event.lapTime.toFixed(2)}s`,
          }, PRIORITY.ambient, now, rng);
        }
        break;
      case 'finish':
        if (kart && race.finishOrder.length === 1) {
          say(booth, 'finish', {
            winner: kart.isPlayer ? 'You' : kart.name,
            track: race.track.name,
          }, PRIORITY.verdict, now, rng);
        }
        break;
      default:
        break;
    }
  }
}

function callFlourishes(booth, race, dt) {
  const player = race.player;
  const rng = race.rng;
  const now = race.time;
  if (player.drifting && player.driftTier >= 3) {
    say(booth, 'drift', { player: 'You' }, PRIORITY.player, now, rng);
  }
  if (player.onShortcut && race.playerShortcutTaken) {
    say(booth, 'shortcut',
      { player: 'You', shortcut: race.track.shortcutName }, PRIORITY.player, now, rng);
  }
  if (race.weather?.announcement) {
    say(booth, 'weather', { text: race.weather.announcement.text },
      PRIORITY.field, now, rng);
    race.weather.announcement = null;
  }

  // A close duel beside the player is always worth naming.
  booth.duelClock -= dt;
  if (booth.duelClock <= 0) {
    booth.duelClock = 2.5;
    const neighbour = race.karts.find((k) => k !== player && !k.eliminated
      && Math.hypot(k.x - player.x, k.y - player.y) < 120
      && Math.abs(k.position - player.position) === 1);
    if (neighbour && now > 15) {
      say(booth, 'duel', {
        a: 'You',
        b: neighbour.name,
        place: ordinal(Math.min(player.position, neighbour.position)),
      }, PRIORITY.field, now, rng);
    }
  }

  // Colour for the quiet stretches, only when the booth is idle.
  booth.ambientClock -= dt;
  if (booth.ambientClock <= 0) {
    booth.ambientClock = 14 + rng() * 10;
    if (!booth.current && !booth.queue.length && now > 12) {
      say(booth, 'ambient', { track: race.track.name }, PRIORITY.ambient, now, rng);
    }
  }
}

// Watch one tick of racing and call whatever matters in it. Called by
// race.js after positions settle, with the tick's events still attached.
export function observeRace(booth, race, dt) {
  if (!booth || !race || race.phase !== 'racing') return;
  const player = race.player;
  booth.worstPlaceSeen = Math.max(booth.worstPlaceSeen, player.position);

  callPlayerPositionChange(booth, race);

  const leader = race.standings[0];
  if (leader && booth.leaderBefore && leader.id !== booth.leaderBefore
      && !leader.isPlayer && race.time > 8) {
    say(booth, 'lead', { leader: leader.name, track: race.track.name },
      PRIORITY.field, race.time, race.rng);
  }
  if (leader) booth.leaderBefore = leader.id;

  callEvents(booth, race);
  callFlourishes(booth, race, dt);

  for (const kart of race.karts) booth.positionsBefore.set(kart.id, kart.position);
  stepCommentary(booth, race.time);
}

function roundedPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// The ticker itself: a broadcast lower-third, bottom centre, clear of
// the speedometer and lap panels, fading in fast and out gently. The
// red pill reads LIVE when the booth is shouting, BOOTH when it is not.
export function drawCommentary(ctx, booth, raceTime, viewW = 1280, viewH = 800) {
  const line = booth?.current;
  if (!line) return;
  const age = raceTime - line.born;
  const remaining = line.until - raceTime;
  const alpha = Math.max(0, Math.min(1, age / 0.25, remaining / 0.5));
  if (alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 21px ${FONT}`;
  const textWidth = ctx.measureText(line.text).width;
  const boxW = Math.min(viewW - 640, textWidth + 150);
  const boxX = viewW / 2 - boxW / 2;
  const boxY = viewH - 92;
  const boxH = 46;
  const shouting = line.priority >= PRIORITY.drama;

  ctx.fillStyle = 'rgba(10,12,26,0.86)';
  roundedPath(ctx, boxX, boxY, boxW, boxH, 12);
  ctx.fill();
  ctx.strokeStyle = shouting ? 'rgba(255,210,62,0.85)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#e8452c';
  roundedPath(ctx, boxX + 10, boxY + 10, 86, boxH - 20, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shouting ? '🎙️ LIVE' : '🎙️ BOOTH', boxX + 53, boxY + boxH / 2 + 1);

  ctx.font = `bold 21px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(line.text, boxX + 110, boxY + boxH / 2 + 1);
  ctx.restore();
}

// One line for the verifier and the run log.
export function commentarySummary(booth) {
  if (!booth) return 'commentary: none';
  return `commentary spoken=${booth.spoken} dropped=${booth.dropped} queued=${booth.queue.length}`;
}
