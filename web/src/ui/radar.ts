/**
 * 2D System Map — shows Sun at centre, all active bodies, drone trails & sprites.
 * Dynamic range adapts to the outermost active body.
 */
import { DRONE_COLORS }     from '../engine/types.js';
import { DroneState, Vector2 } from '../engine/types.js';
import { WorldSimulator }   from '../engine/world.js';
import { Drone }            from '../engine/drone.js';
import { BODY_DEFS }        from '../engine/bodies.js';
import {
  drawSun, drawBody, drawDrone, drawWindowLine, generateStars, drawStars, Star,
} from './sprites.js';

const TRAIL_LEN = 32;
interface Trail { positions: Vector2[] }

export class RadarRenderer {
  private readonly _canvas: HTMLCanvasElement;
  private readonly _ctx:    CanvasRenderingContext2D;
  private readonly _stars:  Star[];
  private _trails: Trail[] = [];

  constructor(canvasId: string) {
    this._canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    const ctx    = this._canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context');
    this._ctx   = ctx;
    this._stars = generateStars(220);
    this._setupResize();
  }

  addTrail(): void  { this._trails.push({ positions: [] }); }

  syncTrails(n: number): void {
    while (this._trails.length < n) this.addTrail();
  }

  updateTrails(drones: Drone[]): void {
    this.syncTrails(drones.length);
    drones.forEach((d, i) => {
      const t = this._trails[i];
      t.positions.push(d.position.clone());
      if (t.positions.length > TRAIL_LEN) t.positions.shift();
    });
  }

  render(world: WorldSimulator, drones: Drone[]): void {
    const { _ctx: ctx, _canvas: cv } = this;
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);

    // Dynamic range — fit all active bodies
    const maxR = Math.max(...world.activeBodies.map(b => b.def.orbitalRadius));
    const range = maxR + 80;

    drawStars(ctx, W, H, this._stars);
    this._drawGrid(W, H);
    this._drawOrbits(W, H, range, world);

    // Sun
    const [sunX, sunY] = this._w2c(W, H, 0, 0, range);
    drawSun(ctx, sunX, sunY, world.tick);

    // Transfer window lines (station↔active mining bodies)
    const sp = world.getBodyPosition('alfa1');
    const [sx, sy] = this._w2c(W, H, sp.x, sp.y, range);
    world.activeBodies.forEach(b => {
      if (b.def.id === 'alfa1' || b.def.resource === 'none') return;
      if (world.isWindowOpenTo(b.def.id)) {
        const bp = b.getPosition(world.tick);
        const [bx, by] = this._w2c(W, H, bp.x, bp.y, range);
        drawWindowLine(ctx, sx, sy, bx, by, world.tick);
      }
    });

    // Bodies (sorted by orbital radius so closer ones draw on top)
    const sorted = [...world.activeBodies].sort((a, b) => b.def.orbitalRadius - a.def.orbitalRadius);
    sorted.forEach((body, idx) => {
      const pos = body.getPosition(world.tick);
      const [bx, by] = this._w2c(W, H, pos.x, pos.y, range);
      drawBody(ctx, bx, by, body.def.drawType, body.def.color, world.tick, idx);

      // Label
      if (body.def.drawType !== 'sun') {
        ctx.font         = "bold 8px 'JetBrains Mono', monospace";
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'bottom';
        ctx.shadowBlur   = 5;
        ctx.shadowColor  = body.def.color;
        ctx.fillStyle    = body.def.color;
        ctx.fillText(body.def.name, bx, by - 11);
        ctx.shadowBlur   = 0;

        // Resource/price badge
        if (body.def.resource !== 'none') {
          const price = world.getSellPrice(body.def.id);
          if (price > 0) {
            ctx.font      = "9px 'JetBrains Mono', monospace";
            ctx.fillStyle = '#ffd740';
            ctx.fillText(`${price}cr`, bx, by - 22);
          }
        }
      }
    });

    // Drones
    drones.forEach((d, i) => this._drawDrone(W, H, d, i, range, world.tick));
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private _w2c(W: number, H: number, wx: number, wy: number, range: number): [number, number] {
    const pad = 24;
    return [
      W / 2 + (wx / range) * (W / 2 - pad),
      H / 2 - (wy / range) * (H / 2 - pad),
    ];
  }

  private _drawGrid(W: number, H: number): void {
    const ctx  = this._ctx;
    ctx.strokeStyle = 'rgba(30,60,90,0.22)';
    ctx.lineWidth   = 1;
    const step = Math.floor(W / 8);
    for (let x = 0; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    const ys = Math.floor(H / 8);
    for (let y = 0; y < H; y += ys)   { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  private _drawOrbits(W: number, H: number, range: number, world: WorldSimulator): void {
    const ctx = this._ctx;
    const [cx, cy] = this._w2c(W, H, 0, 0, range);
    const sx = (W / 2 - 24) / range;
    const sy = (H / 2 - 24) / range;

    BODY_DEFS.forEach(def => {
      if (!world.isBodyActive(def.id) || def.drawType === 'sun') return;
      ctx.beginPath();
      ctx.ellipse(cx, cy, def.orbitalRadius * sx, def.orbitalRadius * sy, 0, 0, Math.PI * 2);
      ctx.strokeStyle = def.color + '25';
      ctx.lineWidth   = 1;
      ctx.setLineDash([3, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  private _drawDrone(W: number, H: number, drone: Drone, idx: number, range: number, tick: number): void {
    const ctx   = this._ctx;
    const color = (DRONE_COLORS[idx % DRONE_COLORS.length] ?? '#00d4ff') as string;
    const trail = this._trails[idx];

    // Trail
    if (trail) {
      trail.positions.forEach((pos, ti) => {
        const alpha = (ti / trail.positions.length) * 0.5;
        const r     = 0.8 + (ti / trail.positions.length) * 1.8;
        const [tx, ty] = this._w2c(W, H, pos.x, pos.y, range);
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fillStyle = `${color}${Math.floor(alpha * 255).toString(16).padStart(2, '0')}`;
        ctx.fill();
      });
    }

    // Direction from trail
    let dirX = 0, dirY = 0;
    if (trail && trail.positions.length >= 2) {
      const p0 = trail.positions[trail.positions.length - 2];
      const p1 = trail.positions[trail.positions.length - 1];
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0.01) { dirX = dx / len; dirY = -dy / len; }
    }

    const [px, py] = this._w2c(W, H, drone.position.x, drone.position.y, range);
    drawDrone(ctx, px, py, dirX, dirY, color, drone.state, tick);

    ctx.font         = "bold 8px 'JetBrains Mono', monospace";
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'bottom';
    ctx.shadowBlur   = 6;
    ctx.shadowColor  = drone.state === DroneState.STRANDED ? '#ff2222' : color;
    ctx.fillStyle    = drone.state === DroneState.STRANDED ? '#ff2222' : color;
    ctx.fillText(drone.name, px, py - 9);
    ctx.shadowBlur   = 0;
  }

  private _setupResize(): void {
    const resize = (): void => {
      const rect = this._canvas.parentElement?.getBoundingClientRect();
      if (rect) {
        this._canvas.width  = Math.max(rect.width  - 2, 1);
        this._canvas.height = Math.max(rect.height - 2, 1);
      }
    };
    const ro = new ResizeObserver(resize);
    if (this._canvas.parentElement) ro.observe(this._canvas.parentElement);
    resize();
  }
}
