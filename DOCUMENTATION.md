# ShadowGrid — Game Documentation

**ShadowGrid** is an offline-ready 2D tactical stealth-grid game built with original procedural graphics, synthesized Web Audio effects, and an incomplete-information Guard AI system. Players navigate grid sectors, collect Starlight Prisms (intel cores), avoid wall-occluded vision cones, use decoys and smoke bombs, and reach the exit portal without being caught.

---

## 1. Key Features

- **Pre-Play Mode Selection & Full-Screen Play**: Choose Sector, Guard AI Mode, Difficulty Mode, and Touch/Button controls before entering a distraction-free full-viewport arena.
- **Anti-Cheating Guard AI**: Guards never read hidden player coordinates. Every decision is made strictly from a frozen `GuardObservation` packet containing visible targets, heard sound clues, and radio alerts.
- **Smart vs. Simple Guard AI**: Compare coordinated radio-sharing BFS heatmap search against independent local-only patrols.
- **4 Difficulty Tiers with Unpredictable Chaos**: Scale guard speed, sightlines, hearing, route reversals, and dynamic chaos events (`Hard` and `Dangerous` modes).
- **Desktop & Mobile Ready**: Full keyboard + mouse support plus a responsive touch joystick, D-pad buttons, direct tap-to-throw decoy aiming, safe-area padding, and a thumb-friendly top HUD bar with zero horizontal scroll.
- **Original Procedural Art & Audio**: Every sprite, portal, particle burst, floating callout, and sound effect is procedurally generated—including subtle stereo-panned footsteps and dual shockwave rings for actively searching guards.
- **Offline PWA Support**: Installable Progressive Web App with Workbox service worker caching for assets and Google Fonts.
- **Signed Read-Only Integrity & Auto-Logging**: Completed rounds are automatically recorded to a digitally signed Play-Test Log with CSV export (OWASP formula-injection safe).

---

## 2. Sectors (24 × 16 Grid Maps)

All 3 sectors are deeply frozen (`Object.freeze`) at module load and audited for BFS reachability from spawn, exit access, hiding spot reachability, and wall line-of-sight blocking.

| Sector | Name | Layout Summary | Exits | Hide Cells | Intel Cores | Guards |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Sector 01** | Archive Wing | Symmetric corridors, central LOS pillars, 4 recessed hide sections | 2 | 8 | 3 | 4 |
| **Sector 02** | Data Vault | Open central atrium flanked by sound-buffered bypass ducts and hide bays | 2 | 8 | 3 | 4 |
| **Sector 03** | Containment Grid | Interconnected security chambers with overlapping patrol arcs and hide zones | 2 | 10 | 3 | 4 |

### Grid Legend
- `#` — Wall (blocks movement and line of sight)
- `.` — Walkable floor
- `S` — Player spawn
- `E` — Exit portal
- `H` — Hiding alcove (full concealment from guard vision)

---

## 3. Game Modes & Difficulty Tiers

### Guard AI Modes
| Mode | Behavior |
| :--- | :--- |
| **Smart Guards** | Broadcast sightings and sounds over radio (other guards receive fresh alerts within 3.5s), maintain a shared **BFS Suspicion Heatmap**, and split into distinct search regions when sight is lost. |
| **Simple Guards** | Act completely independently with no radio sharing and no heatmap sweep. After losing sight or inspecting a clue, they return directly to patrol. |

### Difficulty Profiles
| Difficulty | Guard Speed | Vision Range | Vision Cone | Hearing Range | Edge Charge Rate | Decoys | Smokes | Patrol Reverse | Corner Scan | Chaos Interval |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Easy** | 0.78× | 5.0 | 60° | 5.2 | 1.85/s | 4 | 3 | 0% | 0% | None |
| **Medium** | 1.00× | 6.2 | 74° | 6.8 | 2.90/s | 3 | 2 | 16% | 18% | None |
| **Hard** | 1.16× | 7.2 | 86° | 8.0 | 4.30/s | 2 | 1 | 38% | 45% | 7.5s – 12.0s |
| **Dangerous** | 1.28× | 7.8 | 94° | 8.8 | 5.50/s | 2 | 1 | 52% | 65% | 3.6s – 6.8s |

### Unpredictable Chaos Director (`Hard` & `Dangerous`)
Strictly follows the Anti-Cheating Rule—events target random map tiles or guards without ever inspecting hidden player coordinates:
- **Route Scramble** (`Hard`, `Dangerous`): Idle patrolling/returning guards reverse routes and inspect random walkable cells.
- **Sector Sensor Trip** (`Hard`, `Dangerous`): Phantom noise surge emits at a random cell and injects suspicion into the heatmap.
- **Blackout Surge** (`Dangerous`): Drops guard vision range for 3.2s while guards sweep-scan rapidly and move 1.12× faster.
- **Security Laser Sweep** (`Dangerous`): Charges a row or column laser beam (0.95s warning); crossing it while unhidden triggers a loud sector alarm (radius 10.5).
- **Guard Overclock Surge** (`Dangerous`): Boosts guard speed by 1.24× for 4s and sends a random non-chasing guard straight to `SEARCH`.

---

## 4. Controls

### Keyboard & Mouse (Desktop)
| Input | Action |
| :--- | :--- |
| `W A S D` / `Arrow Keys` | Move character (Walk: 3.65 cells/s) |
| `Shift` (hold) | Sneak silently (2.25 cells/s, no footstep sound) |
| `Space` (hold) | Sprint quickly (5.25 cells/s, louder sound radius 5.6) |
| `C` | Toggle Crouch (reduces guard detection range to 4.9) |
| `E` | Throw Decoy along facing direction (up to 4 cells) |
| `Mouse Hover + Click` | Aim and throw Decoy toward target cell (up to 6.5 cells) |
| `F` | Deploy Smoke Bomb (blocks vision, radius 1.85, lasts 4.2s) |
| `H` | Toggle BFS Suspicion Heatmap overlay |
| `P` | Pause / Resume game |
| `R` | Restart current round |

### Mobile & Touch Controls
- Touch deck auto-enables on touch/mobile devices (`pointer: coarse`, `maxTouchPoints > 0`, or viewport width `< 768px`) and can be toggled manually from the Mode Select screen or the in-game **Pad** button.
- **Pad Layout Switcher**: Cycle between `Stick + Buttons`, `Stick Only`, and `Buttons Only`.
- **Direct Tap-to-Throw**: Tap directly on the map canvas to throw a decoy to that location.
- **Action Buttons**: `Sprint` (lock toggle), `Hide` (crouch toggle), `Decoy`, `Smoke`, `Heatmap`, and `Pause`.
- **Top Options Bar**: Non-scrolling two-row mobile layout displaying `Sector`, timer, `Intel`, difficulty, `HIDDEN`/`CROUCH`, and quick `Pause` on Row 1; equal-width thumb-friendly buttons (`Heat`, `Pad`, `Sound`/`Muted`, `Full`/`Exit`, `Modes`—plus `Hide`, `Decoy`, `Smoke` when Pad is off) on Row 2.

---

## 5. Mechanics, Scoring & Titles

### Stealth & Gadgets
- **Hiding Alcoves (`H`)**: Standing on a hide tile grants full visual concealment from guards. Walking inside emits no normal footsteps (sprinting still emits noise).
- **Smoke Bomb**: Deploys a 4.2s cloud (radius `1.85` cells) that breaks guard sightlines. Guards cannot see through smoke and players inside smoke have effective visibility reduced to `0.9` cells.
- **Decoy**: Arcs to the target tile and emits a loud lure (radius `7.2` cells) on landing. Collecting every 2nd Starlight Prism restores `+1` decoy (up to 3).

### Sound Radii
- **Sneak**: Silent
- **Walk** (outside hide tile): Radius `3.1` cells (cooldown `0.56s`)
- **Sprint**: Radius `5.6` cells (cooldown `0.34s`)
- **Decoy**: Radius `7.2` cells (`1.35s` active visual ring)
- **Laser Sweep Trip**: Radius `10.5` cells

### Scoring & Ranks
For **ESCAPED** rounds:
```text
Score = 1000 (Base)
      + (Intel Collected × 350)
      + (500 if never chased / spotted)
      + (300 if no guard was ever alerted)
      + max(0, round((65 - elapsedSec) × 12))
```
- **S Rank**: `2350+`
- **A Rank**: `1850–2349`
- **B Rank**: `1400–1849`
- **C Rank**: Below `1400` (or `CAUGHT`: `Intel × 200`, Rank `C`)

### Play-Style Titles
Up to 4 titles are awarded on the round summary screen:
- **Shadow Master**: Escaped without ever alerting a guard
- **Ghost Runner**: Escaped without being spotted/chased
- **Speed Spark**: Escaped in `24s` or less
- **Star Collector**: Collected all Starlight Prisms in the sector
- **Gadget Trickster**: Used at least 1 decoy or smoke bomb
- **Hide Pro**: Entered a Hide alcove during the round

---

## 6. Guard AI Architecture

### Observation Boundary (Anti-Cheating Rule)
```text
player.ts (PlayerState, SoundEvents)
        │
        ▼
perception.ts  ──► Bresenham LOS + Vision Cone + Smoke/Hide Check + Hearing Cap
        │
        ▼  (frozen GuardObservation packet only)
guard.ts (5-State FSM) ◄──► heatmap.ts (BFS Suspicion) ◄──► radio.ts (Alerts)
        │
        ▼
pathfinding.ts (A* navigation between waypoints)
```
`guard.ts` has **zero** imports or references to `PlayerState`. All coordinates inside `GuardObservation` and `RadioMessage` are frozen (`Object.freeze`).

### 5-State Finite State Machine (FSM)
| State | Base Speed | Behavior | Transitions |
| :--- | :---: | :--- | :--- |
| **PATROL** | `2.05×` | Follows loop waypoints via A*; pauses briefly and scans corners on higher tiers. | Direct sight → `CHASE` · Edge sight/sound/radio → `SUSPICIOUS` (or `SEARCH` on fresh sighting radio) |
| **SUSPICIOUS** | `2.45×` | Moves to clue cell and scans the surroundings. | Sight → `CHASE` · Smart timeout → `SEARCH` · Simple timeout → `RETURN` |
| **CHASE** | `3.25×` | Pursues target directly; broadcasts radio alerts in Smart mode. | Lost sight (`1.3s` or reached last known cell): Smart → `SEARCH`, Simple → `RETURN` |
| **SEARCH** | `2.55×` | Inspects highest-suspicion BFS cells divided across guards using `regionBias`; emits directional footsteps & shockwave rings. | New sight → `CHASE` · Sound → `SUSPICIOUS` · Timeout (`9.5s`) or cleared mass → `RETURN` |
| **RETURN** | `2.10×` | Navigates back to active patrol waypoint using A*. | Arrival or `12s` timeout → `PATROL` |

### Edge-Cone Detection Tension
When a player is visible at far range (`> 4.2` cells) and the guard is not already chasing, `detectionProgress` charges up at the difficulty's `edgeChargeRate` (showing a meter bar above the guard and entering `SUSPICIOUS` first). Inside `4.2` cells, detection triggers `CHASE` immediately.

### BFS Suspicion Heatmap
- **Propagation Budgets**: Sighting `7` steps, Radio `6` steps, Sound `5` steps.
- **Plausibility Biases**: Cells moving closer to an exit receive `+0.18`, and hiding alcoves receive `+0.12`.
- **Clearing & Diffusion**: Unobstructed guard vision clears suspicion at `2.4/s`. Passive decay is `0.055/s` during active search (`0.16/s` otherwise). Mild diffusion runs every `1.6s` while searching.
- **Multi-Guard Division**: `assignSearchCells()` scores the top 65 candidate cells by weight, Manhattan distance, and each guard's quadrant `regionBias` (`0..3`) so guards fan out instead of stacking on one tile.

---

## 7. Audio, Visuals & Typography

### Procedural Visuals (`src/game/renderer.ts`)
- Cloaked, blinking player character with stride-synced footprints, dust puffs, and motion trail.
- State-reactive sentry bots with armored chassis shoulders, glowing rear battery packs, animated LED visors, bobbing antennas, and spring-pop `!` / `?` alert indicators.
- Orbiting Starlight Prisms, rotating Exit Portals, ambient bioluminescent motes, particle bursts, dual expanding search shockwave rings, laser warning beams, blackout dimming overlay, and outlined floating callouts (`+350 SPARK!`, `DECOY!`, `VANISH!`, `SAFE IN HIDE!`).

### Web Audio API (`src/game/audio.ts`)
No external audio files are required. All sound effects are synthesized live:
- Player footsteps (normal vs. sprint), decoy throw & landing chime, filtered noise-burst smoke hiss, escalating Starlight Prism chimes, radio chirp, suspicious/chase/caught/escaped cues, and chaos alerts.
- **Directional Guard Search Steps**: Uses `StereoPannerNode` (clamped `-1..1` based on horizontal cell offset) and distance falloff up to `15` cells.
- Automatic audio context unlock on first user gesture for mobile browsers.

### Typography
- **Display / Headings / Canvas Callouts**: `Chakra Petch`
- **UI / Controls / Body**: `Barlow`
- **Timers / Coordinates / Metrics / Logs**: `IBM Plex Mono` (`tabular-nums`)

---

## 8. Offline PWA & Data Integrity

### Progressive Web App (`vite.config.ts`)
- Configured with `vite-plugin-pwa` (`registerType: 'autoUpdate'`, standalone display, custom SVG/PNG/maskable icons).
- Workbox pre-caches `js`, `css`, `html`, `ico`, `png`, `svg`, `woff`, and `woff2` assets and applies `CacheFirst` runtime caching (1-year TTL) for Google Fonts.

### Tamper Detection & Immutable Archive (`src/game/integrity.ts`)
- Local storage payloads (`shadowgrid_playtests_v1` and `shadowgrid_best_v1`) are wrapped in a versioned `SignedEnvelope` with a salted 64-bit dual-lane digest.
- Any modified, corrupted, or schema-invalid entry is automatically rejected and reverted via the `storage` event listener and loader validation.
- The **Play-Test Log** is auto-recorded and strictly read-only in the UI (no manual edit, delete, or clear controls).
- CSV exports pass every cell through `escapeCsvCell()` to neutralize leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## 9. Built-In Verification Suite (`src/game/tests.ts`)

Accessible from the **Test Suite** tab or via `npx tsx`:

| ID | Test Case |
| :--- | :--- |
| `TC-01` | Wall Collision |
| `TC-02` | Vision Cone Detection |
| `TC-03` | Wall Line-of-Sight Occlusion |
| `TC-04` | Sound Detection (In Range) |
| `TC-05` | Sound Range Isolation |
| `TC-06` | Lost Sight Search Transition |
| `TC-07` | BFS Suspicion Heatmap |
| `TC-08` | Radio Alert Coordination |
| `TC-09` | Simple Guard Mode Comparison |
| `TC-10` | All 3 Levels Fair & Exit Reachable |
| `TC-11` | Hide Section Immunity & Frozen Obs |
| `TC-12` | Storage Anti-Tamper & CSV Safety |
| `TC-13` | Signed State Integrity & Frozen Levels |
| `TC-14` | Difficulty Tiers & Dangerous Chaos |

---

## 10. Project Structure

```text
├── index.html                        # Entry HTML, mobile viewport & font loading
├── metadata.json                     # App name, description & capabilities
├── vite.config.ts                    # Vite + Tailwind v4 + PWA Workbox config
├── public/                           # App icons (SVG, PNG, Apple touch, maskable)
└── src/
    ├── App.tsx                       # App shell, Mode Select, game loop, HUD & overlays
    ├── index.css                     # Tailwind import, font tokens & touch utilities
    ├── main.tsx                      # React root mount
    ├── components/
    │   ├── ArchitectureView.tsx      # AI Architecture & Viva reference tab
    │   ├── PlayTestLogView.tsx       # Read-only signed log & CSV export view
    │   ├── PWAControls.tsx           # Install button & offline indicator
    │   ├── TestSuiteView.tsx         # Live TC-01..TC-14 & Level Fairness view
    │   └── TouchControlsDeck.tsx     # Mobile joystick, D-pad & action buttons
    ├── hooks/
    │   └── usePWA.ts                 # PWA install prompt & online/offline status
    └── game/
        ├── types.ts                  # Shared TypeScript interfaces & types
        ├── levels.ts                 # 3 frozen 24×16 sectors, parser & fairness auditor
        ├── difficulty.ts             # 4 difficulty profiles & Chaos Director
        ├── pathfinding.ts            # Bresenham LOS, BFS reachable cells & A*
        ├── player.ts                 # Movement, footsteps, decoy & smoke logic
        ├── perception.ts             # Observation boundary (vision, smoke, sound)
        ├── guard.ts                  # 5-state FSM & edge-cone detection tension
        ├── heatmap.ts                # BFS suspicion heatmap & search division
        ├── radio.ts                  # Radio alerts & visual pulse tracking
        ├── renderer.ts               # Canvas 2D procedural rendering engine
        ├── audio.ts                  # Web Audio API synthesized SFX & stereo steps
        ├── integrity.ts              # Signed storage digests, validators & CSV safety
        └── tests.ts                  # Functional test suite (TC-01 to TC-14)
```

---

## 11. Commands

```bash
# Install dependencies
npm install

# Start development server (port 3000)
npm run dev

# Type-check codebase
npm run lint

# Build production bundle (includes PWA service worker)
npm run build

# Run functional test suite from CLI
npx tsx -e 'import { runFunctionalTestSuite } from "./src/game/tests"; const res = runFunctionalTestSuite(); console.log(res.map(r => `${r.id}: ${r.passed ? "PASS" : "FAIL"}`).join("\n")); if (res.some(r => !r.passed)) process.exit(1);'
```
