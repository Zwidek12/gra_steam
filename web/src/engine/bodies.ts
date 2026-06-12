/**
 * All orbital-body definitions — the single source of truth for system layout.
 * Bodies are "unlocked" by survey upgrades; only active bodies are simulated.
 */

export type ResourceType = 'iron' | 'titanium' | 'gold' | 'rare_earth' | 'hydrogen' | 'none';
export type BodyDrawType = 'station' | 'asteroid' | 'planet' | 'relay' | 'sun';

export interface BodyDef {
  id:                 string;
  name:               string;
  orbitalRadius:      number;
  orbitalPeriod:      number;
  startPhase:         number;
  dockCapacity:       number;
  resource:           ResourceType;
  basePrice:          number;   // cr per unit (modified at runtime)
  color:              string;
  drawType:           BodyDrawType;
  windowThreshold:    number;   // launch when dist(station, body) < threshold
  unlockUpgradeId:    string | null;  // null = always active
  description:        string;
}

export const BODY_DEFS: BodyDef[] = [
  // ── Home station ────────────────────────────────────────────────────────────
  {
    id:              'alfa1',
    name:            'Alfa-1',
    orbitalRadius:   100,
    orbitalPeriod:   200,
    startPhase:      0,
    dockCapacity:    2,
    resource:        'none',
    basePrice:       0,
    color:           '#00ff7f',
    drawType:        'station',
    windowThreshold: 0,
    unlockUpgradeId: null,
    description:     'Home station. Sell cargo here.',
  },

  // ── Belt-07 — Iron (starter) ────────────────────────────────────────────────
  {
    id:              'belt07',
    name:            'Belt-07',
    orbitalRadius:   300,
    orbitalPeriod:   600,
    startPhase:      Math.PI,
    dockCapacity:    1,
    resource:        'iron',
    basePrice:       10,
    color:           '#ffaa30',
    drawType:        'asteroid',
    windowThreshold: 220,
    unlockUpgradeId: null,
    description:     'Iron ore. Starter route.',
  },

  // ── Belt-14 — Titanium ──────────────────────────────────────────────────────
  {
    id:              'belt14',
    name:            'Belt-14',
    orbitalRadius:   430,
    orbitalPeriod:   820,
    startPhase:      Math.PI * 0.5,
    dockCapacity:    1,
    resource:        'titanium',
    basePrice:       28,
    color:           '#aadeff',
    drawType:        'asteroid',
    windowThreshold: 350,
    unlockUpgradeId: 'survey-belt14',
    description:     'Titanium. Requires Fuel Mk3 + Engine Mk2.',
  },

  // ── Phobos-2 — Rare Earth (close, narrow window) ───────────────────────────
  {
    id:              'phobos2',
    name:            'Phobos-2',
    orbitalRadius:   180,
    orbitalPeriod:   310,
    startPhase:      Math.PI * 0.75,
    dockCapacity:    1,
    resource:        'rare_earth',
    basePrice:       120,
    color:           '#ff7777',
    drawType:        'asteroid',
    windowThreshold: 100,   // NARROW — only ~30-40 ticks per synodic period
    unlockUpgradeId: 'survey-phobos2',
    description:     'Rare Earth. HIGH VALUE. Window only ~30 ticks every ~600t.',
  },

  // ── Ceres-3 — Gold Ore ──────────────────────────────────────────────────────
  {
    id:              'ceres3',
    name:            'Ceres-3',
    orbitalRadius:   560,
    orbitalPeriod:   1150,
    startPhase:      Math.PI * 1.4,
    dockCapacity:    1,
    resource:        'gold',
    basePrice:       60,
    color:           '#ffd700',
    drawType:        'asteroid',
    windowThreshold: 490,
    unlockUpgradeId: 'survey-ceres3',
    description:     'Gold Ore. Deep belt — needs Engine Mk3 + Fuel Mk4.',
  },

  // ── Gas Giant Ring — Hydrogen ───────────────────────────────────────────────
  {
    id:              'gasring',
    name:            'Gas Ring',
    orbitalRadius:   700,
    orbitalPeriod:   1600,
    startPhase:      Math.PI * 1.7,
    dockCapacity:    2,
    resource:        'hydrogen',
    basePrice:       40,
    color:           '#cc88ff',
    drawType:        'planet',
    windowThreshold: 620,
    unlockUpgradeId: 'survey-gasring',
    description:     'Hydrogen gas. Extreme range. Needs Deep Space drones.',
  },

  // ── Relay Station (buildable) ───────────────────────────────────────────────
  {
    id:              'relay1',
    name:            'Relay-1',
    orbitalRadius:   370,
    orbitalPeriod:   720,
    startPhase:      Math.PI * 0.2,
    dockCapacity:    2,
    resource:        'none',
    basePrice:       0,
    color:           '#44ffcc',
    drawType:        'relay',
    windowThreshold: 0,
    unlockUpgradeId: 'build-relay',
    description:     'Refueling relay. 50% fuel cost. Essential for outer routes.',
  },
];

export function getBodyDef(id: string): BodyDef {
  const def = BODY_DEFS.find(b => b.id === id);
  if (!def) throw new Error(`Unknown body: ${id}`);
  return def;
}

/** Returns the window threshold for a station→body pair. */
export function getWindowThreshold(bodyId: string): number {
  return getBodyDef(bodyId).windowThreshold;
}
