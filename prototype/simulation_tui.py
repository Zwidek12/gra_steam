"""
==========================================================================
  SPACE TRANSPORT  --  Terminal UI  v1.0
  Rich-powered full-screen dashboard for the simulation backend.
==========================================================================

  All game logic lives in simulation.py (untouched).
  This file is a pure *presentation layer* -- it imports the backend and
  replaces ConsoleLogger with a Rich Live layout.

  Dashboard layout
  ----------------
    ┌── HEADER ─────────────────────────────────────────────────────────┐
    │  tick | window status | distance | docks | credits balance        │
    ├── RADAR ──────────────┬── DRONE STATUS ────┬── SYSTEM LOG ────────┤
    │  ASCII orbital map    │  progress bars per  │  rolling event log   │
    │  showing orbits,      │  drone: fuel, cargo │  with tick stamps    │
    │  bodies, drones       │  state + colour     │  and delivery alerts │
    └───────────────────────┴─────────────────────┴──────────────────────┘

  Usage
  -----
    pip install rich
    python simulation_tui.py [--ticks N] [--speed S]

  Hotkeys during simulation: Ctrl+C  ->  stops and prints fleet summary.
==========================================================================
"""

from __future__ import annotations

import argparse
import math
import time
from collections import deque
from typing import Optional

from rich import box
from rich.console import Console, Group
from rich.layout import Layout
from rich.live import Live
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

# ── import the entire backend from simulation.py (no modifications there) ──
from simulation import (
    Config,
    DeliveryRecord,
    Drone,
    DroneState,
    DroneTickReport,
    PlayerInterpreter,
    WorldSimulator,
    _get_queue_position,
)


# ==============================================================================
#  DISPLAY CONSTANTS
# ==============================================================================

RADAR_W: int = 54          # character columns for the orbital map
RADAR_H: int = 24          # character rows
# World-space extent shown on the radar (adds a margin around the outer orbit)
RADAR_RANGE: float = Config.ASTEROID_ORBITAL_RADIUS + 40.0
LOG_MAX_LINES: int = 20    # visible lines in the rolling event log

# Per-drone display colours used consistently across all panels
DRONE_COLORS: list[str] = ["bright_cyan", "bright_magenta"]
DRONE_CHARS: list[str] = ["A", "B"]    # characters on the radar map

# State -> (label string, Rich style)
STATE_STYLE: dict[DroneState, tuple[str, str]] = {
    DroneState.DOCKED_AT_STATION:  ("DOCKED  / ALFA-1 ", "bold green"),
    DroneState.FLYING_TO_ASTEROID: ("OUTBOUND          ", "bold blue"),
    DroneState.FLYING_TO_STATION:  ("INBOUND           ", "bold cyan"),
    DroneState.DOCKED_AT_ASTEROID: ("DOCKED  / BELT-07 ", "bold green"),
    DroneState.LOADING:            ("LOADING ...       ", "bold yellow"),
    DroneState.WAITING_FOR_DOCK:   ("QUEUED  [!!]      ", "bold red"),
    DroneState.STRANDED:           ("STRANDED          ", "bold white on red"),
    DroneState.IDLE:               ("IDLE              ", "dim white"),
}


# ==============================================================================
#  HELPER RENDERERS  (pure functions; no side effects)
# ==============================================================================

def _fuel_bar(fuel: float, capacity: float, width: int = 18) -> Text:
    """Coloured progress bar for drone fuel level."""
    pct = max(0.0, fuel / capacity) if capacity else 0.0
    filled = int(round(pct * width))
    bar = "\u2588" * filled + "\u2591" * (width - filled)   # █ / ░
    color = "bright_green" if pct > 0.60 else "yellow" if pct > 0.25 else "bright_red"
    t = Text()
    t.append("[", style="dim")
    t.append(bar, style=color)
    t.append("] ", style="dim")
    t.append(f"{fuel:5.1f}/{capacity:.0f}", style="dim white")
    return t


def _cargo_bar(cargo: int, capacity: int, width: int = 18) -> Text:
    """Coloured progress bar for drone cargo hold."""
    pct = cargo / capacity if capacity else 0.0
    filled = int(round(pct * width))
    bar = "\u2588" * filled + "\u2591" * (width - filled)
    color = "bright_yellow" if pct > 0 else "dim"
    t = Text()
    t.append("[", style="dim")
    t.append(bar, style=color)
    t.append("] ", style="dim")
    t.append(f"{cargo:2}/{capacity}", style="dim white")
    return t


def _world_to_grid(wx: float, wy: float) -> tuple[int, int]:
    """Convert world-space coordinates to radar grid (col, row)."""
    col = int((wx + RADAR_RANGE) / (2.0 * RADAR_RANGE) * (RADAR_W - 1))
    # y-axis is flipped: positive y is up in world-space but down in grid-space
    row = int((-wy + RADAR_RANGE) / (2.0 * RADAR_RANGE) * (RADAR_H - 1))
    return max(0, min(RADAR_W - 1, col)), max(0, min(RADAR_H - 1, row))


# ==============================================================================
#  PANEL BUILDERS  (called once per tick inside build_layout())
# ==============================================================================

def build_radar(world: WorldSimulator, drones: list[Drone]) -> Panel:
    """
    Render the orbital map as a 2-D ASCII grid.

    Characters used:
      :   orbit ring (dim)
      +   origin / barycentre
      S   Station Alfa-1 (green)
      *   Asteroid Belt-07 (yellow)
      A   Drone-A (cyan)
      B   Drone-B (magenta)
    """
    # Allocate the two grids: characters and Rich styles
    chars:  list[list[str]] = [["." for _ in range(RADAR_W)] for _ in range(RADAR_H)]
    styles: list[list[str]] = [["dim" for _ in range(RADAR_W)] for _ in range(RADAR_H)]

    # Draw orbit rings using parametric circles; step every 3 degrees
    for deg in range(0, 360, 3):
        rad = math.radians(deg)
        for radius in (Config.STATION_ORBITAL_RADIUS, Config.ASTEROID_ORBITAL_RADIUS):
            cx, cy = _world_to_grid(radius * math.cos(rad), radius * math.sin(rad))
            if chars[cy][cx] == ".":
                chars[cy][cx] = ":"
                styles[cy][cx] = "dim white"

    # Origin cross
    ox, oy = _world_to_grid(0.0, 0.0)
    chars[oy][ox] = "+"
    styles[oy][ox] = "dim white"

    # Celestial bodies
    s_pos = world.get_station_position()
    a_pos = world.get_asteroid_position()
    sx, sy = _world_to_grid(s_pos.x, s_pos.y)
    ax, ay = _world_to_grid(a_pos.x, a_pos.y)
    chars[sy][sx] = "S"
    styles[sy][sx] = "bold bright_green"
    chars[ay][ax] = "*"
    styles[ay][ax] = "bold bright_yellow"

    # Drones (rendered last so they overwrite bodies if co-located)
    for i, drone in enumerate(drones):
        dx, dy = _world_to_grid(drone.position.x, drone.position.y)
        chars[dy][dx] = DRONE_CHARS[i]
        if drone.state in (DroneState.STRANDED, DroneState.WAITING_FOR_DOCK):
            styles[dy][dx] = "bold red"
        else:
            styles[dy][dx] = f"bold {DRONE_COLORS[i]}"

    # Assemble into a single Rich Text object
    grid_text = Text()
    for row in range(RADAR_H):
        for col in range(RADAR_W):
            grid_text.append(chars[row][col], style=styles[row][col])
        if row < RADAR_H - 1:
            grid_text.append("\n")

    # Legend line below the map
    legend = Text()
    legend.append("S", style="bold bright_green")
    legend.append(" Alfa-1   ", style="dim")
    legend.append("*", style="bold bright_yellow")
    legend.append(" Belt-07   ", style="dim")
    for i, d in enumerate(drones):
        legend.append(DRONE_CHARS[i], style=DRONE_COLORS[i])
        legend.append(f" {d.name}   ", style="dim")

    return Panel(
        Group(grid_text, Text(""), legend),
        title="[bold white]ORBITAL RADAR[/bold white]",
        border_style="bright_black",
        padding=(0, 1),
    )


def build_status(
    drones: list[Drone],
    world: WorldSimulator,
) -> Panel:
    """
    Per-drone dashboard: state label, fuel bar, cargo bar, position, stats.
    """
    table = Table(box=None, show_header=False, padding=(0, 1), expand=True)
    table.add_column("key", style="dim white", no_wrap=True, min_width=5)
    table.add_column("value", no_wrap=False)

    for i, drone in enumerate(drones):
        label, state_style = STATE_STYLE.get(drone.state, (drone.state.name, "white"))
        drone_color = DRONE_COLORS[i]

        # ── drone name + state ────────────────────────────────────────────────
        name_text = Text(f" {drone.name} ", style=f"bold {drone_color} on black")
        state_text = Text(label.strip(), style=state_style)

        if drone.state == DroneState.WAITING_FOR_DOCK:
            qpos = _get_queue_position(drone, world)
            if qpos > 0:
                state_text.append(f"  Q:{qpos}", style="bold red")

        table.add_row(name_text, state_text)

        # ── fuel bar (with idle-drain indicator when queued) ──────────────────
        fuel_text = _fuel_bar(drone.fuel, Config.DRONE_FUEL_CAPACITY)
        if drone.state == DroneState.WAITING_FOR_DOCK:
            fuel_text.append(f"  (-{Config.IDLE_FUEL_RATE:.2f}/t)", style="bold red")
        table.add_row(Text("FUEL", style="dim"), fuel_text)

        # ── cargo bar ─────────────────────────────────────────────────────────
        table.add_row(
            Text("CRGO", style="dim"),
            _cargo_bar(drone.cargo, Config.DRONE_CARGO_CAPACITY),
        )

        # ── position ──────────────────────────────────────────────────────────
        p = drone.position
        table.add_row(
            Text("POS ", style="dim"),
            Text(f"({p.x:+7.1f}, {p.y:+7.1f})", style="dim white"),
        )

        # ── lifetime stats ────────────────────────────────────────────────────
        table.add_row(
            Text("DLVR", style="dim"),
            Text(
                f"{drone.total_deliveries} trips  |  "
                f"{drone.total_credits_earned:,.0f} cr earned",
                style="dim white",
            ),
        )

        # separator between drones
        if i < len(drones) - 1:
            table.add_row(Text(""), Text("\u2500" * 30, style="dim bright_black"))

    return Panel(
        table,
        title="[bold white]DRONE STATUS[/bold white]",
        border_style="bright_black",
    )


def build_log(log_lines: deque[Text]) -> Panel:
    """Rolling system event log, showing the most recent LOG_MAX_LINES entries."""
    visible = list(log_lines)[-LOG_MAX_LINES:]
    # Pad top so the panel stays a fixed height and lines appear at the bottom
    while len(visible) < LOG_MAX_LINES:
        visible.insert(0, Text(""))
    return Panel(
        Group(*visible),
        title="[bold white]SYSTEM LOG[/bold white]",
        border_style="bright_black",
    )


def build_header(tick: int, world: WorldSimulator, max_ticks: int) -> Panel:
    """Single-row header bar with all key simulation metrics."""
    t = Text()

    # Title
    t.append("SPACE TRANSPORT", style="bold bright_cyan")
    t.append("  v0.3", style="dim")
    t.append("   |   ", style="dim bright_black")

    # Tick counter
    t.append("TICK ", style="dim")
    t.append(f"{tick:>5}", style="bold white")
    t.append(f" / {max_ticks}", style="dim")
    t.append("   |   ", style="dim bright_black")

    # Transfer window
    if world.is_transfer_window_open():
        t.append("WIN ", style="dim")
        t.append("[ OPEN ]", style="bold bright_green")
    else:
        eta = world.eta_to_next_window()
        eta_str = f"{eta:>4}t" if eta >= 0 else "  ??t"
        t.append("WIN ", style="dim")
        t.append("[CLOSED]", style="dim red")
        t.append(f"  ETA {eta_str}", style="yellow")

    t.append("   |   ", style="dim bright_black")

    # Distance
    dist = world.get_distance()
    threshold = Config.TRANSFER_WINDOW_THRESHOLD
    dist_style = "bright_green" if dist <= threshold else "white"
    t.append("DIST ", style="dim")
    t.append(f"{dist:6.1f}j", style=dist_style)
    t.append("   |   ", style="dim bright_black")

    # Docks
    stn = world.station_docks
    ast = world.asteroid_docks
    t.append("ALFA-1 ", style="dim")
    t.append(stn.occupancy_str(), style="bright_red" if stn.is_full else "bright_green")
    t.append("  BELT-07 ", style="dim")
    t.append(ast.occupancy_str(), style="bright_red" if ast.is_full else "bright_yellow")
    t.append("   |   ", style="dim bright_black")

    # Credit balance
    t.append("BAL ", style="dim")
    t.append(f"{world.credits:>10,.0f} cr", style="bold bright_yellow")

    return Panel(t, border_style="bright_cyan", box=box.MINIMAL, padding=(0, 1))


# ==============================================================================
#  LOG EVENT FORMATTERS
# ==============================================================================

def _log_script(tick: int, drone_name: str, msg: str, color: str) -> Text:
    t = Text()
    t.append(f"[{tick:>5}] ", style="dim bright_black")
    t.append(f"{drone_name:<9}", style=f"bold {color}")
    t.append(f" {msg}", style="white")
    return t


def _log_delivery(tick: int, record: DeliveryRecord, color: str) -> Text:
    t = Text()
    t.append(f"[{tick:>5}] ", style="dim bright_black")
    t.append("\u2605 DELIVERY  ", style="bold bright_yellow")    # ★
    t.append(f"{record.drone_name:<9}", style=f"bold {color}")
    t.append(f" {record.cargo_units} units", style="white")
    t.append(f"  +{record.credits_earned:,.0f} cr", style="bold bright_green")
    return t


def _log_stranded(tick: int, drone_name: str) -> Text:
    t = Text()
    t.append(f"[{tick:>5}] ", style="dim bright_black")
    t.append("! STRANDED  ", style="bold white on red")
    t.append(f"{drone_name}  OUT OF FUEL -- permanently grounded", style="bold red")
    return t


# ==============================================================================
#  MAIN SIMULATION LOOP
# ==============================================================================

def run_tui(
    max_ticks: int = Config.DEFAULT_MAX_TICKS,
    ticks_per_second: float = Config.DEFAULT_TICKS_PER_SECOND,
) -> None:
    """
    Full-screen TUI simulation loop.

    Ctrl+C at any time stops the simulation cleanly and prints a fleet summary.
    """
    console = Console()
    event_log: deque[Text] = deque(maxlen=500)

    # ── setup world & fleet ───────────────────────────────────────────────────
    world = WorldSimulator()
    start_pos = world.get_station_position()
    drones: list[Drone] = [
        Drone(name="Drone-A", start_position=start_pos),
        Drone(name="Drone-B", start_position=start_pos),
    ]
    for d in drones:
        world.station_docks.try_dock(d.name)

    interpreters: list[PlayerInterpreter] = [
        PlayerInterpreter(d, world) for d in drones
    ]

    delay = 1.0 / ticks_per_second if ticks_per_second > 0 else 0.0
    refresh_fps = max(ticks_per_second, 10.0) if ticks_per_second > 0 else 30.0

    def build_layout() -> Layout:
        """Assemble the Rich layout for the current simulation state."""
        layout = Layout()
        layout.split_column(
            Layout(name="header", size=3),
            Layout(name="body"),
        )
        layout["body"].split_row(
            Layout(name="radar", ratio=5),
            Layout(name="status", ratio=4),
            Layout(name="log", ratio=6),
        )
        layout["header"].update(build_header(world.tick, world, max_ticks))
        layout["radar"].update(build_radar(world, drones))
        layout["status"].update(build_status(drones, world))
        layout["log"].update(build_log(event_log))
        return layout

    # ── main tick loop ────────────────────────────────────────────────────────
    try:
        with Live(
            build_layout(),
            console=console,
            refresh_per_second=refresh_fps,
            screen=True,        # full alternate-screen buffer: clean teardown
        ) as live:
            for _ in range(max_ticks):

                # 1. Scripts run first (read-only world state -> issue commands)
                for interp in interpreters:
                    interp.tick(world.tick)

                # 2. Physics update for each drone; collect optional delivery records
                deliveries: list[Optional[DeliveryRecord]] = [
                    d.tick_update(world) for d in drones
                ]

                # 3. Flush script logs and append to event log
                for i, interp in enumerate(interpreters):
                    color = DRONE_COLORS[i]
                    for msg in interp.flush_logs():
                        if "STRANDED" in msg or "OUT OF FUEL" in msg:
                            event_log.append(_log_stranded(world.tick, drones[i].name))
                        else:
                            event_log.append(
                                _log_script(world.tick, drones[i].name, msg, color)
                            )
                    if deliveries[i] is not None:
                        event_log.append(
                            _log_delivery(world.tick, deliveries[i], color)  # type: ignore[arg-type]
                        )

                # 4. Push the updated layout to the terminal
                live.update(build_layout())

                # 5. Advance the world clock
                world.advance()

                # 6. Real-time pacing
                if delay > 0:
                    time.sleep(delay)

    except KeyboardInterrupt:
        pass

    # ── fleet summary (printed to normal screen after Live exits) ─────────────
    console.print()
    console.rule("[bold bright_cyan]SIMULATION COMPLETE[/bold bright_cyan]")
    console.print()

    summary = Table(
        title="Fleet Summary",
        box=box.ROUNDED,
        border_style="bright_cyan",
        show_lines=True,
    )
    summary.add_column("Drone",      style="bold",         no_wrap=True)
    summary.add_column("Deliveries", justify="right")
    summary.add_column("Earned",     justify="right")
    summary.add_column("Fuel left",  justify="right")
    summary.add_column("Status",     justify="center")

    total_del = 0
    total_earn = 0.0
    for i, d in enumerate(drones):
        status = (
            Text("STRANDED", style="bold red")
            if d.state == DroneState.STRANDED
            else Text("OK", style="bold green")
        )
        summary.add_row(
            Text(d.name, style=DRONE_COLORS[i]),
            str(d.total_deliveries),
            f"{d.total_credits_earned:,.0f} cr",
            f"{d.fuel:.1f} u",
            status,
        )
        total_del  += d.total_deliveries
        total_earn += d.total_credits_earned

    summary.add_row(
        Text("FLEET TOTAL", style="bold white"),
        str(total_del),
        f"{total_earn:,.0f} cr",
        "",
        Text(""),
    )

    console.print(summary)
    console.print(
        f"\n[dim]Final shared balance: "
        f"[bold bright_yellow]{world.credits:,.0f} cr[/bold bright_yellow][/dim]"
    )
    console.print()


# ==============================================================================
#  ENTRY POINT
# ==============================================================================

def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description=(
            "Space Transport -- TUI v1.0  |  requires: pip install rich\n"
            "Full-screen operator dashboard for the Space Transport prototype."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument(
        "--ticks", type=int, default=Config.DEFAULT_MAX_TICKS,
        help=f"Number of ticks to simulate (default: {Config.DEFAULT_MAX_TICKS})",
    )
    p.add_argument(
        "--speed", type=float, default=Config.DEFAULT_TICKS_PER_SECOND,
        help=(
            f"Ticks per second (default: {Config.DEFAULT_TICKS_PER_SECOND})  "
            "Use 0 for max speed."
        ),
    )
    return p


if __name__ == "__main__":
    args = _build_parser().parse_args()
    run_tui(max_ticks=args.ticks, ticks_per_second=args.speed)
