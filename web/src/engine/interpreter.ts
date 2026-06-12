import { Config } from './config.js';
import { DroneState } from './types.js';
import { Drone } from './drone.js';
import { WorldSimulator } from './world.js';

/**
 * Simulates one player script per drone.
 * Mirrors the Python PlayerInterpreter contract.
 * Replace with a real Lua/JS script VM later.
 */
export class PlayerInterpreter {
  private _logBuffer: string[] = [];
  private _prevState: DroneState | null = null;

  constructor(
    private readonly _drone: Drone,
    private readonly _world: WorldSimulator,
  ) {}

  /** Run the mock player script for this tick. Must be called BEFORE tickUpdate(). */
  tick(currentTick: number): void {
    const { _drone: d, _world: w } = this;

    // Permanently silent after STRANDED
    if (d.state === DroneState.STRANDED) {
      if (this._prevState !== DroneState.STRANDED) {
        this._log('OUT OF FUEL while queuing — drone is permanently STRANDED');
        this._prevState = DroneState.STRANDED;
      }
      return;
    }

    if (d.state === DroneState.DOCKED_AT_STATION)  this._handleAtStation(currentTick);
    if (d.state === DroneState.DOCKED_AT_ASTEROID) this._handleAtAsteroid();
    if (d.state === DroneState.WAITING_FOR_DOCK)   this._handleWaiting();
    if (d.state === DroneState.FLYING_TO_ASTEROID && currentTick % 10 === 0) {
      const dist = d.position.distanceTo(w.getAsteroidPosition());
      this._log(`In transit → Belt-07 | ${dist.toFixed(1)}j left | fuel ${d.fuel.toFixed(1)}`);
    }
    if (d.state === DroneState.FLYING_TO_STATION && currentTick % 10 === 0) {
      const dist = d.position.distanceTo(w.getStationPosition());
      this._log(`Returning  → Alfa-1  | ${dist.toFixed(1)}j left | fuel ${d.fuel.toFixed(1)}`);
    }

    this._prevState = d.state;
  }

  /** Consume and return log lines buffered this tick. */
  flushLogs(): string[] {
    const msgs = [...this._logBuffer];
    this._logBuffer = [];
    return msgs;
  }

  // ── Private handlers ──────────────────────────────────────────────────────

  private _handleAtStation(tick: number): void {
    const { _drone: d, _world: w } = this;

    if (d.fuel < Config.DRONE_FUEL_CAPACITY) {
      const cost = d.refuel(w);
      if (cost > 0) this._log(`Refueled for ${cost.toFixed(0)} cr  (bal: ${w.credits.toFixed(0)} cr)`);
    }

    if (w.isTransferWindowOpen()) {
      this._log(`>>> WINDOW OPEN  dist=${w.getDistance().toFixed(1)}j  — launching!`);
      d.startFlyingToAsteroid(w);
    } else if (tick % 20 === 0) {
      const eta = w.etaToNextWindow();
      const etaStr = eta >= 0 ? `${eta} ticks` : 'unknown';
      this._log(`Waiting at Alfa-1 | dist=${w.getDistance().toFixed(1)}j | window in ~${etaStr}`);
    }
  }

  private _handleAtAsteroid(): void {
    const { _drone: d, _world: w } = this;
    if (d.isCargoEmpty) {
      this._log('Docked at Belt-07. Loading cargo…');
      d.startLoading();
    } else {
      this._log(`Cargo full (${d.cargo} units). Departing for Alfa-1.`);
      d.startFlyingToStation(w);
    }
  }

  private _handleWaiting(): void {
    if (this._prevState !== DroneState.WAITING_FOR_DOCK) {
      const { _drone: d, _world: w } = this;
      const docks = d.waitingAt === 'body' ? w.asteroidDocks : w.stationDocks;
      const q = docks.queuePosition(d.name);
      this._log(
        `Dock full at ${docks.bodyName} (${docks.occupancyStr()}). `
        + `Queued at position ${q}. Idle drain: -${Config.IDLE_FUEL_RATE.toFixed(2)} fuel/tick`,
      );
    }
  }

  private _log(msg: string): void {
    this._logBuffer.push(msg);
  }
}
