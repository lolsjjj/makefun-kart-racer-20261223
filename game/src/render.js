// render.js — drawing the race itself: themed ground and decorations, the
// kerbed ribbon of the track with its shortcut, item boxes and boost pads,
// detailed top-down karts (drift sparks, boost flames, shield bubble, ghost
// veil, star surge), projectiles, hazards and particles. The camera follows
// the player with their heading up, easing out as speed builds.

import { SAMPLES } from './tracks.js';
import { itemById } from './items.js';
import { drawWeather } from './weather.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

const decorCache = new Map();

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Decorations and ground speckle are placed once per track, deterministically,
// outside the racing surface so themes read at speed without cluttering it.
export function trackDecor(track) {
  if (decorCache.has(track.id)) return decorCache.get(track.id);
  const items = [];
  for (let i = 0; i < SAMPLES; i += 7) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      const r = hash(i * 2 + side);
      if (r < 0.42) continue;
      const off = track.halfWidth + 70 + r * 300;
      items.push({
        x: s.x + s.nx * side * off + (hash(i + side * 9) - 0.5) * 90,
        y: s.y + s.ny * side * off + (hash(i + side * 5) - 0.5) * 90,
        kind: track.decor, scale: 0.75 + hash(i * 3 + side) * 0.8, seed: i + side,
      });
    }
  }
  const speckle = [];
  for (let i = 0; i < 900; i++) {
    speckle.push({ x: (hash(i * 1.3) - 0.5) * 2600, y: (hash(i * 2.7) - 0.5) * 2600, r: 3 + hash(i) * 9 });
  }
  const decor = { items, speckle };
  decorCache.set(track.id, decor);
  return decor;
}

function ribbon(ctx, track, halfWidth, from = 0, to = SAMPLES) {
  ctx.beginPath();
  for (let i = from; i <= to; i++) {
    const s = track.samples[i % SAMPLES];
    const x = s.x + s.nx * halfWidth;
    const y = s.y + s.ny * halfWidth;
    if (i === from) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = to; i >= from; i--) {
    const s = track.samples[i % SAMPLES];
    ctx.lineTo(s.x - s.nx * halfWidth, s.y - s.ny * halfWidth);
  }
  ctx.closePath();
}

function drawDecorItem(ctx, item, theme, time) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.scale(item.scale, item.scale);
  const sway = Math.sin(time * 1.4 + item.seed) * 0.05;
  switch (item.kind) {
    case 'palm':
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8, -26, 18, -44); ctx.stroke();
      ctx.strokeStyle = '#2e9e5b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + sway;
        ctx.beginPath(); ctx.moveTo(18, -44);
        ctx.quadraticCurveTo(18 + Math.cos(a) * 30, -44 + Math.sin(a) * 22 - 8, 18 + Math.cos(a) * 48, -44 + Math.sin(a) * 34 + 10);
        ctx.stroke();
      }
      break;
    case 'pine':
      ctx.fillStyle = '#6a4a2e'; ctx.fillRect(-4, -6, 8, 16);
      ctx.fillStyle = '#2a6e4f';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(0, -62 + i * 18); ctx.lineTo(26 - i * 5, -22 + i * 16); ctx.lineTo(-26 + i * 5, -22 + i * 16);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(9, -46); ctx.lineTo(-9, -46); ctx.closePath(); ctx.fill();
      break;
    case 'cactus':
      ctx.strokeStyle = '#2e8e5b'; ctx.lineWidth = 13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -46); ctx.stroke();
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(-18, -28); ctx.lineTo(-18, -44); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(18, -18); ctx.lineTo(18, -36); ctx.stroke();
      ctx.fillStyle = '#ff6ba8'; ctx.beginPath(); ctx.arc(0, -52, 6, 0, 7); ctx.fill();
      break;
    case 'lantern': {
      ctx.strokeStyle = '#8a7a5e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -52); ctx.lineTo(20, -52); ctx.stroke();
      const glow = ctx.createRadialGradient(20, -36, 2, 20, -36, 44);
      glow.addColorStop(0, 'rgba(255,190,80,0.55)');
      glow.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(20, -36, 44, 0, 7); ctx.fill();
      ctx.fillStyle = item.seed % 2 ? '#ff5a5a' : '#ffb347';
      ctx.beginPath(); ctx.ellipse(20, -36, 13, 16, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(20, -36, 6, 16, 0, 0, 7); ctx.stroke();
      break;
    }
    case 'bamboo':
      for (let i = -1; i <= 1; i++) {
        ctx.strokeStyle = i === 0 ? '#4da85e' : '#3e8e4f'; ctx.lineWidth = 8; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(i * 14, 8);
        ctx.quadraticCurveTo(i * 14 + sway * 60, -40, i * 14 + sway * 110, -86 - Math.abs(i) * -12);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
        for (let j = 1; j < 4; j++) {
          ctx.beginPath(); ctx.moveTo(i * 14 - 4, 8 - j * 24); ctx.lineTo(i * 14 + 4, 8 - j * 24); ctx.stroke();
        }
      }
      break;
    case 'cone':
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, 8); ctx.lineTo(-15, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-9, -12, 18, 7);
      ctx.fillStyle = '#c86428'; ctx.fillRect(-18, 6, 36, 6);
      break;
    case 'crystal': {
      const hue = item.seed % 3;
      ctx.fillStyle = ['#c86bff', '#5ad8f0', '#ff6ba8'][hue];
      ctx.globalAlpha = 0.9;
      for (const [dx, h, w] of [[0, 58, 15], [-18, 36, 11], [17, 42, 12]]) {
        ctx.beginPath();
        ctx.moveTo(dx, -h); ctx.lineTo(dx + w, 6); ctx.lineTo(dx - w, 6);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(6, 6); ctx.lineTo(-2, 6); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    default: // rock
      ctx.fillStyle = '#5a4a48';
      ctx.beginPath();
      ctx.moveTo(-26, 8); ctx.lineTo(-16, -22); ctx.lineTo(4, -34); ctx.lineTo(24, -14); ctx.lineTo(28, 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,140,66,0.8)';
      ctx.beginPath(); ctx.arc(2, -12, 5, 0, 7); ctx.fill();
  }
  ctx.restore();
}

export function drawTrackWorld(ctx, race, time) {
  const track = race.track;
  const theme = track.theme;
  const decor = trackDecor(track);

  ctx.fillStyle = theme.ground;
  ctx.fillRect(-2400, -2400, 4800, 4800);
  ctx.fillStyle = theme.groundAlt;
  for (const dot of decor.speckle) {
    ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.r, 0, 7); ctx.fill();
  }
  // Water / lava pond in the infield heart of the circuit.
  const pond = ctx.createRadialGradient(0, 0, 30, 0, 0, 230);
  pond.addColorStop(0, theme.water);
  pond.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pond;
  ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.arc(0, 0, 230, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;

  for (const item of decor.items) drawDecorItem(ctx, item, theme, time);

  // Shortcut chord first, under the main ribbon: pale dirt with a dashed
  // centre line so it reads as a found path, not a second road.
  const sc = track.shortcut;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = sc.width * 2 + 16;
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
  ctx.strokeStyle = theme.groundAlt;
  ctx.lineWidth = sc.width * 2;
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 5;
  ctx.setLineDash([22, 20]);
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
  ctx.setLineDash([]);

  // Kerbs: alternating segments just outside the road edge.
  for (let i = 0; i < SAMPLES; i += 6) {
    ctx.fillStyle = (i / 6) % 2 === 0 ? theme.kerbA : theme.kerbB;
    ribbon(ctx, track, track.halfWidth + 13, i, i + 6);
    ctx.fill();
  }
  // Road surface with a soft inner shading pass.
  ribbon(ctx, track, track.halfWidth);
  ctx.fillStyle = theme.road;
  ctx.fill();
  ribbon(ctx, track, track.halfWidth * 0.72);
  ctx.fillStyle = 'rgba(255,255,255,0.055)';
  ctx.fill();
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = theme.roadEdge;
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i += 4) {
      const s = track.samples[i % SAMPLES];
      const x = s.x + s.nx * side * (track.halfWidth - 7);
      const y = s.y + s.ny * side * (track.halfWidth - 7);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.stroke();
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([30, 34]);
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 4) {
    const s = track.samples[i % SAMPLES];
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  }
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);

  drawStartFinish(ctx, track);
  drawGridSlots(ctx, track);
  for (const pad of race.boostPads) drawBoostPad(ctx, pad, time);
}

function drawStartFinish(ctx, track) {
  const s = track.samples[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const rows = 3;
  const cols = 10;
  const cellW = 16;
  const cellH = (track.halfWidth * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14141c' : '#ffffff';
      ctx.fillRect(-rows * cellW / 2 + r * cellW, -track.halfWidth + c * cellH, cellW, cellH);
    }
  }
  ctx.restore();
  // Gantry posts with the track name banner.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#22222e';
    ctx.beginPath();
    ctx.arc(s.x + s.nx * side * (track.halfWidth + 26), s.y + s.ny * side * (track.halfWidth + 26), 13, 0, 7);
    ctx.fill();
    ctx.fillStyle = track.theme.accent;
    ctx.beginPath();
    ctx.arc(s.x + s.nx * side * (track.halfWidth + 26), s.y + s.ny * side * (track.halfWidth + 26), 8, 0, 7);
    ctx.fill();
  }
}

function drawGridSlots(ctx, track) {
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 4;
  for (let slot = 0; slot < 14; slot++) {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const back = 70 + row * 64;
    const idx = ((SAMPLES - Math.round(back / (track.length / SAMPLES))) % SAMPLES + SAMPLES) % SAMPLES;
    const s = track.samples[idx];
    ctx.save();
    ctx.translate(s.x + s.nx * col * 42, s.y + s.ny * col * 42);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.strokeRect(-30, -21, 60, 42);
    ctx.restore();
  }
}

function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.75 + Math.sin(time * 6 + pad.index) * 0.25;
  ctx.fillStyle = `rgba(255,150,40,${0.85 * pulse})`;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    const x = -34 + i * 30;
    ctx.moveTo(x, -34); ctx.lineTo(x + 24, 0); ctx.lineTo(x, 34); ctx.lineTo(x + 12, 0);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawItemBoxes(ctx, race, time) {
  for (const box of race.itemBoxes) {
    if (!box.active) continue;
    ctx.save();
    ctx.translate(box.x, box.y + Math.sin(time * 3 + box.spin) * 4);
    ctx.rotate(Math.sin(time * 2 + box.spin) * 0.18);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    glow.addColorStop(0, 'rgba(255,210,62,0.65)');
    glow.addColorStop(1, 'rgba(255,210,62,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = '#a87a10';
    ctx.lineWidth = 4;
    roundRect(ctx, -21, -21, 42, 42, 9);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a5200';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const TIER_COLORS = ['', '#5ad8f0', '#ffb347', '#ff5a9e'];

export function drawKart(ctx, kart, time, cameraAngle) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Name tag, kept upright against the camera rotation.
  if (!kart.isPlayer && !kart.eliminated && !kart.hideName) {
    ctx.save();
    ctx.rotate(-cameraAngle);
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,10,20,0.55)';
    const w = ctx.measureText(kart.name).width + 16;
    roundRect(ctx, -w / 2, -58, w, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(kart.name, 0, -41);
    ctx.restore();
  }
  ctx.rotate(kart.angle);
  const shrink = kart.shrinkTime > 0 ? 0.62 : 1;
  ctx.scale(shrink, shrink);
  if (kart.ghostTime > 0) ctx.globalAlpha = 0.45;
  if (kart.eliminated) ctx.globalAlpha = 0.35;

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(3, 6, 34, 22, 0, 0, 7); ctx.fill();

  // Boost flames.
  if (kart.boostTime > 0 && kart.speed > 80) {
    const flicker = 26 + Math.sin(time * 40 + kart.aiSeed) * 10;
    for (const side of [-1, 1]) {
      const flame = ctx.createLinearGradient(-30, side * 10, -30 - flicker - 22, side * 10);
      flame.addColorStop(0, '#fff3b0');
      flame.addColorStop(0.45, '#ff8c42');
      flame.addColorStop(1, 'rgba(232,69,44,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-30, side * 10 - 7);
      ctx.lineTo(-30 - flicker - 24, side * 10);
      ctx.lineTo(-30, side * 10 + 7);
      ctx.closePath(); ctx.fill();
    }
  }
  // Drift sparks at the rear wheels, colour = charge tier.
  if (kart.drifting && kart.driftTier > 0) {
    ctx.fillStyle = TIER_COLORS[kart.driftTier];
    for (let i = 0; i < 7; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const px = -26 - hash(i + Math.floor(time * 18)) * 22;
      const py = side * (16 + hash(i * 3 + Math.floor(time * 18)) * 12);
      ctx.beginPath(); ctx.arc(px, py, 3.4, 0, 7); ctx.fill();
    }
  }
  // Slipstream lines.
  if (kart.slipstream > 0.15) {
    ctx.strokeStyle = `rgba(140,230,255,${kart.slipstream * 0.8})`;
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(36, side * 20);
      ctx.lineTo(36 + kart.slipstream * 46, side * 13);
      ctx.stroke();
    }
  }

  // Wheels.
  ctx.fillStyle = '#1c1c26';
  for (const [wx, wy, front] of [[20, -21, 1], [20, 21, 1], [-20, -22, 0], [-20, 22, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steerVisual * 0.42);
    roundRect(ctx, -11, -7, 22, 14, 5);
    ctx.fill();
    ctx.fillStyle = '#4a4a5a';
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#1c1c26';
    ctx.restore();
  }
  // Body: nose, side pods, cockpit, spoiler.
  const bodyColor = kart.starTime > 0 ? `hsl(${(time * 320 + kart.aiSeed) % 360} 90% 60%)` : kart.color;
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -32, -20, 64, 40, 14);
  ctx.fill();
  ctx.fillStyle = bodyColor;
  roundRect(ctx, -30, -18, 60, 36, 13);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(30, -11); ctx.lineTo(44, 0); ctx.lineTo(30, 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, 6, -5, 24, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#22222e';
  roundRect(ctx, -16, -13, 26, 26, 8);
  ctx.fill();
  // Driver helmet with a stripe.
  ctx.fillStyle = bodyColor;
  ctx.beginPath(); ctx.arc(-3, 0, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-14, -3.5, 22, 7);
  ctx.fillStyle = 'rgba(20,30,50,0.9)';
  ctx.beginPath(); ctx.ellipse(5, 0, 5, 8, 0, 0, 7); ctx.fill();
  // Spoiler.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -38, -24, 10, 48, 4);
  ctx.fill();
  ctx.fillStyle = bodyColor;
  roundRect(ctx, -38, -24, 5, 48, 3);
  ctx.fill();

  ctx.globalAlpha = 1;
  // Bubble shield.
  if (kart.shield) {
    ctx.strokeStyle = 'rgba(90,216,240,0.9)';
    ctx.fillStyle = 'rgba(90,216,240,0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-16, -22, 12, 6, -0.6, 0, 7); ctx.fill();
  }
  ctx.restore();

  // Player marker: bouncing chevron + ring so you never lose yourself.
  if (kart.isPlayer) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.rotate(-cameraAngle);
    const bob = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -52 + bob); ctx.lineTo(13, -70 + bob); ctx.lineTo(-13, -70 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,210,62,0.75)';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(0, 0, 42, 0, 7); ctx.stroke();
    ctx.restore();
  }
}

export function drawProjectilesAndHazards(ctx, race, time) {
  for (const h of race.hazards) {
    ctx.save();
    ctx.translate(h.x, h.y);
    if (h.kind === 'peel') {
      ctx.font = '34px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🍌', 0, 0);
    } else {
      ctx.fillStyle = 'rgba(24,24,32,0.85)';
      ctx.beginPath(); ctx.ellipse(0, 0, 34, 24, 0.4, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(160,190,255,0.5)';
      ctx.beginPath(); ctx.ellipse(-9, -7, 13, 6, 0.4, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  for (const p of race.projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    glow.addColorStop(0, 'rgba(255,240,160,0.95)');
    glow.addColorStop(1, 'rgba(255,170,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 0);
    ctx.restore();
  }
}

export class Particles {
  constructor() { this.list = []; }
  burst(x, y, color, count = 14, speed = 190) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.55, maxLife: 0.55, color, r: 3 + Math.random() * 4 });
    }
  }
  confetti(x, y) {
    const colors = ['#ffd23e', '#ff5a9e', '#37e0c8', '#5ad8f0', '#ff8c42'];
    for (let i = 0; i < 90; i++) {
      this.list.push({
        x: x + (Math.random() - 0.5) * 500, y: y - 260 - Math.random() * 160,
        vx: (Math.random() - 0.5) * 70, vy: 90 + Math.random() * 130,
        life: 2.6, maxLife: 2.6, color: colors[i % colors.length], r: 4 + Math.random() * 4, rect: true,
      });
    }
  }
  step(dt) {
    for (const p of this.list) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.4, dt);
      p.vy *= Math.pow(0.4, dt);
      if (p.rect) p.vy += 60 * dt;
      p.life -= dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }
  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      if (p.rect) ctx.fillRect(p.x - p.r, p.y - p.r / 2, p.r * 2, p.r);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
}

// Full race frame: world under the follow camera, then screen-space HUD is
// the caller's job. camera: {x, y, angle, zoom} in world terms.
export function drawRaceWorld(ctx, race, camera, particles, time) {
  ctx.fillStyle = race.track.theme.sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.rotate(camera.angle);
  ctx.translate(-camera.x, -camera.y);
  drawTrackWorld(ctx, race, time);
  drawItemBoxes(ctx, race, time);
  drawProjectilesAndHazards(ctx, race, time);
  if (race.mode === 'timetrial' && race.ghost.length) {
    const ghost = race.ghost[Math.min(race.ghost.length - 1, Math.floor(race.time * 60))];
    if (ghost) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(ghost.angle);
      ctx.fillStyle = '#e8f4ff';
      roundRect(ctx, -30, -18, 60, 36, 13);
      ctx.fill();
      ctx.restore();
    }
  }
  const sorted = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time, camera.angle);
  particles.draw(ctx);
  ctx.restore();
  // The sky goes over the world in screen space (rain streaks, snow,
  // sand, leaves, embers, steam, motes plus the visibility vignette),
  // but under the HUD the caller draws next, so no number is ever hidden
  // behind weather. Author: lolsjjj.
  drawWeather(ctx, race.weather, time, VIEW_W, VIEW_H);
}

export function itemLabel(id) {
  const item = itemById(id);
  return `${item.icon} ${item.name}`;
}
