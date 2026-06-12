/**
 * Drone FSM — generalized to fly to any orbital body by ID.
 * DroneState string values are preserved for user-script backward compatibility.
 * New: droneClass (affects stats multipliers), targetBodyId, relay refueling.
 */
import { Config }         from './config.js';
import { Vector2, DroneState, DeliveryRecord } from './types.js';
import { WorldSimulator } from './world.js';
import { BODY_DEFS }      from './bodies.js';

export type DroneClass = 'scout' | 'hauler' | 'courier' | 'deepspace';

export interface DroneClassStats {
  cargoMult:  number;
  speedMult:  number;
  fuelMult:   number;
}

export const DRONE_CLASS_STATS: Record<DroneClass, DroneClassStats> = {
  scout:     { cargoMult: 1.0, speedMult: 1.0,  fuelMult: 1.0  },
  hauler:    { cargoMult: 3.0, speedMult: 0.50, fuelMult: 1.5  },
  courier:   { cargoMult: 0.7, speedMult: 2.0,  fuelMult: 0.6  },
  deepspace: { cargoMult: 1.0, speedMult: 0.75, fuelMult: 3.0  },
};

export class Drone {
  position: Vector2;
  fuel:     number;
  cargo:    number = 0;
  state:    DroneState = DroneState.DOCKED_AT_STATION;

  assignedRoute: string = 'belt07';   // body ID to mine (set by fleet controller / user script)

  readonly droneClass: DroneClass;

  private _targetBodyId: string  = 'belt07';
  private _waitingAt:   'body' | 'station' = 'body';
  private _loadTimer:   number = 0;
  private _tripDist:    number = 0;
  private _deliveries:  DeliveryRecord[] = [];
  private _intercepted: boolean = false;  // pirate flag (set by event system)

  constructor(
    public readonly name: string,
    startPosition: Vector2,
    droneClass: DroneClass = 'scout',
  ) {
    this.droneClass = droneClass;
    this.position   = startPosition.clone();
    const cs = DRONE_CLASS_STATS[droneClass];
    this.fuel = Config.DRONE_FUEL_CAPACITY * cs.fuelMult;
  }

  // ── Derived stats (account for class multipliers) ─────────────────────────

  get maxFuel():  number { return Config.DRONE_FUEL_CAPACITY  * DRONE_CLASS_STATS[this.droneClass].fuelMult; }
  get maxCargo(): number { return Config.DRONE_CARGO_CAPACITY * DRONE_CLASS_STATS[this.droneClass].cargoMult; }
  get speed():    number { return Config.DRONE_SPEED          * DRONE_CLASS_STATS[this.droneClass].speedMult; }
  get fuelPercent(): number { return (this.fuel / this.maxFuel) * 100; }

  get isCargoEmpty(): boolean { return this.cargo === 0; }
  get targetBodyId(): string  { return this._targetBodyId; }

  get totalDeliveries():    number { return this._deliveries.length; }
  get totalCreditsEarned(): number { return this._deliveries.reduce((s, r) => s + r.creditsEarned, 0); }

  // ── Command API ───────────────────────────────────────────────────────────

  /** Fly to any body (generalized). Returns false if not in a valid docked state. */
  startFlyingTo(world: WorldSimulator, bodyId: string): boolean {
    if (bodyId === 'alfa1') return this.startFlyingToStation(world);

    if (this.state !== DroneState.DOCKED_AT_STATION &&
        this.state !== DroneState.DOCKED_AT_ASTEROID &&
        this.state !== DroneState.IDLE) return false;

    if (this.state === DroneState.DOCKED_AT_STATION) {
      world.stationDocks.release(this.name);
    } else if (this.state === DroneState.DOCKED_AT_ASTEROID) {
      world.getBodyDocks(this._targetBodyId).release(this.name);
    }

    this._targetBodyId = bodyId;
    this.state         = DroneState.FLYING_TO_ASTEROID;
    this._tripDist     = 0;
    return true;
  }

  /** Legacy: fly to belt07 */
  startFlyingToAsteroid(world: WorldSimulator): boolean {
    return this.startFlyingTo(world, this.assignedRoute);
  }

  startFlyingToStation(world: WorldSimulator): boolean {
    if (this.state === DroneState.DOCKED_AT_ASTEROID) {
      world.getBodyDocks(this._targetBodyId).release(this.name);
    }
    this.state = DroneState.FLYING_TO_STATION;
    return true;
  }

  startLoading(): boolean {
    if (this.state !== DroneState.DOCKED_AT_ASTEROID) return false;
    if (!this.isCargoEmpty) return false;
    const def = BODY_DEFS.find(b => b.id === this._targetBodyId);
    if (!def || def.resource === 'none') return false;  // relay has no ore
    this.state     = DroneState.LOADING;
    this._loadTimer = Config.DRONE_LOAD_TICKS;
    return true;
  }

  refuel(world: WorldSimulator): number {
    const canRefuel =
      this.state === DroneState.DOCKED_AT_STATION ||
      (this.state === DroneState.DOCKED_AT_ASTEROID &&
       BODY_DEFS.find(b => b.id === this._targetBodyId)?.drawType === 'relay');

    if (!canRefuel) return 0;
    const needed = this.maxFuel - this.fuel;
    if (needed <= 0) return 0;

    const relayDiscount = this.state === DroneState.DOCKED_AT_ASTEROID ? 0.5 : 1.0;
    const cost = needed * world.getFuelCost() * relayDiscount;
    if (!world.spendCredits(cost)) return 0;
    this.fuel = this.maxFuel;
    return cost;
  }

  /** Called by event system when pirates intercept this drone. */
  pirateIntercept(): void {
    if (this._intercepted) return;
    this._intercepted = true;
    this.cargo        = 0;
    this.state        = DroneState.FLYING_TO_STATION;  // forced to return
  }

  clearIntercept(): void { this._intercepted = false; }
  get wasIntercepted(): boolean { return this._intercepted; }

  // ── Physics tick ───────────────────────────────────────────────────────────

  tickUpdate(world: WorldSimulator): DeliveryRecord | null {
    if (this.state === DroneState.STRANDED) return null;

    if (this.state === DroneState.FLYING_TO_ASTEROID) return this._tickFlyToBody(world);
    if (this.state === DroneState.FLYING_TO_STATION)  return this._tickFlyHome(world);

    if (this.state === DroneState.WAITING_FOR_DOCK) {
      this._tickWaiting(world);
      return null;
    }

    if (this.state === DroneState.LOADING) {
      this._loadTimer--;
      if (this._loadTimer <= 0) {
        this.cargo = Math.round(this.maxCargo);
        this.state = DroneState.DOCKED_AT_ASTEROID;
      }
      return null;
    }

    if (this.state === DroneState.DOCKED_AT_STATION)  this.position = world.getBodyPosition('alfa1');
    if (this.state === DroneState.DOCKED_AT_ASTEROID) this.position = world.getBodyPosition(this._targetBodyId);

    return null;
  }

  // ── Internal FSM ──────────────────────────────────────────────────────────

  private _tickFlyToBody(world: WorldSimulator): null {
    const target = world.predictBodyIntercept(this._targetBodyId, this.position, this.speed);

    if (this.position.distanceTo(target) <= this.speed) {
      this.position = world.getBodyPosition(this._targetBodyId);
      const docks   = world.getBodyDocks(this._targetBodyId);
      if (docks.tryDock(this.name)) {
        this.state = DroneState.DOCKED_AT_ASTEROID;
      } else {
        docks.enqueue(this.name);
        this._waitingAt = 'body';
        this.state = DroneState.WAITING_FOR_DOCK;
      }
    } else {
      this._flyStep(target);
    }
    return null;
  }

  private _tickFlyHome(world: WorldSimulator): DeliveryRecord | null {
    const target = world.predictBodyIntercept('alfa1', this.position, this.speed);

    if (this.position.distanceTo(target) <= this.speed) {
      this.position = world.getBodyPosition('alfa1');
      const docks   = world.stationDocks;
      if (docks.tryDock(this.name)) {
        this.state = DroneState.DOCKED_AT_STATION;
      } else {
        docks.enqueue(this.name);
        this._waitingAt = 'station';
        this.state = DroneState.WAITING_FOR_DOCK;
      }
    } else {
      this._flyStep(target);
    }

    if (this.state === DroneState.DOCKED_AT_STATION && this.cargo > 0) {
      return this._completeDelivery(world);
    }
    return null;
  }

  private _tickWaiting(world: WorldSimulator): void {
    const isAtBody   = this._waitingAt === 'body';
    const docks      = isAtBody ? world.getBodyDocks(this._targetBodyId) : world.stationDocks;
    this.position    = isAtBody ? world.getBodyPosition(this._targetBodyId) : world.getBodyPosition('alfa1');

    this.fuel = Math.max(0, this.fuel - Config.IDLE_FUEL_RATE);
    if (this.fuel <= 0) {
      docks.dequeue(this.name);
      this.state = DroneState.STRANDED;
      return;
    }

    if (docks.tryDock(this.name)) {
      this.state = isAtBody ? DroneState.DOCKED_AT_ASTEROID : DroneState.DOCKED_AT_STATION;
    }
  }

  private _flyStep(target: Vector2): void {
    const step     = Math.min(this.speed, this.position.distanceTo(target));
    const fuelRate = (this.isCargoEmpty ? Config.DRONE_FUEL_RATE_EMPTY : Config.DRONE_FUEL_RATE_FULL)
                     * DRONE_CLASS_STATS[this.droneClass].fuelMult;
    this.fuel          = Math.max(0, this.fuel - fuelRate * step);
    this._tripDist     += step;
    this.position      = this.position.lerpToward(target, step);
  }

  private _completeDelivery(world: WorldSimulator): DeliveryRecord {
    const bodyId   = this._targetBodyId;
    const earnings = this.cargo * world.getSellPrice(bodyId);
    world.earnCredits(earnings);
    const rec: DeliveryRecord = {
      tick:              world.tick,
      droneName:         this.name,
      cargoUnits:        this.cargo,
      creditsEarned:     earnings,
      distanceTravelled: this._tripDist,
    };
    this._deliveries.push(rec);
    this.cargo       = 0;
    this._tripDist   = 0;
    return rec;
  }

  get waitingAt(): 'body' | 'station' { return this._waitingAt; }
}
