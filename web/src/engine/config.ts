/**
 * All game-balance constants — mutable so upgrades can modify them at runtime.
 * Economy tuned for ~30-60 min at 1× speed:
 *   base income ≈ 3 000–5 000 cr/min with 2 drones.
 */
export const Config = {
  // Simulation pacing
  DEFAULT_TPS: 20,
  MAX_TICKS:   99999,    // effectively endless — press RESET to restart

  // Orbital mechanics
  STATION_ORBITAL_RADIUS:  100,
  STATION_ORBITAL_PERIOD:  200,
  STATION_START_PHASE:     0,

  ASTEROID_ORBITAL_RADIUS: 300,
  ASTEROID_ORBITAL_PERIOD: 600,
  ASTEROID_START_PHASE:    Math.PI,

  TRANSFER_WINDOW_THRESHOLD: 220,

  // Dock capacities (upgraded at runtime)
  STATION_DOCK_CAPACITY:  2,
  ASTEROID_DOCK_CAPACITY: 1,

  // Drone Mk1 stats (upgraded at runtime)
  DRONE_SPEED:            5,
  DRONE_FUEL_CAPACITY:    400,
  DRONE_FUEL_RATE_EMPTY:  0.35,
  DRONE_FUEL_RATE_FULL:   0.60,
  DRONE_CARGO_CAPACITY:   50,
  DRONE_LOAD_TICKS:       10,

  // Economy (upgraded at runtime)
  IRON_PRICE_PER_UNIT:    10,      // cr per unit of iron delivered
  FUEL_COST_PER_UNIT:     0.50,    // cr per unit of fuel purchased
  INITIAL_CREDITS:        0,

  // Idle drain (WAITING_FOR_DOCK state)
  IDLE_FUEL_RATE:         0.10,    // fuel consumed per tick while queued

  // Physics
  ARRIVAL_TOLERANCE:      0.5,
};
