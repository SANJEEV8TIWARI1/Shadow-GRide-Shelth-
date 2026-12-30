# ShadowGrid — Design Prototype Guide (Figma / Canva Ready)

Use this guide with the 6 generated UI screen mockups to assemble a **clickable college Design Prototype** in **Figma** or **Canva** in ~10 minutes, then share the public **view-access** `https://` link.

---

## 1. Visual Design System

| Token | Hex | Usage |
| :--- | :--- | :--- |
| Surface Base | `#131517` | App background, weathered facility base |
| Panel / Card | `#191C1F` | Mode panel, modals, tables, evidence cards |
| Recessed Input / Well | `#141618` | Inactive option cards, metric wells, buttons |
| Hairline Border | `#2A2E33` | Clean 1px UI separators |
| Primary Text | `#EAE6DF` | Warm off-white headings and active values |
| Secondary Text | `#9B9992` | Captions, subtitles, descriptions |
| Primary Action (Sage) | `#4A7C5E` | `Enter Sector`, `Play Again`, `Export CSV` |
| Smart Mode (Slate-Blue) | `#6D9AA8` | Radio alerts & coordinated sweep states |
| Intel / Peak Heatmap (Brass) | `#C9A45A` / `#D4A16A` | Intel cases, decoy rings, BFS heatmap peak |
| Alert / Chase (Terracotta) | `#B85A52` / `#D6786E` | Chase state, caught status, warning banners |

**Typography (Google Fonts)**
- **Headings / Display / Canvas Tags:** `Chakra Petch` (600, 700)
- **Body / UI Controls:** `Barlow` (400, 500, 600, 700)
- **Numbers / Timers / Coordinates / Logs:** `IBM Plex Mono` (400, 500, 600, tabular figures)

---

## 2. Main User Flow & Clickable Hotspots (6 Screens)

Wire these links in **Figma → Prototype tab** or **Canva → Link / Interactive buttons**:

1. **Screen 1 — Mode Select (`screen_mode_select`)**
   - Pick Sector (`01` / `02` / `03`), Guard Behavior (`Smart` vs `Simple`), Difficulty (`Easy` / `Medium` / `Hard` / `Dangerous`), Touch Controls (`On` / `Off`), optional `Tester ID` (`P1`–`P10`).
   - Hotspot: **`Enter Sector`** → navigates to **Screen 2 (`screen_gameplay`)**
   - Hotspot: **`Play-Test Log`** → navigates to **Screen 6 (`screen_logs_proof`)**
   - Hotspot: **`On-Screen Touch & Buttons`** → navigates to **Screen 4 (`screen_mobile_landscape`)**

2. **Screen 2 — Active 2D Stealth Gameplay (`screen_gameplay`)**
   - Top HUD bar (Sector, Timer, Intel count, Difficulty, Heat, Pad, Sound, Full, Pause, Modes).
   - Realistic concrete facility with 4 guards (`G1`–`G4`), flashlight cones blocked by walls, steel intel cases, `COVER` bays, and `EXIT` airlock.
   - Hotspot: **`Heat`** button → navigates to **Screen 3 (`screen_heatmap_alert`)**
   - Hotspot: **`EXIT` airlock** → navigates to **Screen 5 (`screen_round_summary`)**
   - Hotspot: **`Modes`** button → navigates back to **Screen 1 (`screen_mode_select`)**

3. **Screen 3 — Suspicion Heatmap & Radio Alert (`screen_heatmap_alert`)**
   - Press **`H`** (or tap `Heat`) to show the live BFS suspicion probability spread across reachable corridor tiles.
   - Shows `CHASE`, `SEARCH`, and `SUSPICIOUS` states with radio-link sweeps and decoy misdirection ring.
   - Hotspot: **`Heat`** button → returns to **Screen 2 (`screen_gameplay`)**
   - Hotspot: **`EXIT` airlock** → navigates to **Screen 5 (`screen_round_summary`)**

4. **Screen 4 — Mobile Landscape Gameplay (`screen_mobile_landscape`)**
   - Shows phone-friendly ergonomics: single-row top bar, left thumb analog joystick (`Use D-Pad` switch), right 2×3 action grid (`Sprint`, `Hide`, `D:2`, `S:2`, `Heat`, `Pause`).
   - Hotspot: **`Modes`** button → navigates to **Screen 1 (`screen_mode_select`)**
   - Hotspot: **`Heat`** button → navigates to **Screen 3 (`screen_heatmap_alert`)**

5. **Screen 5 — End-of-Round Summary (`screen_round_summary`)**
   - Shows outcome (`Sector Cleared` / `Compromised`), Rank (`S`/`A`/`B`/`C`), Stealth Score, Intel count, Last Observed Cell, Peak Heatmap Cell, and auto-log confirmation.
   - Hotspot: **`Play Again`** → navigates to **Screen 2 (`screen_gameplay`)**
   - Hotspot: **`Change Mode`** → navigates to **Screen 1 (`screen_mode_select`)**
   - Hotspot: **`Round recorded to Play-Test Log`** → navigates to **Screen 6 (`screen_logs_proof`)**

6. **Screen 6 — Play-Test Log & Heatmap Evidence (`screen_logs_proof`)**
   - Side-by-side **Smart vs Simple** comparison metrics, **3 Accurate + 1 Misdirected** heatmap tuning evidence cards, **10-classmate** study tracker, and **`Export CSV (Google Sheets)`** button.
   - Hotspot: **`ShadowGrid` Header / Back** → navigates to **Screen 1 (`screen_mode_select`)**

---

## 3. Fast Submission Steps (Figma or Canva)

### Option A — Figma (Clickable Prototype)
1. Create a new **Figma Design** file (`16:9` frames, `1280 × 720`).
2. Drop the 6 mockup PNGs into Frames 1–6 (rename frames `01 Mode Select` through `06 Play-Test Log`).
3. Switch to the **Prototype** tab on the right panel.
4. Drag arrow connectors from each button region using the hotspots in Section 2 above (use **On click → Navigate to → Dissolve 150ms**).
5. Click **Share** → set **"Anyone with the link"** to **"Can view"** → copy the `https://www.figma.com/proto/...` URL for your submission.

### Option B — Canva (Presentation / Clickable Prototype)
1. Create a **16:9 Presentation** in Canva with 6 slides.
2. Upload and set each PNG full-bleed on Slides 1–6.
3. Add transparent rectangle shapes over each button (`Enter Sector`, `Heat`, `Play Again`, `Modes`, etc.) → right-click → **Link** → pick the destination slide inside the document.
4. Click **Share** → set **"Anyone with the link"** to **"Can view"** → copy the `https://www.canva.com/design/...` URL.
5. Note: Use the **live app URL** (after publishing) alongside your Figma/Canva link if your submission allows extra reference links.

---

## 4. Note for Your Viva / Demo
- Live playable app screens reflect the exact same charcoal-concrete design system (`#131517` / `#191C1F` / `#EAE6DF`) shown in this prototype.
- Remember to run your **10 real classmates × (5 Smart + 5 Simple rounds)** in the **Play-Test Log** tab and export the CSV into Google Sheets for your final report — do not submit placeholder numbers as real player data.
