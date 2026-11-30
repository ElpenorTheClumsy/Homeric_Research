---
type: Architecture
title: System Architecture
description: High-level technical architecture, stack choices, module structure, and data flow for the static Odyssey interactive atlas.
tags: [architecture, frontend, leaflet, static-app, design]
timestamp: 2026-11-29T13:36:30-05:00
---

# Overview

The Odyssey Interactive Atlas is a **static, client-side web application** deployed under `app/` with zero backend runtime dependencies, database servers, or paid external tile APIs. All spatial data, narrative timelines, routes, and textual passages are pre-compiled from research files into structured JSON and GeoJSON assets that load directly in the browser.

This document defines the Level 1 system architecture connecting the data compilation pipeline, runtime state engine, map renderer, and UI controls. It builds on [Project Overview](/project-overview.md) and [Atlas Objectives](/atlas-objectives.md).

# Architectural Principles

1. **Offline-Ready Static Execution (`http://` and `file://`):** The entire application runs from static files (`HTML`, `CSS`, `JavaScript`, `GeoJSON/JSON`, `SVG`). To ensure the app works both on static hosts (e.g., GitHub Pages, local HTTP server) and when opened directly via `file://` without CORS `fetch()` errors, the compiler emits standard `.geojson`/`.json` files alongside a pre-bundled `app/data/atlas-bundle.js` script fallback.
2. **Pre-Compiled Data, Clean Runtime:** Rather than parsing and joining nine disparate `.tsv` tables and 3.1 MB of `.md` text files in the browser on every page load, a reproducible compiler script (`scripts/compile_atlas_data.ps1` / `scripts/compile_atlas_data.py`) reconciles the repository's research tables (`Locations/`) and text extracts (`Texts/`) into normalized, validated `GeoJSON` and `JSON` datasets in `app/data/`.
3. **Unidirectional State Flow & Shareable URLs:** User actions (toggling worlds, selecting characters, switching Narrative vs. Chronological mode, scrubbing the Book/Timeline slider, or clicking a location) update a central `AtlasState` store. `AtlasState` synchronizes with the URL hash (e.g., `#mode=narrative&book=11&worlds=Real,Mythological,Cosmic&chars=Odysseus&loc=69`) and notifies the Map Renderer, Route Animator, Timeline Bar, and Detail Drawer.
4. **Custom Cartographic Control in Geographic Space:** All 107 placed locations in `Master_Travel_Gazetteer_QGIS_v.tsv`—including Real Mediterranean sites (`Lat 26°..41°`), Mythological islands (`Lat 29°..41°, Lon -2°..17.2°`), and the symbolic West-to-East Cosmic Underworld belt (`Lat -4°..13°, Lon -24°..48°`)—live in a unified geographic coordinate space. The map uses Leaflet (`EPSG:4326`) with custom vector/SVG basemap layers covering `Lat [-10°, 46°], Lon [-28°, 52°]`, avoiding commercial street-map tiles.
5. **Epistemic Transparency:** In accordance with repository guidelines, the architecture preserves the distinction between Homeric textual evidence (`Navigation`, `Citation`, `World`) and modern scholarly hypotheses (`Confidence`, `ModernEquivalent`), encoding uncertainty visually on the map and explicitly in location panels.

# Technology Stack

| Layer | Choice | Rationale |
|---|---|---|
| **Core Runtime** | Vanilla JavaScript (ES2022), HTML5, Modern CSS | Zero build-bundler requirement for runtime; fast, inspectable, and durable. |
| **Map Engine** | **Leaflet.js** (with custom SVG/Canvas panes) | Lightweight support for GeoJSON layers, custom markers, spiderfying/decluttering, and SVG path animations without requiring WebGL tile servers. |
| **Spatial & Narrative Data** | **GeoJSON** (`locations.geojson`, `routes.geojson`, `basemap.geojson`) + **JSON** (`timeline.json`, `passages.json`) + `atlas-bundle.js` | Native compatibility with Leaflet and GIS tools (QGIS) while supporting rich nested metadata and zero-CORS local `file://` loading. |
| **Data Compiler** | PowerShell / Python script (`scripts/compile_atlas_data.ps1` / `.py`) | Reconciles source TSV tables in `Locations/` and slices cited CEX passages from `Texts/`, validating IDs `1–110` and outputting clean assets to `app/data/`. |

# System Component Diagram

```mermaid
flowchart TD
    subgraph Repo["Research Repository (Source Data)"]
        TSV["9 Gazetteer, Timeline & Traveler TSVs\n(Locations/)"]
        TXT["3.1 MB Odyssey CEX Texts\n(Butler, Murray, Greek in Texts/)"]
    end

    subgraph Build["Data Compilation Step"]
        COMP["scripts/compile_atlas_data.py\n(Normalizes schemas, resolves citations)"]
    end

    subgraph StaticAssets["Static App Assets (app/data/)"]
        LOC["locations.geojson\n(IDs 1-110: 107 points + 3 null-geom routes)"]
        RTE["routes.geojson\n(Odysseus, Telemachus, Menelaus paths)"]
        TML["timeline.json\n(Book 1-24 Narrative & Chronological sequences)"]
        PSG["passages.json\n(~150 KB pre-sliced Butler/Murray/Greek excerpts)"]
        BMP["basemap.geojson / SVG\n(Mediterranean coastlines + Cosmic belt)"]
    end

    subgraph ClientApp["Browser Runtime (app/)"]
        LOADER["DataLoader\n(HTTP fetch with atlas-bundle.js fallback)"]
        STATE["AtlasState Store + URL Hash Sync\n(Worlds, Thresholds, Mode, Book/Epoch, Characters, SelectedID)"]
        MAP["MapView (Leaflet)\n(Basemap, World Panes, DisplayLevel 1-3, Spiderfier)"]
        ANIM["RouteRenderer & Animator\n(Directional paths, active segments, playback)"]
        CTRL["ControlPanel & TimelineBar\n(World/Role toggles, Mode switch, Scrubber)"]
        DRAWER["DetailDrawer\n(Location card, confidence/evidence, trilingual reader)"]
    end

    TSV --> COMP
    TXT --> COMP
    COMP --> LOC
    COMP --> RTE
    COMP --> TML
    COMP --> PSG

    LOC --> LOADER
    RTE --> LOADER
    TML --> LOADER
    PSG --> LOADER
    BMP --> LOADER

    LOADER --> STATE
    CTRL -->|User Input| STATE
    MAP -->|Click Location / Segment| STATE
    STATE -->|State Change Events| MAP
    STATE -->|State Change Events| ANIM
    STATE -->|State Change Events| CTRL
    STATE -->|State Change Events| DRAWER
```

# Data Reconciliation & Ontology Decisions

To bridge the raw research files and the runtime engine cleanly, the architecture enforces five core data-normalization rules during compilation:

1. **Two-Level World & Ontological Role Taxonomy:**
   - **Primary `world` (`Real` | `Mythological` | `Cosmic`):** Normalized from the gazetteer's `World` (`Real`, `Myth`, `Cosmic`) and `MapLayer` (`Historical`, `Mythological`, `Cosmic`, stripped of trailing whitespace). These drive the three primary world layer toggles.
     - *Special Case (`ID 54 Olympus`):* Has `World=Real` and `MapLayer=Cosmic`. It is tagged with `world: "Real"` and `secondaryWorld: "Cosmic"`, remaining visible whenever either `Real` or `Cosmic` is toggled on.
   - **Orthogonal `narrativeRole` (`liminal` | `boundary` | `hub` | `null`):** Derived from project research documents so that threshold places—such as **Scheria** (`liminal`), **Cape Malea** (`boundary`), **Oceanus / Cimmeria / Gates** (`boundary`), and **Aeaea** (`hub`)—stay in their primary world while supporting an independent **"Thresholds & Liminal Zones"** visual overlay.
2. **Coherent Handling of All 110 Gazetteer IDs (`1–110`):**
   - **107 Point Locations:** Rendered as GeoJSON `Point` features in `locations.geojson`.
   - **3 Route-Only Sea-Passages (`ID 55, 56, 57`):** Stored in `locations.geojson` with valid RFC 7946 `"geometry": null` so every ID `1–110` resolves in lookups, while their `LineString` geometries live in `routes.geojson` cross-referenced by `locationId`.
   - **3 Revisit IDs (`ID 107 Aeolia 2nd Visit`, `ID 108 Home of Aeolus 2nd Visit`, `ID 109 Aeaea Return`):** Retained as valid route-step IDs for journey ordering, and linked via `parentLocationId` (`64`, `65`, `69`) so clicking Aeolia or Aeaea on the map displays both visits in one consolidated location panel rather than stacking duplicate markers.
3. **Decluttering Co-Located Landmarks (`DisplayLevel 1–3` & Spiderfying):**
   - Several local sub-landmarks share identical coordinates (e.g., 11 Ithaca locations at `38.367, 20.717`; Pharos `ID 29–31` at `31.213, 29.885`; Sparta/Lacedaemon `ID 4, 15` at `37.075, 22.430`).
   - At regional zoom, only `DisplayLevel 1` markers appear; at medium zoom, `DisplayLevel 2` appears; at local zoom, `DisplayLevel 3` sub-landmarks appear with deterministic micro-offsets or radial spiderfying so every landmark is individually clickable.
4. **Narrative vs. Chronological Timeline Alignment:**
   - The compiler reconciles `Odyssey_Master_Timeline.tsv`, the ordered `_Route` TSVs, and the cited `_travel` TSVs so every route step carries both a **Narrative Book (`1..24`)** and a **Chronological Sequence Index (`1..N`)**.
5. **Pre-Sliced Trilingual Text Passages (`passages.json`):**
   - The full CEX source files (`Texts/Butler_texts.md` in paragraph chunks, `Texts/Murray_texts.md` in 5-line chunks, and `Texts/Greek_Texts.md` in 1-line chunks) total **3.09 MB** across Books 1–24.
   - Instead of shipping 3.1 MB to the browser, `compile_atlas_data.py` parses citation ranges (`1.44-63`, `11.150+`, `Book 5`), intersects them with the CTS URN line intervals of all three editions, and outputs a compact `passages.json` (~150 KB) containing only the cited passage windows.

# Directory Structure (`app/` and `scripts/`)

```text
Odyssey_Atlas_Project/
├── scripts/
│   └── compile_atlas_data.py       # Compiles TSVs + Texts into app/data/ JSON, GeoJSON & JS bundle
├── app/
│   ├── index.html                  # Main application shell
│   ├── css/
│   │   ├── main.css                # Layout, typography, parchment theme variables
│   │   ├── map.css                 # Custom marker styles, confidence halos, SVG path animations
│   │   └── panels.css              # Control sidebar, bottom timeline bar, right detail drawer
│   ├── js/
│   │   ├── app.js                  # Entry point: initializes DataLoader, State, and Views
│   │   ├── state.js                # Central reactive state store (AtlasState + URL hash sync)
│   │   ├── data-loader.js          # Loads GeoJSON/JSON via fetch() with atlas-bundle.js fallback
│   │   ├── map/
│   │   │   ├── map-view.js         # Leaflet instance, bounds, DisplayLevel filtering & spiderfying
│   │   │   ├── basemap-layer.js    # Fantasy parchment coastline & Cosmic realm shading
│   │   │   ├── location-layers.js  # Real, Mythological, Cosmic markers + Threshold/Liminal badges
│   │   │   └── route-layers.js     # Character polyline rendering and journey playback animation
│   │   └── ui/
│   │       ├── layer-controls.js   # World, threshold, route, character, and label toggles
│   │       ├── timeline-bar.js     # Narrative/Chronological switch, Book/Epoch scrubber, playback
│   │       └── detail-drawer.js    # Location card, visits, confidence/evidence, trilingual passages
│   ├── data/
│   │   ├── basemap.geojson         # Coastlines and symbolic realm polygons
│   │   ├── locations.geojson       # Unified location features (IDs 1-110, revisit links, roles)
│   │   ├── routes.geojson          # Character route segments with book & chronological indices
│   │   ├── timeline.json           # Book 1-24 Narrative index & Chronological epoch sequence
│   │   ├── passages.json           # Pre-sliced Butler, Murray, and Greek passages by citation key
│   │   └── atlas-bundle.js         # Zero-CORS fallback bundle for direct file:// opening
│   └── assets/
│       ├── icons/                  # Custom SVG markers by Kind (city, island, harbor, cave, cosmic)
│       └── textures/               # Parchment background and compass rose SVGs
```

# Core Runtime Subsystems

## 1. Central State Store (`AtlasState`)

The single source of truth for the UI and map layers holds:

- `activeWorlds`: Set of visible primary world layers (`Real`, `Mythological`, `Cosmic`)
- `showThresholds`: Boolean toggle highlighting `liminal`, `boundary`, and `hub` locations/zones (Scheria, Cape Malea, Oceanus, Aeaea)
- `layerVisibility`: Flags for `basemap`, `routes`, `timelineEvents`, `labels`, `uncertaintyHalos`
- `activeCharacters`: Set of active travelers (`Odysseus`, `Telemachus`, `Menelaus`)
- `timelineMode`: `'narrative'` (poem presentation order, Books 1–24) or `'chronological'` (story-time sequence from the fall of Troy to the final peace on Ithaca)
- `filterScope`: `'cumulative'` (show journey up to current point) or `'activeOnly'` (isolate current Book/Epoch)
- `activeBook`: Integer `1..24` or `'all'` (primary scrubber in Narrative Mode)
- `activeChronoPhase`: Integer `1..N` or `'all'` (primary scrubber in Chronological Mode, cross-displaying the corresponding Odyssey Book numbers)
- `activeStep`: Step index within the selected book or chronological phase for animated route playback
- `selectedLocationId`: Currently inspected location `ID` (resolving revisit aliases `107–109` to their parent card with visit tabs)
- `activeTranslation`: `'butler'` | `'murray'` | `'greek'` (selected text edition in the passage reader)
- `zoomDisplayLevel`: `1`, `2`, or `3` (derived from current map zoom to reveal local landmarks progressively)

## 2. Map & Cartographic Subsystem (`js/map/`)

Manages the Leaflet canvas (`Lat [-10°, 46°], Lon [-28°, 52°]`) and custom pane z-indices:
1. **Basemap Pane:** Recognizable Mediterranean coastlines, parchment sea texture, and the southern Cosmic/Underworld darkness gradient (`Lat < 15°`).
2. **Threshold & Realm Overlay Pane:** Symbolic boundaries and zones (Cape Malea transition arc, Oceanus cosmic river boundary, Scheria liminal halo).
3. **Route Pane:** Traveler polylines (`Odysseus`, `Telemachus`, `Menelaus`), directional arrows, dashed flashback indicators, and animated active segments.
4. **Location Marker Pane:** World-colored (`Real`, `Mythological`, `Cosmic`) and kind-shaped markers with epistemic confidence indicators (`High/Medium/Low` vs. `Mythological/Cosmic`), filtered by `DisplayLevel` and spiderfied when co-located.
5. **Label & Tooltip Pane:** Readability-prioritized serif typography scaled by `DisplayLevel`.

## 3. Dual-Mode Timeline & Route Playback Engine

- **Narrative Mode (Books 1–24):** Scrubs through Homer's storytelling order. Highlights the frame narrative distinction (e.g., in Books 9–12, Odysseus is physically at Scheria narrating his flashback wanderings from Troy to Ogygia; in Book 4, Telemachus is at Sparta while Menelaus narrates his wanderings to Egypt/Pharos).
- **Chronological Mode (Story-Time Sequence):** Reorders events into actual chronological progression (1. Fall of Troy & Parallel Departures $\rightarrow$ 2. Odysseus' Wanderings & Menelaus' Eastern Wanderings $\rightarrow$ 3. Seven Years on Ogygia & Telemachus' Peloponnesian Journey $\rightarrow$ 4. Scheria Transition $\rightarrow$ 5. Return & Reckoning on Ithaca), always showing a badge indicating which Book(s) narrate each step.

## 4. Location & Passage Inspection Subsystem (`DetailDrawer`)

- Opens when a location marker, spiderfied sub-landmark, route segment (`ID 55–57`), or timeline event is clicked.
- Separates **Textual & Narrative Evidence** (World, Narrative Role, Books Appearing, Characters, Journey Visits & Wind/Navigation notes, and Butler/Murray/Greek text passages) from **Geographical Interpretation** (`Confidence` level and `ModernEquivalent` note).

# Cross-References

- Next level down:
  - [Cartography and coordinate model](/cartography-and-worlds.md)
  - [Unified data schemas](/data-architecture.md)
  - [UI layout and interaction flows](/ui-and-interaction.md)
  - [Phased build plan](/implementation-plan.md)
