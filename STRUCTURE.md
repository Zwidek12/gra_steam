# Space Transport — Pełna Struktura Gry
> Cel: 10–15h angażującej rozgrywki. Steam release. Solo dev.

---

## SPIS TREŚCI
1. [Pętle Rozgrywki (Gameplay Loops)](#1-pętle-rozgrywki)
2. [Mapa Zawartości — 10–15h](#2-mapa-zawartości)
3. [Drzewo Ulepszeń (Tech Tree)](#3-drzewo-ulepszeń)
4. [Surowce i Ekonomia](#4-surowce-i-ekonomia)
5. [Flota i Role Dronów](#5-flota-i-role-dronów)
6. [Mechaniki Wyzwań](#6-mechaniki-wyzwań)
7. [System Misji i Kontraktów](#7-system-misji-i-kontraktów)
8. [Mapa Świata — Sektory](#8-mapa-świata--sektory)
9. [Architektura Kodu](#9-architektura-kodu)
10. [Steam — Wymagania i Osiągnięcia](#10-steam--wymagania-i-osiągnięcia)
11. [Harmonogram Produkcji](#11-harmonogram-produkcji)

---

## 1. Pętle Rozgrywki

### Mikro-pętla (co tick)
```
Dron wykonuje skrypt → zmienia stan świata → gracz widzi efekt → poprawia skrypt
```

### Mezo-pętla (co kilka minut)
```
Kontrakt zlecony → flota realizuje dostawę → kredyty → zakup ulepszenia → nowa mechanika dostępna
```

### Makro-pętla (sesja 30–60 min)
```
Odblokuj nowy sektor → nowe problemy do rozwiązania → optymalizuj skrypty → zrealizuj kampanię sektora
```

---

## 2. Mapa Zawartości

### AKT I — Narodziny Floty (ok. 2–3h)
Gracz zaczyna z jednym dronem i jedną asteroidą. Uczy się podstaw API.

| Poziom | Odblokowane mechaniki | Wyzwanie |
|---|---|---|
| 1 | `ship.moveTo`, `ship.load`, `ship.unload` | Napisz nieskończoną pętlę dostaw Iron |
| 2 | `ship.getFuel`, `ship.refuel` | Dron wraca po paliwo zanim zabraknie |
| 3 | `ship.getCargoSpace` | Optymalizuj — kiedy lecieć w pełni załadowanym? |
| 4 | 2. dron, 2. asteroida | Koordynacja: 2 drony, 1 stacja |
| 5 | `station.getDockAvailable` | Kolejka do doku — unikaj deadlocku |

**Nagroda za ukończenie Aktu I:** Odblokowanie Sektora Beta + Tier 2 komputer

---

### AKT II — Sieć Dystrybucji (ok. 3–4h)
Gracz zarządza siecią 5–10 dronów między wieloma ciałami.

| Poziom | Odblokowane mechaniki | Wyzwanie |
|---|---|---|
| 6 | Orbity (ciała poruszają się) | Przelicz trasę zanim polecisz |
| 7 | `orbit.getTransferWindow` | Poczekaj na okno transferowe, oszczędź 40% paliwa |
| 8 | System Eventów (`onDock`, `onLowFuel`) | Refaktoryzacja: zamień pętlę while na eventy |
| 9 | 2. stacja, rynek surowców | Sprzedaj Iron tam, gdzie cena wyższa |
| 10 | `fleet.getStatus` | Dron-manager: przydzielaj zadania całej flocie |
| 11 | Dynamiczne ceny | Arbitraż — skrypt wykrywający najlepszy moment sprzedaży |
| 12 | Stacja przetwórcza | Iron + Coal → Steel (multi-step produkcja) |

**Nagroda za ukończenie Aktu II:** Sektor Gamma (pas asteroid) + Tier 3 komponenty

---

### AKT III — Głęboki Kosmos (ok. 3–4h)
Odległe asteroidy, signal delay, autonomiczne drony.

| Poziom | Odblokowane mechaniki | Wyzwanie |
|---|---|---|
| 13 | Signal Delay (ping > 0) | Dron musi działać autonomicznie — napisz state machine |
| 14 | Drony-cysterny (fuel depot) | Sieć tankowania w głębokim kosmosie |
| 15 | Awarie sprzętu (random failures) | Detekcja błędów i wysłanie drona naprawczego |
| 16 | Surowce rzadkie (Platinum, Xenon) | Optymalizacja trasy wielostopniowej |
| 17 | Import modułów Lua | Stwórz bibliotekę funkcji wielokrotnego użytku |
| 18 | Fabryka orbitalna | Multi-dronowy pipeline produkcyjny |

**Nagroda za ukończenie Aktu III:** Sektor Delta (strefa anomalii) + Tier 4 sprzęt

---

### AKT IV — Dominacja Korporacyjna (ok. 2–3h)
Konkurencja z AI-korporacjami, kontrakty czasowe, leaderboard.

| Poziom | Odblokowane mechaniki | Wyzwanie |
|---|---|---|
| 19 | Konkurujące AI (NPC-korporacje) | Zdobądź kontrakt szybciej niż rywal |
| 20 | Ograniczone zasoby (wyczerpywanie się asteroid) | Przebranżowienie floty w locie |
| 21 | Mega-kontrakt (dostarczenie X surowców w Y ticków) | Finalne wyzwanie optymalizacyjne |

---

### ENDGAME — Content po ukończeniu kampanii (2–3h+)
- **Challenge Mode:** 15 scenariuszy z rankingiem (Bronze / Silver / Gold / Dev)
- **Sandbox Mode:** Własna mapa, dowolne parametry
- **Community Maps:** Gracz tworzy i udostępnia scenariusze
- **Weekly Challenge:** Rotacyjne wyzwanie z globalnym leaderboardem

---

## 3. Drzewo Ulepszeń

### Gałąź: PROCESOR (Instruction Budget)
```
[Procesor Mk1]          20 instr/tick
      ↓ 500 cr
[Procesor Mk2]         100 instr/tick  +  5 event handlerów
      ↓ 2000 cr
[Procesor Mk3]         500 instr/tick  +  import modułów
      ↓ 8000 cr
[Procesor Mk4 "Kwant"] 2000 instr/tick +  wielowątkowe wykonanie (fleet API)
```

### Gałąź: ŁADOWNIA (Cargo)
```
[Ładownia Mk1]    50 jednostek
      ↓ 300 cr
[Ładownia Mk2]   150 jednostek
      ↓ 1200 cr
[Ładownia Mk3]   500 jednostek  +  auto-sortowanie ładunku
      ↓ 5000 cr
[Ładownia Mk4]  1500 jednostek  +  przetwarzanie w locie (smelter)
```

### Gałąź: ZBIORNIK PALIWA (Fuel)
```
[Zbiornik Mk1]   zasięg 200 j.
      ↓ 400 cr
[Zbiornik Mk2]   zasięg 500 j.   +  efektywność +20%
      ↓ 1500 cr
[Zbiornik Mk3]   zasięg 1200 j.  +  odbiór paliwa od cysterny w locie
      ↓ 6000 cr
[Zbiornik Mk4]   zasięg 3000 j.  +  fotowoltaika (pasywne ładowanie)
```

### Gałąź: RADAR (Sensoryka)
```
[Radar Mk1]   widzi własne ciało niebieskie
      ↓ 600 cr
[Radar Mk2]   widzi sąsiednie ciała (+1 hop)  +  API orbit.*
      ↓ 2500 cr
[Radar Mk3]   widzi cały sektor  +  API fleet.*  +  śledzenie cen
      ↓ 9000 cr
[Radar Mk4]   widzi sektory sąsiednie  +  antycypacja ruchu NPC
```

### Gałąź: MODUŁ PAMIĘCI (Limit kodu)
```
[RAM Mk1]     20 linii kodu
      ↓ 200 cr
[RAM Mk2]    100 linii kodu
      ↓ 1000 cr
[RAM Mk3]    500 linii kodu  +  import plików .lua
      ↓ 4000 cr
[RAM Mk4]  nieograniczony  +  debugger in-game
```

### Gałąź: KADŁUB (Typ drona)
```
[Dron Kurierski]   szybki, mała ładownia    (domyślny)
[Dron Górniczy]    wolny, duża ładownia     (odblokowanie: Akt II)
[Dron Cysterna]    tylko paliwo, ogromny zasięg  (odblokowanie: Akt III)
[Dron Naprawczy]   reaguje na awarie innych dronów  (odblokowanie: Akt III)
[Dron Fabrykat]    przetwarza surowce w locie  (odblokowanie: Akt IV)
```

---

## 4. Surowce i Ekonomia

### Surowce podstawowe (Akt I–II)
| Surowiec | Źródło | Cena bazowa | Zastosowanie |
|---|---|---|---|
| Iron | Belt-01 do Belt-05 | 10 cr/j | Stal, komponenty |
| Coal | Belt-02, Belt-04 | 8 cr/j | Stal, energia |
| Ice | Belt-06, Belt-07 | 6 cr/j | Woda, paliwo H2 |
| Silicon | Belt-03 | 15 cr/j | Elektronika |

### Surowce przetworzone (Akt II–III)
| Surowiec | Receptura | Cena | Stacja |
|---|---|---|---|
| Steel | Iron + Coal (2:1) | 35 cr/j | Stacja Alfa-2 |
| Electronics | Silicon + Copper (1:1) | 60 cr/j | Stacja Beta-1 |
| Fuel Cell | Ice + Hydrogen (1:2) | 45 cr/j | Stacja Gamma-3 |

### Surowce rzadkie (Akt III–IV)
| Surowiec | Źródło | Cena | Uwagi |
|---|---|---|---|
| Platinum | Deep Belt (Sektor Gamma) | 200 cr/j | Małe złoża, szybko wyczerpywane |
| Xenon | Pas Gazowy (Sektor Delta) | 350 cr/j | Wymaga Dron Mk3 |
| Dark Matter | Anomalia (Sektor Delta) | 1000 cr/j | Limitowane okna wydobycia |

### Dynamika Cen
- Ceny wahają się co 500 ticków (rynek supply/demand)
- Dostawa dużej partii obniża cenę na tej stacji o 5–15%
- Gracz może pisać skrypty śledzące ceny: `market.getPrice("Iron", "Station-A")`

---

## 5. Flota i Role Dronów

### Maksymalna flota na akt
| Akt | Max dronów | Limit wynika z |
|---|---|---|
| I | 3 | Ilość doków na Stacji Alfa |
| II | 10 | Pojemność Centrum Dowodzenia Mk2 |
| III | 25 | Centrum Mk3 |
| IV | 50 | Centrum Mk4 |

### System ról (przypisywany w Lua)
```lua
-- Gracz definiuje rolę drona w jego skrypcie
DRONE_ROLE = "miner"   -- "miner" | "courier" | "tanker" | "repair" | "manager"

-- Dron-manager może wydawać rozkazy innym dronom
function onTick(tick)
    if DRONE_ROLE == "manager" then
        local idle = fleet.getIdleDrones()
        for _, d in ipairs(idle) do
            fleet.assign(d, "mine", "Belt-03")
        end
    end
end
```

---

## 6. Mechaniki Wyzwań

### Deadlock — Zaklinowanie Doków
Stacja ma N doków, gracz ma M > N dronów. Bez kolejkowania drony blokują się nawzajem.

**Mechanika w kodzie:**
```lua
-- Gracz musi napisać coś takiego samodzielnie
function tryDock(stationId, timeout)
    local waited = 0
    while station.getDockAvailable(stationId) == 0 do
        ship.sleep(1)
        waited = waited + 1
        if waited >= timeout then return false end
    end
    return true
end
```

### Signal Delay — Opóźnienie Sygnału
Pojawia się w Akcie III dla asteroid w Sektorze Gamma (dystans > 1000 j.).
- Każda komenda dociera do drona po `ping = dystans / 500` ticków
- Dron musi mieć wbudowany automat stanów — nie można nim mikrozarządzać

### Awarie Sprzętu (Akt III)
- Co ~2000 ticków losowy dron ma szansę na awarię (silnik, radar, ładownia)
- `onMalfunction(droneId, component)` — event wywoływany automatycznie
- Dron naprawczy musi dolecieć w ciągu X ticków zanim dron całkowicie stanie

### Wyczerpywanie Złóż (Akt IV)
- Asteroidy mają skończoną ilość surowca
- Gdy złoże spada do 0, dron musi samodzielnie wykryć nowe (`radar.findAsteroid("Iron")`)

### Burze Jonowe (Akt III–IV)
- Losowe zdarzenie na 200 ticków: drony w dotkniętym sektorze mają +50% spalanie paliwa
- `onStormAlert(sector, duration)` — event dla gracza

---

## 7. System Misji i Kontraktów

### Typ A — Kontrakt Dostawczy (główne źródło kredytów)
```
"Dostarcz 500 jednostek Steel do Stacji Beta-2 w ciągu 1000 ticków"
Nagroda: 8000 cr + odblokowanie: Zbiornik Mk3
```

### Typ B — Kontrakt Wydobywczy
```
"Wydobądź 200j Platinum z Sektora Gamma i dostarcz na Alfa-1"
Nagroda: 15000 cr + odblokowanie: Sektor Delta
```

### Typ C — Wyzwanie Efektywności
```
"Dostarcz 1000j Iron zużywając mniej niż 5000 instrukcji łącznie"
Nagroda: Tytuł 'Efficient Coder' + skin drona + wpis na leaderboard
```

### Typ D — Kryzys (nagłe zdarzenie)
```
"Stacja Gamma-1 traci zasilanie! Dostarcz 50j Fuel Cell w ciągu 200 ticków!"
Nagroda: 20000 cr  |  Konsekwencja porażki: stacja wyłączona na 500 ticków
```

### Typ E — Misja Kampanii (fabularna)
Każdy akt ma 5 misji kampanii z dialogami (prosty tekst) i nagrodą fabularną.

---

## 8. Mapa Świata — Sektory

```
╔══════════════════════════════════════════════╗
║  SEKTOR ALFA (Akt I)                         ║
║  • Stacja Alfa-1 (hub gracza)                ║
║  • Belt-01, Belt-02, Belt-03                 ║
║  • Odległości: 50–200 j.  |  Ping: 0         ║
╠══════════════════════════════════════════════╣
║  SEKTOR BETA (Akt II)                        ║
║  • Stacja Beta-1 (przetwórnia), Beta-2       ║
║  • Belt-04 do Belt-08                        ║
║  • Odległości: 200–600 j. |  Ping: 0         ║
╠══════════════════════════════════════════════╣
║  SEKTOR GAMMA (Akt III)                      ║
║  • Stacja Gamma-1 (baza wysunieta)           ║
║  • Deep Belt (Platinum, Xenon)               ║
║  • Odległości: 600–2000 j. | Ping: 2–8 tick ║
╠══════════════════════════════════════════════╣
║  SEKTOR DELTA (Akt IV)  [Endgame]            ║
║  • Anomalia Grawitacyjna                     ║
║  • Dark Matter deposits                      ║
║  • Odległości: 2000+ j.  | Ping: 10–20 tick  ║
╚══════════════════════════════════════════════╝
```

Każdy sektor odblokowywany po ukończeniu kampanii poprzedniego.

---

## 9. Architektura Kodu

### Struktura plików (docelowa)
```
Assets/Scripts/
├── Core/
│   ├── TickSystem.cs           ✓ gotowe
│   ├── WorldSimulator.cs       ✓ gotowe
│   ├── GameManager.cs          ✓ gotowe
│   ├── SaveSystem.cs           [ do zrobienia ]
│   └── EventBus.cs             [ do zrobienia ]
│
├── Entities/
│   ├── DroneState.cs           ✓ gotowe
│   ├── CargoHold.cs            ✓ gotowe
│   ├── Drone.cs                ✓ gotowe
│   ├── Station.cs              [ do zrobienia ]
│   ├── Asteroid.cs             [ do zrobienia ]
│   └── Fleet.cs                [ do zrobienia ]
│
├── Scripting/
│   ├── ScriptRunner.cs         ✓ gotowe
│   ├── ShipAPI.cs              ✓ gotowe
│   ├── OrbitAPI.cs             ✓ gotowe
│   ├── StationAPI.cs           [ do zrobienia ]
│   ├── FleetAPI.cs             [ do zrobienia ]
│   └── MarketAPI.cs            [ do zrobienia ]
│
├── Economy/
│   ├── CreditSystem.cs         [ do zrobienia ]
│   ├── Market.cs               [ do zrobienia ]
│   └── ContractSystem.cs       [ do zrobienia ]
│
├── Progression/
│   ├── TechTree.cs             [ do zrobienia ]
│   ├── UpgradeSystem.cs        [ do zrobienia ]
│   └── UnlockManager.cs        [ do zrobienia ]
│
└── UI/
    ├── CodeEditor.cs           [ do zrobienia ]
    ├── StarMapUI.cs            [ do zrobienia ]
    ├── LogConsole.cs           [ do zrobienia ]
    ├── TechTreeUI.cs           [ do zrobienia ]
    └── HUD.cs                  [ do zrobienia ]
```

### Zasady architektury
- **Zero zależności cyklicznych** — każda warstwa zna tylko warstwę poniżej
- **EventBus** dla komunikacji między niezależnymi systemami (nie direct references)
- **ScriptableObjects** dla danych konfiguracyjnych (parametry dronów, ceny, orbity)
- **SaveSystem** oparty o JSON — każdy tick-state serializowalny

---

## 10. Steam — Wymagania i Osiągnięcia

### Wymagania techniczne Steam
- [ ] Steam SDK (Steamworks.NET)
- [ ] Steam Cloud Save (save game synchronizowany)
- [ ] Steam Achievements (min. 15 dla „Rich Presence")
- [ ] Steam Leaderboards (rankingi per-scenariusz)
- [ ] Trading Cards (opcjonalne, ale mile widziane przez graczy)

### Lista Osiągnięć (15 planowanych)
| ID | Nazwa | Warunek |
|---|---|---|
| ACH_01 | First Delivery | Dostarcz pierwszą partię surowców |
| ACH_02 | Fleet Commander | Zarządzaj flotą 10 dronów jednocześnie |
| ACH_03 | No Deadlocks | Ukończ Akt II bez ani jednego deadlocku |
| ACH_04 | Signal Delay Master | Wyślij autonomiczny dron do Sektora Gamma |
| ACH_05 | Speed Coder | Ukończ misję zużywając <50% instruction budget |
| ACH_06 | Iron Millionaire | Dostarcz łącznie 1,000,000 jednostek Iron |
| ACH_07 | Dark Matter | Wydobądź pierwszą jednostkę Dark Matter |
| ACH_08 | Perfect Pipeline | Działający pipeline bez przestoju przez 5000 ticków |
| ACH_09 | Crisis Manager | Ukończ 3 misje Kryzysu (Typ D) z rzędu |
| ACH_10 | Leaderboard Top 100 | Wejdź do top 100 w dowolnym scenariuszu |
| ACH_11 | Map Maker | Opublikuj własny scenariusz |
| ACH_12 | Efficient | Wygraj wyzwanie efektywności (Typ C) |
| ACH_13 | Night Owl | Graj przez 5h bez przerwy (łącznie) |
| ACH_14 | The Completionist | Ukończ wszystkie misje kampanii |
| ACH_15 | Legend | Ukończ wszystkie 15 wyzwań na Gold |

---

## 11. Harmonogram Produkcji

### Faza 0 — Fundament ✓ (GOTOWE)
- TickSystem, WorldSimulator, GameManager
- Drone ze state machine
- MoonSharp sandbox + ShipAPI + OrbitAPI

### Faza 1 — Core Loop (4 tygodnie)
- [ ] Station.cs + StationAPI
- [ ] Asteroid.cs z surowcami
- [ ] CreditSystem + Market (ceny statyczne)
- [ ] Prosty UI: konsola Lua + mapa 2D
- [ ] Poziomy 1–5 (Akt I grywalne end-to-end)

### Faza 2 — Głębia (6 tygodni)
- [ ] System Eventów (onDock, onLowFuel, onInventoryFull)
- [ ] Fleet.cs + FleetAPI (wiele dronów)
- [ ] Dynamiczne ceny i Market
- [ ] ContractSystem (Typ A i B)
- [ ] TechTree + UpgradeSystem
- [ ] Poziomy 6–12 (Akt II grywalne)

### Faza 3 — Zaawansowane Mechaniki (6 tygodni)
- [ ] Signal Delay w Drone.cs
- [ ] Awarie sprzętu + Dron Naprawczy
- [ ] Burze Jonowe (losowe zdarzenia)
- [ ] Surowce rzadkie + Sektor Gamma
- [ ] Import modułów Lua
- [ ] SaveSystem (JSON)
- [ ] Poziomy 13–18 (Akt III grywalne)

### Faza 4 — Polish i Steam (8 tygodni)
- [ ] Akt IV + Sektor Delta
- [ ] Challenge Mode (15 scenariuszy)
- [ ] Sandbox Mode
- [ ] Steamworks.NET integracja
- [ ] Steam Achievements (15 szt.)
- [ ] Steam Leaderboards
- [ ] Grafika: sprite'y dronów, animacje orbit, efekty cząsteczkowe
- [ ] Muzyka i SFX (ambient sci-fi)
- [ ] Tutoriale in-game (Poziomy 1–3 z prowadzeniem)
- [ ] Beta testy (~50 graczy z Discord/Reddit)
- [ ] Strona Steam + capsule art + trailer

### Faza 5 — Early Access Launch
- [ ] Wersja EA: Akty I–III (8–10h contentu)
- [ ] Cena sugerowana: 8–12 EUR
- [ ] Roadmapa publiczna: Akt IV + Community Maps w v1.0

### Wersja 1.0 (Full Release)
- [ ] Akt IV + Sektor Delta
- [ ] Community Maps (Steam Workshop)
- [ ] Weekly Challenges z rotacją
- [ ] Pełna lokalizacja: EN + PL

---

## Szacowany czas gry po ukończeniu

| Typ gracza | Czas |
|---|---|
| Casual (nie optymalizuje) | 12–18h |
| Programista (optymalizuje każdy skrypt) | 8–12h |
| Completionist (wszystkie osiągnięcia) | 20–30h |
| Competitive (leaderboard grinding) | 50h+ |
