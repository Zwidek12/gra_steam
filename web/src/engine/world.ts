/**
 * WorldSimulator — multi-body orbital physics.
 * Bodies are activated by upgrades via `activateBody(id)`.
 * Backward-compat accessors (getStationPosition, getAsteroidPosition, etc.) kept.
 */
import { Config }                from './config.js';
import { Vector2 }               from './types.js';
import { BODY_DEFS, BodyDef }    from './bodies.js';

// ── Docking Port ──────────────────────────────────────────────────────────────

export class DockingPort {
  private occupants:    string[] = [];
  private waitingQueue: string[] = [];

  constructor(
    public capacity: number,
    public readonly bodyName: string,
  ) {}

  get availableSlots(): number { return this.capacity - this.occupants.length; }
  get isFull():         boolean { return this.occupants.length >= this.capacity; }

  occupancyStr(): string { return `${this.occupants.length}/${this.capacity}`; }

  queuePosition(droneName: string): number {
    const i = this.waitingQueue.indexOf(droneName);
    return i === -1 ? -1 : i + 1;
  }

  tryDock(droneName: string): boolean {
    if (this.occupants.includes(droneName)) return true;
    if (this.isFull) return false;
    if (this.waitingQueue.length > 0 && this.waitingQueue[0] !== droneName) return false;
    this.occupants.push(droneName);
    const qi = this.waitingQueue.indexOf(droneName);
    if (qi !== -1) this.waitingQueue.splice(qi, 1);
    return true;
  }

  enqueue(name: string): void { if (!this.waitingQueue.includes(name)) this.waitingQueue.push(name); }
  dequeue(name: string): void { const i = this.waitingQueue.indexOf(name); if (i !== -1) this.waitingQueue.splice(i, 1); }
  release(name: string): void { const i = this.occupants.indexOf(name); if (i !== -1) this.occupants.splice(i, 1); }
}

// ── Orbital Body ──────────────────────────────────────────────────────────────

export class OrbitalBody {
  constructor(
    public readonly def:       BodyDef,
    private readonly period:   number,
    private readonly radius:   number,
    private readonly phase:    number,
  ) {}

  getPosition(tick: number): Vector2 {
    const a = this.phase + (2 * Math.PI / this.period) * tick;
    return new Vector2(this.radius * Math.cos(a), this.radius * Math.sin(a));
  }

  /** Per-unit sell price (may be overridden at runtime by upgrades/events). */
  get sellPrice(): number { return this.def.basePrice; }
}

// ── World Simulator ───────────────────────────────────────────────────────────

export class WorldSimulator {
  tick:    number = 0;
  credits: number = Config.INITIAL_CREDITS;

  private _bodies: Map<string, OrbitalBody> = new Map();
  private _docks:  Map<string, DockingPort> = new Map();

  // ── Runtime price overrides (events / upgrades can set these) ──────────────
  priceMultipliers: Map<string, number> = new Map();   // bodyId → multiplier
  fuelCostMult: number = 1.0;   // global fuel cost multiplier (pirate tax / events)

  constructor() {
    // Always-active bodies
    this._activateBodyDef(BODY_DEFS.find(b => b.id === 'alfa1')!);
    this._activateBodyDef(BODY_DEFS.find(b => b.id === 'belt07')!);
  }

  // ── Activation ─────────────────────────────────────────────────────────────

  activateBody(id: string): void {
    if (this._bodies.has(id)) return;
    const def = BODY_DEFS.find(b => b.id === id);
    if (!def) return;
    this._activateBodyDef(def);
  }

  get activeBodies(): OrbitalBody[] { return [...this._bodies.values()]; }

  isBodyActive(id: string): boolean { return this._bodies.has(id); }

  // ── Position / Physics ─────────────────────────────────────────────────────

  getBodyPosition(id: string): Vector2 {
    const b = this._bodies.get(id);
    if (!b) throw new Error(`Body not active: ${id}`);
    return b.getPosition(this.tick);
  }

  /** Backward-compat accessors */
  getStationPosition():  Vector2 { return this.getBodyPosition('alfa1');  }
  getAsteroidPosition(): Vector2 { return this.getBodyPosition('belt07'); }

  getDistanceTo(bodyId: string): number {
    return this.getBodyPosition('alfa1').distanceTo(this.getBodyPosition(bodyId));
  }

  /** Legacy alias */
  getDistance(): number { return this.getDistanceTo('belt07'); }

  isWindowOpenTo(bodyId: string): boolean {
    const def = BODY_DEFS.find(b => b.id === bodyId);
    if (!def || def.windowThreshold <= 0) return false;
    return this.getDistanceTo(bodyId) <= def.windowThreshold;
  }

  /** Legacy alias */
  isTransferWindowOpen(): boolean { return this.isWindowOpenTo('belt07'); }

  etaToWindow(bodyId: string, lookahead = 900): number {
    const def = BODY_DEFS.find(b => b.id === bodyId);
    if (!def || def.windowThreshold <= 0) return 0;
    const stBody = this._bodies.get('alfa1')!;
    const tBody  = this._bodies.get(bodyId);
    if (!tBody) return -1;
    for (let d = 1; d <= lookahead; d++) {
      const t = this.tick + d;
      if (stBody.getPosition(t).distanceTo(tBody.getPosition(t)) <= def.windowThreshold) return d;
    }
    return -1;
  }

  /** Legacy alias */
  etaToNextWindow(lookahead = 900): number { return this.etaToWindow('belt07', lookahead); }

  predictBodyIntercept(bodyId: string, from: Vector2, speed: number): Vector2 {
    const body = this._bodies.get(bodyId);
    if (!body) return from;
    for (let dt = 1; dt <= 1600; dt++) {
      const fp = body.getPosition(this.tick + dt);
      if (from.distanceTo(fp) <= speed * dt) return fp;
    }
    return body.getPosition(this.tick);
  }

  /** Legacy aliases */
  predictAsteroidIntercept(from: Vector2, speed: number): Vector2 { return this.predictBodyIntercept('belt07', from, speed); }
  predictStationIntercept(from: Vector2, speed: number): Vector2  { return this.predictBodyIntercept('alfa1',  from, speed); }

  // ── Docks ──────────────────────────────────────────────────────────────────

  getBodyDocks(bodyId: string): DockingPort {
    const d = this._docks.get(bodyId);
    if (!d) throw new Error(`No docks for: ${bodyId}`);
    return d;
  }

  /** Legacy aliases */
  get stationDocks():  DockingPort { return this.getBodyDocks('alfa1');  }
  get asteroidDocks(): DockingPort { return this.getBodyDocks('belt07'); }

  // ── Economy ────────────────────────────────────────────────────────────────

  getSellPrice(bodyId: string): number {
    const def = BODY_DEFS.find(b => b.id === bodyId);
    if (!def) return 0;
    const mult = this.priceMultipliers.get(bodyId) ?? 1.0;
    return def.basePrice * mult;
  }

  getFuelCost(): number {
    return Config.FUEL_COST_PER_UNIT * this.fuelCostMult;
  }

  earnCredits(amount: number):  void    { this.credits += amount; }

  spendCredits(amount: number): boolean {
    if (this.credits < amount) return false;
    this.credits -= amount;
    return true;
  }

  advance(): void { this.tick++; }

  // ── Private ─────────────────────────────────────────────────────────────────

  private _activateBodyDef(def: BodyDef): void {
    this._bodies.set(def.id, new OrbitalBody(def, def.orbitalPeriod, def.orbitalRadius, def.startPhase));
    this._docks.set(def.id, new DockingPort(def.dockCapacity, def.name));
  }
}
