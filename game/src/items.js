// items.js — the 10 pickups of DRIFTLINE GP. Every item reads before it hits
// (big icon, name in the HUD slot), every hit spins a kart exactly once, and
// the draw is weighted by race position so items create comebacks: leaders
// mostly draw defence, the back of the field draws the storm and the star.

export const ITEMS = [
  { id: 'pepper', name: 'Turbo Pepper', icon: '🌶', color: '#e8452c', kind: 'boost', blurb: 'A spicy burst of speed' },
  { id: 'bubble', name: 'Bubble Shield', icon: '🫧', color: '#5ad8f0', kind: 'shield', blurb: 'Blocks one hit, then pops' },
  { id: 'seeker', name: 'Seeker Spark', icon: '✦', color: '#ffd23e', kind: 'seeker', blurb: 'Homes in on the kart ahead' },
  { id: 'peel', name: 'Slick Peel', icon: '🍌', color: '#ffe14d', kind: 'hazard', blurb: 'Drop it; whoever touches it spins once' },
  { id: 'grease', name: 'Grease Glob', icon: '●', color: '#3a3a4a', kind: 'grease', blurb: 'A patch of zero grip for two seconds' },
  { id: 'magnet', name: 'Magnet Coil', icon: '🧲', color: '#c86bff', kind: 'magnet', blurb: 'Pulls you toward the kart ahead, vacuums boxes' },
  { id: 'storm', name: 'Storm Bell', icon: '🔔', color: '#7a8aa8', kind: 'storm', blurb: 'Everyone ahead shrinks and slows' },
  { id: 'veil', name: 'Ghost Veil', icon: '👻', color: '#e8f4ff', kind: 'ghost', blurb: 'Untouchable and unseen for four seconds' },
  { id: 'twin', name: 'Twin Crate', icon: '🎁', color: '#ff8c42', kind: 'twin', blurb: 'Two more items, on the house' },
  { id: 'star', name: 'Starfruit Surge', icon: '⭐', color: '#ffd23e', kind: 'star', blurb: 'Invincible, faster, and you spin who you touch' },
];

export function itemById(id) {
  return ITEMS.find((i) => i.id === id) ?? ITEMS[0];
}

// Position-weighted draw. position 1 of 13 draws defence; 13 of 13 draws
// thunder. `taste` is a rival personality leaning (or null for the player).
export function drawItem(position, fieldSize, rng, taste = null) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 leader, 1 last
  const weights = ITEMS.map((item) => {
    let w = 10;
    if (item.kind === 'shield' || item.kind === 'hazard' || item.kind === 'grease') w += (1 - backness) * 14;
    if (item.kind === 'boost' || item.kind === 'magnet' || item.kind === 'twin') w += 4 + backness * 10;
    if (item.kind === 'seeker' || item.kind === 'ghost') w += backness * 12;
    if (item.kind === 'storm' || item.kind === 'star') w = 1 + backness * backness * 34;
    if (taste && item.kind === taste) w *= 2.2;
    return w;
  });
  let total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < ITEMS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEMS[i].id;
  }
  return ITEMS[0].id;
}

// Apply an item for `kart` inside `race`. Mutates race state (projectiles,
// hazards, effects) and returns a short event string for the HUD / log, or
// null when the item cannot fire (Twin Crate refills the slot instead).
export function useItem(race, kart) {
  const item = itemById(kart.item);
  kart.item = null;
  kart.itemsUsed += 1;
  const ahead = race.karts
    .filter((k) => k !== kart && !k.finished && !k.eliminated && k.totalProgress > kart.totalProgress)
    .sort((a, b) => a.totalProgress - b.totalProgress)[0] ?? null;

  switch (item.kind) {
    case 'boost':
      kart.boostTime = Math.max(kart.boostTime, 1.6);
      kart.boostPower = Math.max(kart.boostPower, 1.45);
      return `${kart.name} fires a Turbo Pepper!`;
    case 'shield':
      kart.shield = true;
      return `${kart.name} raises a Bubble Shield`;
    case 'seeker': {
      race.projectiles.push({
        x: kart.x + Math.cos(kart.angle) * 34,
        y: kart.y + Math.sin(kart.angle) * 34,
        angle: kart.angle, speed: 620, owner: kart, target: ahead, life: 6,
      });
      return `${kart.name} looses a Seeker Spark!`;
    }
    case 'hazard':
      race.hazards.push({
        x: kart.x - Math.cos(kart.angle) * 36,
        y: kart.y - Math.sin(kart.angle) * 36,
        kind: 'peel', owner: kart, life: 25, armTime: 0.8,
      });
      return `${kart.name} drops a Slick Peel`;
    case 'grease':
      race.hazards.push({
        x: kart.x - Math.cos(kart.angle) * 36,
        y: kart.y - Math.sin(kart.angle) * 36,
        kind: 'grease', owner: kart, life: 18, armTime: 0.8,
      });
      return `${kart.name} spills a Grease Glob`;
    case 'magnet':
      kart.magnetTime = 4;
      return `${kart.name} switches on the Magnet Coil`;
    case 'storm': {
      let hit = 0;
      for (const k of race.karts) {
        if (k === kart || k.finished || k.eliminated) continue;
        if (k.totalProgress > kart.totalProgress && !k.ghostTime && !k.starTime) {
          if (k.shield) { k.shield = false; continue; }
          k.shrinkTime = 3;
          hit += 1;
        }
      }
      return `${kart.name} rings the Storm Bell — ${hit} karts shrink!`;
    }
    case 'ghost':
      kart.ghostTime = 4;
      return `${kart.name} slips under the Ghost Veil`;
    case 'twin': {
      const first = drawItem(kart.position, race.karts.length, race.rng, kart.taste);
      const second = drawItem(kart.position, race.karts.length, race.rng, kart.taste);
      kart.item = first;
      kart.queuedItem = second;
      return `${kart.name} opens a Twin Crate: ${itemById(first).name} + ${itemById(second).name}`;
    }
    case 'star':
      kart.starTime = 5;
      kart.boostTime = Math.max(kart.boostTime, 5);
      kart.boostPower = Math.max(kart.boostPower, 1.3);
      return `${kart.name} surges on Starfruit!`;
    default:
      return null;
  }
}

// A hit on `kart`: shield pops, ghost/star shrug it off, otherwise the kart
// spins exactly once (one full turn over 0.9 s) and loses its speed. This is
// the single funnel every weapon, hazard and star-touch goes through.
export function hitKart(race, kart, source) {
  if (kart.finished || kart.eliminated || kart.spinTime > 0) return 'immune';
  if (kart.ghostTime > 0 || kart.starTime > 0) return 'immune';
  if (kart.shield) {
    kart.shield = false;
    race.events.push({ type: 'shieldpop', kart, source });
    return 'shielded';
  }
  kart.spinTime = 0.9;
  kart.spinDir = kart.x > (source?.x ?? kart.x) ? 1 : -1;
  kart.speed *= 0.25;
  kart.boostTime = 0;
  kart.driftCharge = 0;
  kart.drifting = false;
  kart.timesSpun += 1;
  race.events.push({ type: 'spin', kart, source });
  return 'spun';
}
