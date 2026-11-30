---
type: Architecture
title: Data Architecture and Schema
description: Unified GeoJSON and JSON data schemas, source TSV/CEX compilation pipeline, ID reconciliation, orphan lookup tables, and CEX citation sanitization rules.
tags: [data, schema, geojson, json, compiler, cts, citations]
timestamp: 2026-11-29T13:55:00-05:00
---

# Overview

The repository's research data is distributed across nine `.tsv` files, two qualitative `.md` location inventories, and three 3.1 MB CEX-formatted Odyssey text files (`Butler`, `Murray`, and `Greek`, totaling 15,907 lines). Because preserving raw TSV files at runtime is not a constraint, a deterministic compilation script (`scripts/compile_atlas_data.ps1` / `scripts/compile_atlas_data.py`) reconciles, normalizes, and compiles these sources into five static datasets under `app/data/` (plus a zero-CORS `atlas-bundle.js` script wrapper for direct `file://` execution).

> [!NOTE]
> **Windows Host Portability:** The compiler pipeline is specified as a deterministic transformation that runs natively via PowerShell/.NET (`scripts/compile_atlas_data.ps1`, requiring zero external runtimes on Windows) or Python (`scripts/compile_atlas_data.py`).

This Level 2.2 design document specifies the source-to-target mapping, ID reconciliation rules (`ID 1–110`, including orphan and route-only IDs), CEX text sanitization and citation interval parsing, and exact JSON/GeoJSON schemas consumed by the browser runtime. It builds on [System Architecture](/system-architecture.md) and [Cartography and Coordinate Model](/cartography-and-worlds.md).

# Source-to-Target Data Pipeline

```mermaid
flowchart LR
    subgraph Sources["Research Source Files"]
        QGIS["Master_Travel_Gazetteer_QGIS_v.tsv\n(110 records, coordinates, DisplayLevel)"]
        MTG["Master_Travel_Gazetteer.tsv\n(Legacy comparison notes)"]
        TL["Odyssey_Master_Timeline.tsv\n(Book 1-24 summaries & RouteGroups)"]
        ORT["Odysseus_Route_Chronological.tsv\nOdysseus_Route_Narrative.tsv"]
        TRT["Telemachus_route.tsv\nMenelaus_Route.tsv"]
        TRV["Odysseus_travel.tsv\nTelemachus_travel.tsv\nMenelaus_travel.tsv"]
        PROSE["homeric_odyssey_locations.md\nLocations_real_vs_mythological.md"]
        CEX["Texts/Butler_texts.md\nTexts/Murray_texts.md\nTexts/Greek_Texts.md"]
    end

    subgraph Compiler["scripts/compile_atlas_data.ps1 (.py)"]
        NORM["1. ID & Ontology Normalizer\n(IDs 1-110, Orphans, Worlds, Roles, Revisits)"]
        RGEN["2. Route & Geometry Builder\n(Malea waypoint, Book 11 order, Curvature, IDs 55-57)"]
        TGEN["3. Dual Timeline Indexer\n(Narrative Books 1-24 vs. Chronological Phases 1-7)"]
        CGEN["4. CEX Sanitizer & Citation Slicer\n(Interval intersection across Butler/Murray/Greek)"]
    end

    subgraph Targets["Compiled Runtime Assets (app/data/)"]
        LOC["locations.geojson"]
        RTE["routes.geojson"]
        TML["timeline.json"]
        PSG["passages.json"]
        BMP["basemap.geojson"]
        BND["atlas-bundle.js\n(window.__ATLAS_DATA__)"]
    end

    QGIS --> NORM
    MTG --> NORM
    PROSE --> NORM
    TRV --> NORM

    ORT --> RGEN
    TRT --> RGEN
    TRV --> RGEN
    NORM --> RGEN

    TL --> TGEN
    RGEN --> TGEN

    CEX --> CGEN
    TRV --> CGEN

    NORM --> LOC
    RGEN --> RTE
    TGEN --> TML
    CGEN --> PSG
    LOC --> BND
    RTE --> BND
    TML --> BND
    PSG --> BND
    BMP --> BND
```

# Schema Specifications

## 1. `app/data/locations.geojson`

Contains all **110 gazetteer records (`ID 1` through `ID 110`)** as an RFC 7946 GeoJSON `FeatureCollection`:
- **107 Point Records:** Have `"geometry": { "type": "Point", "coordinates": [lon, lat] }` (strict RFC 7946 `[longitude, latitude]` order).
- **3 Route-Only Sea-Passage Records (`ID 55, 56, 57`):** Have `"geometry": null` and `"linkedRouteFeatureId": "sea-passage-55"` (referencing their `LineString` / `MultiLineString` geometry in `routes.geojson`), preserving 100% ID lookup coherence.
- **3 Revisit Alias Records (`ID 107, 108, 109`):** Retained in `locations.geojson` with `"isRevisitAlias": true` and `"parentLocationId": 64 | 65 | 69`. Their visit events are also merged into the `visits[]` array of their canonical parent location so the map renders a single consolidated marker at `(38.5, 14.9)` and `(32.0, 10.0)`.

### Feature Schema (`LocationFeature`)

```json
{
  "type": "Feature",
  "id": 69,
  "geometry": {
    "type": "Point",
    "coordinates": [10.000, 32.000]
  },
  "properties": {
    "id": 69,
    "label": "Aeaea",
    "aliases": ["Aeaea (Return)", "Island of Circe"],
    "revisitIds": [109],
    "parentLocationId": null,
    "isRevisitAlias": false,
    "kind": "islands",
    "world": "Mythological",
    "secondaryWorld": null,
    "sourceWorldRaw": "Myth",
    "sourceMapLayerRaw": "Mythological",
    "narrativeRole": "hub",
    "roleLabel": "Crossroads of the Wonder World & Gateway to Hades",
    "displayLevel": 1,
    "clusterGroupId": "aeaea-cluster",
    "subLandmarkIds": [70],
    "displayCoordinates": [10.000, 32.000],
    "epistemic": {
      "confidence": "Mythological",
      "modernEquivalent": null,
      "legacyCoordinates": [2.000, 32.000],
      "identificationNote": "Enchanted wooded island of Circe; mapped by narrative topology as the central hub of the Wonder World rather than confirmed physical geography."
    },
    "booksAppearing": [8, 9, 10, 11, 12],
    "characters": ["Odysseus"],
    "routeGroups": ["Circe", "Flashback"],
    "summary": "Enchanted, heavily wooded island of the goddess Circe; central crossroads of the Wonder World and launching point for the Underworld katabasis.",
    "visits": [
      {
        "visitIndex": 1,
        "locationId": 69,
        "character": "Odysseus",
        "narrativeBook": 10,
        "chronologicalStep": 17,
        "narrativeStep": 23,
        "routeGroup": "Circe",
        "navigationNote": "Island of Circe; crew transformed into swine, Hermes gives moly, year-long stay before Underworld departure.",
        "directionFromPrev": null,
        "windDirection": null,
        "citationKeys": ["10.135-198"]
      },
      {
        "visitIndex": 2,
        "locationId": 109,
        "character": "Odysseus",
        "narrativeBook": 12,
        "chronologicalStep": 27,
        "narrativeStep": 33,
        "routeGroup": "Circe",
        "navigationNote": "Return voyage after Underworld visit; burial of Elpenor and Circe's warnings regarding the Sirens, Scylla, Charybdis, and Thrinacia.",
        "directionFromPrev": null,
        "windDirection": "fair wind",
        "citationKeys": ["12.1-35"]
      }
    ],
    "relatedLocationIds": [66, 70, 40, 71, 73, 77]
  }
}
```

### Normalization & Reconciliation Rules for `locations.geojson`

1. **`world` & `secondaryWorld` Mapping:**
   - `World = "Real"` and `MapLayer = "Historical"` $\rightarrow$ `world: "Real"`, `secondaryWorld: null`
   - `World = "Myth"` and `MapLayer = "Mythological"` $\rightarrow$ `world: "Mythological"`, `secondaryWorld: null`
   - `World = "Cosmic"` and `MapLayer = "Cosmic"` $\rightarrow$ `world: "Cosmic"`, `secondaryWorld: null`
   - **`ID 54 Olympus` (`World = "Real"`, `MapLayer = "Cosmic"`):** $\rightarrow$ `world: "Real"`, `secondaryWorld: "Cosmic"` (visible when either `Real` or `Cosmic` is toggled on).
   - **`ID 45–52 Scheria Cluster` (`World = "Myth"`):** $\rightarrow$ `world: "Mythological"`, `secondaryWorld: "Real"`, `narrativeRole: "liminal"`.
2. **`narrativeRole` Assignment:**
   - `"liminal"`: `ID 45–52` (Scheria / Phaeacian cluster)
   - `"boundary"`: `ID 34` (Cape Malea), `ID 40, 72` (Oceanus / Shore of Oceanus), `ID 71` (Cimmeria), `ID 44, 110` (Atlas Pillars / Mount Atlas), `ID 103` (Rock of Leucas), `ID 104, 105` (Gates of the Sun / Dreams)
   - `"hub"`: `ID 69, 70, 109` (Aeaea / House of Circe), `ID 2` (Ithaca — home anchor)
   - `null`: All other locations
3. **Supplemental Metadata for the 5 Orphan IDs & 4 Route-Only IDs:**
   Cross-referencing `Master_Travel_Gazetteer_QGIS_v.tsv` (`1..110`) against all `_Route` and `_travel` TSVs shows **5 orphan IDs** (present in the gazetteer, absent from all route/travel TSVs) and **4 route-only IDs** (present in `Odysseus_Route_*.tsv`, absent from `Odysseus_travel.tsv`). The compiler enriches them via a built-in supplemental table:

| ID | Label | Category | Compiler-Injected Books, Characters, Summary & Citations |
|---|---|---|---|
| **`93`** | **Elis** | Orphan (`Real`, `37.65, 21.43`) | **Books:** `[4, 13, 15, 21]` • **Characters:** `["Telemachus", "Odysseus"]`<br>**Summary:** Western Peloponnesian region opposite Ithaca where Ithacan herds graze and past which Telemachus sails on his return from Pylos.<br>**Citations:** `["4.630-637", "13.271-278", "15.295-300", "21.344-353"]` |
| **`103`** | **Rock of Leucas** | Orphan (`Cosmic`, `3.0, -24.0`) | **Books:** `[24]` • **Characters:** `["Odysseus", "Suitors"]`<br>**Summary:** Pale boundary cliff by the stream of Oceanus passed by Hermes and the shades of the slain suitors on their way to Asphodel.<br>**Citations:** `["24.1-14"]` |
| **`104`** | **Gates of the Sun** | Orphan (`Cosmic`, `20.0, 34.0`) | **Books:** `[24]` • **Characters:** `["Odysseus", "Suitors"]`<br>**Summary:** Solar threshold portal along the cosmic stream of Oceanus passed by the departing shades in Book 24.<br>**Citations:** `["24.1-14"]` |
| **`105`** | **Gates of Dreams** | Orphan (`Cosmic`, `17.0, 32.0`) | **Books:** `[19, 24]` • **Characters:** `["Odysseus", "Suitors"]`<br>**Summary:** Twin cosmic portals of horn and ivory (Book 19) and realm of dreams along Oceanus passed by the shades in Book 24.<br>**Citations:** `["19.560-569", "24.1-14"]` |
| **`110`** | **Mount Atlas** | Orphan (`Cosmic`, `31.0, -7.0`) | **Books:** `[1]` • **Characters:** `["Odysseus"]`<br>**Summary:** Western cosmic mountain of Atlas, father of Calypso, who knows the depths of every sea and upholds the pillars of heaven and earth.<br>**Citations:** `["1.48-57"]` |
| **`102`** | **Meadow of Asphodel** | Route-Only (`Cosmic`, `0.0, 31.0`) | **Books:** `[11, 24]` • **Characters:** `["Odysseus", "Suitors"]`<br>**Summary:** Ghostly underworld plain where the shades of Achilles, Agamemnon, and the heroes dwell.<br>**Citations:** `["11.538-540", "24.11-14"]` |
| **`107`** | **Aeolia (Second Visit)** | Route-Only Revisit (`Myth`, `38.5, 14.9`) | **Books:** `[10]` • **Characters:** `["Odysseus"]` • **Parent:** `ID 64`<br>**Summary:** Odysseus is blown back to Aeolia after his crew opens the bag of winds within sight of Ithaca, and is driven away by Aeolus.<br>**Citations:** `["10.54-76"]` |
| **`108`** | **Home of Aeolus (Second Visit)** | Route-Only Revisit (`Myth`, `38.5, 14.9`) | **Books:** `[10]` • **Characters:** `["Odysseus"]` • **Parent:** `ID 65`<br>**Summary:** Palace court of Aeolus where Odysseus pleads in vain for aid after the wind-bag disaster.<br>**Citations:** `["10.54-76"]` |
| **`109`** | **Aeaea (Return)** | Route-Only Revisit (`Myth`, `32.0, 10.0`) | **Books:** `[12]` • **Characters:** `["Odysseus"]` • **Parent:** `ID 69`<br>**Summary:** Mapped from `Odysseus_travel.tsv` line 58 (`12.1-35`): Odysseus returns from Hades to bury Elpenor and receive Circe's navigation warnings.<br>**Citations:** `["12.1-35"]` |

4. **Paired Co-Located Synonyms (`ID 4 Sparta` & `ID 15 Lacedaemon`):**
   - `Telemachus_travel.tsv` references `ID 4 Sparta (37.075, 22.430)` in Book 1 (`1.285`), whereas `Telemachus_route.tsv` and `Menelaus_Route.tsv` use `ID 15 Lacedaemon (37.075, 22.430)`. The compiler cross-links `ID 4` and `ID 15` in `clusterGroupId: "sparta-cluster"` so clicking either marker surfaces the full Sparta/Lacedaemon event history.
5. **Gazetteer Coordinate Divergences (`Master_Travel_Gazetteer.tsv` vs. `QGIS_v.tsv`):**
   - Across the rows where the older `Master_Travel_Gazetteer.tsv` differed from `Master_Travel_Gazetteer_QGIS_v.tsv` (`ID 1 Ogygia`, `ID 14 Pherae`, `ID 53 Ethiopia`, `ID 64–65 Aeolia`, `ID 66–68 Telepylus`, `ID 69–70 Aeaea`, and the earlier `(29°N, 8°E)` coordinates for `ID 78–80 Scylla & Charybdis` prior to Strait of Messina anchoring), the compiler uses `Master_Travel_Gazetteer_QGIS_v.tsv` as canonical and records the legacy coordinates in `epistemic.legacyCoordinates` and `epistemic.identificationNote`.

---

## 2. `app/data/routes.geojson`

Stores all traveler journey segments and named sea-passages (`ID 55, 56, 57`) as an RFC 7946 `FeatureCollection` of curved `LineString` (and `MultiLineString` for `ID 57`) features (`[longitude, latitude]` coordinates).

### Feature Schema (`RouteSegmentFeature`)

```json
{
  "type": "Feature",
  "id": "odysseus-leg-16",
  "geometry": {
    "type": "LineString",
    "coordinates": [
      [10.000, 32.000],
      [3.200, 21.500],
      [-4.000, 13.000]
    ]
  },
  "properties": {
    "segmentId": "odysseus-leg-16",
    "featureKind": "travel-leg",
    "character": "Odysseus",
    "routeTrack": "main",
    "fromLocationId": 69,
    "fromLabel": "Aeaea",
    "toLocationId": 40,
    "toLabel": "Oceanus",
    "seaPassageLocationId": null,
    "chronologicalOrder": 18,
    "chronologicalPhase": 3,
    "narrativeOrder": 24,
    "narrativeBook": 11,
    "narrativeFrameLocationId": 51,
    "isFlashback": true,
    "isProphetic": false,
    "routeGroup": "Underworld",
    "worldTransition": "Mythological->Cosmic",
    "curvature": 0.18,
    "direction": "south-westward to the stream of Oceanus",
    "windDirection": "fair wind (North Wind sent by Circe)",
    "navigationSummary": "Voyage beyond ordinary world from Aeaea across Oceanus to the Cimmerian shore.",
    "citationKeys": ["11.13-22"]
  }
}
```

### Canonical Route Tracks in `routes.geojson`

| Track ID (`character` + `routeTrack`) | Segments | Compiler Construction Rules |
|---|---|---|
| **`Odysseus` (`main`)** | 42 macro/local legs | Joins `Odysseus_Route_Chronological.tsv` and `Odysseus_Route_Narrative.tsv` with `Odysseus_travel.tsv`.<br>• **Inserts `ID 34 Cape Malea`** between `ID 58 Ismarus` and `ID 59 Lotus-Eaters` (`Od. 9.80–81`).<br>• **Normalizes Book 11 Katabasis** to monotonic West-to-East order (`69 -> 40 -> 72 -> 71 -> 75 -> 74 -> 102 -> 73 -> 76 -> 109/69`).<br>• Marks Books 9–12 wanderings with `isFlashback: true` and `narrativeFrameLocationId: 51` (`Palace of Alcinous` on Scheria) in Narrative Mode.<br>• Uses `ID 55` geometry for `Ogygia (1) -> Scherian Coast (47)` and `ID 56` geometry for `Phaeacian Harbor (49) -> Phorcys Harbor (84)`. |
| **`Odysseus` (`referenced-past`)** | 2 reference vectors | `Odysseus_travel.tsv` includes referenced youthful trips to `ID 10 Ephyra` (`1.255-260`) and `ID 101 Messene / 15 Lacedaemon` (`21.10-20`). Stored with `routeTrack: "referenced-past"` so they do not corrupt the main Trojan homecoming polyline, while remaining toggleable when inspecting those locations. |
| **`Suitors` (`psychopomp-book24`)** | 5 cosmic legs | Connects the Book 24 Hermes psychopomp sequence (`Ithaca [2] -> Oceanus [40] -> Rock of Leucas [103] -> Gates of the Sun [104] -> Gates of Dreams [105] -> Meadow of Asphodel [102]`, `24.1-14`), integrating the three Book 24 Cosmic portals into the route & timeline engine. |
| **`Telemachus` (`main`)** | 16 legs | Joins `Telemachus_route.tsv` (Orders 1–6 and 10–20) with `Telemachus_travel.tsv` (`Ithaca -> Pylos -> Pherae -> Lacedaemon` in Books 2–4; return past `Elis [93]` to `Ithaca -> Eumaeus' Farmstead -> Palace -> Farm of Laertes` in Books 15–24). |
| **`Suitors` (`ambush-subplot`)** | 3 legs | Extracted from `Telemachus_route.tsv` Orders 7–9 (`RouteGroup: AmbushSubplot`, `BookRange: 4-15`), connecting `Ithaca Harbor (11) -> Asteris (41/42) -> Strait of Ithaca and Samos (43)`. |
| **`Menelaus` (`main`)** | 23 legs | Joins `Menelaus_Route.tsv` (Orders 2–24) with `Menelaus_travel.tsv`.<br>• Separates `Order 1 Lacedaemon (FrameStory)` as `narrativeFrameLocationId: 15`.<br>• Starts physical voyage at `Order 2 Troy (16)` through the Aegean (`17–24`), `Cape Malea (34)`, `Crete (35–38)`, `Cyprus (25)`, `Phoenicia (26)`, `Egypt (27)`, `Libya (28, Cyrenaican coast [20.1, 32.1])`, `Pharos/Proteus (29–33)`, and return to `Lacedaemon (15)`. |
| **`Menelaus` (`proteus-prophecy`)** | 2 prophetic legs | Extracted from `Menelaus_Route.tsv` Orders 25–26 (`RouteGroup: ProteusProphecy`, `4.554-566`, `24.80-95`). Marked `isProphetic: true`, connecting `Pharos/Lacedaemon -> Oceanus (40) -> Elysium (39)`. |
| **`SeaPassages` (`sea-passage-55`, `56`, `57`)** | 3 named route features | Dedicated selectable features for `ID 55 Ogygia-to-Scheria Route`, `ID 56 Phaeacian Convoy Route`, and `ID 57 Scherian Sea Lanes` (`MultiLineString` fan radiating from `ID 49 Phaeacian Harbor`). |

---

## 3. `app/data/timeline.json`

Provides the dual-mode index driving the **Timeline Bar** in both **Narrative Mode (`Books 1–24`)** and **Chronological Mode (`Phases 1–7` / `Steps 1–N`)**.

> [!IMPORTANT]
> **`cameraBounds` Coordinate Order:** Unlike GeoJSON geometries (which use `[lon, lat]`), all `cameraBounds` arrays in `timeline.json` use **Leaflet's native `[[southLat, westLon], [northLat, eastLon]]` order** so they can be passed directly to `map.fitBounds(cameraBounds)` and match the viewport bounds in [Cartography and Coordinate Model](/cartography-and-worlds.md).

### Schema (`TimelineDataset`)

```json
{
  "narrativeBooks": [
    {
      "book": 1,
      "title": "Athena Visits Ithaca & Council on Olympus",
      "activeCharacters": ["Odysseus", "Telemachus"],
      "routeGroups": ["Calypso", "Ithaca"],
      "summary": "Odysseus is detained by Calypso on Ogygia while the gods decree his return on Olympus and Athena visits Telemachus on Ithaca.",
      "primaryLocationIds": [1, 54, 53, 2, 5, 6, 7, 8, 9, 10, 44, 110],
      "activeSegmentIds": [],
      "frameContext": null,
      "cameraBounds": [[10.0, -7.5], [41.0, 38.5]],
      "events": [
        {
          "eventId": "b1-e1",
          "character": "Odysseus",
          "routeGroup": "Calypso",
          "locationIds": [1, 44, 110, 54, 53],
          "summary": "Ogygia, Ethiopia & Olympus: While Poseidon feasts in Ethiopia, the gods on Olympus discuss Odysseus' detention by Atlas' daughter Calypso.",
          "citationKeys": ["1.22-26", "1.44-63", "1.48-57"]
        },
        {
          "eventId": "b1-e2",
          "character": "Telemachus",
          "routeGroup": "Ithaca",
          "locationIds": [2, 5, 6, 7, 8, 9, 10, 3, 4],
          "summary": "Athena (as Mentes) lands at Ithaca, speaks of Rheithron Harbor, Mount Neion, and Odysseus' past voyage to Ephyra, and urges Telemachus to sail to Pylos and Sparta.",
          "citationKeys": ["1.185", "1.245", "1.255-260", "1.280-285", "1.285"]
        }
      ]
    }
  ],
  "chronologicalPhases": [
    {
      "phase": 1,
      "title": "Fall of Troy & Aegean Departures (Year 1)",
      "correspondingBooks": [3, 4, 9],
      "activeCharacters": ["Odysseus", "Menelaus"],
      "summary": "Odysseus departs Troy for Ismarus and Cape Malea; Menelaus and Nestor sail across the Aegean from Troy via Tenedos, Lesbos, Chios, and Euboea toward Cape Malea.",
      "locationIds": [16, 58, 17, 18, 19, 20, 21, 22, 23, 24, 34],
      "segmentIds": [
        "odysseus-leg-1",
        "odysseus-leg-2",
        "menelaus-leg-1",
        "menelaus-leg-2",
        "menelaus-leg-3",
        "menelaus-leg-4",
        "menelaus-leg-5",
        "menelaus-leg-6",
        "menelaus-leg-7",
        "menelaus-leg-8",
        "menelaus-leg-9"
      ],
      "cameraBounds": [[35.5, 21.0], [41.5, 27.5]]
    }
  ]
}
```

### The 7 Canonical Chronological Phases (`chronologicalPhases`)

| Phase | Story-Time Epoch | Active Travelers | Corresponding Odyssey Books | Key Locations & Transitions |
|---|---|---|---|---|
| **Phase 1** | **Fall of Troy & Aegean Departures (Year 1)** | Odysseus, Menelaus | Books 3, 4, 9 | Troy (`16`), Ismarus (`58`), Aegean corridor (`17–24`) $\rightarrow$ **Cape Malea (`34`)** threshold. |
| **Phase 2** | **Early Wonder-World Wanderings & Eastern Storms (Years 1–2)** | Odysseus, Menelaus | Books 4, 9, 10 | Odysseus: Lotus-Eaters (`59`) $\rightarrow$ Cyclopes (`60–63`) $\rightarrow$ Aeolia (`64–65`) $\rightarrow$ Coast of Ithaca (`92`) $\rightarrow$ Aeolia 2nd Visit (`107–108`) $\rightarrow$ Telepylus (`66–68`) $\rightarrow$ **Aeaea (`69–70`)**.<br>Menelaus: Crete (`35–38`) $\rightarrow$ Cyprus (`25`) $\rightarrow$ Phoenicia (`26`) $\rightarrow$ Egypt (`27`) $\rightarrow$ Libya (`28`). |
| **Phase 3** | **Book 11 Katabasis to the Cosmic Underworld (Year 2)** | Odysseus | Books 10, 11, 12 | Aeaea (`69`) $\rightarrow$ **Oceanus (`40`)** $\rightarrow$ Shore (`72`) $\rightarrow$ Cimmeria (`71`) $\rightarrow$ Trench (`75`) $\rightarrow$ Erebus (`74`) $\rightarrow$ Asphodel (`102`) $\rightarrow$ Hades (`73/76`) $\rightarrow$ Aeaea Return (`109`). |
| **Phase 4** | **The Southern Mythic Gauntlet & Shipwreck (Years 2–3)** | Odysseus, Menelaus | Books 4, 12 | Odysseus: Sirens (`77`) $\rightarrow$ Scylla & Charybdis (`78–80`) $\rightarrow$ Thrinacia (`81–83`) $\rightarrow$ drift to **Ogygia (`1`)**.<br>Menelaus: Pharos & Proteus Episode (`29–33`) $\rightarrow$ return to Sparta (`15`). |
| **Phase 5** | **Seven Years on Ogygia & The Telemachy (Years 3–10)** | Odysseus, Telemachus, Suitors | Books 1, 2, 3, 4 | Odysseus detained on Ogygia (`1`).<br>Telemachus sails Ithaca (`2/11/12`) $\rightarrow$ Pylos (`3/13`) $\rightarrow$ Pherae (`14`) $\rightarrow$ Lacedaemon (`4/15`). Suitors set ambush at Asteris (`41–43`). |
| **Phase 6** | **Liminal Crossing via Scheria to Ithaca (Year 10)** | Odysseus, Telemachus | Books 5, 6, 7, 8, 13, 15 | Odysseus sails Ogygia-to-Scheria Route (`55`) $\rightarrow$ Scheria cluster (`45–52`, narrating Books 9–12) $\rightarrow$ Phaeacian Convoy (`56`) $\rightarrow$ Phorcys Harbor (`84–88`).<br>Telemachus returns Lacedaemon (`15`) $\rightarrow$ Pherae (`14`) $\rightarrow$ Pylos (`3`) $\rightarrow$ past Elis (`93`) $\rightarrow$ Ithaca (`2`). |
| **Phase 7** | **Reunion, Reckoning in the Palace, Psychopomp & Restoration (Year 10)** | Odysseus, Telemachus, Suitors | Books 14, 16, 17–24 | Eumaeus' Farmstead (`91`) $\rightarrow$ Assembly Road/Fountain (`94, 97, 98`) $\rightarrow$ Palace Courts & Store Room (`96, 99, 100, 106`) $\rightarrow$ Book 24 Psychopomp via Oceanus, Rock of Leucas, Gates of Sun & Dreams to Asphodel (`40, 103, 104, 105, 102`) $\rightarrow$ Farm of Laertes (`90, 95`). |

---

## 4. `app/data/passages.json`

Holds the pre-sliced trilingual text excerpts (`Butler` prose translation, `Murray` Loeb translation, and `Perseus Greek` text) keyed by normalized citation key.

### CEX Text Sanitization & Citation Interval Resolution

Auditing all 15,907 lines of `Texts/Butler_texts.md`, `Texts/Murray_texts.md`, and `Texts/Greek_Texts.md` identified four file-level CEX anomalies that `compile_atlas_data.ps1` / `.py` sanitizes before slicing:

1. **Concatenated `#!ctscatalog` Headers & `B.0#Book B` Titles:**
   - Each `Texts/*.md` file was concatenated from six 4-book CEX exports (`BOOKS 1-4` through `BOOKS 21-24`), producing multiple `#!ctscatalog` blocks and 24 `urn:...:B.0#Book B` title rows in Butler.
   - **Rule:** Parse only data lines matching `^urn:cts:[^:]+:[^:]+:(\d+)\.(\d+)#(.*)$` with `line > 0`, and preserve **file order** within each book (never blindly re-sort a book's rows by raw $L_i$).
2. **Duplicate URN `:6.320#` in `Texts/Murray_texts.md` (Lines 644 & 645):**
   - Both line 644 and line 645 carry URN `6.320` (where line 645 is actually `6.325`, inside the `6.291-331` passage for `ID 50 Athena Grove`).
   - **Rule:** When reading `Murray_texts.md` in file order, if `L_i == L_{i-1}`, auto-increment `L_i = L_{i-1} + 5` (`6.325`).
3. **Out-of-Sequence Typo `:16.580#` in `Texts/Murray_texts.md` (Line 1682):**
   - Between `:16.275#` (line 1681) and `:16.285#` (line 1683), line 1682 has the typo `:16.580#`.
   - **Rule:** When `L_{i-1} < L_{i+1}` and `L_i > L_{i+1}`, repair the typo by interpolating `L_i = (L_{i-1} + L_{i+1}) // 2` (`16.280`).
4. **Manuscript Line Transposition `:14.64#` Before `:14.63#` in `Texts/Greek_Texts.md` (Lines 6784–6785):**
   - **Rule:** Because `Greek_Texts.md` consists of 1-line entries, assign every Greek entry the point interval $[L_i, L_i]$ rather than $[L_i, L_{i+1}-1]$, while multi-line chunks in `Butler_texts.md` and `Murray_texts.md` receive $[L_i, L_{i+1}-1]$.

### Complete Mapping Table for the 12 Non-Standard Citations in `*_travel.tsv`

All standard `Book.Start-End` citations (e.g., `1.44-63`, `13.96-125`) and single-line citations (`1.185`, `1.245`, `1.285`, `5.40`, expanded to `[line - 2, line + 5]`) resolve directly. The 12 non-standard or prose citations in `*_travel.tsv` map deterministically to curated geographic intervals:

| Location ID & Label | Raw `*_travel.tsv` String | Resolved `citationKeys` Interval(s) | Geographic Passage Context |
|---|---|---|---|
| **`ID 53 Ethiopia`** | Shifted columns: `Cit="world's end"`, `Dir="5.20-25"` | `"1.22-26"`, `"5.282-287"` *(plus `"5.20-25"`)* | Poseidon feasting among the Ethiopians at the world's end (`1.22–26`) and spotting Odysseus on his return from Ethiopia (`5.282–287`). |
| **`ID 47 Scherian Coast`** | `"Book 5"` | `"5.388-464"` | Odysseus' swim along the rocky cliffs of Scheria to the river shore. |
| **`ID 48 Scherian River Mouth`** | `"Book 5"` | `"5.441-493"` | Odysseus' prayer to the river god, landing at the mouth, and shelter in the olive thicket. |
| **`ID 54 Olympus`** | `"Book 5"` | `"5.1-43"`, `"1.26-102"` | Divine councils on Olympus dispatching Hermes to Ogygia and Athena to Ithaca. |
| **`ID 50 Athena Grove`** | `"Book 6"` | `"6.291-331"` | Roadside poplar grove, spring, and meadow of Athena outside the Phaeacian city where Odysseus prays. |
| **`ID 46 Phaeacian City`** | `"Books 6-7"` | `"6.255-272"`, `"7.14-45"` | Nausicaa's description of the city walls, twin harbors, and agora, and Athena guiding Odysseus through the mist. |
| **`ID 49 Phaeacian Harbor`** | `"Books 6-8"` | `"6.262-269"`, `"8.50-56"` | Narrow harbor entrance, shipyards, and Launching of the Phaeacian black ship. |
| **`ID 51 Palace of Alcinous`** | `"Books 7-8"` | `"7.81-135"` | Bronze threshold, golden doors, orchard, and halls of Alcinous' palace. |
| **`ID 16 Troy`** | `"Books 7-8"` | `"8.492-520"` | Demodocus' song of the Wooden Horse and the sack of Troy that prompts Odysseus' flashback. |
| **`ID 73 Hades`** | `"11.150+"` | `"11.150-224"` (`isTruncated: true`) | Consultation with Tiresias and Antikleia in the realm of Hades. |
| **`ID 2 Ithaca` (Odysseus)** | `"21-24"` | `"21.1-43"`, `"22.1-42"`, `"23.205-246"`, `"24.345-360"` | Contest of the bow, reckoning with the suitors, recognition of Penelope, and peace on Ithaca. |
| **`ID 2 Ithaca` (Telemachus)** | `"21-24"` | `"21.101-135"`, `"22.1-42"`, `"24.502-548"` | Telemachus in the bow contest, battle in the hall, and final stand beside Odysseus and Laertes. |

### Schema (`PassagesDataset`)

```json
{
  "1.44-63": {
    "citationKey": "1.44-63",
    "displayLabel": "Odyssey 1.44–63",
    "book": 1,
    "startLine": 44,
    "endLine": 63,
    "isTruncated": false,
    "locationIds": [1, 44],
    "editions": {
      "butler": [
        {
          "urn": "urn:cts:greekLit:tlg0012.tlg002.fu_butler:1.44",
          "lineLabel": "1.44–62",
          "text": "Then Athena said, \"Father, son of Kronos, King of kings, it served Aigisthos right...\""
        }
      ],
      "murray": [
        {
          "urn": "urn:cts:greekLit:tlg0012.tlg002.fu_murray:1.45",
          "lineLabel": "1.45–49",
          "text": "“Father of us all, thou son of Cronos, high above all lords...”"
        },
        {
          "urn": "urn:cts:greekLit:tlg0012.tlg002.fu_murray:1.50",
          "lineLabel": "1.50–54",
          "text": "in a sea-girt isle, where is the navel of the sea. 'Tis a wooded isle..."
        }
      ],
      "greek": [
        {
          "urn": "urn:cts:greekLit:tlg0012.tlg002.murray:1.44",
          "lineLabel": "1.44",
          "text": "τὸν δ' ἠμείβετ' ἔπειτα θεὰ γλαυκῶπις Ἀθήνη·"
        }
      ]
    }
  }
}
```

---

## 5. `app/data/basemap.geojson` & `app/data/atlas-bundle.js`

### `basemap.geojson`
A multi-layer GeoJSON `FeatureCollection` tagged by `featureType` so `basemap-layer.js` can style and toggle each cartographic zone independently:
- `featureType: "real-coastline"`: Physical Mediterranean landmasses and islands (`Lon >= 16.5°E` plus Sicily/Italy and Gibraltar/Atlas).
- `featureType: "modern-ghost-coastline"`: Simplified modern western Mediterranean/North African coastline outline (`Lon < 16.5°E`), hidden by default and toggleable at `15%` opacity for scholarly comparison.
- `featureType: "mythic-island"`: Custom stylized island, headland, and strait polygons around the 9 western Wonder-World coordinate clusters (`Ogygia`, `Cyclopes & Goat Island`, `Lotus-Eaters`, `Telepylus`, `Aeaea`, `Sirens`, `Scylla & Charybdis`, `Thrinacia`, `Scheria`).
- `featureType: "oceanus-stream"`: Encircling cosmic river polygon/band (`Lat ~11°N..20°N` arc).
- `featureType: "cosmic-zone"`: Graded West-to-East underworld region polygons (`Cimmeria`, `Erebus`, `Meadow of Asphodel`, `Hades`).

### `atlas-bundle.js`
Auto-generated wrapper emitted by `compile_atlas_data.ps1` / `.py`:
```javascript
window.__ATLAS_DATA__ = {
  locations: /* locations.geojson */,
  routes: /* routes.geojson */,
  timeline: /* timeline.json */,
  passages: /* passages.json */,
  basemap: /* basemap.geojson */
};
```
`DataLoader` checks `window.__ATLAS_DATA__` or fetches the individual `.geojson`/`.json` files when running over `http://`, guaranteeing seamless operation in both `file://` and hosted environments.

# Compiler Validation Checks (`compile_atlas_data.ps1 -Check`)

Every compiler run executes automated integrity assertions before writing to `app/data/`:
1. **ID Completeness (`1–110`):** Asserts all 110 gazetteer IDs exist in `locations.geojson`, with 107 valid `Point` geometries, 3 `"geometry": null` sea-passage records (`ID 55, 56, 57`) linked to non-empty geometries in `routes.geojson`, and zero unpopulated orphan records (`booksAppearing.length > 0` for all 110 IDs).
2. **Referential Integrity:** Asserts every `locationId`, `fromLocationId`, `toLocationId`, and `relatedLocationIds` entry in `routes.geojson`, `timeline.json`, and `passages.json` resolves to an existing `ID 1..110`.
3. **Citation Coverage:** Asserts every `citationKey` referenced by any location visit, orphan lookup, or route segment resolves to a non-empty entry in `passages.json` across all three editions (`butler`, `murray`, `greek`).
4. **Book, Phase & Bounds Coverage:** Asserts all 24 Odyssey Books (`1..24`) and all 7 Chronological Phases (`1..7`) have valid non-empty location sets and valid Leaflet-native camera bounding boxes `[[southLat, westLon], [northLat, eastLon]]` with `southLat < northLat` and `westLon < eastLon`.

# Cross-References

- Up: [System Architecture](/system-architecture.md)
- Sibling Level 2 Designs:
  - [Cartography and Coordinate Model](/cartography-and-worlds.md)
  - [UI, Interaction, and Storytelling](/ui-and-interaction.md)
- Next Level Down:
  - [Implementation and Migration Plan](/implementation-plan.md)
