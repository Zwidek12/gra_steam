import { Config }                                   from '../engine/config.js';
import { DroneState, DRONE_COLORS, DRONE_CSS }      from '../engine/types.js';
import { Drone }                                    from '../engine/drone.js';
import { WorldSimulator }                           from '../engine/world.js';
import { ReputationSystem }                         from '../engine/reputation.js';
import { GameEventSystem, GameEvent }              from '../engine/events.js';

// ── State display metadata ────────────────────────────────────────────────────

interface StateDisplay { label: string; cls: string; }

const STATE_DISPLAY: Record<DroneState, StateDisplay> = {
  [DroneState.DOCKED_AT_STATION]:  { label: 'DOCKED / ALFA-1',  cls: 'state-green'    },
  [DroneState.FLYING_TO_ASTEROID]: { label: 'OUTBOUND',          cls: 'state-blue'     },
  [DroneState.FLYING_TO_STATION]:  { label: 'INBOUND',           cls: 'state-cyan'     },
  [DroneState.DOCKED_AT_ASTEROID]: { label: 'DOCKED / BODY',     cls: 'state-green'    },
  [DroneState.LOADING]:            { label: 'LOADING...',         cls: 'state-yellow'   },
  [DroneState.WAITING_FOR_DOCK]:   { label: 'QUEUED [!!]',        cls: 'state-red'      },
  [DroneState.STRANDED]:           { label: '✗ STRANDED',         cls: 'state-stranded' },
  [DroneState.IDLE]:               { label: 'IDLE',               cls: 'state-dim'      },
};

// ── Drone Status Panel ────────────────────────────────────────────────────────

export class StatusPanel {
  private _container: HTMLElement;
  private _cardCount  = 0;

  constructor(containerId: string, initialCount: number) {
    const el = document.getElementById(containerId);
    if (!el) throw new Error(`#${containerId} not found`);
    this._container = el;
    for (let i = 0; i < initialCount; i++) this._buildCard(i);
  }

  addCard(): void { this._buildCard(this._cardCount); }

  update(drones: Drone[], world: WorldSimulator): void {
    drones.forEach((d, i) => this._updateCard(d, i, world));
  }

  private _buildCard(idx: number): void {
    const cssCls  = DRONE_CSS[idx] ?? 'drone-a';
    const letter  = ('ABCD' + 'EFGH')[idx] ?? '?';
    const div     = document.createElement('div');
    div.className     = `drone-card ${cssCls}`;
    div.dataset['idx'] = String(idx);
    div.innerHTML = `
      <div class="card-header">
        <span class="drone-badge">Drone-${letter}</span>
        <span class="drone-class-badge"></span>
        <span class="drone-state"></span>
      </div>
      <div class="bar-row">
        <span class="bar-label">FUEL</span>
        <div class="bar-track"><div class="bar-fill fuel-fill"></div></div>
        <span class="bar-value fuel-val"></span>
        <span class="drain-hint"></span>
      </div>
      <div class="bar-row">
        <span class="bar-label">CRGO</span>
        <div class="bar-track"><div class="bar-fill cargo-fill"></div></div>
        <span class="bar-value cargo-val"></span>
      </div>
      <div class="stat-row">
        <span class="stat-label">ROUTE</span>
        <span class="stat-val route-val"></span>
      </div>
      <div class="stat-row">
        <span class="stat-label">DLVR</span>
        <span class="stat-val dlvr-val"></span>
      </div>`;
    this._container.appendChild(div);
    this._cardCount++;
  }

  private _updateCard(drone: Drone, idx: number, world: WorldSimulator): void {
    const card = this._container.querySelector(`[data-idx="${idx}"]`) as HTMLElement | null;
    if (!card) return;

    const sd      = STATE_DISPLAY[drone.state];
    const stateEl = card.querySelector('.drone-state') as HTMLElement;
    stateEl.textContent = sd.label;
    stateEl.className   = `drone-state ${sd.cls}`;

    if (drone.state === DroneState.FLYING_TO_ASTEROID || drone.state === DroneState.DOCKED_AT_ASTEROID) {
      stateEl.textContent += ` » ${drone.targetBodyId.toUpperCase()}`;
    }
    if (drone.state === DroneState.WAITING_FOR_DOCK) {
      const docks = drone.waitingAt === 'body' ? world.getBodyDocks(drone.targetBodyId) : world.stationDocks;
      stateEl.textContent += `  Q:${docks.queuePosition(drone.name)}`;
    }

    const classEl = card.querySelector('.drone-class-badge') as HTMLElement;
    classEl.textContent = drone.droneClass.toUpperCase();
    classEl.className   = `drone-class-badge cls-${drone.droneClass}`;

    const fuelPct  = drone.fuel / drone.maxFuel * 100;
    const fuelFill = card.querySelector('.fuel-fill')  as HTMLElement;
    const fuelVal  = card.querySelector('.fuel-val')   as HTMLElement;
    const drainHint = card.querySelector('.drain-hint') as HTMLElement;
    fuelFill.style.width = `${Math.max(0, Math.min(100, fuelPct)).toFixed(1)}%`;
    fuelFill.className   = `bar-fill fuel-fill ${this._fuelClass(fuelPct)}`;
    fuelVal.textContent  = `${drone.fuel.toFixed(1)}/${drone.maxFuel.toFixed(0)}`;

    if (drone.state === DroneState.WAITING_FOR_DOCK && Config.IDLE_FUEL_RATE > 0) {
      drainHint.textContent = `(-${Config.IDLE_FUEL_RATE.toFixed(2)}/t)`;
      drainHint.className   = 'drain-hint visible';
    } else {
      drainHint.textContent = '';
      drainHint.className   = 'drain-hint';
    }

    const cargoPct  = drone.cargo / drone.maxCargo * 100;
    const cargoFill = card.querySelector('.cargo-fill') as HTMLElement;
    const cargoVal  = card.querySelector('.cargo-val')  as HTMLElement;
    cargoFill.style.width = `${cargoPct.toFixed(1)}%`;
    cargoVal.textContent  = `${drone.cargo}/${drone.maxCargo.toFixed(0)}`;

    (card.querySelector('.route-val') as HTMLElement).textContent = drone.assignedRoute;
    (card.querySelector('.dlvr-val')  as HTMLElement).textContent =
      `${drone.totalDeliveries} trips  |  ${drone.totalCreditsEarned.toLocaleString()} cr`;
  }

  private _fuelClass(pct: number): string {
    if (pct > 60) return 'fuel-green';
    if (pct > 25) return 'fuel-yellow';
    return 'fuel-red';
  }
}

// ── Header Bar ─────────────────────────────────────────────────────────────────

export class HeaderBar {
  private _tick:    HTMLElement;
  private _window:  HTMLElement;
  private _dist:    HTMLElement;
  private _docks:   HTMLElement;
  private _balance: HTMLElement;
  private _eta:     HTMLElement;
  private _rep:     HTMLElement | null;

  constructor() {
    this._tick    = this._get('hdr-tick');
    this._window  = this._get('hdr-window');
    this._dist    = this._get('hdr-dist');
    this._docks   = this._get('hdr-docks');
    this._balance = this._get('hdr-balance');
    this._eta     = this._get('hdr-eta');
    this._rep     = document.getElementById('hdr-rep');
  }

  update(tick: number, _maxTicks: number, world: WorldSimulator, rep?: ReputationSystem): void {
    const run       = Math.floor(tick / 1500) + 1;
    const tickInRun = tick % 1500;
    this._tick.textContent = `${String(tickInRun).padStart(4, '0')}  RUN #${run}`;

    const open = world.isTransferWindowOpen();
    this._window.textContent = open ? '[ OPEN ]' : '[CLOSED]';
    this._window.className   = `hdr-value ${open ? 'hdr-open' : 'hdr-closed'}`;

    const eta = world.etaToNextWindow();
    this._eta.textContent = open ? '' : (eta >= 0 ? `ETA ${eta}t` : '');

    const dist = world.getDistance();
    this._dist.textContent = `${dist.toFixed(1)} j`;
    this._dist.className   = `hdr-value ${dist <= Config.TRANSFER_WINDOW_THRESHOLD ? 'hdr-open' : ''}`;

    // Compact dock summary for active mining bodies
    const dockStr = world.activeBodies
      .filter(b => b.def.id !== 'alfa1')
      .map(b => `${b.def.name.toUpperCase()}: ${world.getBodyDocks(b.def.id).occupancyStr()}`)
      .join('  ');
    this._docks.textContent = `Alfa-1: ${world.stationDocks.occupancyStr()}   ${dockStr}`;

    this._balance.textContent =
      `${world.credits.toLocaleString(undefined, { maximumFractionDigits: 0 })} cr`;

    if (this._rep && rep) {
      const t = rep.tier;
      this._rep.textContent  = `${rep.starsDisplay()} ${t.name}`;
      this._rep.style.color  = t.color;
    }
  }

  private _get(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`#${id} not found`);
    return el;
  }
}

// ── Event Ticker ──────────────────────────────────────────────────────────────

export class EventTicker {
  private _el: HTMLElement;
  private _queue: GameEvent[] = [];
  private _current: GameEvent | null = null;
  private _displayTimer = 0;
  private readonly DISPLAY_TICKS = 180;

  constructor(elId: string) {
    const el = document.getElementById(elId);
    if (!el) throw new Error(`#${elId} not found`);
    this._el = el;
  }

  push(events: GameEvent[]): void {
    this._queue.push(...events);
  }

  tick(): void {
    if (this._current) {
      this._displayTimer--;
      if (this._displayTimer <= 0) {
        this._current = null;
        this._el.style.display = 'none';
      }
      return;
    }
    if (this._queue.length > 0) {
      this._current      = this._queue.shift()!;
      this._displayTimer = this.DISPLAY_TICKS;
      this._render(this._current);
    }
  }

  private _render(ev: GameEvent): void {
    this._el.style.display     = 'flex';
    this._el.style.borderColor = ev.color;
    this._el.innerHTML = `
      <span class="ev-icon">${ev.icon}</span>
      <span class="ev-title" style="color:${ev.color}">${ev.title}</span>
      <span class="ev-desc">${ev.description}</span>
      <button class="ev-dismiss" onclick="this.parentElement.style.display='none'">✕</button>
    `;
  }
}

export { DRONE_COLORS, DRONE_CSS };
