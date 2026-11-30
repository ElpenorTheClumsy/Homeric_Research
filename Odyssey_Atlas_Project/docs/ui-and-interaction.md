---
type: Architecture
title: UI, Interaction, and Storytelling
description: User interface layout, control panels, two-tier dual-mode timeline scrubber, route animation engine, stationary book beacons, and location/passage inspection drawer.
tags: [ui, ux, interaction, timeline, storytelling, drawer, animation]
timestamp: 2026-11-29T14:02:00-05:00
---

# Overview

The Odyssey Interactive Atlas is designed to feel like an **illuminated literary folio and story-driven fantasy atlas** rather than a sterile modern GIS dashboard. The user interface maximizes map canvas visibility while providing intuitive controls for layering the three worlds, filtering travelers, scrubbing and animating the story in either **Narrative** or **Chronological** order, and reading primary textual evidence in English and Greek.

This Level 2.3 design document defines the screen layout, component specifications, two-tier timeline scrubbing, stationary/interior book behavior, flashback visualization, route playback mechanics, URL deep-linking, and inspection drawer design. It builds on [System Architecture](/system-architecture.md), [Cartography and Coordinate Model](/cartography-and-worlds.md), and [Data Architecture and Schema](/data-architecture.md).

# Screen Layout & Viewport Architecture

The interface uses a **full-bleed map canvas** (`100vw x 100vh`) with floating, collapsible parchment-and-bronze glassmorphic panels positioned around the perimeter so the map remains unobstructed:

```text
+---------------------------------------------------------------------------------------+
| [Compass/Title] THE ODYSSEY INTERACTIVE ATLAS   [Jump: All | Human | Wonder | Cosmic] |
|                                            [Search (Ctrl+K)] [Share View / Copy Link] |
+--------------------+                                             +--------------------+
| LAYERS & FILTERS   |                                             | LOCATION DRAWER    |
|                    |                                             | [World] [Role]     |
| Worlds             |                                             | AEAEA              |
| [x] Real (Human)   |                                             | Island • Level 1   |
| [x] Mythological   |                                             | ------------------ |
| [x] Cosmic         |             INTERACTIVE LEAFLET             | Narrative Summary  |
| [x] Thresholds     |               FANTASY CANVAS                | Books: [10][11][12]|
|                    |                                             | Visits (2):        |
| Overlays           |          (Real + Wonder-World Sea           |  #1 Book 10        |
| [x] Fantasy Base   |            + River Oceanus Arc              |  #2 Book 12        |
| [x] Routes         |             + Cosmic Underworld)            | ------------------ |
| [x] Timeline Pins  |                                             | Primary Text       |
| [x] Labels & Cites |                                             | [Butler|Murray|GRC]|
| [ ] Confidence Halo|                                             | "Od. 10.135-198.." |
| [ ] Modern Ghost   |                                             | ------------------ |
|                    |                                             | Epistemic Status   |
| Travelers          |                                             | Confidence: Mythic |
| [x] Odysseus       |                                             | ------------------ |
| [x] Telemachus     |                                             | Connected Places   |
| [x] Menelaus       |                                             | [House of Circe]   |
+--------------------+                                             +--------------------+
| [Narrative | Chronological] [Scope: Cumulative | Active | All] [Auto-Focus] [1x]      |
| [|<] [<] [Play] [>] [>|]  Book 11: Underworld Katabasis (Frame: Palace of Alcinous)   |
| Sub-Steps: (1. Aeaea) -> (2. Oceanus) -> (*3. Shore*) -> (4. Cimmeria) -> (5. Trench) |
| [1][2][3][4]|[5][6][7][8]|[9][10][*11*][12]|[13][14][15][16]|[17][18][19][20]|[21..24]|
+---------------------------------------------------------------------------------------+
```

## Responsive & Small-Screen Layout (`< 1024px`)

To prevent floating panels from colliding or obscuring the map on tablets and mobile screens (`< 1024px`):
- **Collapsed Filter Drawer:** The `Left Control Panel` collapses into a compact `[Layers & Filters]` toggle button in the Top Header.
- **Panel Mutual Exclusion:** Opening the `Left Control Panel` on `< 1024px` automatically collapses `DetailDrawer` (and selecting a location marker closes the `Left Control Panel`), ensuring two floating panels never cover the map simultaneously.
- **3-Snap Bottom Sheet Drawer:** On viewports `< 768px`, `DetailDrawer` docks as a swipeable bottom sheet (`Peek 30vh` / `Half 55vh` / `Full 85vh`) positioned above the compact Timeline Bar.

# Component Specifications

## 1. Top Header & Quick-Navigation Bar

- **Atlas Title & Thesis Subtitle:** *"The Odyssey Interactive Atlas — The Human, Wonder, and Cosmological Worlds of Homer"*.
- **Camera Quick-Jump Bookmarks:** One-click buttons to fly the Leaflet camera to the five canonical regions defined in [Cartography and Coordinate Model](/cartography-and-worlds.md):
  - `All Worlds` (`[-6, -10]` to `[43, 49]`)
  - `Human / Aegean` (`[30, 18]` to `[42, 36]`)
  - `Ithaca Detail` (`[37.7, 20.5]` to `[38.6, 21.0]`, auto-setting `zoom ~9.5` so all 20 Ithacan landmarks are visible)
  - `Wonder World` (`[28, -4]` to `[42, 20]`)
  - `Cosmic Underworld` (`[-6, -8]` to `[22, 50]`)
- **Location Search Omnibox (`Ctrl+K` / `/`):** Instant fuzzy search across all 110 gazetteer labels, aliases, modern equivalents, and kinds (e.g., searching `"Messina"`, `"Circe"`, `"Lipari"`, or `"Naiads"` flies to and opens that location).
- **Share View / Copy Link Button:** Copies the current deep-linked URL hash (`#mode=...&book=...&loc=...`) to the clipboard with a confirmation toast.

## 2. Left Control Panel (`js/ui/layer-controls.js`)

Organized into three clean accordion sections with color-coded legend swatches:

### A. World & Ontological Layer Toggles
- `☑ Real / Human World` (Emerald `#2d6a4f` swatch — 55 locations)
- `☑ Mythological / Wonder World` (Mythic Gold `#d97706` swatch — 39 locations/routes)
- `☑ Cosmic / Underworld` (Chthonic Purple `#6d28d9` swatch — 16 locations)
- `☑ Thresholds & Liminal Zones` (Dual Blue/Gold badge — toggles the `thresholdPane` overlays for **Cape Malea**, **Scheria**, **Aeaea**, and **River Oceanus**)
- *Quick Preset Pill:* `Show All Worlds` / `Isolate World`.

### B. Cartographic Overlays
- `☑ Fantasy Basemap` (Toggles the parchment canvas, custom mythic islands, and underworld gradient)
- `☑ Character Routes` (Toggles `routePane` polylines and directional arrows)
- `☑ Timeline Events` (Highlights locations and route segments active in the current timeline selection)
- `☑ Labels & Citations` (Toggles `labelPane` location labels, route numbers `#1..#60`, and compact citation pills `Od. 10.135`)
- `☐ Epistemic Confidence Halos` (Visualizes `High` / `Medium` / `Low` / `Mythological` / `Cosmic` uncertainty rings prominently across all visible markers)
- `☐ Modern Coastline Ghost` (Renders the 15%-opacity dashed modern Western Mediterranean/North African coastline outline for scholarly comparison)

### C. Traveler & Subplot Filters
- `☑ Odysseus` (Terracotta Crimson `#b8332a` — main journey + optional toggle for `Referenced Past Trips` to Ephyra/Messene)
- `☑ Telemachus` (Ionian Cobalt Blue `#255c99` — Peloponnesian journey & return)
- `☑ Menelaus` (Laconian Amber `#c47d1c` — Aegean & Eastern wanderings + Proteus prophecy vector)
- `☑ Subplots & Cosmic Vectors` (Suitors' `Ambush at Asteris` and Hermes' `Book 24 Psychopomp` route)

## 3. Bottom Dual-Mode Storytelling & Timeline Bar (`js/ui/timeline-bar.js`)

The timeline bar is the primary narrative driver of the atlas. It operates in two user-selectable modes plus an unfiltered "All Books" exploration state:

### A. Mode & Scope Controls
1. **Story Mode Switch (`timelineMode`):**
   - **Narrative Mode (`Books 1–24`):** Follows the order Homer tells the poem.
   - **Chronological Mode (`Story Phases 1–7` & `Steps 1–60`):** Follows the 10-year chronological order in which events actually occurred from the fall of Troy to the final peace on Ithaca.
2. **Filter Scope Switch (`filterScope`):**
   - **`All (Unfiltered Atlas)`:** Shows all active worlds and full character routes simultaneously without book filtering.
   - **`Cumulative (Up to Current)`:** Shows all locations visited and route legs completed *up through* the current Book or Chronological Step (with the current Book/Step brightly highlighted and earlier legs rendered at `55%` opacity).
   - **`Active Only (Isolate Current)`:** Displays *only* the locations and route legs active in the currently selected Book or Chronological Phase/Step.

### B. Two-Tier Interactive Scrubber Track (Books/Phases + Sub-Step Episode Strip)
- **Tier 1 — Primary Scrubber Track:**
  - **In Narrative Mode:** Renders 24 interactive Book segments (`Book 1` to `Book 24`), grouped into the six canonical Homeric tetrads:
    - *Books 1–4 (The Telemachy & Menelaus' Account)*
    - *Books 5–8 (Ogygia to Scheria)*
    - *Books 9–12 (The Apologoi — Odysseus' Flashback at Alcinous' Court)* — marked with a distinctive gold flashback bracket.
    - *Books 13–16 (Return to Ithaca & Reunion at Eumaeus' Stead)*
    - *Books 17–20 (Disguise & Tension in the Palace)*
    - *Books 21–24 (The Bow, Reckoning, Psychopomp & Peace)*
  - **In Chronological Mode:** Renders the **7 Story-Time Phases** defined in [Data Architecture and Schema](/data-architecture.md), cross-badged with the Odyssey Book numbers that narrate each phase.
  - **Character-Aware Book Dimming & Empty-State Prompt:** If a user filters to a subset of characters (e.g., checking *only* `Telemachus`, who has no scenes in Books 5–14), book segments without active events for the selected character(s) are visually muted on the scrubber track. If the user clicks a muted book, the Timeline Banner displays a non-blocking helper pill: *"Telemachus does not appear in Book 11 (Odysseus active) — [Enable Odysseus]"*.
- **Tier 2 — Sub-Step Episode Strip (`activeStep`):**
  - Directly above the primary Book/Phase track, a horizontal strip of numbered episode chips displays the individual stops/events inside the active Book or Phase (e.g., in Book 11: `(1. Aeaea) → (2. Oceanus) → (3. Shore) → (4. Cimmeria) → (5. Trench) → (6. Erebus) → (7. Asphodel) → (8. Hades)`).
  - Clicking `[<]` / `[>]` (`Prev/Next Step`) steps through these sub-stops one by one (automatically advancing to the next Book/Phase at the end of the strip), while `[|<]` / `[>|]` (`Prev/Next Book or Phase`) jumps across whole books or phases.

### C. Frame-Story vs. Embedded Flashback Visualization
A signature literary feature of the *Odyssey* is that two major voyages are narrated as **embedded flashbacks** while the speaker is physically stationary elsewhere:
- **Books 9–12 (Odysseus' Flashback):** Odysseus is physically seated in the **Palace of Alcinous (`ID 51`) on Scheria (`ID 45`)** while narrating his wanderings from Troy (`ID 16`) through the Wonder World and Hades (`ID 73`) to Ogygia (`ID 1`).
- **Book 4 (Menelaus' Flashback):** Menelaus and Telemachus are physically at **Lacedaemon/Sparta (`ID 15/4`)** while Menelaus recounts his storm-driven wanderings from Troy through Crete, Cyprus, Phoenicia, Egypt, Libya, and Pharos/Proteus.

**How the UI & Map Visualize This in Narrative Mode:**
1. **Narrator Frame Anchor Badge:** When the user scrubs into Books 9–12 (or Book 4's homecoming backstory) in Narrative Mode, the Timeline Banner displays a dual-context pill:
   - `Speaking at: Palace of Alcinous, Scheria (Frame)` $\rightarrow$ `Narrating: Flashback Wanderings (Book 10: Aeolia & Aeaea)`.
2. **Map Dual-Highlighting:** On the map canvas, a gentle pulsing **Narrator Anchor Ring** remains visible around Scheria (`ID 51`) while the camera frames and animates the dashed gold-crimson flashback route segments across the Wonder World and Underworld.

### D. Route Playback, Animation & Stationary Interior Book Behavior
- **Transport Controls:** `Play / Pause`, `Previous Step [<]`, `Next Step [>]`, `Previous Book/Phase [|<]`, `Next Book/Phase [>|]`, `Speed (1x / 2x)`, and `☑ Auto-Focus Camera`.
- **Maritime & Overland Route Animation:**
  - When `Play` is clicked on a travel step, the active `RouteSegmentFeature` animates using SVG path `stroke-dashoffset` progression while a directional traveler token (ship icon at sea, traveler emblem on land, shade/portal emblem in the Underworld) glides along the cubic-Bézier curve from `fromLocationId` to `toLocationId`.
- **Stationary / Interior Books (`Books 1, 6–8, 14, 16, 18–23`):**
  - In several books—most notably `Books 18–23` (set inside Odysseus' palace on Ithaca across `Outer Court [99]`, `Stone Threshold [96]`, `Cloister Court [100]`, and `Store Room [106]`), `Book 14` (`Eumaeus' Farmstead [91]`), and `Books 6–8` (`Scheria [45–51]`)—the action unfolds across local sub-landmarks within a single island/palace cluster rather than long-distance sea voyages.
  - **Auto-Zoom & Auto-Spiderfy:** When entering a local/interior book with `Auto-Focus Camera` enabled, the camera smoothly frames the local cluster (`Ithaca Detail` or `Scheria Detail`) and **auto-spiderfies the local sub-landmarks** so individual palace courts, groves, and harbors are clearly separated.
  - **Story Event Beacon Playback:** For stationary sub-steps without macro travel polylines (`activeSegmentIds: []`), playback pulses a golden **Story Event Beacon** on the active landmark(s) and advances through the book's `events[]` cards (`2.5s` per event at `1x`, `1.25s` at `2x`), ensuring continuous playback from Book 1 to Book 24 never stalls.

## 4. Right Location & Passage Inspection Drawer (`js/ui/detail-drawer.js`)

Clicking any location marker, spiderfied sub-landmark, or named sea-passage (`ID 55–57`) opens the right-hand `DetailDrawer` (`380px–440px` width on desktop; slide-up bottom sheet on mobile/tablet).

To satisfy `AGENTS.md` Required Practices 1 & 2, the drawer is explicitly structured into four separated cards:

### Card 1: Header & Ontological Classification
- **Title & Aliases:** Location `Label` (e.g., `Aeaea`) + aliases (`Island of Circe`, `Aeaea (Return)`).
- **World & Role Badges:**
  - Primary World Pill (`Real World`, `Mythological World`, or `Cosmic World`)
  - Secondary World / Threshold Role Pill if applicable (e.g., `Crossroads Hub`, `Liminal Bridge`, `Threshold Boundary`, `Cosmic Seat`)
  - Gazetteer `Kind` badge (`islands`, `cities`, `harbors`, etc.) and `DisplayLevel` (`Level 1–3`).

### Card 2: Homeric Narrative & Journey Visits
- **Narrative Summary:** Concise synthesis of the place's role in the poem.
- **Books Appearing:** Clickable book pills (e.g., `Book 10`, `Book 11`, `Book 12`). Clicking a book pill scrubs the timeline directly to that book.
- **Characters:** Clickable traveler/actor tags (`Odysseus`, `Telemachus`, `Menelaus`, `Suitors`).
- **Journey Visits List (`visits[]`):**
  - For locations visited more than once (such as `Aeolia [64/107]`, `Aeaea [69/109]`, `Ithaca [2]`, `Pylos [3]`, `Pherae [14]`, `Lacedaemon [15]`), displays clean visit cards (`Visit 1 — Book 10, Chrono Step #17`, `Visit 2 — Book 12, Chrono Step #27`).
  - Each visit displays the textual **Navigation Note**, **Direction from Previous Stop**, and **Wind/Weather Condition** (`windDirection`, e.g., `"fair wind"`, `"north wind gale"`).

### Card 3: Trilingual Primary Text Reader (`passages.json`)
- **Edition Switcher Tabs:** `[Butler (Prose)]` | `[Murray (Loeb)]` | `[Greek (Perseus)]` (persisted in `AtlasState.activeTranslation`).
- **Passage Cards:** For every `citationKey` associated with the location's visits:
  - Displays the canonical citation header (e.g., `Odyssey 10.135–198`) and line-numbered text blocks from `passages.json`.
  - Greek text renders in a clear polytonic Greek serif font (`"Gentium Plus"`, `"Palatino Linotype"`, `"Noto Serif"`) with comfortable line height (`1.65`).

### Card 4: Epistemic Status & Connected Places
- **Epistemic Confidence & Modern Identification Box:**
  - Visually separated from the Homeric textual evidence above by a distinct header (*"Geographical Interpretation & Confidence"*).
  - Shows `Confidence` badge (`High`, `Medium`, `Low`, `Mythological`, `Cosmic`), `ModernEquivalent` (`Strait of Messina`, `Aeolian Islands`, `Strait of Gibraltar`, `Hisarlik`, `Traditional Identification`, or `Narrative Topology — Unmapped`), Coordinates (`Lat, Lon`), and any legacy coordinate comparison notes.
- **Connected & Sub-Locations:**
  - If the location is a parent cluster (e.g., `Ithaca`, `Scheria`, `Aeaea`, `Aeolia`, `Pharos`, `Strait of Messina`), lists all clickable **Local Sub-Landmarks** (`subLandmarkIds`, e.g., `Phorcys Harbor`, `Cave of the Naiads`, `Eumaeus' Farmstead`, `House of Circe`, `Scylla`, `Charybdis`).
  - Lists clickable **Narrative Connections** (`relatedLocationIds` — preceding/succeeding route stops and gateways) to let users traverse the poem's spatial graph directly from the drawer.

# Interaction State Machine & Edge-Case Flows

```mermaid
stateDiagram-v2
    [*] --> FullAtlasView: Initial Load (or URL Hash Restore)

    FullAtlasView --> FilteredTimelineView: Scrub Book (1-24) or Chrono Phase (1-7)
    FilteredTimelineView --> RoutePlaybackActive: Click Play
    RoutePlaybackActive --> FilteredTimelineView: Pause or Reach End of Book/Phase
    FilteredTimelineView --> FullAtlasView: Click "All (Unfiltered)"

    state "Map & Drawer Selection" as Selection {
        [*] --> NoSelection
        NoSelection --> ClusterSpiderfied: Click Co-Located Parent at Medium Zoom
        ClusterSpiderfied --> LocationInspected: Click Spiderfied Sub-Landmark
        NoSelection --> LocationInspected: Click Marker / Sea-Passage (ID 55-57) / Route Leg
        LocationInspected --> LocationInspected: Switch Edition (Butler/Murray/Greek) or Click Connected Place
        LocationInspected --> NoSelection: Click Close / Press Esc / Click Empty Sea
    }
```

## Specific Interaction & URL Deep-Linking Rules

1. **URL Hash Synchronization Contract (`replaceState` vs. `pushState`):**
   - `AtlasState` serializes view parameters into the URL hash:
     `#mode=narrative&scope=cumulative&book=11&step=3&worlds=Real,Mythological,Cosmic&thresholds=1&chars=Odysseus&loc=69&lang=murray`
   - To avoid polluting the browser's Back button history during continuous scrubbing or route animation, slider drag events and playback ticks update the URL via `history.replaceState()`.
   - Discrete location selections (`selectedLocationId` changes via marker click, search selection, or connected-place click) use `history.pushState()` so the browser's Back and Forward buttons step cleanly through the user's inspected locations.
2. **Clicking a Co-Located Parent Marker (e.g., `Ithaca [+19]` at `zoom < 8.5`):**
   - Opens `ID 2 Ithaca` in `DetailDrawer` (which lists all 19 Ithacan sub-landmarks in its *Local Sub-Landmarks* section) **and** spiderfies the immediate co-located pins on the map canvas with a `"Zoom to Ithaca Detail"` quick-action button in the popup/drawer.
3. **Clicking a Route Polyline or Named Sea-Passage (`ID 55, 56, 57`):**
   - Clicking `ID 55 Ogygia-to-Scheria Route`, `ID 56 Phaeacian Convoy Route`, or `ID 57 Scherian Sea Lanes` highlights the sea lane and opens its gazetteer record in `DetailDrawer` complete with its Book 5, Book 8, or Book 13 citations.
   - Clicking any other travel leg (`RouteSegmentFeature`) shows a compact tooltip (`"Odysseus: Aeaea → Oceanus (Book 11 • Fair wind)"`) with buttons to inspect either endpoint or jump to that step on the timeline.
4. **Hidden-Layer Auto-Reveal on Explicit Selection:**
   - If a user searches for a location in the omnibox or clicks a connected-place chip whose primary `World` is currently toggled off (or whose `DisplayLevel` is above the current zoom), the map temporarily reveals and highlights that marker with a subtle toast notice (*"Showing Cosmic World location: Hades"*) rather than failing silently.
5. **Keyboard Shortcuts & Accessibility:**
   - `Space`: Play / Pause active route animation
   - `←` / `→`: Previous / Next step (or Book when paused)
   - `1` / `2` / `3` / `4`: Toggle Real, Mythological, Cosmic, and Threshold layers
   - `Ctrl+K` or `/`: Focus Location Search omnibox
   - `Escape`: Close `DetailDrawer` or collapse spiderfied cluster

# Cross-References

- Up: [System Architecture](/system-architecture.md)
- Sibling Level 2 Designs:
  - [Cartography and Coordinate Model](/cartography-and-worlds.md)
  - [Data Architecture and Schema](/data-architecture.md)
- Next Level Down:
  - [Implementation and Migration Plan](/implementation-plan.md)
