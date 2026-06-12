# Space Transport — Game Design Plan

> Gra programistyczna, w której gracz pisze skrypty dla floty autonomicznych dronów górniczych i transportowych, zarządzając logistyką między asteroidami a stacjami orbitalnymi.

---

## Spis Treści

1. [Wizja i Ton](#1-wizja-i-ton)
2. [Model Świata](#2-model-świata)
3. [API Gracza](#3-api-gracza)
4. [Mechaniki Wyzwań](#4-mechaniki-wyzwań)
5. [Meta-Gra i Ograniczenia](#5-meta-gra-i-ograniczenia)
6. [Podłoże Techniczne](#6-podłoże-techniczne)
7. [Progression Loop](#7-progression-loop)
8. [Mapa Kamieni Milowych (MVP → Launch)](#8-mapa-kamieni-milowych)

---

## 1. Wizja i Ton

**Gatunek:** Idle/programming game z elementami sandboksa  
**Inspiracje:** *The Farmer Was Replaced*, *Bitburner*, *Shenzhen I/O*  
**Platforma docelowa:** PC (Steam)  
**Ton:** Hard sci-fi bez przesady — realistyczne problemy, uproszczona fizyka, profesjonalny interfejs w stylu terminala kosmicznego

### Unikalna propozycja wartości
Jedyna gra programistyczna, w której kod gracza walczy z prawami fizyki (ograniczone paliwo, okna orbitalne, opóźnienie sygnału). Asynchroniczność jest wbudowana w prawa świata, nie dodana sztucznie.

---

## 2. Model Świata

### 2.1 Geometria Orbit

| Parametr | Decyzja | Uzasadnienie |
|---|---|---|
| Kształt orbit | **Okrągłe (uproszczone)** | Ellipsy są zbyt trudne do oskryptowania przez gracza |
| Ruch ciał | **Deterministyczny, ciągły** | Każda pozycja przewidywalna przez funkcję `getPosition(body, tick)` |
| Zmienność odległości | **Tak** | Kluczowy problem optymalizacyjny — okna transferowe |

**Okno Transferowe (Transfer Window):**  
Odległość między ciałem A a B zmienia się cyklicznie. Gracz musi pisać kod, który wykrywa minimum dystansu i kolejkuje lot w tym momencie. To podstawowy "puzzle" wczesnej gry.

```
[Stacja Ziemia] ----300 jednostek---- [Asteroida Belt-07]
                        ↕ (co 400 ticków)
[Stacja Ziemia] ----80 jednostek----- [Asteroida Belt-07]  ← okno transferowe
```

### 2.2 Fizyka Lotu

- Drony poruszają się **ze stałą prędkością po wektorze prostym**
- Brak bezwładności, brak kontrolerów PID
- Koszt paliwa = `dystans × masa_ładunku × współczynnik_drona`
- Czas lotu = `dystans / prędkość_drona`

### 2.3 System Ticków

- Gra działa w **globalnych tickach** (domyślnie 1 tick = 1 sekunda realnego czasu, przyspieszany przez gracza)
- Kod gracza wykonuje się **raz na tick** w izolowanym sandboxie
- Ten sam skrypt + ten sam stan świata = **zawsze ten sam wynik** (determinizm)
- Gracz może ustawić prędkość symulacji: `1x`, `10x`, `100x`, `MAX`

---

## 3. API Gracza

### 3.1 Język Skryptowania

**Wybór: Lua (via MoonSharp)** — sprawdzony w grach (Roblox, World of Warcraft), lekki interpreter, łatwa ochrona przed nieskończonymi pętlami.

Alternatywa dla gracza niechcącego pisać kodu: **system bloczków wizualnych** kompilowany do tych samych instrukcji Lua.

---

### 3.2 Sensory (Pobieranie Danych)

```lua
-- Dane o ciałach niebieskich
orbit.getPosition("Belt-07")          -- zwraca {x, y}
orbit.getDistance("Earth", "Belt-07") -- zwraca liczbę jednostek
orbit.getTransferWindow("Earth", "Belt-07") -- zwraca tick następnego okna

-- Dane o własnym dronie
ship.getFuel()          -- aktualne paliwo (0.0 - 1.0)
ship.getCargo()         -- { item: "Iron", amount: 45 }
ship.getCargoSpace()    -- wolne miejsce w ładowni
ship.getPosition()      -- {x, y}
ship.getStatus()        -- "idle" | "moving" | "docking" | "loading"

-- Dane o stacjach i bazach
station.getInventory("Earth-Hub", "Iron")  -- ilość surowca w magazynie
station.getDockAvailable("Earth-Hub")      -- liczba wolnych doków
station.getBufferSpace("Earth-Hub")        -- miejsce w buforze przyjęć

-- Dane o innych dronach (jeśli odblokowany radar)
fleet.getStatus("drone-02")
fleet.getPosition("drone-02")
```

### 3.3 Akcje Wykonawcze

```lua
-- Ruch
ship.moveTo("Belt-07")              -- leci do ciała niebieskiego
ship.moveTo({x = 120, y = 340})     -- leci do współrzędnych

-- Ładunek
ship.load("Iron", 50)               -- ładuje 50 jednostek (blokuje na N ticków)
ship.unload("Iron", 50)             -- rozładowuje
ship.unloadAll()                    -- rozładowuje wszystko

-- Paliwo
ship.refuel()                       -- tankuje do pełna (blokuje)
ship.refuel(0.5)                    -- tankuje do 50%

-- Czas
ship.sleep(10)                      -- czeka 10 ticków
ship.sleepUntil(tick)               -- czeka do określonego ticku
```

### 3.4 System Eventów

Obok pętli `while true`, gracz może rejestrować **handlery eventów** — uczy lepszych wzorców, jest wydajniejszy obliczeniowo:

```lua
-- Rejestracja eventów (zamiast lub obok pętli)
function onDock(station_id)
    ship.unloadAll()
    ship.refuel()
end

function onInventoryFull()
    ship.moveTo("Earth-Hub")
end

function onLowFuel(level)
    if level < 0.2 then
        ship.moveTo(nearest.refuelStation())
    end
end

function onTransferWindowOpen(from, to)
    -- wyzwalane automatycznie przez system
    ship.moveTo(to)
end
```

---

## 4. Mechaniki Wyzwań

### 4.1 Zarządzanie Paliwem (Wczesna Gra)

**Zasada:**
```
koszt_paliwa = dystans × (masa_drona + masa_ładunku) × 0.01
```

**Problem dla gracza:** Czy lecieć teraz w połowie załadowanym (2× drożej na jednostkę towaru) czy czekać na pełny ładunek (ryzyko przepełnienia buforu stacji)?

Gracz musi napisać funkcję `isWorthFlying()` — pierwszy prawdziwy problem optymalizacyjny.

### 4.2 Wąskie Gardła i Deadlocki (Średnia Gra)

Stacja ma `N` doków. Gracz ma `M` dronów, gdzie `M > N`.

**Deadlock klasyczny:**
- Dron-01 czeka na dok A (zajęty przez Dron-02)
- Dron-02 czeka na rozładunek, ale bufor stacji jest pełny
- Bufor stacji jest pełny, bo Dron-01 nie może przywieźć towaru do przetworzenia

Gracz musi zaimplementować **kolejkę z priorytetem** i **timeout z wycofaniem**:

```lua
function tryDock(station, timeout)
    local waited = 0
    while station.getDockAvailable(station) == 0 do
        ship.sleep(1)
        waited = waited + 1
        if waited > timeout then
            return false  -- abort, szukaj alternatywy
        end
    end
    return true
end
```

### 4.3 Opóźnienie Sygnału — Signal Delay (Zaawansowana Gra)

**Mechanika:**
```
ping = dystans / SPEED_OF_LIGHT_UNITS
```

Komenda wysłana do drona przy Belt-07 dotrze za `ping` ticków. Gracz nie może mikrozarządzać — musi napisać **autonomiczny automat stanów** na samym dronie:

```lua
-- Kod działający NA dronie, nie z bazy
local state = "SEEK_ASTEROID"

function onTick()
    if state == "SEEK_ASTEROID" then
        local target = findNearestAsteroid()
        ship.moveTo(target)
        state = "MOVING_TO_MINE"

    elseif state == "MOVING_TO_MINE" then
        if ship.getStatus() == "idle" then
            ship.load("Iron", ship.getCargoSpace())
            state = "MINING"
        end

    elseif state == "MINING" then
        if ship.getCargoSpace() == 0 then
            ship.moveTo("Earth-Hub")
            state = "RETURNING"
        end
    end
end
```

---

## 5. Meta-Gra i Ograniczenia

### 5.1 Kredyty i Ekonomia

- Gracz zarabia kredyty za każdą dostarczoną partię surowców
- Ceny surowców zmieniają się dynamicznie (supply/demand) — kolejna warstwa optymalizacji
- Kredyty → upgrade'y sprzętu i odblokowanie nowych mechanik

### 5.2 Drzewo Ulepszeń

```
[KOMPUTER DRONA]
  Tier 1: 20 instrukcji/tick, 1 event handler
  Tier 2: 100 instrukcji/tick, 5 event handlers
  Tier 3: 500 instrukcji/tick, unlimited handlers, dostęp do fleet API

[RADAR]
  Tier 1: widzi własne ciało niebieskie
  Tier 2: widzi sąsiednie ciała (+1 hop)
  Tier 3: widzi flotę innych graczy (leaderboard)

[ŁADOWNIA]
  Tier 1: 50 jednostek
  Tier 2: 150 jednostek
  Tier 3: 500 jednostek + sortowanie automatyczne

[ZBIORNIK PALIWA]
  Tier 1: zasięg 200 jednostek
  Tier 2: zasięg 500 jednostek
  Tier 3: zasięg 1200 jednostek + w locie refuel od drona-cysterny

[MODUŁ PAMIĘCI (limit kodu)]
  Tier 1: 20 linijek kodu
  Tier 2: 100 linijek
  Tier 3: 500 linijek + import modułów
```

### 5.3 Instruction Budget (Ochrona przed infinite loop)

Każdy dron ma **budżet operacji na tick** równy jego Tier komputera. Jeśli kod przekroczy budżet:

```
[BŁĄD SYSTEMOWY - DRON-03]
Tick 4521: Przekroczono instruction budget (20/20).
Wykonanie przerwane. Dron przeszedł w tryb SAFE_IDLE.
Odblokuj lepszy komputer lub zoptymalizuj kod.
```

### 5.4 Leaderboard i O-Complexity

Globalny ranking pokazuje:
- Kredyty/tick (efektywność ekonomiczna)
- Średnie zużycie instrukcji/tick (efektywność kodu)
- Rekordy na konkretnych "mapach" (scenariuszach)

Najsilniejszy magnes dla programistów: **zobaczyć, że ktoś rozwiązał ten sam problem 3× taniej obliczeniowo.**

---

## 6. Podłoże Techniczne

### 6.1 Stack Technologiczny

| Warstwa | Technologia | Powód |
|---|---|---|
| Silnik | **Unity 2D** | Ogromne community, dobry performance dla 2D idle |
| Interpreter | **MoonSharp (Lua)** | Sprawdzony, sandboxowalny, łatwa integracja z C# |
| Baza danych | **SQLite (lokalnie)** | Save game, statystyki, leaderboard offline |
| Backend (leaderboard) | **Supabase** | Bezpłatny tier, real-time, łatwe REST API |
| UI | **UI Toolkit (Unity)** | Nowoczesny, responsywny, stylizable |

### 6.2 Architektura Silnika Gry

```
GameLoop (MonoBehaviour)
│
├── WorldSimulator          ← liczy pozycje orbit, dystanse co tick
│   └── OrbitSystem
│
├── FleetManager            ← zarządza stanem wszystkich dronów
│   └── DroneAgent[]
│       ├── ScriptRunner    ← MoonSharp sandbox, instruction budget
│       ├── StateMachine    ← idle/moving/docking/loading
│       └── EventBus        ← emituje onDock, onLowFuel, etc.
│
├── StationManager          ← magazyny, doki, bufory
│
├── EconomySystem           ← ceny surowców, kredyty
│
└── UIController
    ├── CodeEditor          ← Monaco Editor (via WebView) lub custom
    ├── StarMap             ← wizualizacja orbit i dronów
    └── LogConsole          ← output błędów i eventów
```

### 6.3 Sandbox i Bezpieczeństwo Kodu Gracza

```csharp
// Przykład uruchomienia skryptu w MoonSharp z instruction budget
var script = new Script(CoreModules.Basic | CoreModules.Math | CoreModules.Table);
script.Options.DebugPrint = (s) => gameConsole.Log(s);

// Rejestracja API drona
script.Globals["ship"] = new ShipAPI(drone);
script.Globals["orbit"] = new OrbitAPI(worldSim);
script.Globals["station"] = new StationAPI(stationManager);

// Instruction budget — przerwij po N operacjach
int instructionCount = 0;
script.Options.CheckThreadAccess = false;
// ... hook na każdą instrukcję Lua

try {
    script.DoString(playerCode);
} catch (ScriptRuntimeException e) {
    drone.SetError($"Błąd skryptu: {e.DecoratedMessage}");
}
```

### 6.4 Ochrona przed Infinite Loop

Każdy tick `ScriptRunner` resetuje licznik instrukcji. Jeśli podczas wykonania skryptu licznik przekroczy `drone.InstructionBudget`, rzucany jest wyjątek `InstructionBudgetExceededException`. Dron przechodzi w `SAFE_IDLE` i wyświetla komunikat w konsoli gracza.

---

## 7. Progression Loop

```
TICK 1-500 (Tutorial)
│  Jeden dron. Jedna asteroida. Jedna stacja.
│  Naucz się: moveTo, load, unload, refuel
│  Problem: napisz pętlę, która nieprzerwanie wozi Iron z Belt-01 do Earth-Hub
│
├── TICK 500-5000 (Wczesna Gra)
│   Odblokujesz 3 drony. Pojawia się 2. asteroida.
│   Problem: koordynacja dronów, kolejka do 2 doków
│   Nowe API: fleet.getStatus(), station.getDockAvailable()
│   Unlock: Tier 2 komputer, Tier 2 ładownia
│
├── TICK 5000-50000 (Średnia Gra)
│   Cały Belt Asteroids (10 asteroidów). Dwie stacje orbitalne.
│   Problem: okna transferowe, ceny dynamiczne, deadlocki
│   Nowe API: orbit.getTransferWindow(), onTransferWindowOpen()
│   Unlock: Radar Tier 2, Fleet Manager
│
├── TICK 50000-500000 (Późna Gra)
│   Odległe asteroidy — włącza się Signal Delay.
│   Problem: autonomiczne automaty stanów na dronach
│   Nowe API: pełny event system, import modułów
│   Unlock: Moduł Pamięci Tier 3, drony-cysterny
│
└── ENDGAME (Prestige / Competitive)
    Własna "mapa" do opublikowania. Leaderboard globalny.
    Wyzwanie: dostarcz X surowców w Y ticków przy minimalnym
    zużyciu instrukcji. Kod innych graczy jako benchmark.
```

---

## 8. Mapa Kamieni Milowych

### Faza 0 — Prototyp Techniczny (4 tygodnie)
- [ ] Działający system ticków w Unity
- [ ] MoonSharp zintegrowany z instruction budget
- [ ] 1 dron, 1 asteroida, 1 stacja — cały cykl load/move/unload
- [ ] Podstawowe API: `ship.moveTo`, `ship.load`, `ship.unload`, `ship.sleep`
- [ ] Prosty log konsoli z błędami skryptu

### Faza 1 — Core Gameplay Loop (8 tygodni)
- [ ] System orbit z ruchomymi ciałami i kalkulacją dystansu
- [ ] Ekonomia: kredyty, ceny surowców, zakup upgrade'ów
- [ ] 3 drony z koordynacją i systemem doków
- [ ] UI: edytor kodu (Monaco WebView), mapa gwiezdna, panel drona
- [ ] Tutorial: 5 prowadzonych misji

### Faza 2 — Depth & Challenge (8 tygodni)
- [ ] Okna transferowe i API `orbit.getTransferWindow()`
- [ ] System eventów (`onDock`, `onLowFuel`, `onInventoryFull`)
- [ ] Deadlock scenarios jako wbudowane wyzwania
- [ ] Drzewo ulepszeń (Tier 1-3 dla wszystkich modułów)
- [ ] Save/Load systemu gry

### Faza 3 — Late Game & Polish (6 tygodni)
- [ ] Signal Delay dla odległych asteroid
- [ ] Autonomiczne automaty stanów — scenariusze tutorialowe
- [ ] Import modułów kodu (biblioteki gracza)
- [ ] Leaderboard lokalny + podstawowy online (Supabase)
- [ ] Balancing ekonomii

### Faza 4 — Steam Early Access (4 tygodnie)
- [ ] Steam SDK integracja (Achievements, Cloud Save)
- [ ] Globalny leaderboard z O-complexity scoringiem
- [ ] System "map" — gracz może tworzyć i udostępniać scenariusze
- [ ] Trailer i materiały marketingowe
- [ ] Beta testy z ~50 graczami-programistami

---

## Słownik Pojęć Gry

| Termin w grze | Odpowiednik techniczny |
|---|---|
| Instruction Budget | Limit operacji CPU na tick |
| Transfer Window | Minimalna odległość w cyklu orbitalnym |
| Signal Delay / Ping | Asynchroniczna komunikacja z opóźnieniem |
| Deadlock | Klasyczny deadlock z teorii systemów operacyjnych |
| Safe Idle | Graceful degradation po błędzie skryptu |
| Tick | Krok symulacji deterministycznej |
| Event Handler | Callback/listener w programowaniu zdarzeniowym |
