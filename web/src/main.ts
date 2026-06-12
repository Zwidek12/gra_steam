import './style.css';
import { Config }                                       from './engine/config.js';
import { WorldSimulator }                               from './engine/world.js';
import { Drone, DroneClass }                            from './engine/drone.js';
import { UserScriptInterpreter, FleetController }       from './engine/usscript.js';
import { UpgradeStore, UpgradeContext }                 from './engine/upgrades.js';
import { GameEventSystem }                              from './engine/events.js';
import { ReputationSystem }                             from './engine/reputation.js';
import { RadarRenderer }                                from './ui/radar.js';
import { StatusPanel, HeaderBar, EventTicker }          from './ui/panels.js';
import { EventLog }                                     from './ui/logpanel.js';
import { CodeEditor }                                   from './ui/codeeditor.js';
import { TechTree }                                     from './ui/techtree.js';

// ── Speed presets ─────────────────────────────────────────────────────────────

type SpeedKey = 'paused' | '1x' | '5x' | '20x';
const TPS_MAP: Record<SpeedKey, number> = { paused: 0, '1x': 20, '5x': 100, '20x': 400 };
const MAX_TICKS_PER_FRAME = 30;

// ── App ───────────────────────────────────────────────────────────────────────

class App {
  private _world:        WorldSimulator;
  private _drones:       Drone[]                 = [];
  private _interpreters: UserScriptInterpreter[] = [];
  private _fleet:        FleetController;
  private _store:        UpgradeStore;
  private _events:       GameEventSystem;
  private _reputation:   ReputationSystem;

  private _radar:   RadarRenderer;
  private _status:  StatusPanel;
  private _header:  HeaderBar;
  private _log:     EventLog;
  private _editor:  CodeEditor;
  private _ticker:  EventTicker;
  private _tree:    TechTree;

  private _speed:      SpeedKey = '1x';
  private _tickAccum:  number   = 0;
  private _lastTime:   number   = 0;
  private _totalTicks: number   = 0;
  private _badgeTimer: number   = 0;

  constructor() {
    this._world      = new WorldSimulator();
    this._store      = new UpgradeStore();
    this._events     = new GameEventSystem();
    this._reputation = new ReputationSystem();
    this._fleet      = new FleetController();
    this._drones     = this._spawnFleet(2);

    this._radar   = new RadarRenderer('radar-canvas');
    this._status  = new StatusPanel('status-container', 2);
    this._header  = new HeaderBar();
    this._log     = new EventLog('event-log');
    this._ticker  = new EventTicker('event-ticker');
    this._editor  = new CodeEditor('code-editor', this._interpreters, this._fleet);

    const ctx = this._buildContext();
    this._tree = new TechTree('upgrade-modal', this._store, ctx);

    this._bindControls();
    requestAnimationFrame(t => this._loop(t));
  }

  // ── Game loop ─────────────────────────────────────────────────────────────

  private _loop(ts: number): void {
    const delta    = Math.min(ts - this._lastTime, 200);
    this._lastTime = ts;

    if (this._speed !== 'paused') {
      const tps    = TPS_MAP[this._speed];
      const tickMs = 1000 / tps;
      this._tickAccum += delta;
      let ticks = 0;
      while (this._tickAccum >= tickMs && ticks < MAX_TICKS_PER_FRAME) {
        this._simulateTick();
        this._tickAccum -= tickMs;
        ticks++;
      }
    }

    this._renderFrame();
    requestAnimationFrame(t => this._loop(t));
  }

  private _simulateTick(): void {
    const tick = this._world.tick;

    // 1. Fleet controller (global strategy)
    this._fleet.tick(this._drones, this._world, this._events, this._reputation);
    this._fleet.flushLogs().forEach(msg =>
      this._log.addScriptLog(tick, 'FLEET', msg, -1)
    );

    // 2. Per-drone scripts
    this._interpreters.forEach(i => i.tick(tick));

    // 3. Apply reputation multipliers to world prices
    const repMult = this._reputation.priceMultiplier;
    this._world.priceMultipliers.set('_rep', repMult);  // handled below

    // 4. Physics tick
    const deliveries = this._drones.map(d => d.tickUpdate(this._world));

    // 5. Log script messages
    this._interpreters.forEach((interp, i) => {
      const drone = this._drones[i];
      if (!drone) return;   // safety: skip if arrays ever desync
      interp.flushLogs().forEach(msg =>
        this._log.addScriptLog(tick, drone.name, msg, i)
      );
    });

    // 6. Process deliveries
    deliveries.forEach((rec, i) => {
      if (!rec) return;
      // Apply reputation bonus
      const bonusMult = this._reputation.priceMultiplier - 1.0;
      if (bonusMult > 0) {
        const bonus = Math.round(rec.cargoUnits * this._world.getSellPrice(this._drones[i].targetBodyId) * bonusMult);
        if (bonus > 0) this._world.earnCredits(bonus);
      }
      this._reputation.recordDelivery(rec.cargoUnits);
      this._log.addDelivery(tick, rec, i);
    });

    // 7. Event system tick
    this._events.tick(tick, this._world, this._drones);
    const newEvents = this._events.flushNotifications();
    if (newEvents.length > 0) {
      this._ticker.push(newEvents);
      newEvents.forEach(ev =>
        this._log.addScriptLog(tick, 'EVENT', `${ev.icon} ${ev.title}: ${ev.description}`, -2)
      );
    }

    // 8. Event ticker tick
    this._ticker.tick();

    this._radar.updateTrails(this._drones);
    this._world.advance();
    this._totalTicks++;
  }

  private _renderFrame(): void {
    this._radar.render(this._world, this._drones);
    this._status.update(this._drones, this._world);
    this._header.update(this._world.tick, Config.MAX_TICKS, this._world, this._reputation);

    this._badgeTimer++;
    if (this._badgeTimer % 20 === 0) {
      this._tree.refreshBadge(this._world.credits, 'upgrade-badge');
    }

    if (this._totalTicks > 0 && this._totalTicks % 1500 === 0) {
      this._showMilestone();
    }
  }

  // ── Controls ──────────────────────────────────────────────────────────────

  private _bindControls(): void {
    const btn = (id: string, fn: () => void): void =>
      document.getElementById(id)?.addEventListener('click', fn);

    btn('btn-pause',    () => this._setSpeed('paused'));
    btn('btn-1x',       () => this._setSpeed('1x'));
    btn('btn-5x',       () => this._setSpeed('5x'));
    btn('btn-20x',      () => this._setSpeed('20x'));
    btn('btn-reset',    () => this._reset());
    btn('btn-upgrades', () => this._tree.show(this._world.credits));

    // Pirate mode toggle
    const pirateBtn = document.getElementById('btn-pirate');
    if (pirateBtn) {
      pirateBtn.addEventListener('click', () => {
        this._events.pirateMode = !this._events.pirateMode;
        pirateBtn.classList.toggle('active', this._events.pirateMode);
        pirateBtn.textContent = this._events.pirateMode ? '🏴 PIRATE ON' : '🏴 PIRATE OFF';
      });
    }
  }

  private _setSpeed(s: SpeedKey): void {
    this._speed     = s;
    this._tickAccum = 0;
    document.querySelectorAll('.speed-btn').forEach(el => el.classList.remove('active'));
    const id = s === 'paused' ? 'btn-pause' : `btn-${s}`;
    document.getElementById(id)?.classList.add('active');
  }

  private _reset(): void {
    Config.DRONE_FUEL_CAPACITY        = 400;
    Config.DRONE_SPEED                = 5;
    Config.DRONE_FUEL_RATE_EMPTY      = 0.35;
    Config.DRONE_FUEL_RATE_FULL       = 0.60;
    Config.DRONE_CARGO_CAPACITY       = 50;
    Config.DRONE_LOAD_TICKS           = 10;
    Config.FUEL_COST_PER_UNIT         = 0.50;
    Config.IDLE_FUEL_RATE             = 0.10;
    Config.IRON_PRICE_PER_UNIT        = 10;
    Config.TRANSFER_WINDOW_THRESHOLD  = 220;

    this._world        = new WorldSimulator();
    this._store        = new UpgradeStore();
    this._events       = new GameEventSystem();
    this._reputation   = new ReputationSystem();
    this._fleet        = new FleetController();
    this._interpreters = [];
    this._drones       = this._spawnFleet(2);
    this._totalTicks   = 0;
    this._tickAccum    = 0;

    const container = document.getElementById('status-container');
    if (container) container.innerHTML = '';
    this._status = new StatusPanel('status-container', 2);

    const logEl = document.getElementById('event-log');
    if (logEl) logEl.innerHTML = '';

    this._radar  = new RadarRenderer('radar-canvas');
    this._editor = new CodeEditor('code-editor', this._interpreters, this._fleet);

    const ctx = this._buildContext();
    this._tree = new TechTree('upgrade-modal', this._store, ctx);

    document.getElementById('end-screen')?.style.setProperty('display', 'none');
    document.getElementById('event-ticker')?.style.setProperty('display', 'none');

    this._setSpeed('1x');
  }

  // ── Drone management ──────────────────────────────────────────────────────

  private _spawnFleet(count: number): Drone[] {
    const pos    = this._world.getStationPosition();
    const drones: Drone[] = [];
    for (let i = 0; i < count; i++) {
      const name  = `Drone-${'ABCD'[i]}`;
      const drone = new Drone(name, pos, 'scout');
      this._world.stationDocks.tryDock(drone.name);
      this._interpreters.push(new UserScriptInterpreter(drone, this._world));
      drones.push(drone);
    }
    return drones;
  }

  private _addDrone(name: string, cls: DroneClass): void {
    // Hard cap: max 4 drones total
    if (this._drones.length >= 4) return;
    // Skip if a drone with this name already exists
    if (this._drones.find(d => d.name === name)) return;
    const drone  = new Drone(name, this._world.getStationPosition(), cls);
    this._world.stationDocks.tryDock(drone.name);
    const interp = new UserScriptInterpreter(drone, this._world);

    this._drones.push(drone);
    this._interpreters.push(interp);
    this._status.addCard();
    this._radar.syncTrails(this._drones.length);
    this._editor.addDroneTab(interp);

    this._log.addScriptLog(this._world.tick, 'SYS',
      `${name} (${cls}) deployed at Alfa-1.`, -1);
  }

  private _buildContext(): UpgradeContext {
    return {
      world:        this._world,
      drones:       this._drones,
      interpreters: this._interpreters,
      events:       this._events,
      addDrone:     (name, cls) => this._addDrone(name, cls),
    };
  }

  // ── Milestone ─────────────────────────────────────────────────────────────

  private _showMilestone(): void {
    const el = document.getElementById('end-screen');
    if (!el) return;

    const total  = this._drones.reduce((s, d) => s + d.totalDeliveries, 0);
    const earned = this._drones.reduce((s, d) => s + d.totalCreditsEarned, 0);

    (document.getElementById('end-deliveries') as HTMLElement).textContent = String(total);
    (document.getElementById('end-earned')     as HTMLElement).textContent =
      earned.toLocaleString(undefined, { maximumFractionDigits: 0 });
    (document.getElementById('end-balance')    as HTMLElement).textContent =
      this._world.credits.toLocaleString(undefined, { maximumFractionDigits: 0 });
    (document.getElementById('end-rep')        as HTMLElement).textContent =
      `${this._reputation.starsDisplay()} ${this._reputation.tierName}`;

    el.style.display = 'flex';
  }
}

window.addEventListener('DOMContentLoaded', () => { new App(); });
