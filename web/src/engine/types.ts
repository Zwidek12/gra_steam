/** 2D vector with helpers used throughout the engine. */
export class Vector2 {
  constructor(public x: number, public y: number) {}

  distanceTo(other: Vector2): number {
    return Math.sqrt((this.x - other.x) ** 2 + (this.y - other.y) ** 2);
  }

  /** Move at most `step` units toward `target`; returns new position. */
  lerpToward(target: Vector2, step: number): Vector2 {
    const dist = this.distanceTo(target);
    if (dist <= step) return new Vector2(target.x, target.y);
    const r = step / dist;
    return new Vector2(
      this.x + (target.x - this.x) * r,
      this.y + (target.y - this.y) * r,
    );
  }

  clone(): Vector2 {
    return new Vector2(this.x, this.y);
  }
}

// ── Drone finite-state machine ──────────────────────────────────────────────

export enum DroneState {
  DOCKED_AT_STATION  = 'DOCKED_AT_STATION',
  FLYING_TO_ASTEROID = 'FLYING_TO_ASTEROID',
  WAITING_FOR_DOCK   = 'WAITING_FOR_DOCK',
  DOCKED_AT_ASTEROID = 'DOCKED_AT_ASTEROID',
  LOADING            = 'LOADING',
  FLYING_TO_STATION  = 'FLYING_TO_STATION',
  STRANDED           = 'STRANDED',
  IDLE               = 'IDLE',
}

// ── Data records ─────────────────────────────────────────────────────────────

export interface DeliveryRecord {
  tick:              number;
  droneName:         string;
  cargoUnits:        number;
  creditsEarned:     number;
  distanceTravelled: number;
}

export interface TickReport {
  droneName:     string;
  scriptLogs:    string[];
  delivery:      DeliveryRecord | null;
  queuePosition: number;   // 1-indexed when WAITING_FOR_DOCK, else -1
}

// ── Shared drone display constants ───────────────────────────────────────────

export const DRONE_COLORS = ['#00d4ff', '#ff44cc', '#00e676', '#ffd740'] as const;
export const DRONE_CSS    = ['drone-a', 'drone-b', 'drone-c', 'drone-d'] as const;
export const DRONE_CHARS  = ['A', 'B', 'C', 'D'] as const;
