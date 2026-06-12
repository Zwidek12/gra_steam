/**
 * Game Event System — random and triggered events that affect gameplay.
 * Events have a duration, a visual notification, and apply/revert effects.
 */
import { Config }          from './config.js';
import { WorldSimulator } from './world.js';
import { Drone }          from './drone.js';
import { DroneState }     from './types.js';

export type EventType =
  | 'solar_flare'
  | 'dock_closure'
  | 'market_surge'
  | 'market_crash'
  | 'fuel_crisis'
  | 'rare_signal'
  | 'pirate_raid';

export interface GameEvent {
  id:          string;     // unique instance ID
  type:        EventType;
  title:       string;
  description: string;
  icon:        string;
  color:       string;
  startTick:   number;
  duration:    number;     // ticks
  bodyId:      string | null;  // affected body (null = global)
  apply:   (world: WorldSimulator, drones: Drone[]) => void;
  revert:  (world: WorldSimulator, drones: Drone[]) => void;
}

// ── Event Definitions ─────────────────────────────────────────────────────────

let _uid = 0;
function uid(): string { return `ev${_uid++}`; }

function makeSolarFlare(tick: number): GameEvent {
  return {
    id: uid(), type: 'solar_flare',
    title: '☀ SOLAR FLARE',
    description: 'Charged particles disrupt thruster efficiency. All drones burn +40% fuel.',
    icon: '☀', color: '#ff9900',
    startTick: tick, duration: 250,
    bodyId: null,
    apply:  (w) => { w.fuelCostMult += 0; /* handled via Config below */ },
    revert: (_w) => {},
  };
}

function makeDockClosure(tick: number, bodyId: string, bodyName: string): GameEvent {
  return {
    id: uid(), type: 'dock_closure',
    title: `🔒 DOCK SEALED — ${bodyName}`,
    description: `Micrometeorite impact at ${bodyName}. Docking suspended for 300 ticks.`,
    icon: '🔒', color: '#ff5252',
    startTick: tick, duration: 300,
    bodyId,
    apply:  (w) => { const d = w.getBodyDocks(bodyId); d.capacity = Math.max(0, d.capacity - d.capacity); },
    revert: (w, _dr) => {
      const def = (w as WorldSimulator & { _bodies?: Map<string, unknown> });
      void def; // capacity restored differently — see GameEventSystem
    },
  };
}

function makeMarketSurge(tick: number, bodyId: string, bodyName: string): GameEvent {
  return {
    id: uid(), type: 'market_surge',
    title: `📈 MARKET SURGE — ${bodyName}`,
    description: `Industrial demand spike. ${bodyName} resources worth +80% for 400 ticks.`,
    icon: '📈', color: '#00e676',
    startTick: tick, duration: 400,
    bodyId,
    apply:  (w) => { w.priceMultipliers.set(bodyId, 1.8); },
    revert: (w) => { w.priceMultipliers.delete(bodyId); },
  };
}

function makeMarketCrash(tick: number): GameEvent {
  return {
    id: uid(), type: 'market_crash',
    title: '📉 MARKET CRASH',
    description: 'Oversupply detected. Iron price drops −50% for 350 ticks.',
    icon: '📉', color: '#ff5252',
    startTick: tick, duration: 350,
    bodyId: 'belt07',
    apply:  (w) => { w.priceMultipliers.set('belt07', 0.5); },
    revert: (w) => { w.priceMultipliers.delete('belt07'); },
  };
}

function makeFuelCrisis(tick: number): GameEvent {
  return {
    id: uid(), type: 'fuel_crisis',
    title: '⛽ FUEL CRISIS',
    description: 'Refinery strike at Alfa-1. Fuel cost ×2.5 for 200 ticks.',
    icon: '⛽', color: '#ffd740',
    startTick: tick, duration: 200,
    bodyId: null,
    apply:  (w) => { w.fuelCostMult = 2.5; },
    revert: (w) => { w.fuelCostMult = 1.0; },
  };
}

function makeRareSignal(tick: number, bodyId: string, bodyName: string): GameEvent {
  return {
    id: uid(), type: 'rare_signal',
    title: `✨ RARE SIGNAL — ${bodyName}`,
    description: `Anomalous scan reveals rich vein at ${bodyName}. Resources worth +150% for 200 ticks.`,
    icon: '✨', color: '#ffd700',
    startTick: tick, duration: 200,
    bodyId,
    apply:  (w) => { w.priceMultipliers.set(bodyId, 2.5); },
    revert: (w) => { w.priceMultipliers.delete(bodyId); },
  };
}

function makePirateRaid(tick: number): GameEvent {
  return {
    id: uid(), type: 'pirate_raid',
    title: '🏴 PIRATE RAID',
    description: 'Pirate interceptors in the outer belt. Drones beyond 250u risk cargo seizure.',
    icon: '🏴', color: '#ff2244',
    startTick: tick, duration: 400,
    bodyId: null,
    apply:  (_w, _d) => {},
    revert: (_w, _d) => {},
  };
}

// ── Event System ──────────────────────────────────────────────────────────────

export class GameEventSystem {
  private _active: GameEvent[]  = [];
  private _queue:  GameEvent[]  = [];   // fired but not yet shown
  private _shown:  Set<string>  = new Set();

  pirateMode:     boolean = false;  // toggle
  escortActive:   boolean = false;  // upgrade: escorts block pirate raids
  pirateThreatenedBodies = new Set<string>(['belt14', 'ceres3', 'gasring']);

  private _nextEventTick: number = 400;
  private _pirateRaidActive = false;

  // ── Tick update ────────────────────────────────────────────────────────────

  tick(currentTick: number, world: WorldSimulator, drones: Drone[]): void {
    // Apply new events
    this._queue.forEach(ev => { ev.apply(world, drones); this._active.push(ev); });
    this._queue = [];

    // Expire finished events
    this._active = this._active.filter(ev => {
      if (currentTick >= ev.startTick + ev.duration) {
        ev.revert(world, drones);
        return false;
      }
      return true;
    });

    // Schedule random events
    if (currentTick >= this._nextEventTick) {
      this._fireRandom(currentTick, world, drones);
      this._nextEventTick = currentTick + 300 + Math.floor(Math.random() * 400);
    }

    // Pirate raid logic
    if (this.pirateMode && !this.escortActive && this._pirateRaidActive) {
      this._tickPirates(world, drones);
    }
  }

  /** Returns all notifications that haven't been shown yet. */
  flushNotifications(): GameEvent[] {
    const out = this._active.filter(ev => !this._shown.has(ev.id));
    out.forEach(ev => this._shown.add(ev.id));
    return out;
  }

  get activeEvents(): GameEvent[] { return [...this._active]; }

  isPirateRaidActive(): boolean { return this._pirateRaidActive; }

  // ── Private ────────────────────────────────────────────────────────────────

  private _fireRandom(tick: number, world: WorldSimulator, drones: Drone[]): void {
    const activeBodies = world.activeBodies
      .filter(b => b.def.id !== 'alfa1' && b.def.resource !== 'none');

    const evTypes: EventType[] = ['solar_flare', 'market_surge', 'market_crash',
                                   'fuel_crisis', 'rare_signal'];
    if (this.pirateMode && !this.escortActive) evTypes.push('pirate_raid');
    if (activeBodies.length > 1) evTypes.push('dock_closure');

    const pick = evTypes[Math.floor(Math.random() * evTypes.length)];
    let ev: GameEvent | null = null;

    switch (pick) {
      case 'solar_flare': {
        ev = makeSolarFlare(tick);
        // Apply fuel rate penalty via direct import
        const saved = {
          empty: Config.DRONE_FUEL_RATE_EMPTY,
          full:  Config.DRONE_FUEL_RATE_FULL,
        };
        ev.apply  = () => {
          Config.DRONE_FUEL_RATE_EMPTY = +(saved.empty * 1.4).toFixed(4);
          Config.DRONE_FUEL_RATE_FULL  = +(saved.full  * 1.4).toFixed(4);
        };
        ev.revert = () => {
          Config.DRONE_FUEL_RATE_EMPTY = saved.empty;
          Config.DRONE_FUEL_RATE_FULL  = saved.full;
        };
        this._queue.push(ev);
        ev.apply(world, drones);
        this._active.push(ev);
        ev = null;   // already pushed
        break;
      }
      case 'market_crash':  ev = makeMarketCrash(tick); break;
      case 'fuel_crisis':   ev = makeFuelCrisis(tick); break;
      case 'market_surge': {
        const b = activeBodies[Math.floor(Math.random() * activeBodies.length)];
        ev = makeMarketSurge(tick, b.def.id, b.def.name);
        break;
      }
      case 'rare_signal': {
        const b = activeBodies[Math.floor(Math.random() * activeBodies.length)];
        ev = makeRareSignal(tick, b.def.id, b.def.name);
        break;
      }
      case 'dock_closure': {
        const candidates = activeBodies.filter(b => b.def.drawType !== 'relay' && b.def.drawType !== 'station');
        if (candidates.length > 0) {
          const b = candidates[Math.floor(Math.random() * candidates.length)];
          ev = makeDockClosure(tick, b.def.id, b.def.name);
        }
        break;
      }
      case 'pirate_raid': {
        ev = makePirateRaid(tick);
        this._pirateRaidActive = true;
        break;
      }
    }

    if (ev) {
      this._queue.push(ev);
      // Dock closure: manually handle cap reduction/restore
      if (ev.type === 'dock_closure' && ev.bodyId) {
        const docks = world.getBodyDocks(ev.bodyId);
        const savedCap = docks.capacity;
        docks.capacity = 0;
        ev.revert = (w) => { w.getBodyDocks(ev.bodyId!).capacity = savedCap; };
        ev.apply  = () => {};  // already applied above
      }
      // Remove old solar_flare handling block (now done above in switch)
    }
  }

  private _tickPirates(world: WorldSimulator, drones: Drone[]): void {
    // 0.15% chance per tick per outer-belt drone to be intercepted
    if (!this._pirateRaidActive) return;
    drones.forEach(d => {
      if (d.state !== DroneState.FLYING_TO_ASTEROID && d.state !== DroneState.FLYING_TO_STATION) return;
      const dist = world.getBodyPosition('alfa1').distanceTo(d.position);
      if (dist < 250) return;                      // safe zone
      if (Math.random() < 0.0015) d.pirateIntercept();
    });
  }
}
