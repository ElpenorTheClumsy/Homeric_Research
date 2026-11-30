---
type: Implementation Plan
title: Implementation and Migration Plan
description: Phased build milestones, data compilation scripts, module delivery order, and verification criteria for the Odyssey Interactive Atlas.
tags: [implementation, roadmap, milestones, testing, migration]
timestamp: 2026-11-29T14:04:30-05:00
---

# Overview

This Level 3 document translates the architectural specifications in [System Architecture](/system-architecture.md), [Cartography and Coordinate Model](/cartography-and-worlds.md), [Data Architecture and Schema](/data-architecture.md), and [UI, Interaction, and Storytelling](/ui-and-interaction.md) into an actionable, phased implementation sequence.

Each phase produces a self-contained, testable deliverable with explicit acceptance criteria, progressing from **Phase 1 (Data Compilation & Validation)** through **Phase 5 (Visual Polish & QA)**.

# Phased Delivery Roadmap

```mermaid
flowchart LR
    P1["Phase 1: Data Compiler & Basemap\n(scripts/compile_atlas_data.ps1\n-> app/data/*.geojson, *.json)"]
    P2["Phase 2: Core App Shell & Map Engine\n(AtlasState, Leaflet EPSG:4326,\n3 World Layers, Spiderfier)"]
    P3["Phase 3: Routes & Dual Timeline\n(Curved Polylines, Book 1-24 &\nChrono Scrubber, Route Animator)"]
    P4["Phase 4: Inspection Drawer & Reader\n(Location Cards, Epistemic Box,\nButler/Murray/Greek CEX Reader)"]
    P5["Phase 5: Search, Polish & QA\n(Omnibox, Keyboard Shortcuts,\nResponsive Layout, Audit)"]

    P1 --> P2 --> P3 --> P4 --> P5
```

---

# Phase 1: Data Migration, CEX Slicing & Composite Basemap (`scripts/` & `app/data/`)

## Goal
Build and run the deterministic compiler (`scripts/compile_atlas_data.ps1`, with optional Python mirror) that transforms the nine research TSVs in `Locations/` and the three 3.1 MB CEX text files in `Texts/` into validated runtime datasets under `app/data/`.

## Deliverables
1. **`scripts/compile_atlas_data.ps1`:**
   - Parses `Master_Travel_Gazetteer_QGIS_v.tsv` (`ID 1–110`) and `Master_Travel_Gazetteer.tsv`.
   - Applies the two-level ontology (`world`: `Real | Mythological | Cosmic`, `secondaryWorld`, and `narrativeRole`: `liminal | boundary | hub | null`).
   - Enriches the 5 orphan IDs (`ID 93 Elis`, `ID 103 Rock of Leucas`, `ID 104 Gates of the Sun`, `ID 105 Gates of Dreams`, `ID 110 Mount Atlas`) and 4 route-only IDs (`ID 102 Meadow of Asphodel`, `ID 107–109` revisits).
   - Assigns `clusterGroupId` and deterministic local `displayCoordinates` micro-offsets for co-located clusters (`Ithaca`, `Scheria`, `Pharos`, `Sparta/Lacedaemon`, `Asteris`, `Strait of Messina`, `Aeaea`, `Aeolia`, and the Cyrenaican coastal display coordinate `[20.1, 32.1]` for `ID 28 Libya`).
   - Generates curved cubic-Bézier `LineString` segments in `routes.geojson`, applying all six route normalization rules:
     1. Inserts `ID 34 Cape Malea` between `ID 58 Ismarus` and `ID 59 Lotus-Eaters`.
     2. Orders Book 11 Underworld stops monotonically West-to-East (`Oceanus -> Shore -> Cimmeria -> Trench -> Erebus -> Asphodel -> Hades -> House of Hades`).
     3. Shapes Book 12 `Sirens -> Strait of Messina (ID 78–80) -> Thrinacia` as a clockwise maritime loop around Sicily.
     4. Separates Suitors' `AmbushSubplot` (`ID 41–43`) and Book 24 `Psychopomp` (`ID 103–105, 102`) from Telemachus' and Odysseus' main tracks.
     5. Separates Menelaus' `FrameStory` (`ID 15`) and `ProteusProphecy` (`ID 40, 39`) from his physical voyage (`ID 16 Troy -> ... -> Pharos -> Lacedaemon`).
     6. Builds canonical geometries for sea-passages `ID 55, 56, 57`.
   - Generates `timeline.json` with all 24 Narrative Books (`narrativeBooks`) and 7 Chronological Phases (`chronologicalPhases`), including Leaflet-native `cameraBounds` (`[[southLat, westLon], [northLat, eastLon]]`) and sub-step event arrays.
   - Sanitizes CEX line anomalies (`Murray` duplicate `:6.320#` and typo `:16.580#`, `Greek` transposed `:14.64/63#`), resolves all standard and 12 non-standard citations, and outputs `passages.json` (~150 KB).
   - Generates `basemap.geojson` procedurally from embedded multi-vertex control polygons (Eastern Mediterranean coastlines `Lon >= 16.5°E` + hybrid Sicily/Calabria and Gibraltar anchors, Western Wonder-World custom mythic island polygons centered on gazetteer coordinates, optional modern ghost coastline, encircling River Oceanus spline, and West-to-East Cosmic Underworld zone polygons), requiring zero external GIS downloads or network access.
   - Emits `app/data/atlas-bundle.js` (`window.__ATLAS_DATA__`) for zero-CORS `file://` compatibility.

## Phase 1 Verification Criteria
- Running `powershell -ExecutionPolicy Bypass -File scripts/compile_atlas_data.ps1 -Check` exits with code `0` and verifies:
  - All 110 IDs (`1..110`) present in `locations.geojson` (`107` Points + `3` null-geometry sea-passages) with non-empty `booksAppearing`, `summary`, and `characters`.
  - Every `citationKey` in `locations.geojson`, `routes.geojson`, and `timeline.json` resolves to non-empty `butler`, `murray`, and `greek` arrays in `passages.json`.
  - Every `cameraBounds` in `timeline.json` satisfies `southLat < northLat` and `westLon < eastLon`.

---

# Phase 2: Core Application Shell, State Store & Multi-World Map (`app/`)

## Goal
Stand up the static frontend in `app/` with the parchment fantasy theme, `AtlasState` store (with URL hash sync), Leaflet `L.CRS.EPSG4326` canvas, composite basemap, world/threshold layer toggles, `DisplayLevel 1–3` zoom filtering, and co-located landmark spiderfying.

## Deliverables
1. **`app/index.html` & `app/css/` (`main.css`, `map.css`, `panels.css`):**
   - Full-viewport responsive layout, aged-vellum parchment palette, classical typography, and custom SVG marker/glyph styles.
   - Local Leaflet asset inclusion (`app/vendor/leaflet/`, with a self-contained native SVG/Canvas `EPSG:4326` pan/zoom/pane engine fallback so the app operates 100% offline in air-gapped or sandboxed environments with zero CDN requirement).
2. **`app/js/state.js` & `app/js/data-loader.js`:**
   - `DataLoader` loads `app/data/*.geojson` and `*.json` over HTTP with automatic fallback to `window.__ATLAS_DATA__` over `file://`.
   - `AtlasState` reactive store with `history.replaceState` / `history.pushState` URL hash synchronization.
3. **`app/js/map/map-view.js`, `basemap-layer.js`, `location-layers.js`:**
   - Leaflet map initialized in `L.CRS.EPSG4326` (`minZoom: 2.5, maxZoom: 12, zoomSnap: 0.25`) with the five ordered custom panes (`basemapPane`, `thresholdPane`, `routePane`, `markerPane`, `labelPane`).
   - Renders `basemap.geojson` (Real coastlines, Wonder-World Sea mythic islands, encircling River Oceanus, West-to-East Cosmic Underworld gradient, and toggleable Modern Coastline Ghost).
   - Renders all 107 point locations styled by **World (color)**, **Kind (SVG glyph)**, and **Epistemic Confidence (ring style)**, plus the `thresholdPane` overlays (Cape Malea arc, Scheria liminal halo, Aeaea crossroads rose, Oceanus boundary).
   - Implements `DisplayLevel 1–3` zoom gating, parent cluster count badges (`Ithaca +19`), and screen-space radial spiderfying (`28–45px` spokes) on cluster click.
4. **`app/js/ui/layer-controls.js` & Header Quick-Jumps:**
   - Left Control Panel toggles for Worlds (`Real`, `Mythological`, `Cosmic`, `Thresholds`), Overlays (`Basemap`, `Routes`, `Timeline Events`, `Labels & Citations`, `Confidence Halos`, `Modern Ghost`), and Camera Quick-Jump bookmarks (`All Worlds`, `Human / Aegean`, `Ithaca Detail`, `Wonder World`, `Cosmic Underworld`).

## Phase 2 Verification Criteria
- Map renders cleanly both over local HTTP server and `file://`.
- Each World and Overlay checkbox independently toggles its corresponding features; `ID 54 Olympus` remains visible under either `Real` or `Cosmic`.
- Zooming from `zoom 3.0` to `zoom 9.5` progressively reveals `DisplayLevel 2` and `DisplayLevel 3` markers; clicking `Ithaca` at `zoom 5.0` spiderfies its co-located sub-landmarks cleanly.

---

# Phase 3: Traveler Routes, Dual-Mode Timeline & Playback Engine

## Goal
Implement the curved multi-character route renderer (`route-layers.js`) and the two-tier bottom Timeline Bar (`timeline-bar.js`) supporting **Narrative Mode (`Books 1–24`)**, **Chronological Mode (`Phases 1–7`)**, sub-step episode scrubbing, flashback dual-highlighting, and animated route playback.

## Deliverables
1. **`app/js/map/route-layers.js`:**
   - Renders traveler polylines (`Odysseus`, `Telemachus`, `Menelaus`), subplot tracks (`Suitors' Ambush`, `Book 24 Psychopomp`, `Proteus Prophecy`, `Referenced Past Trips`), and clickable sea-passages (`ID 55, 56, 57`).
   - Supports `All`, `Cumulative`, and `Active Only` visibility scopes.
   - Renders pulsing **Narrator Anchor Rings** on `Scheria (ID 51)` during Books 9–12 and `Lacedaemon (ID 15)` during Book 4 in Narrative Mode while styling flashback legs with dashed gold-crimson strokes.
   - Animates active route segments via SVG `stroke-dashoffset` and a moving directional traveler token, plus golden **Story Event Beacons** for stationary/interior steps (`Books 1, 6–8, 14, 16, 18–23`).
2. **`app/js/ui/timeline-bar.js`:**
   - Mode toggle (`Narrative` $\leftrightarrow$ `Chronological`), Scope toggle (`Cumulative` | `Active` | `All`), transport buttons (`[|<]`, `[<]`, `[Play/Pause]`, `[>]`, `[>|]`), speed selector (`1x` / `2x`), and `☑ Auto-Focus Camera`.
   - Primary Book `1–24` / Phase `1–7` scrubber track with character-aware book dimming and empty-state helper prompt.
   - Secondary **Sub-Step Episode Strip** for stepping through individual stops within the active Book or Phase.

## Phase 3 Verification Criteria
- Switching between `Narrative` and `Chronological` mode updates the scrubber track, active segments, and cross-referenced Book badges accurately.
- Scrubbing Books `1..24` or clicking `Play` steps smoothly through all travel legs and stationary palace/council events (auto-framing and auto-spiderfying Ithaca during Books 18–23 when `Auto-Focus Camera` is active).

---

# Phase 4: Location & Trilingual Passage Inspection Drawer

## Goal
Implement the right-hand `DetailDrawer` (`detail-drawer.js`) presenting the 4-card scholarly and literary breakdown for any selected location, spiderfied sub-landmark, or named sea-passage (`ID 55–57`).

## Deliverables
1. **`app/js/ui/detail-drawer.js`:**
   - **Card 1 (Header & Ontology):** Title, aliases, Primary/Secondary World pills, Threshold Role badge, `Kind`, and `DisplayLevel`.
   - **Card 2 (Homeric Narrative & Visits):** Summary, clickable `Books Appearing` pills (which scrub the timeline to that book), clickable character tags, and multi-visit cards (`Visit 1`, `Visit 2`) with Navigation Notes, Direction, and Wind Direction.
   - **Card 3 (Trilingual Primary Text Reader):** Tab switcher (`[Butler]` | `[Murray]` | `[Greek]`) rendering pre-sliced CEX passages from `passages.json` with CTS line numbers and polytonic Greek typography.
   - **Card 4 (Epistemic Status & Connected Places):** Distinct *"Geographical Interpretation & Confidence"* box (`Confidence`, `ModernEquivalent`, coordinates, legacy comparison notes) + clickable chips for `subLandmarkIds` and `relatedLocationIds`.

## Phase 4 Verification Criteria
- Clicking any point marker, spiderfied sub-landmark, or sea-passage (`ID 55–57`) opens `DetailDrawer` with complete metadata and zero missing citations.
- Clicking a `Aeolia (64)` or `Aeaea (69)` marker displays both Visit 1 and Visit 2 (`ID 107/108/109`).
- Switching between `Butler`, `Murray`, and `Greek` tabs updates the passage text immediately and persists the chosen edition across location selections.

---

# Phase 5: Search Omnibox, Keyboard Navigation, Responsive Polish & QA

## Goal
Complete the search omnibox, keyboard shortcuts, `< 1024px` responsive panel mutual exclusion, and final end-to-end verification against all requirements in [Atlas Objectives](/atlas-objectives.md) and [AGENTS.md](../AGENTS.md).

## Deliverables
1. **Search Omnibox (`Ctrl+K` / `/`):** Fuzzy search across all 110 IDs by label, alias, modern equivalent, or kind, with auto-reveal toast when selecting a location on a currently hidden layer.
2. **Keyboard Shortcuts & Share Link:** `Space` (play/pause), `←`/`→` (prev/next step), `1–4` (world/threshold toggles), `Escape` (close drawer), and `[Share View / Copy Link]` clipboard button.
3. **Responsive Layout (`< 1024px` & `< 768px`):** Mutual exclusion between Left Control Panel and Right Detail Drawer on tablet/mobile, with 3-snap bottom-sheet behavior on mobile.
4. **End-to-End Verification & OKF Documentation Update:** Update `docs/index.md` and `docs/log.md` to record completion of the application implementation.

# Cross-References

- Up:
  - [System Architecture](/system-architecture.md)
  - [Cartography and Coordinate Model](/cartography-and-worlds.md)
  - [Data Architecture and Schema](/data-architecture.md)
  - [UI, Interaction, and Storytelling](/ui-and-interaction.md)
- Product Requirements:
  - [Project Overview](/project-overview.md)
  - [Atlas Objectives](/atlas-objectives.md)
