"""
==========================================================================
  SPACE TRANSPORT -- Headless CLI Prototype  v0.3
  Act I core loop: Station Alfa-1  <->  Belt-07 (Iron delivery)
  NEW in v0.2: Dock Competition & Bottlenecks (2-drone fleet)
  NEW in v0.3: Idle Drain -- drones burn fuel while queuing
==========================================================================

ARCHITECTURE OVERVIEW
---------------------
  DockingPort       - manages dock slots at any body (capacity, occupancy,
                      FIFO waiting queue)
  WorldSimulator    - pure, deterministic tick engine; owns time, orbits, docks
  OrbitalBody       - circular orbit body; position = pure function of tick
  Drone             - FSM-based autonomous drone; one tick_update() per tick
  PlayerInterpreter - the "script VM"; hard-coded mock of player logic.
                      Swap with LuaInterpreter(drone, world, path) later.
  ConsoleLogger     - all I/O lives here; shows both drones side by side
  run_simulation()  - main loop wiring everything together

DOCK COMPETITION MECHANIC  (v0.2)
----------------------------------
  Station Alfa-1 has 2 docks  ->  both drones fit; no contention at home.
  Belt-07 has 1 dock          ->  exactly one drone can load at a time.

  When a drone arrives at the asteroid and the single dock is occupied it
  enters WAITING_FOR_DOCK and joins a FIFO waiting queue on the DockingPort.
  tick_update() retries every tick; the drone at the front of the queue
  docks automatically when a slot opens.  Late arrivals cannot jump the queue.

  The same mechanic applies to any body, generalising to:
    Deadlock puzzles   (Act I, Level 5 -- 2 drones, 1 station dock)
    Queue optimisation (Act II -- schedule launches to avoid idle hovering)

IDLE DRAIN MECHANIC  (v0.3)
----------------------------
  Every tick a drone spends in WAITING_FOR_DOCK it burns IDLE_FUEL_RATE fuel
  (station-keeping cost, ~8 % of empty-flight consumption per tick).
  If fuel reaches 0 the drone transitions to STRANDED and is removed from
  the queue permanently -- it can never complete another delivery.

  This makes the "fly blind and queue" strategy tangibly costly:
    * Short queues (1 window cycle)  -> negligible drain, acceptable
    * Long queues (3+ competing drones per dock) -> risk of STRANDED
  Players must design scripts that stagger launches or upgrade fuel tanks.

DOCK LIFECYCLE (per drone)
--------------------------
  start_flying_to_asteroid(world) -> releases station dock
    FLYING_TO_ASTEROID:
      arrival -> try_dock(asteroid)
        success  -> DOCKED_AT_ASTEROID
        failure  -> enqueue + WAITING_FOR_DOCK  (hover; retry every tick)
          each tick: burn IDLE_FUEL_RATE
          fuel == 0  -> STRANDED (removed from queue; permanently dead)
  start_flying_to_station(world)  -> releases asteroid dock
    FLYING_TO_STATION:
      arrival -> try_dock(station)
        success  -> DOCKED_AT_STATION
        failure  -> enqueue + WAITING_FOR_DOCK  (hover; retry every tick)

MAIN LOOP ORDER (per tick)
--------------------------
  1. All player scripts run  (read world state, issue commands)
  2. All drone tick_updates  (physics: move, burn fuel, dock checks)
  3. Logger renders output
  4. WorldSimulator.advance()
  5. time.sleep(delay)

  Scripts run BEFORE physics so commands issued on tick T take effect on
  tick T, matching the Lua onTick(tick) contract.

MATHEMATICAL BALANCE  (unchanged from v0.1 -- see inline comments in Config)
"""

from __future__ import annotations

import argparse
import math
import time
from dataclasses import dataclass
from enum import Enum, auto
from typing import Optional


# ===============================================================================
#  CONFIG  -- single source of truth for all balance values
# ===============================================================================

class Config:
    """All game-balance and world-layout constants in one place."""

    # -- Simulation pacing -----------------------------------------------------
    DEFAULT_TICKS_PER_SECOND: float = 20.0
    DEFAULT_MAX_TICKS: int = 1500            # ~5 transfer windows

    # -- Orbital mechanics -----------------------------------------------------
    STATION_ORBITAL_RADIUS: float = 100.0    # game units (j.)
    STATION_ORBITAL_PERIOD: float = 200.0    # ticks per revolution
    STATION_START_PHASE: float = 0.0         # radians

    ASTEROID_ORBITAL_RADIUS: float = 300.0
    ASTEROID_ORBITAL_PERIOD: float = 600.0
    ASTEROID_START_PHASE: float = math.pi    # start at opposition

    # Transfer window open when bodies are <= this distance apart
    TRANSFER_WINDOW_THRESHOLD: float = 220.0

    # -- Dock capacities -------------------------------------------------------
    # Station Alfa-1: 2 docks  ->  both Mk1 drones fit simultaneously
    # Belt-07:        1 dock   ->  bottleneck; second drone must WAIT
    STATION_DOCK_CAPACITY: int = 2
    ASTEROID_DOCK_CAPACITY: int = 1

    # -- Drone Mk1 stats -------------------------------------------------------
    # Balance rationale: intercept trajectories are ~30% longer than straight-
    # line body separation, so actual round-trip fuel is ~330 units (not 220).
    DRONE_SPEED: float = 5.0
    DRONE_FUEL_CAPACITY: float = 400.0
    DRONE_FUEL_RATE_EMPTY: float = 0.35      # units/j., no cargo
    DRONE_FUEL_RATE_FULL: float = 0.60       # units/j., full cargo
    DRONE_CARGO_CAPACITY: int = 50
    DRONE_LOAD_TICKS: int = 10               # ticks to fill cargo hold

    # -- Economy ---------------------------------------------------------------
    IRON_PRICE_PER_UNIT: float = 10.0        # cr per resource unit
    FUEL_COST_PER_UNIT: float = 0.50         # cr per fuel unit
    INITIAL_CREDITS: float = 0.0

    # -- Idle Drain (v0.3) -----------------------------------------------------
    # Fuel burned per tick while WAITING_FOR_DOCK (orbital station-keeping).
    # Calibrated at ~8 % of empty-flight burn per tick:
    #   empty flight: 0.35 fuel/j * 5 j/tick = 1.75 fuel/tick  ->  8% = 0.14
    # Rounded to 0.10 for clean display (matches user-facing "-0.10" delta).
    # At 0.10/tick a drone with 305 fuel survives ~3 000 ticks queued --
    # harmless for short queues; lethal only when 3+ drones share 1 dock.
    IDLE_FUEL_RATE: float = 0.10             # fuel units burned per waiting tick

    # -- Physics ---------------------------------------------------------------
    ARRIVAL_TOLERANCE: float = 0.5           # j. -- snap distance for docking


# ===============================================================================
#  ENUMERATIONS
# ===============================================================================

class DroneState(Enum):
    """
    Finite state machine states for a drone.

    Each state maps to exactly one code path in Drone.tick_update().
    States introduced in v0.2 are marked [NEW].
    """
    DOCKED_AT_STATION  = auto()   # stationary at home; can refuel/wait
    FLYING_TO_ASTEROID = auto()   # in transit outbound; burning fuel
    WAITING_FOR_DOCK   = auto()   # hovering at body; dock slot full; idle drain active
    DOCKED_AT_ASTEROID = auto()   # has a dock slot; can load
    LOADING            = auto()   # loading countdown active
    FLYING_TO_STATION  = auto()   # in transit inbound; burning fuel
    STRANDED           = auto()   # [v0.3] ran out of fuel while queuing; permanently dead
    IDLE               = auto()   # general-purpose idle (future use)


# Convenience set for "is the drone currently at the asteroid"
_ASTEROID_STATES = frozenset({
    DroneState.DOCKED_AT_ASTEROID,
    DroneState.LOADING,
})


# ===============================================================================
#  VECTOR2  -- minimal 2D math
# ===============================================================================

@dataclass
class Vector2:
    x: float
    y: float

    def distance_to(self, other: Vector2) -> float:
        dx = self.x - other.x
        dy = self.y - other.y
        return math.sqrt(dx * dx + dy * dy)

    def lerp_toward(self, target: Vector2, step: float) -> Vector2:
        """Move at most `step` units toward `target` and return new position."""
        dist = self.distance_to(target)
        if dist <= step:
            return Vector2(target.x, target.y)
        ratio = step / dist
        return Vector2(
            self.x + (target.x - self.x) * ratio,
            self.y + (target.y - self.y) * ratio,
        )

    def __repr__(self) -> str:
        return f"({self.x:+.1f}, {self.y:+.1f})"


# ===============================================================================
#  DOCKING PORT  -- dock slot manager attached to any body
# ===============================================================================

class DockingPort:
    """
    Manages a fixed number of docking slots at a celestial body.

    Drones call try_dock() on arrival and release() on departure.
    The WorldSimulator owns one DockingPort per body; drones access them
    through world.station_docks / world.asteroid_docks.

    Player-API equivalent (future ShipAPI / StationAPI):
        station.getDockAvailable(stationId)  -- returns available_slots
        station.dock(stationId)              -- try_dock()
        station.undock(stationId)            -- release()
    """

    def __init__(self, capacity: int, body_name: str) -> None:
        self.capacity: int = capacity
        self.body_name: str = body_name
        # Names of drones currently holding a slot
        self.occupants: list[str] = []
        # FIFO queue of drones waiting for a slot; front = next to dock
        self.waiting_queue: list[str] = []

    # -- Status queries --------------------------------------------------------

    @property
    def available_slots(self) -> int:
        return self.capacity - len(self.occupants)

    @property
    def is_full(self) -> bool:
        return len(self.occupants) >= self.capacity

    def occupancy_str(self) -> str:
        """Human-readable occupancy, e.g. '1/1' or '0/2'."""
        return f"{len(self.occupants)}/{self.capacity}"

    def queue_position(self, drone_name: str) -> int:
        """
        1-indexed queue position of `drone_name`, or -1 if not in queue.
        Position 1 = front of queue (will dock next when a slot frees).
        """
        try:
            return self.waiting_queue.index(drone_name) + 1
        except ValueError:
            return -1

    # -- Mutation --------------------------------------------------------------

    def try_dock(self, drone_name: str) -> bool:
        """
        Attempt to claim a dock slot for `drone_name`.

        Queue discipline: if any drones are waiting, only the one at the
        front of the queue may dock -- late arrivals cannot jump ahead.
        Idempotent: a drone already docked is not double-counted.
        """
        if drone_name in self.occupants:
            return True                # already holds a slot -- no-op
        if self.is_full:
            return False
        # Enforce FIFO: only the front-of-queue drone may take the free slot.
        if self.waiting_queue and self.waiting_queue[0] != drone_name:
            return False
        self.occupants.append(drone_name)
        # Remove from queue when successfully docked.
        if drone_name in self.waiting_queue:
            self.waiting_queue.remove(drone_name)
        return True

    def enqueue(self, drone_name: str) -> None:
        """Add `drone_name` to the back of the waiting queue (idempotent)."""
        if drone_name not in self.waiting_queue:
            self.waiting_queue.append(drone_name)

    def dequeue(self, drone_name: str) -> None:
        """Remove `drone_name` from the waiting queue (called on STRANDED)."""
        if drone_name in self.waiting_queue:
            self.waiting_queue.remove(drone_name)

    def release(self, drone_name: str) -> None:
        """Release the slot held by `drone_name`.  Safe to call even if not docked."""
        if drone_name in self.occupants:
            self.occupants.remove(drone_name)


# ===============================================================================
#  ORBITAL BODY  -- deterministic circular orbit
# ===============================================================================

@dataclass
class OrbitalBody:
    """
    A body on a perfectly circular orbit.  Position is a pure function of tick:
        angle(T) = start_phase + (2*pi / period) * T
        pos(T)   = (radius*cos(angle), radius*sin(angle))
    The simulation is therefore fully deterministic and replayable.
    """
    name: str
    orbital_radius: float
    orbital_period: float
    start_phase: float

    def get_position(self, tick: int) -> Vector2:
        """O(1), no side effects."""
        angular_velocity = (2.0 * math.pi) / self.orbital_period
        angle = self.start_phase + angular_velocity * tick
        return Vector2(
            x=self.orbital_radius * math.cos(angle),
            y=self.orbital_radius * math.sin(angle),
        )


# ===============================================================================
#  WORLD SIMULATOR
# ===============================================================================

class WorldSimulator:
    """
    Owns the global clock, all orbital bodies, all docking ports, and the shared
    credit pool.  Provides query helpers that player scripts call via the API.

    No drone logic lives here.  WorldSimulator is a passive data source.
    """

    def __init__(self) -> None:
        self.tick: int = 0
        self.credits: float = Config.INITIAL_CREDITS

        self._station = OrbitalBody(
            name="Alfa-1",
            orbital_radius=Config.STATION_ORBITAL_RADIUS,
            orbital_period=Config.STATION_ORBITAL_PERIOD,
            start_phase=Config.STATION_START_PHASE,
        )
        self._asteroid = OrbitalBody(
            name="Belt-07",
            orbital_radius=Config.ASTEROID_ORBITAL_RADIUS,
            orbital_period=Config.ASTEROID_ORBITAL_PERIOD,
            start_phase=Config.ASTEROID_START_PHASE,
        )

        # Dock managers -- public so drones can interact with them directly
        self.station_docks = DockingPort(
            capacity=Config.STATION_DOCK_CAPACITY,
            body_name="Alfa-1",
        )
        self.asteroid_docks = DockingPort(
            capacity=Config.ASTEROID_DOCK_CAPACITY,
            body_name="Belt-07",
        )

    # -- Clock -----------------------------------------------------------------

    def advance(self) -> None:
        self.tick += 1

    # -- Position queries ------------------------------------------------------

    def get_station_position(self) -> Vector2:
        return self._station.get_position(self.tick)

    def get_asteroid_position(self) -> Vector2:
        return self._asteroid.get_position(self.tick)

    def get_distance(self) -> float:
        return self.get_station_position().distance_to(self.get_asteroid_position())

    # -- Transfer window -------------------------------------------------------

    def is_transfer_window_open(self) -> bool:
        return self.get_distance() <= Config.TRANSFER_WINDOW_THRESHOLD

    def eta_to_next_window(self, lookahead: int = 600) -> int:
        """Ticks until the next window opens, or -1 if not found within lookahead."""
        for delta in range(1, lookahead + 1):
            future_tick = self.tick + delta
            if (self._station.get_position(future_tick)
                    .distance_to(self._asteroid.get_position(future_tick))
                    <= Config.TRANSFER_WINDOW_THRESHOLD):
                return delta
        return -1

    # -- Intercept trajectory prediction ---------------------------------------

    def predict_asteroid_intercept(self, drone_pos: Vector2, speed: float) -> Vector2:
        """
        Earliest future asteroid position a drone at `drone_pos` moving at
        `speed` can reach in a straight line.  Used for fuel-optimal routing.
        Exposed to player scripts as: orbit.predictAsteroidIntercept()
        """
        return self._predict_intercept(self._asteroid, drone_pos, speed)

    def predict_station_intercept(self, drone_pos: Vector2, speed: float) -> Vector2:
        """Same as predict_asteroid_intercept but targets the home station."""
        return self._predict_intercept(self._station, drone_pos, speed)

    def _predict_intercept(
        self, body: OrbitalBody, drone_pos: Vector2,
        speed: float, max_dt: int = 1200,
    ) -> Vector2:
        for dt in range(1, max_dt + 1):
            future_pos = body.get_position(self.tick + dt)
            if drone_pos.distance_to(future_pos) <= speed * dt:
                return future_pos
        return body.get_position(self.tick)

    # -- Economy ---------------------------------------------------------------

    def earn_credits(self, amount: float) -> None:
        self.credits += amount

    def spend_credits(self, amount: float) -> bool:
        if self.credits < amount:
            return False
        self.credits -= amount
        return True


# ===============================================================================
#  DRONE
# ===============================================================================

@dataclass
class DeliveryRecord:
    """Immutable log entry for one completed delivery."""
    tick: int
    drone_name: str
    cargo_units: int
    credits_earned: float
    distance_travelled: float


class Drone:
    """
    Autonomous transport drone with FSM-based execution.

    tick_update(world) advances physics by one tick and returns a DeliveryRecord
    if a delivery was completed.

    Command API (called by PlayerInterpreter; maps to future ShipAPI in C#):
        start_flying_to_asteroid(world)  -- depart from station
        start_flying_to_station(world)   -- depart from asteroid
        start_loading()                  -- begin cargo loading
        refuel(world)                    -- top up fuel at station

    WAITING_FOR_DOCK is handled entirely inside tick_update() -- the player
    script does not need to issue any command; it just observes the state.
    """

    def __init__(self, name: str, start_position: Vector2) -> None:
        self.name: str = name
        self.position: Vector2 = start_position

        # Physical state
        self.fuel: float = Config.DRONE_FUEL_CAPACITY
        self.cargo: int = 0

        # FSM
        self.state: DroneState = DroneState.DOCKED_AT_STATION

        # Which body the drone is hovering at when WAITING_FOR_DOCK.
        # "station" | "asteroid"
        self._waiting_at: str = ""

        # Internal countdown for loading
        self._load_timer: int = 0

        # Mission stats
        self.deliveries: list[DeliveryRecord] = []
        self._trip_distance: float = 0.0

    # -- Read-only properties --------------------------------------------------

    @property
    def is_cargo_full(self) -> bool:
        return self.cargo >= Config.DRONE_CARGO_CAPACITY

    @property
    def is_cargo_empty(self) -> bool:
        return self.cargo == 0

    @property
    def fuel_percent(self) -> float:
        return (self.fuel / Config.DRONE_FUEL_CAPACITY) * 100.0

    @property
    def total_deliveries(self) -> int:
        return len(self.deliveries)

    @property
    def total_credits_earned(self) -> float:
        return sum(r.credits_earned for r in self.deliveries)

    # -- Command API -----------------------------------------------------------

    def start_flying_to_asteroid(self, world: WorldSimulator) -> bool:
        """
        Launch toward the asteroid.  Releases the station dock slot on departure.
        Valid only when docked at the station (or IDLE).
        """
        if self.state not in (DroneState.DOCKED_AT_STATION, DroneState.IDLE):
            return False
        world.station_docks.release(self.name)
        self.state = DroneState.FLYING_TO_ASTEROID
        self._trip_distance = 0.0
        return True

    def start_flying_to_station(self, world: WorldSimulator) -> bool:
        """
        Begin return trip.  Releases the asteroid dock slot on departure.
        Valid only when docked at the asteroid with full cargo.
        """
        if self.state != DroneState.DOCKED_AT_ASTEROID:
            return False
        world.asteroid_docks.release(self.name)
        self.state = DroneState.FLYING_TO_STATION
        return True

    def start_loading(self) -> bool:
        """Begin loading cargo at the asteroid.  Requires an active dock slot."""
        if self.state != DroneState.DOCKED_AT_ASTEROID:
            return False
        if not self.is_cargo_empty:
            return False
        self.state = DroneState.LOADING
        self._load_timer = Config.DRONE_LOAD_TICKS
        return True

    def refuel(self, world: WorldSimulator) -> float:
        """Top up fuel at the station.  Returns credits spent."""
        if self.state != DroneState.DOCKED_AT_STATION:
            return 0.0
        fuel_needed = Config.DRONE_FUEL_CAPACITY - self.fuel
        if fuel_needed <= 0.0:
            return 0.0
        cost = fuel_needed * Config.FUEL_COST_PER_UNIT
        if not world.spend_credits(cost):
            return 0.0
        self.fuel = Config.DRONE_FUEL_CAPACITY
        return cost

    # -- Physics tick ----------------------------------------------------------

    def tick_update(self, world: WorldSimulator) -> Optional[DeliveryRecord]:
        """
        Advance drone physics by one tick.

        States processed in priority order to avoid missing same-tick transitions:
          FLYING_*      -> intercept movement + dock attempt on arrival
          WAITING_FOR_DOCK -> poll for free slot, follow body
          LOADING       -> countdown; fill cargo on completion
          DOCKED_*      -> follow parent body (no drift)
        """

        # STRANDED drones are permanently out of the delivery cycle.
        if self.state == DroneState.STRANDED:
            return None

        if self.state == DroneState.FLYING_TO_ASTEROID:
            return self._tick_flying_to_asteroid(world)

        if self.state == DroneState.FLYING_TO_STATION:
            return self._tick_flying_to_station(world)

        if self.state == DroneState.WAITING_FOR_DOCK:
            self._tick_waiting_for_dock(world)
            return None

        if self.state == DroneState.LOADING:
            self._load_timer -= 1
            if self._load_timer <= 0:
                self.cargo = Config.DRONE_CARGO_CAPACITY
                self.state = DroneState.DOCKED_AT_ASTEROID
            return None

        # Docked states: follow parent body so the drone doesn't drift.
        if self.state == DroneState.DOCKED_AT_STATION:
            self.position = world.get_station_position()
        elif self.state == DroneState.DOCKED_AT_ASTEROID:
            self.position = world.get_asteroid_position()

        return None

    # -- Internal FSM helpers --------------------------------------------------

    def _tick_flying_to_asteroid(
        self, world: WorldSimulator
    ) -> Optional[DeliveryRecord]:
        """Move toward asteroid intercept; attempt dock on arrival."""
        target = world.predict_asteroid_intercept(self.position, Config.DRONE_SPEED)

        if self.position.distance_to(target) <= Config.DRONE_SPEED:
            self.position = world.get_asteroid_position()
            if world.asteroid_docks.try_dock(self.name):
                self.state = DroneState.DOCKED_AT_ASTEROID
            else:
                # Dock occupied -- join FIFO queue; idle drain starts next tick.
                world.asteroid_docks.enqueue(self.name)
                self._waiting_at = "asteroid"
                self.state = DroneState.WAITING_FOR_DOCK
        else:
            self._tick_fly_to(target)

        return None

    def _tick_flying_to_station(
        self, world: WorldSimulator
    ) -> Optional[DeliveryRecord]:
        """Move toward station intercept; attempt dock on arrival; sell cargo."""
        target = world.predict_station_intercept(self.position, Config.DRONE_SPEED)

        if self.position.distance_to(target) <= Config.DRONE_SPEED:
            self.position = world.get_station_position()
            if world.station_docks.try_dock(self.name):
                self.state = DroneState.DOCKED_AT_STATION
            else:
                # Station full -- join FIFO queue; idle drain starts next tick.
                world.station_docks.enqueue(self.name)
                self._waiting_at = "station"
                self.state = DroneState.WAITING_FOR_DOCK
        else:
            self._tick_fly_to(target)

        # Sell cargo the tick the drone transitions to DOCKED_AT_STATION.
        if self.state == DroneState.DOCKED_AT_STATION and self.cargo > 0:
            earnings = self.cargo * Config.IRON_PRICE_PER_UNIT
            world.earn_credits(earnings)
            record = DeliveryRecord(
                tick=world.tick,
                drone_name=self.name,
                cargo_units=self.cargo,
                credits_earned=earnings,
                distance_travelled=self._trip_distance,
            )
            self.deliveries.append(record)
            self.cargo = 0
            return record

        return None

    def _tick_waiting_for_dock(self, world: WorldSimulator) -> None:
        """
        Hover alongside the target body, burning idle fuel every tick.

        Idle drain: Config.IDLE_FUEL_RATE fuel/tick (station-keeping cost).
        If fuel hits 0 the drone transitions to STRANDED -- permanently out
        of the delivery cycle.  The queue position of drones behind it shifts
        forward automatically once dequeue() removes this drone.

        When a slot opens AND this drone is at the front of the waiting queue,
        try_dock() succeeds and the FSM resumes normally.
        """
        if self._waiting_at == "asteroid":
            self.position = world.get_asteroid_position()
            docks = world.asteroid_docks
            arrival_state = DroneState.DOCKED_AT_ASTEROID
        else:
            self.position = world.get_station_position()
            docks = world.station_docks
            arrival_state = DroneState.DOCKED_AT_STATION

        # Idle fuel drain: station-keeping burn every waiting tick.
        self.fuel = max(0.0, self.fuel - Config.IDLE_FUEL_RATE)

        if self.fuel <= 0.0:
            # Out of fuel -- permanently dead; vacate the queue.
            docks.dequeue(self.name)
            self.state = DroneState.STRANDED
            return

        if docks.try_dock(self.name):
            self.state = arrival_state

    def _tick_fly_to(self, target: Vector2) -> None:
        """
        Move one step toward the intercept `target`.
        Burns fuel proportional to actual distance moved.
        FSM transitions are handled by the calling method, not here.
        """
        step = min(Config.DRONE_SPEED, self.position.distance_to(target))
        fuel_rate = (
            Config.DRONE_FUEL_RATE_FULL
            if not self.is_cargo_empty
            else Config.DRONE_FUEL_RATE_EMPTY
        )
        self.fuel = max(0.0, self.fuel - fuel_rate * step)
        self._trip_distance += step
        self.position = self.position.lerp_toward(target, step)


# ===============================================================================
#  PLAYER INTERPRETER  (mock -- swap with LuaInterpreter later)
# ===============================================================================

class PlayerInterpreter:
    """
    Simulates the execution of a player-written script for ONE drone.

    CONTRACT for any future scripting backend:
      __init__(drone, world)
          Store references only; no additional mutable state.
      tick(current_tick)
          Called once per tick, BEFORE drone.tick_update().
          May call any Drone command-API or WorldSimulator query method.
          Must never raise; wrap player code in try/except and log.
      flush_logs() -> list[str]
          Return and clear log lines buffered this tick.

    MOCK PLAYER SCRIPT (Lua pseudo-code equivalent):
    ------------------------------------------------
        function onTick(tick)
            if state == "DOCKED_AT_STATION" then
                if fuel < MAX_FUEL then refuel() end
                if orbit.isWindowOpen() then
                    flyToAsteroid()
                else
                    log("Waiting... ETA " .. orbit.getTransferWindow())
                end

            elseif state == "DOCKED_AT_ASTEROID" then
                if cargo == 0 then load()
                else flyToStation() end

            elseif state == "WAITING_FOR_DOCK" then
                log("Dock full -- queuing...")
                -- nothing else; tick_update handles the retry
            end
        end
    """

    def __init__(self, drone: Drone, world: WorldSimulator) -> None:
        self._drone = drone
        self._world = world
        self._log_buffer: list[str] = []
        # Track previous state to emit one-shot "entered WAIT" message
        self._prev_state: DroneState = drone.state

    def tick(self, current_tick: int) -> None:
        drone = self._drone
        world = self._world

        if drone.state == DroneState.STRANDED:
            # One-shot log on the first tick after stranding; then permanent silence.
            if self._prev_state != DroneState.STRANDED:
                body = "Belt-07" if drone._waiting_at == "asteroid" else "Alfa-1"
                self._log(
                    f"[!!] OUT OF FUEL while queuing at {body}. "
                    f"Drone is permanently STRANDED -- dropping from cycle."
                )
            self._prev_state = DroneState.STRANDED
            return

        if drone.state == DroneState.DOCKED_AT_STATION:
            self._handle_at_station(current_tick)

        elif drone.state == DroneState.DOCKED_AT_ASTEROID:
            self._handle_at_asteroid()

        elif drone.state == DroneState.WAITING_FOR_DOCK:
            self._handle_waiting(current_tick)

        elif drone.state == DroneState.FLYING_TO_ASTEROID:
            if current_tick % 10 == 0:
                dist = drone.position.distance_to(world.get_asteroid_position())
                self._log(
                    f"In transit -> Belt-07 | {dist:5.1f}j left | "
                    f"fuel {drone.fuel:.1f}"
                )

        elif drone.state == DroneState.FLYING_TO_STATION:
            if current_tick % 10 == 0:
                dist = drone.position.distance_to(world.get_station_position())
                self._log(
                    f"Returning  -> Alfa-1  | {dist:5.1f}j left | "
                    f"fuel {drone.fuel:.1f}"
                )

        self._prev_state = drone.state

    def flush_logs(self) -> list[str]:
        msgs = self._log_buffer.copy()
        self._log_buffer.clear()
        return msgs

    # -- Private handlers ------------------------------------------------------

    def _handle_at_station(self, current_tick: int) -> None:
        drone, world = self._drone, self._world

        if drone.fuel < Config.DRONE_FUEL_CAPACITY:
            cost = drone.refuel(world)
            if cost > 0.0:
                refuelled = Config.DRONE_FUEL_CAPACITY - (drone.fuel - cost)
                self._log(
                    f"Refueled +{refuelled:.1f} fuel for {cost:.0f} cr  "
                    f"(balance: {world.credits:.0f} cr)"
                )

        if world.is_transfer_window_open():
            self._log(
                f">>> WINDOW OPEN  dist={world.get_distance():.1f}j  -- launching!"
            )
            drone.start_flying_to_asteroid(world)
        elif current_tick % 20 == 0:
            eta = world.eta_to_next_window()
            eta_str = f"{eta} ticks" if eta >= 0 else "unknown"
            self._log(
                f"Waiting at Alfa-1 | dist={world.get_distance():.1f}j | "
                f"window in ~{eta_str}"
            )

    def _handle_at_asteroid(self) -> None:
        drone, world = self._drone, self._world

        if drone.is_cargo_empty:
            self._log("Docked at Belt-07. Loading cargo...")
            drone.start_loading()
        else:
            self._log(f"Cargo full ({drone.cargo} units). Departing for Alfa-1.")
            drone.start_flying_to_station(world)

    def _handle_waiting(self, current_tick: int) -> None:
        drone, world = self._drone, self._world

        entered_this_tick = (self._prev_state != DroneState.WAITING_FOR_DOCK)
        docks = (
            world.asteroid_docks
            if drone._waiting_at == "asteroid"
            else world.station_docks
        )

        if entered_this_tick:
            q = docks.queue_position(drone.name)
            self._log(
                f"Dock full at {docks.body_name} "
                f"({docks.occupancy_str()} occupied). "
                f"Queued at position {q}. "
                f"Idle drain: -{Config.IDLE_FUEL_RATE:.2f} fuel/tick"
            )

    def _log(self, message: str) -> None:
        self._log_buffer.append(message)


# ===============================================================================
#  CONSOLE LOGGER
# ===============================================================================

@dataclass
class DroneTickReport:
    """Groups one drone's output for a single tick, passed to the logger."""
    drone: Drone
    script_logs: list[str]
    delivery: Optional[DeliveryRecord]
    # 1-indexed queue position if WAITING_FOR_DOCK, -1 otherwise.
    queue_position: int = -1


class ConsoleLogger:
    """
    Centralises all console output for a multi-drone simulation.

    Per-tick format:
      [TICK]  win:...  dist:...  Alfa-1:x/y  Belt-07:x/y  bal:...cr
        [Drone-A]  STATE_NAME            fuel:xxx/400  cargo:xx/50
        [Drone-B]  STATE_NAME [WAITING]  fuel:xxx/400  cargo:xx/50
               [A][script] message...
               [B][script] message...
               [A]* DELIVERY  ...

    ANSI colours work on Windows 10+ (PowerShell / Windows Terminal).
    Pass use_color=False for plain output in pipes or legacy terminals.
    """

    RST  = "\033[0m"
    BOLD = "\033[1m"
    DIM  = "\033[2m"
    CYAN = "\033[96m"
    GRN  = "\033[92m"
    YLW  = "\033[93m"
    RED  = "\033[91m"
    BLU  = "\033[94m"
    MAG  = "\033[95m"
    ORG  = "\033[33m"    # orange / dark yellow for WAITING state

    def __init__(self, use_color: bool = True) -> None:
        self._c = use_color

    def _col(self, code: str, text: str) -> str:
        return f"{code}{text}{self.RST}" if self._c else text

    # -- Public print methods --------------------------------------------------

    def print_header(
        self,
        max_ticks: int,
        speed: float,
        num_drones: int,
        world: WorldSimulator,
    ) -> None:
        sep = "=" * 72
        print(f"\n{sep}")
        print(
            f"  {self._col(self.BOLD + self.CYAN, 'SPACE TRANSPORT')}  --  "
            f"Headless CLI Prototype  v0.3   ({num_drones} drones)"
        )
        print(f"  Route: Station Alfa-1  <->  Belt-07  (Iron delivery)")
        print(sep)
        print(
            f"  Ticks: {max_ticks}   Speed: {speed:.0f} t/s   "
            f"Window every ~300 ticks   Threshold: {Config.TRANSFER_WINDOW_THRESHOLD:.0f}j"
        )
        print(
            f"  Body sep: "
            f"{Config.ASTEROID_ORBITAL_RADIUS - Config.STATION_ORBITAL_RADIUS:.0f}j (min) - "
            f"{Config.ASTEROID_ORBITAL_RADIUS + Config.STATION_ORBITAL_RADIUS:.0f}j (max)   "
            f"Mk1 tank: {Config.DRONE_FUEL_CAPACITY:.0f}u   "
            f"fuel: {Config.FUEL_COST_PER_UNIT:.2f} cr/u"
        )
        print(
            f"  Docks -- "
            f"Alfa-1: {self._col(self.GRN, str(Config.STATION_DOCK_CAPACITY))} slots   "
            f"Belt-07: {self._col(self.YLW, str(Config.ASTEROID_DOCK_CAPACITY))} slot  "
            f"({self._col(self.RED, 'BOTTLENECK')} -- 2nd drone queues here)   "
            f"Idle drain: {self._col(self.ORG, f'{Config.IDLE_FUEL_RATE:.2f} fuel/tick')}"
        )
        print(f"{sep}\n")

    def print_tick(
        self,
        tick: int,
        world: WorldSimulator,
        reports: list[DroneTickReport],
    ) -> None:
        """
        Render one tick.  `reports` is ordered: Drone-A first, Drone-B second.
        Only prints blank separator lines after ticks that have script output or
        delivery events, keeping quiet ticks compact.
        """
        dist = world.get_distance()
        window_tag = (
            self._col(self.GRN, "OPEN  ")
            if world.is_transfer_window_open()
            else self._col(self.RED, "CLOSED")
        )

        # Dock occupancy indicators
        stn = world.station_docks
        ast = world.asteroid_docks
        stn_tag = self._col(
            self.RED if stn.is_full else self.GRN,
            f"Alfa-1:{stn.occupancy_str()}"
        )
        ast_tag = self._col(
            self.RED if ast.is_full else self.YLW,
            f"Belt-07:{ast.occupancy_str()}"
        )

        cred_str = self._col(self.YLW, f"{world.credits:>8.0f} cr")

        # -- World header line -------------------------------------------------
        print(
            f"{self._col(self.BOLD, f'[{tick:>5}]')}  "
            f"win:{window_tag}  dist:{dist:6.1f}j  "
            f"{stn_tag}  {ast_tag}  bal:{cred_str}"
        )

        # -- One line per drone ------------------------------------------------
        for r in reports:
            self._print_drone_line(r)

        # -- Script messages and deliveries ------------------------------------
        has_events = False
        for r in reports:
            label = self._col(self.DIM, f"[{r.drone.name}]")
            for msg in r.script_logs:
                print(f"         {label}[script] {msg}")
                has_events = True
            if r.delivery is not None:
                print(
                    f"         {label}"
                    f"{self._col(self.MAG + self.BOLD, '* DELIVERY')}  "
                    f"{r.delivery.cargo_units} units  "
                    f"+{r.delivery.credits_earned:.0f} cr  "
                    f"(trip #{r.drone.total_deliveries}  "
                    f"total: {r.drone.total_credits_earned:.0f} cr)"
                )
                has_events = True

        if has_events:
            print()

    def _print_drone_line(self, report: DroneTickReport) -> None:
        """Single-line status row for one drone."""
        drone = report.drone

        fuel_col = (
            self.RED if drone.fuel_percent < 25 else
            self.YLW if drone.fuel_percent < 60 else
            self.GRN
        )
        fuel_str = self._col(
            fuel_col, f"{drone.fuel:5.1f}/{Config.DRONE_FUEL_CAPACITY:.0f}"
        )

        name_str = self._col(self.BOLD, f"[{drone.name}]")

        if drone.state == DroneState.WAITING_FOR_DOCK:
            q = report.queue_position
            q_tag = f"(Queue:{q:>2})" if q > 0 else "(Queue: ?)"
            drain_tag = self._col(self.RED, f"(-{Config.IDLE_FUEL_RATE:.2f})")
            state_str = (
                self._col(self.ORG + self.BOLD, f"WAITING_FOR_DOCK {q_tag} ")
                + drain_tag
            )
            print(
                f"  {name_str}  {state_str}  "
                f"fuel:{fuel_str}  cargo:{drone.cargo:>2}/{Config.DRONE_CARGO_CAPACITY}"
            )

        elif drone.state == DroneState.STRANDED:
            state_str = self._col(self.RED + self.BOLD, f"{'STRANDED':<28}[DEAD]")
            print(
                f"  {name_str}  {state_str}  "
                f"fuel:{self._col(self.RED, '  0.0/'+str(int(Config.DRONE_FUEL_CAPACITY)))}  "
                f"cargo:{drone.cargo:>2}/{Config.DRONE_CARGO_CAPACITY}"
            )

        else:
            state_str = self._col(self.BLU, f"{drone.state.name:<36}")
            print(
                f"  {name_str}  {state_str}  "
                f"fuel:{fuel_str}  cargo:{drone.cargo:>2}/{Config.DRONE_CARGO_CAPACITY}"
            )

    def print_footer(
        self,
        tick: int,
        drones: list[Drone],
        world: WorldSimulator,
    ) -> None:
        sep = "=" * 72
        total_deliveries = sum(d.total_deliveries for d in drones)
        total_earned = sum(d.total_credits_earned for d in drones)

        print(f"\n{sep}")
        print(f"  Simulation finished at tick {tick}")
        print(f"  {'Drone':<14}  {'Deliveries':>10}  {'Earned':>10}  {'Fuel':>10}  {'Status':>10}")
        print(f"  {'-'*14}  {'-'*10}  {'-'*10}  {'-'*10}  {'-'*10}")
        for d in drones:
            status = (
                self._col(self.RED + self.BOLD, "STRANDED")
                if d.state == DroneState.STRANDED
                else self._col(self.GRN, "OK")
            )
            print(
                f"  {d.name:<14}  {d.total_deliveries:>10}  "
                f"{d.total_credits_earned:>9.0f}cr  "
                f"{d.fuel:>8.1f}u  {status:>10}"
            )
        print(f"  {'-'*14}  {'-'*10}  {'-'*10}  {'-'*10}  {'-'*10}")
        print(
            f"  {'FLEET TOTAL':<14}  {total_deliveries:>10}  "
            f"{total_earned:>9.0f}cr"
        )
        print(f"  Final balance  : {world.credits:.0f} cr")
        print(sep + "\n")


# ===============================================================================
#  MAIN SIMULATION LOOP
# ===============================================================================

def _get_queue_position(drone: Drone, world: WorldSimulator) -> int:
    """
    Return 1-indexed queue position for a WAITING_FOR_DOCK drone, or -1.
    Position 1 = front of queue (next to dock).
    """
    if drone.state != DroneState.WAITING_FOR_DOCK:
        return -1
    docks = (
        world.asteroid_docks
        if drone._waiting_at == "asteroid"
        else world.station_docks
    )
    return docks.queue_position(drone.name)


def run_simulation(
    max_ticks: int = Config.DEFAULT_MAX_TICKS,
    ticks_per_second: float = Config.DEFAULT_TICKS_PER_SECOND,
    use_color: bool = True,
) -> None:
    """
    Wire up all subsystems and run the main tick loop.

    Per-tick order:
      1. All player scripts  (read current state, issue commands)
      2. All drone physics   (execute movement, docking, loading)
      3. Render output
      4. World clock advance
      5. Real-time sleep
    """

    logger = ConsoleLogger(use_color=use_color)

    # -- Initialise world ------------------------------------------------------
    world = WorldSimulator()

    # -- Initialise fleet -------------------------------------------------------
    # Both drones start at the station; register them in the station docking port.
    start_pos = world.get_station_position()
    drones = [
        Drone(name="Drone-A", start_position=start_pos),
        Drone(name="Drone-B", start_position=start_pos),
    ]
    for d in drones:
        world.station_docks.try_dock(d.name)   # each gets a slot at startup

    # -- Initialise player scripts (one per drone) -----------------------------
    # To use real scripts later: LuaInterpreter(drone, world, path="script.lua")
    interpreters = [PlayerInterpreter(d, world) for d in drones]

    logger.print_header(max_ticks, ticks_per_second, len(drones), world)

    delay = 1.0 / ticks_per_second if ticks_per_second > 0 else 0.0

    try:
        for _ in range(max_ticks):

            # 1. All scripts run against the same world snapshot this tick.
            #    STRANDED drones still run the interpreter once so it can emit
            #    the one-shot "out of fuel" message, then go permanently quiet.
            for interp in interpreters:
                interp.tick(world.tick)

            # 2. All drone physics advance.
            deliveries: list[Optional[DeliveryRecord]] = [
                d.tick_update(world) for d in drones
            ]

            # 3. Render.
            reports = [
                DroneTickReport(
                    drone=drones[i],
                    script_logs=interpreters[i].flush_logs(),
                    delivery=deliveries[i],
                    queue_position=_get_queue_position(drones[i], world),
                )
                for i in range(len(drones))
            ]
            logger.print_tick(world.tick, world, reports)

            # 4. Advance clock.
            world.advance()

            # 5. Pace.
            if delay > 0:
                time.sleep(delay)

    except KeyboardInterrupt:
        print("\n  [Interrupted]")

    logger.print_footer(world.tick, drones, world)


# ===============================================================================
#  ENTRY POINT
# ===============================================================================

def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Space Transport -- headless CLI simulation prototype v0.3",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  python simulation.py                    # default 1500 ticks @ 20 t/s\n"
            "  python simulation.py --ticks 600        # 2 transfer windows\n"
            "  python simulation.py --speed 0          # unlimited speed\n"
            "  python simulation.py --speed 1          # slow motion\n"
            "  python simulation.py --no-color         # plain ASCII output\n"
        ),
    )
    parser.add_argument(
        "--ticks", type=int, default=Config.DEFAULT_MAX_TICKS,
        help=f"number of ticks to simulate (default: {Config.DEFAULT_MAX_TICKS})",
    )
    parser.add_argument(
        "--speed", type=float, default=Config.DEFAULT_TICKS_PER_SECOND,
        help=f"ticks per second, 0=unlimited (default: {Config.DEFAULT_TICKS_PER_SECOND})",
    )
    parser.add_argument(
        "--no-color", action="store_true",
        help="disable ANSI colour output",
    )
    return parser


if __name__ == "__main__":
    args = _build_arg_parser().parse_args()
    run_simulation(
        max_ticks=args.ticks,
        ticks_per_second=args.speed,
        use_color=not args.no_color,
    )
