/**
 * Upgrades — 40+ upgrades across 5 categories.
 * New: survey upgrades (body unlock), drone classes, relay station, escort protocol.
 * Costs tuned for ~60-120 min of playtime.
 */
import { Config }                   from './config.js';
import { WorldSimulator }           from './world.js';
import { Drone, DroneClass }        from './drone.js';
import { UserScriptInterpreter }    from './usscript.js';
import { GameEventSystem }          from './events.js';

export interface UpgradeContext {
  readonly world:        WorldSimulator;
  readonly drones:       Drone[];
  readonly interpreters: UserScriptInterpreter[];
  readonly events:       GameEventSystem;
  addDrone: (name: string, cls: DroneClass) => void;
}

export type UpgradeCategory = 'hardware' | 'software' | 'infrastructure' | 'survey' | 'fleet';

export const CATEGORY_LABELS: Record<UpgradeCategory, string> = {
  hardware:       'HARDWARE',
  software:       'SOFTWARE',
  infrastructure: 'INFRASTRUCTURE',
  survey:         'SURVEY & BUILD',
  fleet:          'FLEET',
};

export const CATEGORY_COLORS: Record<UpgradeCategory, string> = {
  hardware:       '#00d4ff',
  software:       '#c678dd',
  infrastructure: '#ffd740',
  survey:         '#ff9944',
  fleet:          '#00e676',
};

export interface Upgrade {
  id:       string;
  name:     string;
  desc:     string;
  detail:   string;
  cost:     number;
  category: UpgradeCategory;
  tier:     number;
  requires: string[];
  apply:    (ctx: UpgradeContext) => void;
}

// ── HARDWARE ──────────────────────────────────────────────────────────────────

const HARDWARE: Upgrade[] = [
  { id: 'fuel-mk2', name: 'Fuel Tank Mk2',    category: 'hardware', tier: 0,
    desc: 'Polymer-reinforced tank.',  detail: 'Capacity: 400 → 550  (+150u)',
    cost: 4000, requires: [],
    apply: ctx => { Config.DRONE_FUEL_CAPACITY += 150; ctx.drones.forEach(d => { if (d.fuel > d.maxFuel) d.fuel = d.maxFuel; }); } },

  { id: 'fuel-mk3', name: 'Fuel Tank Mk3',    category: 'hardware', tier: 1,
    desc: 'Cryogenic pressure vessel.',  detail: 'Capacity: 550 → 800  (+250u)',
    cost: 18000, requires: ['fuel-mk2'],
    apply: ctx => { Config.DRONE_FUEL_CAPACITY += 250; ctx.drones.forEach(d => { if (d.fuel > d.maxFuel) d.fuel = d.maxFuel; }); } },

  { id: 'fuel-mk4', name: 'Fuel Tank Mk4',    category: 'hardware', tier: 2,
    desc: 'Nano-lattice hydrogen storage.',  detail: 'Capacity: 800 → 1200  (+400u)',
    cost: 55000, requires: ['fuel-mk3'],
    apply: ctx => { Config.DRONE_FUEL_CAPACITY += 400; ctx.drones.forEach(d => { if (d.fuel > d.maxFuel) d.fuel = d.maxFuel; }); } },

  { id: 'fuel-mk5', name: 'Fuel Tank Mk5',    category: 'hardware', tier: 3,
    desc: 'Antimatter containment flask.',  detail: 'Capacity: 1200 → 1800  (+600u)',
    cost: 120000, requires: ['fuel-mk4'],
    apply: ctx => { Config.DRONE_FUEL_CAPACITY += 600; ctx.drones.forEach(d => { if (d.fuel > d.maxFuel) d.fuel = d.maxFuel; }); } },

  { id: 'engine-mk2', name: 'Engine Mk2',     category: 'hardware', tier: 0,
    desc: 'Ion thruster upgrade.',  detail: 'Speed: 5 → 7  (+2)',
    cost: 5000, requires: [],
    apply: () => { Config.DRONE_SPEED += 2; } },

  { id: 'engine-mk3', name: 'Engine Mk3',     category: 'hardware', tier: 1,
    desc: 'Fusion micro-drive.',  detail: 'Speed: 7 → 11  (+4)',
    cost: 20000, requires: ['engine-mk2'],
    apply: () => { Config.DRONE_SPEED += 4; } },

  { id: 'engine-mk4', name: 'Engine Mk4',     category: 'hardware', tier: 2,
    desc: 'Variable plasma drive.',  detail: 'Speed: 11 → 16  (+5)',
    cost: 65000, requires: ['engine-mk3'],
    apply: () => { Config.DRONE_SPEED += 5; } },

  { id: 'engine-mk5', name: 'Engine Mk5',     category: 'hardware', tier: 3,
    desc: 'Antihydrogen annihilation thruster.',  detail: 'Speed: 16 → 24  (+8)',
    cost: 180000, requires: ['engine-mk4'],
    apply: () => { Config.DRONE_SPEED += 8; } },

  { id: 'cargo-mk2', name: 'Cargo Hold Mk2',  category: 'hardware', tier: 0,
    desc: 'Ore compression bays.',  detail: 'Cargo: 50 → 75  (+25u)',
    cost: 3500, requires: [],
    apply: () => { Config.DRONE_CARGO_CAPACITY += 25; } },

  { id: 'cargo-mk3', name: 'Cargo Hold Mk3',  category: 'hardware', tier: 1,
    desc: 'Nanoscale packing matrix.',  detail: 'Cargo: 75 → 130  (+55u)',
    cost: 16000, requires: ['cargo-mk2'],
    apply: () => { Config.DRONE_CARGO_CAPACITY += 55; } },

  { id: 'cargo-mk4', name: 'Cargo Hold Mk4',  category: 'hardware', tier: 2,
    desc: 'Gravity-compressed storage.',  detail: 'Cargo: 130 → 220  (+90u)',
    cost: 60000, requires: ['cargo-mk3'],
    apply: () => { Config.DRONE_CARGO_CAPACITY += 90; } },

  { id: 'cargo-mk5', name: 'Cargo Hold Mk5',  category: 'hardware', tier: 3,
    desc: 'Quantum compression vault.',  detail: 'Cargo: 220 → 360  (+140u)',
    cost: 150000, requires: ['cargo-mk4'],
    apply: () => { Config.DRONE_CARGO_CAPACITY += 140; } },
];

// ── SOFTWARE ──────────────────────────────────────────────────────────────────

const SOFTWARE: Upgrade[] = [
  { id: 'nav-v2', name: 'Navigation v2',     category: 'software', tier: 0,
    desc: 'Hohmann-transfer library.',  detail: 'Fuel burn: −10%',
    cost: 3000, requires: [],
    apply: () => { Config.DRONE_FUEL_RATE_EMPTY = +(Config.DRONE_FUEL_RATE_EMPTY * 0.90).toFixed(4); Config.DRONE_FUEL_RATE_FULL = +(Config.DRONE_FUEL_RATE_FULL * 0.90).toFixed(4); } },

  { id: 'auto-refuel', name: 'Auto-Refuel v1', category: 'software', tier: 0,
    desc: 'Automated refueling deals.',  detail: 'Fuel cost: −20%',
    cost: 2500, requires: [],
    apply: () => { Config.FUEL_COST_PER_UNIT = +(Config.FUEL_COST_PER_UNIT * 0.80).toFixed(4); } },

  { id: 'queue-opt', name: 'Queue Optimizer', category: 'software', tier: 0,
    desc: 'Micro-thruster station-keeping.',  detail: 'Idle drain: −50%',
    cost: 4500, requires: ['nav-v2'],
    apply: () => { Config.IDLE_FUEL_RATE = +(Config.IDLE_FUEL_RATE * 0.50).toFixed(4); } },

  { id: 'auto-refuel-v2', name: 'Auto-Refuel v2', category: 'software', tier: 1,
    desc: 'Bulk purchase contracts.',  detail: 'Fuel cost: additional −25%',
    cost: 12000, requires: ['auto-refuel'],
    apply: () => { Config.FUEL_COST_PER_UNIT = +(Config.FUEL_COST_PER_UNIT * 0.75).toFixed(4); } },

  { id: 'predictive-ai', name: 'Predictive AI', category: 'software', tier: 1,
    desc: 'ML route planner.',  detail: 'Fuel burn: additional −15%',
    cost: 22000, requires: ['nav-v2', 'queue-opt'],
    apply: () => { Config.DRONE_FUEL_RATE_EMPTY = +(Config.DRONE_FUEL_RATE_EMPTY * 0.85).toFixed(4); Config.DRONE_FUEL_RATE_FULL = +(Config.DRONE_FUEL_RATE_FULL * 0.85).toFixed(4); } },

  { id: 'nav-v3', name: 'Navigation v3',     category: 'software', tier: 2,
    desc: 'Full N-body gravity model.',  detail: 'Fuel burn: additional −20%',
    cost: 45000, requires: ['predictive-ai'],
    apply: () => { Config.DRONE_FUEL_RATE_EMPTY = +(Config.DRONE_FUEL_RATE_EMPTY * 0.80).toFixed(4); Config.DRONE_FUEL_RATE_FULL = +(Config.DRONE_FUEL_RATE_FULL * 0.80).toFixed(4); } },

  { id: 'full-auto', name: 'Full Automation', category: 'software', tier: 3,
    desc: 'Magnetic tether anchor.',  detail: 'Idle drain → 0',
    cost: 90000, requires: ['queue-opt', 'predictive-ai'],
    apply: () => { Config.IDLE_FUEL_RATE = 0; } },

  { id: 'warp-calc', name: 'Warp Calculator',  category: 'software', tier: 2,
    desc: 'Quantum trajectory optimizer.',  detail: 'Window threshold: +30u (more launch slots)',
    cost: 75000, requires: ['nav-v3'],
    apply: () => { Config.TRANSFER_WINDOW_THRESHOLD += 30; } },
];

// ── INFRASTRUCTURE ────────────────────────────────────────────────────────────

const INFRA: Upgrade[] = [
  { id: 'turbo-loader', name: 'Turbo Loader',      category: 'infrastructure', tier: 0,
    desc: 'High-speed ore grinder.',  detail: 'Load time: 10 → 5 ticks',
    cost: 3500, requires: [],
    apply: () => { Config.DRONE_LOAD_TICKS = 5; } },

  { id: 'dock-b07', name: 'Belt-07 Dock Exp.',      category: 'infrastructure', tier: 0,
    desc: '2nd berth at Belt-07.',  detail: 'Belt-07 docks: 1 → 2',
    cost: 8000, requires: [],
    apply: ctx => { ctx.world.getBodyDocks('belt07').capacity++; } },

  { id: 'dock-b07-2', name: 'Belt-07 Dock Exp. 2', category: 'infrastructure', tier: 1,
    desc: '3rd berth — dual loading.',  detail: 'Belt-07 docks: 2 → 3',
    cost: 25000, requires: ['dock-b07', 'drone-c-scout'],
    apply: ctx => { ctx.world.getBodyDocks('belt07').capacity++; } },

  { id: 'alfa-dock', name: 'Alfa-1 Dock Exp.',      category: 'infrastructure', tier: 0,
    desc: 'Two new docking arms.',  detail: 'Alfa-1 docks: 2 → 4',
    cost: 6000, requires: [],
    apply: ctx => { ctx.world.stationDocks.capacity += 2; } },

  { id: 'alfa-dock-2', name: 'Alfa-1 Dock Exp. 2', category: 'infrastructure', tier: 1,
    desc: 'Modular hub ring.',  detail: 'Alfa-1 docks: 4 → 8',
    cost: 28000, requires: ['alfa-dock', 'drone-c-scout'],
    apply: ctx => { ctx.world.stationDocks.capacity += 4; } },

  { id: 'market-contract', name: 'Market Contract', category: 'infrastructure', tier: 1,
    desc: 'Exclusive supply contract.',  detail: 'Iron price: +40%  (→ 14 cr/u)',
    cost: 20000, requires: [],
    apply: () => { Config.IRON_PRICE_PER_UNIT = 14; } },

  { id: 'prime-contract', name: 'Prime Contract',    category: 'infrastructure', tier: 2,
    desc: 'Priority buyer designation.',  detail: 'Iron price: +43%  (→ 20 cr/u)',
    cost: 55000, requires: ['market-contract'],
    apply: () => { Config.IRON_PRICE_PER_UNIT = 20; } },

  { id: 'refinery', name: 'Iron Refinery',           category: 'infrastructure', tier: 3,
    desc: 'On-site smelter. Raw ore → alloy.',  detail: 'Iron price → 35 cr/u',
    cost: 150000, requires: ['prime-contract'],
    apply: () => { Config.IRON_PRICE_PER_UNIT = 35; } },

  { id: 'ultra-loader', name: 'Ultra Loader',        category: 'infrastructure', tier: 2,
    desc: 'Electromagnetic ore accelerator.',  detail: 'Load time: 5 → 2 ticks',
    cost: 50000, requires: ['turbo-loader', 'dock-b07-2'],
    apply: () => { Config.DRONE_LOAD_TICKS = 2; } },

  { id: 'escort-protocol', name: 'Escort Protocol',  category: 'infrastructure', tier: 2,
    desc: 'Armed escort drones patrol outer routes.',  detail: 'Pirate raids blocked permanently',
    cost: 60000, requires: [],
    apply: ctx => { ctx.events.escortActive = true; } },
];

// ── SURVEY & BUILD ────────────────────────────────────────────────────────────

const SURVEY: Upgrade[] = [
  { id: 'survey-belt14', name: 'Survey Belt-14',      category: 'survey', tier: 0,
    desc: 'Titanium asteroid. Needs Fuel Mk3.',  detail: 'Unlock Belt-14 (Titanium, 28 cr/u)',
    cost: 15000, requires: [],
    apply: ctx => { ctx.world.activateBody('belt14'); } },

  { id: 'survey-phobos2', name: 'Survey Phobos-2',   category: 'survey', tier: 0,
    desc: 'Rare Earth — close but tiny window.',  detail: 'Unlock Phobos-2 (Rare Earth, 120 cr/u)',
    cost: 12000, requires: [],
    apply: ctx => { ctx.world.activateBody('phobos2'); } },

  { id: 'survey-ceres3', name: 'Survey Ceres-3',      category: 'survey', tier: 1,
    desc: 'Gold Ore in the deep belt.',  detail: 'Unlock Ceres-3 (Gold, 60 cr/u)',
    cost: 40000, requires: ['fuel-mk3', 'engine-mk3'],
    apply: ctx => { ctx.world.activateBody('ceres3'); } },

  { id: 'survey-gasring', name: 'Survey Gas Ring',    category: 'survey', tier: 2,
    desc: 'Hydrogen harvesting at the outer giant.',  detail: 'Unlock Gas Ring (Hydrogen, 40 cr/u)',
    cost: 100000, requires: ['fuel-mk4', 'engine-mk4'],
    apply: ctx => { ctx.world.activateBody('gasring'); } },

  { id: 'build-relay', name: 'Build Relay-1',         category: 'survey', tier: 1,
    desc: 'Orbital fuel depot — 50% cheaper refuel.',  detail: 'Unlock Relay-1 (r=370, 50% fuel discount)',
    cost: 80000, requires: ['fuel-mk3', 'survey-belt14'],
    apply: ctx => { ctx.world.activateBody('relay1'); } },

  { id: 'dock-b14', name: 'Belt-14 Dock Exp.',        category: 'survey', tier: 1,
    desc: '2nd berth at Belt-14.',  detail: 'Belt-14 docks: 1 → 2',
    cost: 30000, requires: ['survey-belt14'],
    apply: ctx => { ctx.world.getBodyDocks('belt14').capacity++; } },

  { id: 'dock-phobos', name: 'Phobos-2 Dock Exp.',    category: 'survey', tier: 1,
    desc: '2nd berth at Phobos-2.',  detail: 'Phobos-2 docks: 1 → 2',
    cost: 25000, requires: ['survey-phobos2'],
    apply: ctx => { ctx.world.getBodyDocks('phobos2').capacity++; } },
];

// ── FLEET ─────────────────────────────────────────────────────────────────────

const FLEET: Upgrade[] = [
  { id: 'drone-c-scout',    name: 'Deploy Drone-C (Scout)',    category: 'fleet', tier: 0,
    desc: 'Standard transport drone.',  detail: '+1 Scout  (cargo×1, speed×1)',
    cost: 15000, requires: [],
    apply: ctx => { ctx.addDrone('Drone-C', 'scout'); } },

  { id: 'drone-c-hauler',   name: 'Deploy Drone-C (Hauler)',   category: 'fleet', tier: 0,
    desc: 'High-capacity slow hauler.',  detail: '+1 Hauler  (cargo×3, speed×0.5)',
    cost: 18000, requires: [],
    apply: ctx => { ctx.addDrone('Drone-C', 'hauler'); } },

  { id: 'drone-c-courier',  name: 'Deploy Drone-C (Courier)',  category: 'fleet', tier: 0,
    desc: 'Fast courier for narrow windows.',  detail: '+1 Courier  (cargo×0.7, speed×2)',
    cost: 20000, requires: [],
    apply: ctx => { ctx.addDrone('Drone-C', 'courier'); } },

  { id: 'drone-c-deep',     name: 'Deploy Drone-C (Deep Space)', category: 'fleet', tier: 0,
    desc: 'Long-range deep space miner.',  detail: '+1 DeepSpace  (fuel×3, speed×0.75)',
    cost: 22000, requires: ['fuel-mk3'],
    apply: ctx => { ctx.addDrone('Drone-C', 'deepspace'); } },

  { id: 'drone-d-scout',    name: 'Deploy Drone-D (Scout)',    category: 'fleet', tier: 1,
    desc: '4th drone, Scout class.',  detail: '+1 Scout  (requires 3-drone fleet)',
    cost: 40000, requires: ['drone-c-scout', 'dock-b07'],
    apply: ctx => { ctx.addDrone('Drone-D', 'scout'); } },

  { id: 'drone-d-hauler',   name: 'Deploy Drone-D (Hauler)',   category: 'fleet', tier: 1,
    desc: '4th drone, Hauler class.',  detail: '+1 Hauler',
    cost: 45000, requires: ['drone-c-hauler', 'dock-b07'],
    apply: ctx => { ctx.addDrone('Drone-D', 'hauler'); } },

  { id: 'drone-d-courier',  name: 'Deploy Drone-D (Courier)',  category: 'fleet', tier: 1,
    desc: '4th drone, Courier class.',  detail: '+1 Courier',
    cost: 50000, requires: ['drone-c-courier', 'dock-b07'],
    apply: ctx => { ctx.addDrone('Drone-D', 'courier'); } },

  { id: 'drone-d-deep',     name: 'Deploy Drone-D (Deep Space)', category: 'fleet', tier: 1,
    desc: '4th drone, Deep Space class.',  detail: '+1 DeepSpace',
    cost: 55000, requires: ['drone-c-deep', 'fuel-mk4'],
    apply: ctx => { ctx.addDrone('Drone-D', 'deepspace'); } },

  { id: 'drone-ai', name: 'Drone AI v1',  category: 'fleet', tier: 2,
    desc: 'Onboard ML co-pilot.',  detail: 'All fuel burn: −10%',
    cost: 70000, requires: ['predictive-ai', 'drone-c-scout'],
    apply: () => { Config.DRONE_FUEL_RATE_EMPTY = +(Config.DRONE_FUEL_RATE_EMPTY * 0.90).toFixed(4); Config.DRONE_FUEL_RATE_FULL = +(Config.DRONE_FUEL_RATE_FULL * 0.90).toFixed(4); } },

  { id: 'drone-ai-v2', name: 'Swarm Intelligence', category: 'fleet', tier: 3,
    desc: 'Drones coordinate autonomously.',  detail: 'Fuel burn: −15%  +  window +20u',
    cost: 200000, requires: ['drone-ai', 'warp-calc'],
    apply: () => {
      Config.DRONE_FUEL_RATE_EMPTY = +(Config.DRONE_FUEL_RATE_EMPTY * 0.85).toFixed(4);
      Config.DRONE_FUEL_RATE_FULL  = +(Config.DRONE_FUEL_RATE_FULL  * 0.85).toFixed(4);
      Config.TRANSFER_WINDOW_THRESHOLD += 20;
    } },
];

// Hack to suppress TS unused-variable warning from market-contract apply
export const ALL_UPGRADES: Upgrade[] = [...HARDWARE, ...SOFTWARE, ...INFRA, ...SURVEY, ...FLEET];

// ── Upgrade Store ─────────────────────────────────────────────────────────────

export class UpgradeStore {
  private _purchased = new Set<string>();

  isPurchased(id: string): boolean { return this._purchased.has(id); }

  isUnlocked(id: string): boolean {
    const u = this._findById(id);
    if (!u.requires.every(req => this._purchased.has(req))) return false;

    // Drone deployment slots are mutually exclusive — one class per slot
    if (id.startsWith('drone-c-') && [...this._purchased].some(p => p.startsWith('drone-c-'))) return false;
    if (id.startsWith('drone-d-') && [...this._purchased].some(p => p.startsWith('drone-d-'))) return false;

    return true;
  }

  availableCount(credits: number): number {
    return ALL_UPGRADES.filter(u =>
      !this._purchased.has(u.id) && this.isUnlocked(u.id) && credits >= u.cost
    ).length;
  }

  purchase(id: string, credits: number, ctx: UpgradeContext): boolean {
    const u = this._findById(id);
    if (this._purchased.has(id)) return false;
    if (!this.isUnlocked(id))    return false;
    if (credits < u.cost)        return false;
    ctx.world.spendCredits(u.cost);
    this._purchased.add(id);
    u.apply(ctx);
    return true;
  }

  private _findById(id: string): Upgrade {
    const u = ALL_UPGRADES.find(x => x.id === id);
    if (!u) throw new Error(`Unknown upgrade: ${id}`);
    return u;
  }
}
