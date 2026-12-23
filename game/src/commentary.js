// commentary.js — the voice in the booth for DRIFTLINE GP. Author: lolsjjj.
//
// A kart race without a caller is just traffic. This module watches the
// same events the simulation already emits — overtakes, item hits, shield
// pops, drift tiers, slipstream bursts, shortcuts, eliminations, the final
// lap — and turns them into a broadcast ticker at the bottom of the screen:
// one line at a time, chosen from hand-written variants so the same moment
// never reads the same way twice in a race, queued by priority so a win
// call is never talked over by a pickup.
//
// Design rules the booth lives by:
//   * The player is the story. Lines about the player outrank lines about
//     the field, and the field only gets the mic for the lead, a pile-up,
//     or something genuinely funny.
//   * No spam. Every category has a cooldown, the queue is capped, and a
//     line must be fresher than the moment it describes or it is dropped.
//   * Names, not numbers. "Mochi steals second from Vera" beats "position
//     change detected" every single time.
//   * Deterministic under the race seed, like everything else here, so a
//     screenshot staged today shows the same call tomorrow.
//
// The race layer feeds events in; the HUD asks for the current line and
// draws it with drawCommentary. Nothing in here touches physics.

const MAX_QUEUE = 5;
const LINE_SECONDS = 3.4;

// Priority bands: higher talks first and can interrupt lower.
export const PRIORITY = {
  ambient: 1,
  field: 2,
  player: 3,
  drama: 4,
  verdict: 5,
};

// Cooldowns per category, in race seconds, so one busy corner cannot
// produce six lines about the same drift.
const COOLDOWNS = {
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
  ambient: 16,
  comeback: 12,
  duel: 11,
};

// --- The line book -------------------------------------------------------
// Each entry is a function of a context object so names and places slot in
// naturally. Variants are picked by the seeded rng without repeating the
// last variant used in that category.

const LINES = {
  overtake: [
    (c) => `${c.player} sweep past ${c.rival} into ${c.place}!`,
    (c) => `Clean move — ${c.player} take ${c.place} off ${c.rival}.`,
    (c) => `${c.rival} leaves the door open and ${c.player} walk through.`,
    (c) => `Up to ${c.place}! ${c.player} are on a charge.`,
    (c) => `Side by side… and ${c.player} win the argument. ${c.place}.`,
  ],
  overtaken: [
    (c) => `${c.rival} slips past — ${c.player} drop to ${c.place}.`,
    (c) => `Oh, ${c.rival} was brave there. ${c.player} now ${c.place}.`,
    (c) => `${c.place} for ${c.player}, but the drift boost is coming.`,
    (c) => `${c.rival} steals the place. Answer back, ${c.player}.`,
  ],
  lead: [
    (c) => `${c.leader} out front at ${c.track}.`,
    (c) => `New leader: ${c.leader}! The pack reshuffles behind.`,
    (c) => `${c.leader} out front, clean air and a target on the back.`,
  ],
  hit: [
    (c) => `${c.victim} spinning! A hit from ${c.attacker}.`,
    (c) => `Direct hit on ${c.victim} — that one will sting.`,
    (c) => `${c.attacker} with the tag on ${c.victim}. Ruthless.`,
    (c) => `Around goes ${c.victim}! The item draw giveth and taketh.`,
  ],
  shield: [
    (c) => `${c.kart}'s bubble pops — saved by the shield!`,
    (c) => `Blocked! No damage for ${c.kart}.`,
    (c) => `The shield earns its keep for ${c.kart}.`,
  ],
  drift: [
    (c) => `Tier-three drift from ${c.player} — watch the boost!`,
    (c) => `${c.player} hold the slide… and fire out of it!`,
    (c) => `That drift was a postcard. ${c.player} rocket away.`,
    (c) => `Pink sparks! ${c.player} charged the full boost.`,
  ],
  slipstream: [
    (c) => `Slipstream burst! ${c.player} slingshot forward.`,
    (c) => `${c.player} tuck in, wait, and pounce.`,
    (c) => `The tow pays out for ${c.player}.`,
  ],
  shortcut: [
    (c) => `${c.player} dive into ${c.shortcut}! Brave or brilliant?`,
    (c) => `Through ${c.shortcut} goes ${c.player} — the crowd gasps.`,
    (c) => `${c.shortcut}! ${c.player} know this circuit's secrets.`,
  ],
  lap: [
    (c) => `Lap ${c.lap} for ${c.player} — ${c.lapTime} on the board.`,
    (c) => `${c.player} cross the line, lap ${c.lap} begins.`,
    (c) => `${c.lapTime} that lap. ${c.player} settle into a rhythm.`,
  ],
  finalLap: [
    (c) => `FINAL LAP! ${c.leader} ahead, ${c.player} in ${c.place}.`,
    (c) => `One lap to settle it. ${c.player} need something special.`,
    (c) => `The bell rings — final lap at ${c.track}!`,
  ],
  weather: [
    (c) => c.text,
  ],
  elimination: [
    (c) => `${c.kart} out! ${c.remaining} karts remain.`,
    (c) => `The timer claims ${c.kart}. Survival racing at its cruelest.`,
    (c) => `${c.kart} eliminated — ${c.remaining} still standing.`,
  ],
  finish: [
    (c) => `Chequered flag for ${c.winner} at ${c.track}!`,
    (c) => `It's ${c.winner}! What a drive.`,
    (c) => `Flag falls on ${c.winner}. The podium awaits.`,
  ],
  comeback: [
    (c) => `From ${c.from} to ${c.place} — ${c.player} refuse to stay down.`,
    (c) => `The comeback is on: ${c.player} up to ${c.place}.`,
    (c) => `Nobody told ${c.player} the race was over. ${c.place}!`,
  ],
  duel: [
    (c) => `${c.a} and ${c.b} are glued together — nobody blink.`,
    (c) => `A proper duel for ${c.place}: ${c.a} versus ${c.b}.`,
    (c) => `Wheel to wheel, ${c.a} and ${c.b}. This is the race.`,
  ],
  ambient: [
    (c) => `The pack strings out through ${c.track}'s fast section.`,
    (c) => `Item boxes ahead — expect mischief.`,
    (c) => `Every drift held is a boost banked. That is the game.`,
    (c) => `The shortcut is out there somewhere. Someone will try it.`,
    (c) => `Tyres, nerve and one held drift: the recipe at ${c.track}.`,
    (c) => `The field breathes, the gaps stretch, the plot thickens.`,
  ],
};

function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]}`;
}

export function createCommentary() {
  return {
    queue: [], // {text, priority, born, category}
    current: null, // {text, until, priority, category}
    lastAt: {}, // category -> race time last spoken
    lastVariant: {}, // category -> variant index last used
    prevPositions: new Map(), // kart id -> position last step
    prevLeaderId: null,
    playerWorstSeen: 1,
    duelTimer: 0,
    ambientTimer: 9,
    spoken: 0,
    dropped: 0,
  };
}

function pickLine(commentary, category, context, rng) {
  const variants = LINES[category] ?? LINES.ambient;
  let index = Math.floor(rng() * variants.length) % variants.length;
  if (variants.length > 1 && index === commentary.lastVariant[category]) {
    index = (index + 1) % variants.length;
  }
  commentary.lastVariant[category] = index;
  return variants[index](context);
}

// Queue a line if its category is off cooldown. Returns true when queued.
export function say(commentary, category, context, priority, raceTime, rng) {
  const cooldown = COOLDOWNS[category] ?? 6;
  const last = commentary.lastAt[category] ?? -Infinity;
  if (raceTime - last < cooldown && priority < PRIORITY.drama) {
    commentary.dropped += 1;
    return false;
  }
  const text = pickLine(commentary, category, context, rng);
  commentary.lastAt[category] = raceTime;
  const line = { text, priority, born: raceTime, category };
  // A drama/verdict line interrupts whatever is on air.
  if (commentary.current && priority > commentary.current.priority) {
    commentary.current = { ...line, until: raceTime + LINE_SECONDS };
    commentary.spoken += 1;
    return true;
  }
  commentary.queue.push(line);
  commentary.queue.sort((a, b) => b.priority - a.priority || a.born - b.born);
  if (commentary.queue.length > MAX_QUEUE) {
    commentary.queue.length = MAX_QUEUE;
    commentary.dropped += 1;
  }
  return true;
}

// Advance the booth: retire the current line, promote the freshest queued
// one, and let stale lines die quietly instead of describing old news.
export function stepCommentary(commentary, raceTime) {
  if (commentary.current && raceTime > commentary.current.until) {
    commentary.current = null;
  }
  commentary.queue = commentary.queue.filter((line) => raceTime - line.born < 6);
  if (!commentary.current && commentary.queue.length) {
    const next = commentary.queue.shift();
    commentary.current = { ...next, until: raceTime + LINE_SECONDS };
    commentary.spoken += 1;
  }
}

export function currentLine(commentary) {
  return commentary.current ? commentary.current.text : null;
}

// Watch one race step's worth of change and call what matters. The race
// layer calls this after positions update, passing the events it emitted.
export function observeRace(commentary, race, dt) {
  if (!commentary || !race || race.phase !== 'racing') return;
  const rng = race.rng;
  const player = race.player;
  const time = race.time;
  commentary.playerWorstSeen = Math.max(commentary.playerWorstSeen, player.position);

  // --- position changes: the heartbeat of the call ---
  const prevPlayerPos = commentary.prevPositions.get(player.id);
  if (prevPlayerPos !== undefined && player.position !== prevPlayerPos && time > 6) {
    if (player.position < prevPlayerPos) {
      const passed = race.standings[player.position] ?? race.standings.at(-1);
      if (player.position === 1) {
        say(commentary, 'lead',
          { leader: 'You', track: race.track.name }, PRIORITY.drama, time, rng);
      } else if (commentary.playerWorstSeen - player.position >= 5) {
        say(commentary, 'comeback',
          { player: 'You', from: ordinal(commentary.playerWorstSeen), place: ordinal(player.position) },
          PRIORITY.player, time, rng);
      } else {
        say(commentary, 'overtake',
          { player: 'You', rival: passed ? passed.name : 'the kart ahead', place: ordinal(player.position) },
          PRIORITY.player, time, rng);
      }
    } else {
      const passer = race.standings[player.position - 2];
      say(commentary, 'overtaken',
        { player: 'You', rival: passer ? passer.name : 'A rival', place: ordinal(player.position) },
        PRIORITY.player, time, rng);
    }
  }

  // --- a new leader who is not the player still gets a call ---
  const leader = race.standings[0];
  if (leader && commentary.prevLeaderId && leader.id !== commentary.prevLeaderId
      && !leader.isPlayer && time > 8) {
    say(commentary, 'lead',
      { leader: leader.name, track: race.track.name }, PRIORITY.field, time, rng);
  }
  if (leader) commentary.prevLeaderId = leader.id;

  // --- simulation events ---
  for (const event of race.events) {
    const kart = event.kart ?? event.a;
    if (event.type === 'spin' && kart) {
      const attacker = event.source;
      if (kart.isPlayer || attacker?.isPlayer || kart.position <= 3) {
        say(commentary, 'hit', {
          victim: kart.isPlayer ? 'You' : kart.name,
          attacker: attacker ? (attacker.isPlayer ? 'You' : attacker.name) : 'The pack',
        }, kart.isPlayer ? PRIORITY.drama : PRIORITY.field, time, rng);
      }
    } else if (event.type === 'shieldpop' && kart && (kart.isPlayer || kart.position <= 3)) {
      say(commentary, 'shield',
        { kart: kart.isPlayer ? 'You' : kart.name }, PRIORITY.field, time, rng);
    } else if (event.type === 'slipstream' && kart?.isPlayer) {
      say(commentary, 'slipstream', { player: 'You' }, PRIORITY.player, time, rng);
    } else if (event.type === 'eliminated' && kart) {
      const remaining = race.karts.filter((k) => !k.eliminated).length;
      say(commentary, 'elimination',
        { kart: kart.isPlayer ? 'You' : kart.name, remaining },
        kart.isPlayer ? PRIORITY.verdict : PRIORITY.drama, time, rng);
    } else if (event.type === 'lap' && kart?.isPlayer) {
      if (player.lap === race.lapsTotal && race.mode !== 'elimination') {
        say(commentary, 'finalLap', {
          leader: leader ? leader.name : 'The leader',
          player: 'You', place: ordinal(player.position), track: race.track.name,
        }, PRIORITY.drama, time, rng);
      } else if (event.lapTime) {
        say(commentary, 'lap', {
          player: 'You', lap: Math.min(player.lap, race.lapsTotal),
          lapTime: `${event.lapTime.toFixed(2)}s`,
        }, PRIORITY.ambient, time, rng);
      }
    } else if (event.type === 'finish' && kart && race.finishOrder.length === 1) {
      say(commentary, 'finish', {
        winner: kart.isPlayer ? 'You' : kart.name, track: race.track.name,
      }, PRIORITY.verdict, time, rng);
    }
  }

  // --- player flourishes the event stream does not name ---
  if (player.drifting && player.driftTier >= 3) {
    say(commentary, 'drift', { player: 'You' }, PRIORITY.player, time, rng);
  }
  if (player.onShortcut && race.playerShortcutTaken) {
    say(commentary, 'shortcut',
      { player: 'You', shortcut: race.track.shortcutName }, PRIORITY.player, time, rng);
  }

  // --- weather announcements arrive as a flag on the sky ---
  if (race.weather?.announcement) {
    say(commentary, 'weather',
      { text: race.weather.announcement.text }, PRIORITY.field, time, rng);
    race.weather.announcement = null;
  }

  // --- a close duel near the player is worth naming ---
  commentary.duelTimer -= dt;
  if (commentary.duelTimer <= 0) {
    commentary.duelTimer = 2.5;
    const near = race.karts.filter((k) => k !== player && !k.eliminated
      && Math.hypot(k.x - player.x, k.y - player.y) < 120
      && Math.abs(k.position - player.position) === 1);
    if (near.length && time > 15) {
      const rival = near[0];
      say(commentary, 'duel', {
        a: 'You', b: rival.name,
        place: ordinal(Math.min(player.position, rival.position)),
      }, PRIORITY.field, time, rng);
    }
  }

  // --- ambient colour when the race goes quiet ---
  commentary.ambientTimer -= dt;
  if (commentary.ambientTimer <= 0) {
    commentary.ambientTimer = 14 + rng() * 10;
    if (!commentary.current && !commentary.queue.length && time > 12) {
      say(commentary, 'ambient', { track: race.track.name }, PRIORITY.ambient, time, rng);
    }
  }

  for (const kart of race.karts) commentary.prevPositions.set(kart.id, kart.position);
  stepCommentary(commentary, time);
}

// Draw the ticker: a broadcast lower-third, bottom centre, clear of the
// speedometer and lap panels. Fades in fast, holds, fades out.
export function drawCommentary(ctx, commentary, raceTime, viewW = 1280, viewH = 800) {
  const line = commentary?.current;
  if (!line) return;
  const age = raceTime - line.born;
  const remain = line.until - raceTime;
  const alpha = Math.max(0, Math.min(1, age / 0.25, remain / 0.5));
  if (alpha <= 0) return;

  const label = line.priority >= PRIORITY.drama ? '🎙️ LIVE' : '🎙️ BOOTH';
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 21px system-ui, -apple-system, "Segoe UI", sans-serif';
  const textWidth = ctx.measureText(line.text).width;
  const boxW = Math.min(viewW - 640, textWidth + 150);
  const boxX = viewW / 2 - boxW / 2;
  const boxY = viewH - 92;
  const boxH = 46;

  ctx.fillStyle = 'rgba(10,12,26,0.86)';
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
  ctx.fill();
  ctx.strokeStyle = line.priority >= PRIORITY.drama
    ? 'rgba(255,210,62,0.85)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // The little red LIVE pill on the left edge of the bar.
  ctx.fillStyle = '#e8452c';
  roundRectPath(ctx, boxX + 10, boxY + 10, 86, boxH - 20, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + 53, boxY + boxH / 2 + 1);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(line.text, boxX + 110, boxY + boxH / 2 + 1);
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Summary for the verifier / run log.
export function commentarySummary(commentary) {
  if (!commentary) return 'commentary: none';
  return `commentary spoken=${commentary.spoken} dropped=${commentary.dropped} queued=${commentary.queue.length}`;
}
