/**
 * Per-drone UserScriptInterpreter + FleetController global script.
 * Both use `new Function()` for safe sandboxed evaluation.
 */
import { Config }         from './config.js';
import { DroneState }     from './types.js';
import { Drone }          from './drone.js';
import { WorldSimulator } from './world.js';
import { GameEventSystem } from './events.js';
import { ReputationSystem } from './reputation.js';
import { BODY_DEFS }      from './bodies.js';

// ── Default per-drone script ──────────────────────────────────────────────────

export const DEFAULT_SCRIPT = `\
// SPACE TRANSPORT — Drone Auto-Pilot
// Runs every tick for THIS drone only.
//
// drone.state  drone.fuel  drone.maxFuel  drone.cargo  drone.maxCargo
// drone.assignedRoute  drone.droneClass
// drone.refuel()   drone.load()
// drone.flyTo('belt07' | 'belt14' | 'ceres3' | 'phobos2' | 'gasring' | 'station')
//
// orbit.isWindowOpen(bodyId?)   orbit.getDistance(bodyId?)   orbit.getETA(bodyId?)
// orbit.balance   orbit.tick   orbit.repTier   orbit.log('message')
// orbit.bodies    — array of active body IDs

if (drone.state === 'DOCKED_AT_STATION') {
    if (drone.fuel < drone.maxFuel) drone.refuel();
    const route = drone.assignedRoute;
    if (orbit.isWindowOpen(route)) drone.flyTo(route);
}

if (drone.state === 'DOCKED_AT_ASTEROID') {
    if (drone.cargo === 0) drone.load();
    else                   drone.flyTo('station');
}
`;

// ── Default fleet controller script ──────────────────────────────────────────

export const DEFAULT_FLEET_SCRIPT = `\
// FLEET CONTROLLER — runs once per tick for the entire fleet.
// Use this to assign routes, react to events, coordinate drones.
//
// fleet.drones          — array of drone proxy objects
// fleet.setRoute(name, bodyId) — assign mining route to named drone
// fleet.activeEvents    — [{type, title, bodyId}]
// fleet.pirateRaid      — boolean
// fleet.repTier         — string
// fleet.balance         — current credits
// fleet.bodies          — active body IDs
// fleet.log('message')

// Default: spread drones across active mining routes
const routes = fleet.bodies.filter(id => id !== 'alfa1' && id !== 'relay1');
fleet.drones.forEach((drone, i) => {
    fleet.setRoute(drone.name, routes[i % routes.length]);
});
`;

// ── Script function type ──────────────────────────────────────────────────────

type ScriptFn       = (drone: DroneSO, orbit: OrbitSO)  => void;
type FleetScriptFn  = (fleet: FleetSO)                  => void;

interface DroneSO {
  readonly state:         string;
  readonly fuel:          number;
  readonly maxFuel:       number;
  readonly cargo:         number;
  readonly maxCargo:      number;
  readonly x: number;
  readonly y: number;
  readonly assignedRoute: string;
  readonly droneClass:    string;
  refuel():  void;
  load():    void;
  flyTo(target: string): void;
}

interface OrbitSO {
  readonly tick:    number;
  readonly balance: number;
  readonly repTier: string;
  readonly bodies:  string[];
  isWindowOpen(bodyId?: string): boolean;
  getDistance(bodyId?: string):  number;
  getETA(bodyId?: string):       number;
  log(msg: string): void;
}

interface DroneFleetProxy {
  readonly name:          string;
  readonly state:         string;
  readonly fuel:          number;
  readonly cargo:         number;
  readonly assignedRoute: string;
}

interface FleetSO {
  readonly drones:       DroneFleetProxy[];
  readonly activeEvents: Array<{ type: string; title: string; bodyId: string | null }>;
  readonly pirateRaid:   boolean;
  readonly repTier:      string;
  readonly balance:      number;
  readonly bodies:       string[];
  setRoute(droneName: string, bodyId: string): void;
  log(msg: string): void;
}

// ── Per-drone interpreter ─────────────────────────────────────────────────────

export class UserScriptInterpreter {
  private _drone:      Drone;
  private _world:      WorldSimulator;
  private _source:     string;
  private _compiled:   ScriptFn | null = null;
  private _compileErr: string | null   = null;
  private _runErrCount = 0;
  private _prevState:  DroneState | null = null;
  private _logBuf:     string[] = [];

  constructor(drone: Drone, world: WorldSimulator, source = DEFAULT_SCRIPT) {
    this._drone  = drone;
    this._world  = world;
    this._source = source;
    this._compile(source);
  }

  get source():       string        { return this._source; }
  get compileError(): string | null { return this._compileErr; }

  setScript(src: string): boolean { return this._compile(src); }

  resetToDefault(): void {
    this._compile(DEFAULT_SCRIPT);
    this._runErrCount = 0;
  }

  tick(currentTick: number): void {
    const { _drone: d, _world: w } = this;

    // Auto state-change messages
    if (d.state !== this._prevState) this._autoLog(d, w);

    if (d.state === DroneState.FLYING_TO_ASTEROID && currentTick % 20 === 0) {
      const dist = d.position.distanceTo(w.getBodyPosition(d.targetBodyId));
      this._log(`>> ${d.targetBodyId}: ${dist.toFixed(0)}j  fuel:${d.fuel.toFixed(0)}`);
    }
    if (d.state === DroneState.FLYING_TO_STATION && currentTick % 20 === 0) {
      const dist = d.position.distanceTo(w.getBodyPosition('alfa1'));
      this._log(`<< Alfa-1: ${dist.toFixed(0)}j  fuel:${d.fuel.toFixed(0)}`);
    }
    if (d.state === DroneState.DOCKED_AT_STATION && currentTick % 40 === 0) {
      const eta = w.etaToWindow(d.assignedRoute);
      if (eta > 0) this._log(`Waiting @ Alfa-1  eta:${eta}t  dist:${w.getDistanceTo(d.assignedRoute).toFixed(0)}j`);
    }
    if (d.wasIntercepted) {
      this._log('⚠ PIRATE INTERCEPT — cargo seized! Returning to base.');
      d.clearIntercept();
    }

    this._prevState = d.state;

    if (!this._compiled || this._runErrCount > 5) return;

    const buf    = this._logBuf;
    const drone  = this._makeDroneApi(d, w);
    const orbit  = this._makeOrbitApi(w, d, buf);
    try {
      this._compiled(drone, orbit);
    } catch (e) {
      this._runErrCount++;
      this._log(`[Script Error] ${String(e).slice(0, 100)}`);
    }
  }

  flushLogs(): string[] {
    const out = [...this._logBuf];
    this._logBuf = [];
    return out;
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private _makeDroneApi(d: Drone, w: WorldSimulator): DroneSO {
    return {
      get state()         { return d.state as string; },
      get fuel()          { return d.fuel; },
      get maxFuel()       { return d.maxFuel; },
      get cargo()         { return d.cargo; },
      get maxCargo()      { return d.maxCargo; },
      get x()             { return d.position.x; },
      get y()             { return d.position.y; },
      get assignedRoute() { return d.assignedRoute; },
      get droneClass()    { return d.droneClass as string; },
      refuel: ()        => { d.refuel(w); },
      load:   ()        => { d.startLoading(); },
      flyTo:  (t: string) => {
        if (t === 'station') d.startFlyingToStation(w);
        else                 d.startFlyingTo(w, t);
      },
    };
  }

  private _makeOrbitApi(w: WorldSimulator, d: Drone, buf: string[]): OrbitSO {
    return {
      get tick()    { return w.tick; },
      get balance() { return w.credits; },
      get repTier() { return 'UNKNOWN'; },
      get bodies()  { return w.activeBodies.map(b => b.def.id); },
      isWindowOpen: (id?: string) => w.isWindowOpenTo(id ?? d.assignedRoute),
      getDistance:  (id?: string) => w.getDistanceTo(id ?? d.assignedRoute),
      getETA:       (id?: string) => w.etaToWindow(id ?? d.assignedRoute),
      log: (msg: string) => { buf.push(String(msg).slice(0, 120)); },
    };
  }

  private _compile(src: string): boolean {
    try {
      this._compiled   = new Function('drone', 'orbit', src) as ScriptFn;
      this._source     = src;
      this._compileErr = null;
      return true;
    } catch (e) {
      this._compileErr = String(e);
      this._compiled   = null;
      return false;
    }
  }

  private _autoLog(d: Drone, w: WorldSimulator): void {
    switch (d.state) {
      case DroneState.FLYING_TO_ASTEROID:
        this._log(`Launched → ${BODY_DEFS.find(b => b.id === d.targetBodyId)?.name ?? d.targetBodyId}`);
        break;
      case DroneState.FLYING_TO_STATION:
        this._log('Returning → Alfa-1');
        break;
      case DroneState.DOCKED_AT_ASTEROID:
        this._log(`Docked at ${BODY_DEFS.find(b => b.id === d.targetBodyId)?.name ?? d.targetBodyId}`);
        break;
      case DroneState.LOADING:
        this._log('Loading cargo...');
        break;
      case DroneState.DOCKED_AT_STATION:
        if (this._prevState === DroneState.FLYING_TO_STATION)
          this._log('Arrived at Alfa-1 — delivery complete');
        break;
      case DroneState.WAITING_FOR_DOCK: {
        const docks = d.waitingAt === 'body'
          ? w.getBodyDocks(d.targetBodyId)
          : w.stationDocks;
        this._log(`Dock full @ ${docks.bodyName} — queued (#${docks.queuePosition(d.name)})`);
        break;
      }
      case DroneState.STRANDED:
        this._log('OUT OF FUEL — drone permanently STRANDED');
        break;
      default: break;
    }
  }

  private _log(msg: string): void { this._logBuf.push(msg); }
}

// ── Fleet Controller ──────────────────────────────────────────────────────────

export class FleetController {
  private _source:     string;
  private _compiled:   FleetScriptFn | null = null;
  private _compileErr: string | null        = null;
  private _runErrCount = 0;
  private _logBuf:     string[] = [];

  constructor(source = DEFAULT_FLEET_SCRIPT) {
    this._source = source;
    this._compile(source);
  }

  get source():       string        { return this._source; }
  get compileError(): string | null { return this._compileErr; }

  setScript(src: string): boolean { return this._compile(src); }
  resetToDefault(): void { this._compile(DEFAULT_FLEET_SCRIPT); this._runErrCount = 0; }

  tick(
    drones:     Drone[],
    world:      WorldSimulator,
    events:     GameEventSystem,
    reputation: ReputationSystem,
  ): void {
    if (!this._compiled || this._runErrCount > 3) return;

    const buf = this._logBuf;
    const api: FleetSO = {
      get drones() { return drones.map(d => ({
        name:          d.name,
        state:         d.state as string,
        fuel:          d.fuel,
        cargo:         d.cargo,
        assignedRoute: d.assignedRoute,
      })); },
      get activeEvents() { return events.activeEvents.map(e => ({ type: e.type, title: e.title, bodyId: e.bodyId })); },
      get pirateRaid()   { return events.isPirateRaidActive(); },
      get repTier()      { return reputation.tierName as string; },
      get balance()      { return world.credits; },
      get bodies()       { return world.activeBodies.map(b => b.def.id); },
      setRoute: (name: string, bodyId: string) => {
        const d = drones.find(x => x.name === name);
        if (d) d.assignedRoute = bodyId;
      },
      log: (msg: string) => { buf.push(`[FLEET] ${String(msg).slice(0, 120)}`); },
    };

    try {
      this._compiled(api);
    } catch (e) {
      this._runErrCount++;
      this._logBuf.push(`[Fleet Error] ${String(e).slice(0, 100)}`);
    }
  }

  flushLogs(): string[] {
    const out = [...this._logBuf];
    this._logBuf = [];
    return out;
  }

  private _compile(src: string): boolean {
    try {
      this._compiled   = new Function('fleet', src) as FleetScriptFn;
      this._source     = src;
      this._compileErr = null;
      return true;
    } catch (e) {
      this._compileErr = String(e);
      this._compiled   = null;
      return false;
    }
  }
}
