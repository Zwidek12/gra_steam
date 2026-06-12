/**
 * All canvas sprite drawing — station, asteroid, planet, relay, sun, drones.
 * Pure Canvas 2D API, no dependencies.
 */
import { DroneState } from '../engine/types.js';
import { BodyDrawType } from '../engine/bodies.js';

// ── Sun (centre of the system) ────────────────────────────────────────────────

export function drawSun(ctx: CanvasRenderingContext2D, cx: number, cy: number, tick: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer corona pulses
  const pulse = 14 + Math.sin(tick * 0.03) * 3;
  const grad  = ctx.createRadialGradient(0, 0, 4, 0, 0, pulse * 2.5);
  grad.addColorStop(0,   'rgba(255,230,100,0.35)');
  grad.addColorStop(0.5, 'rgba(255,150,0,0.12)');
  grad.addColorStop(1,   'rgba(255,80,0,0)');
  ctx.beginPath();
  ctx.arc(0, 0, pulse * 2.5, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Core
  ctx.shadowBlur  = 20;
  ctx.shadowColor = '#ffcc00';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe080';
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();
}

// ── Station Alfa-1 ────────────────────────────────────────────────────────────

export function drawStation(ctx: CanvasRenderingContext2D, cx: number, cy: number, tick: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Rotating arc segments
  ctx.save();
  ctx.rotate(tick * 0.006);
  for (let i = 0; i < 6; i++) {
    const a0 = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, a0, a0 + 0.38);
    ctx.strokeStyle = 'rgba(0,255,127,0.55)';
    ctx.lineWidth   = 2;
    ctx.stroke();
  }
  ctx.restore();

  // Hexagon body
  ctx.shadowBlur  = 18;
  ctx.shadowColor = '#00ff7f';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
    const r = 8;
    if (i === 0) ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
    else         ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle   = 'rgba(0,255,127,0.10)';
  ctx.strokeStyle = '#00ff7f';
  ctx.lineWidth   = 1.5;
  ctx.fill();
  ctx.stroke();

  // Dock lights
  for (let i = 0; i < 2; i++) {
    const a     = ((i + 0.5) / 2) * Math.PI * 2;
    const blink = Math.sin(tick * 0.08 + i * Math.PI) > 0.3;
    ctx.beginPath();
    ctx.arc(11 * Math.cos(a), 11 * Math.sin(a), 1.8, 0, Math.PI * 2);
    ctx.fillStyle   = blink ? '#00ffaa' : 'rgba(0,255,127,0.2)';
    ctx.shadowBlur  = blink ? 8 : 0;
    ctx.shadowColor = '#00ffaa';
    ctx.fill();
  }

  ctx.shadowBlur   = 0;
  ctx.font         = "bold 7px 'JetBrains Mono', monospace";
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle    = '#00ff7f';
  ctx.fillText('S', 0, 0);
  ctx.restore();
}

// ── Asteroid (generic) ────────────────────────────────────────────────────────

const AST_RADII = [1.0, 0.72, 0.93, 0.65, 1.0, 0.78, 0.88, 0.62, 0.95, 0.70, 0.85, 0.60];

export function drawAsteroid(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  radius: number,
  color: string,
  tick: number,
  seed = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tick * 0.0018 + seed);

  const n = AST_RADII.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = radius * AST_RADII[(i + seed) % n];
    if (i === 0) ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
    else         ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle   = 'rgba(140,80,15,0.75)';
  ctx.strokeStyle = color;
  ctx.lineWidth   = 1.5;
  ctx.shadowBlur  = 10;
  ctx.shadowColor = color;
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Glint
  ctx.beginPath();
  ctx.arc(-radius * 0.25, -radius * 0.25, radius * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,220,120,0.18)';
  ctx.fill();
  ctx.restore();
}

// ── Gas Giant with ring ───────────────────────────────────────────────────────

export function drawPlanet(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  tick: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Planet ring (ellipse)
  ctx.save();
  ctx.rotate(0.3);
  ctx.scale(1, 0.3);
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.strokeStyle = color + '66';
  ctx.lineWidth   = 4;
  ctx.stroke();
  ctx.restore();

  // Atmosphere glow
  ctx.shadowBlur  = 16;
  ctx.shadowColor = color;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fillStyle   = color + '22';
  ctx.strokeStyle = color;
  ctx.lineWidth   = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Animated band
  const bAlpha = 0.12 + 0.06 * Math.sin(tick * 0.01);
  ctx.beginPath();
  ctx.ellipse(0, 1.5, 6, 1.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${bAlpha})`;
  ctx.fill();

  ctx.restore();
}

// ── Relay Station ─────────────────────────────────────────────────────────────

export function drawRelay(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  tick: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Cross shape
  ctx.shadowBlur  = 12;
  ctx.shadowColor = '#44ffcc';
  ctx.strokeStyle = '#44ffcc';
  ctx.lineWidth   = 2;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(3 * Math.cos(a), 3 * Math.sin(a));
    ctx.lineTo(9 * Math.cos(a), 9 * Math.sin(a));
    ctx.stroke();
  }

  // Centre pulsing dot
  const pulse = 3 + Math.sin(tick * 0.12) * 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, pulse, 0, Math.PI * 2);
  ctx.fillStyle = '#44ffcc';
  ctx.fill();

  ctx.shadowBlur   = 0;
  ctx.font         = "bold 6px 'JetBrains Mono', monospace";
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle    = '#44ffcc';
  ctx.fillText('R', 0, 0);
  ctx.restore();
}

// ── Drone ─────────────────────────────────────────────────────────────────────

export function drawDrone(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  dirX: number, dirY: number,
  color: string,
  state: DroneState,
  tick: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const len = Math.sqrt(dirX * dirX + dirY * dirY);
  if (len > 0.01) ctx.rotate(Math.atan2(dirY, dirX) + Math.PI / 2);

  const flying  = state === DroneState.FLYING_TO_ASTEROID || state === DroneState.FLYING_TO_STATION;
  const waiting = state === DroneState.WAITING_FOR_DOCK;
  const dead    = state === DroneState.STRANDED;

  // Thruster flame
  if (flying) {
    const f  = 2.5 + Math.sin(tick * 0.4 + cx) * 1.2;
    const g  = ctx.createRadialGradient(0, 5, 0, 0, 5, f * 2.5);
    g.addColorStop(0, 'rgba(200,230,255,0.9)');
    g.addColorStop(1, 'rgba(100,180,255,0)');
    ctx.beginPath();
    ctx.arc(0, 5, f * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  ctx.shadowBlur  = dead ? 0 : waiting ? 14 : 10;
  ctx.shadowColor = dead ? '#000' : waiting ? '#ff6622' : color;

  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.lineTo(-4, 3.5);
  ctx.lineTo(-1.5, 1.5);
  ctx.lineTo(0, 3);
  ctx.lineTo(1.5, 1.5);
  ctx.lineTo(4, 3.5);
  ctx.closePath();
  ctx.fillStyle   = dead ? '#333' : color;
  ctx.strokeStyle = dead ? '#555' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth   = 0.8;
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Nose light
  ctx.beginPath();
  ctx.arc(0, -6.5, 1.4, 0, Math.PI * 2);
  ctx.fillStyle   = dead ? '#444' : '#ffffff';
  ctx.shadowBlur  = dead ? 0 : 8;
  ctx.shadowColor = '#ffffff';
  ctx.fill();
  ctx.shadowBlur = 0;

  // Waiting strobe
  if (waiting) {
    const strobe = Math.sin(tick * 0.18) > 0;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.strokeStyle = strobe ? 'rgba(255,100,0,0.5)' : 'rgba(255,100,0,0.15)';
    ctx.lineWidth   = 1;
    ctx.stroke();
  }

  ctx.restore();
}

// ── Body dispatch ─────────────────────────────────────────────────────────────

export function drawBody(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  drawType: BodyDrawType,
  color: string,
  tick: number,
  bodyIndex: number,
): void {
  switch (drawType) {
    case 'station': drawStation(ctx, cx, cy, tick); break;
    case 'planet':  drawPlanet(ctx, cx, cy, tick, color); break;
    case 'relay':   drawRelay(ctx, cx, cy, tick); break;
    case 'asteroid': drawAsteroid(ctx, cx, cy, 7, color, tick, bodyIndex); break;
    default: break;
  }
}

// ── Transfer window line ──────────────────────────────────────────────────────

export function drawWindowLine(
  ctx: CanvasRenderingContext2D,
  sx: number, sy: number,
  ax: number, ay: number,
  tick: number,
): void {
  const a    = 0.15 + 0.08 * Math.sin(tick * 0.05);
  const grad = ctx.createLinearGradient(sx, sy, ax, ay);
  grad.addColorStop(0, `rgba(0,255,127,${a})`);
  grad.addColorStop(1, `rgba(255,200,0,${a})`);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ax, ay);
  ctx.strokeStyle = grad;
  ctx.lineWidth   = 1.2;
  ctx.setLineDash([6, 10]);
  ctx.stroke();
  ctx.setLineDash([]);
}

// ── Star field ────────────────────────────────────────────────────────────────

export interface Star { x: number; y: number; r: number; a: number; }

export function generateStars(count: number): Star[] {
  return Array.from({ length: count }, () => ({
    x: Math.random(), y: Math.random(),
    r: Math.random() * 1.3 + 0.2,
    a: Math.random() * 0.55 + 0.2,
  }));
}

export function drawStars(ctx: CanvasRenderingContext2D, W: number, H: number, stars: Star[]): void {
  stars.forEach(s => {
    ctx.beginPath();
    ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(200,220,255,${s.a})`;
    ctx.fill();
  });
}
