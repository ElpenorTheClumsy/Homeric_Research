---
type: Architecture
title: Cartography and Coordinate Model
description: Spatial design, composite cutaway basemap, coordinate system, route normalization, zoom decluttering, and visual encoding for the Real, Mythological, and Cosmic worlds.
tags: [cartography, map, coordinates, leaflet, worlds, visual-design]
timestamp: 2026-11-29T13:45:30-05:00
---

# Overview

The Odyssey Interactive Atlas maps both **physical Mediterranean geography** and **ontological/narrative space** on a single continuous canvas. Rather than forcing supernatural and cosmological realms onto modern street tiles—or disconnecting them into separate unrelated screens—the cartographic engine uses a **unified geographic coordinate system** (`Master_Travel_Gazetteer_QGIS_v.tsv`) paired with a **composite cutaway fantasy basemap** that gives distinct cartographic treatments to the **Real**, **Mythological**, and **Cosmic** worlds.

This Level 2 design document specifies the coordinate layout, composite basemap geometry, route topology normalization, Leaflet projection and bounds, multi-scale zoom decluttering (`DisplayLevel 1–3`), and visual symbology. It implements the spatial requirements of [Project Overview](/project-overview.md), [Atlas Objectives](/atlas-objectives.md), and [System Architecture](/system-architecture.md).

# Unified Spatial Coordinate Model

All 107 point locations in `Master_Travel_Gazetteer_QGIS_v.tsv` are encoded in latitude/longitude degrees spanning **Latitude `-4°S` to `41°N`** and **Longitude `-24°W` to `48°E`**.

The coordinate dataset divides the Homeric universe along two primary ontological boundaries:
1. **The Cape Malea / Scheria Transition Meridian (`Lon ~16.5°E..17°E`):** Separates the historically recognizable Eastern Mediterranean (**Real / Human World**, `Lon 17°E..38°E`) from the narrative topology of the Western/Central **Wonder-World Sea** (**Mythological World**, `Lon -2°W..17.2°E`).
2. **The Encircling River Oceanus (`Lat ~11°N..20°N` arc):** Separates the upper mortal and mythological seas from the outer **Cosmic / Underworld Realm** (`Lat -4°S..20°N, Lon -24°W..48°E`).

```mermaid
flowchart TD
    subgraph NorthEast["REAL / HUMAN WORLD (Lat 26°N – 41°N, Lon 17°E – 38°E)"]
        AEG["Aegean & Troad Corridor\nTroy → Ismarus → Lesbos/Chios → Euboea"]
        GRC["Mainland Greece & Peloponnese\nOlympus (Real/Cosmic) • Pylos • Pherae • Sparta"]
        ITH["Ithaca & Ionian Archipelago (38.37°N, 20.72°E)\n20 clustered island & palace landmarks"]
        LEV["Eastern & Southern Sea\nCrete • Cyprus • Phoenicia • Egypt/Pharos • Libya"]
        MAL["THRESHOLD: Cape Malea (36.46°N, 23.20°E)\nFracture point from ordinary geography"]
    end

    subgraph WestCentral["MYTHOLOGICAL / WONDER WORLD (Lat 29°N – 41°N, Lon -2°W – 17.2°E)"]
        SCH["LIMINAL BRIDGE: Scheria Cluster (35°N, 17°E)\nThreshold between Wonder World & Ithaca"]
        WND["Outer Wanderings Ring\nLotus-Eaters (41°N, 4°E) • Cyclopes (38°N, -2°W)\nAeolia (38.5°N, 14.9°E) • Telepylus (36°N, 0°E)"]
        OGY["Far-Western Isolation: Ogygia (34°N, -2°W)\n'Navel of the Sea' near Atlas Pillars"]
        AEA["WONDER WORLD HUB: Aeaea / Circe (32°N, 10°E)\nCentral crossroads launching both Book 11 & Book 12"]
        RET["Southern & Hybrid Mythic Gauntlet\nSirens (30°N, 6°E) → Scylla/Charybdis at Strait of Messina (38.25°N, 15.64°E) → Thrinacia (29°N, 13°E)"]
        PRT["Egyptian Enclave: Sea & Cave of Proteus (~31.2°N, 29.8°E)"]
    end

    subgraph SouthBand["COSMIC / UNDERWORLD REALM (Lat -4°S – 20°N, Lon -24°W – 48°E)"]
        WEST_COS["Western Cosmic Anchors\nAtlas Pillars (36°N, -5.6°W) • Mt. Atlas (31°N, -7°W) • Rock of Leucas (3°N, -24°W)"]
        KAT["West-to-East Katabasis Progression (Lat 13°N → -4°S)\nOceanus (13°N, -4°W) → Shore of Oceanus (12°N, -2°W) → Cimmeria (11°N, -1°W)\n→ Underworld Trench (10°N, 0°E) → Erebus (0°, 20°E)\n→ Meadow of Asphodel (0°, 31°E) → Hades (-2°S, 42°E) → House of Hades (-4°S, 48°E)"]
        GATES["Eastern Cosmic Portals & Realms\nGates of the Sun (20°N, 34°E) • Gates of Dreams (17°N, 32°E) • Elysium (6°N, 34°E)"]
    end

    AEG --> MAL
    MAL -->|Storm sweeps Odysseus west| WND
    WND --> AEA
    AEA -->|Book 11 Katabasis| KAT
    KAT -->|Return from Hades| AEA
    AEA -->|Book 12 Voyage| RET
    RET --> OGY
    OGY --> SCH
    SCH -->|Phaeacian Convoy| ITH
```

## Key Spatial Zones & Coordinates

| Zone / Realm | Coordinate Extent | Cartographic Character | Key Anchor Locations |
|---|---|---|---|
| **1. Real World (Human Mediterranean)** | `Lat 26°N..41°N`<br>`Lon 17°E..38°E`<br>*(plus Ethiopia at `10°N, 38°E`)* | Recognizable physical coastlines of Greece, the Aegean, Asia Minor, Crete, Cyprus, the Levant, Egypt, and Cyrenaican Libya. | Ithaca (`38.37, 20.72`), Troy (`39.96, 26.24`), Pylos (`36.91, 21.70`), Sparta (`37.08, 22.43`), Pharos (`31.21, 29.89`). |
| **2. Thresholds & Liminal Bridges** | Specific transition points across the map | Highlighted with threshold halos and boundary lines when the **Thresholds & Liminal Zones** overlay is active. | **Cape Malea** (`36.46, 23.20` — entry to Wonder World), **Scheria** (`35.0, 17.0` — liminal bridge home), **Aeaea** (`32.0, 10.0` — Wonder World hub), **Oceanus** (`13.0, -4.0` — cosmic boundary), **Olympus** (`40.09, 22.36` — physical mountain / divine seat). |
| **3. Mythological World (Wonder-World Sea)** | `Lat 29°N..41°N`<br>`Lon -2°W..17.2°E`<br>*(plus Proteus off Pharos)* | Composite hybrid cartography: western continental interiors (`Lon < 16.5°E`) dissolve into an open **Sea of Wonders** containing custom mythic island/coast geometries alongside hybrid recognizable anchors (**Aeolia = Aeolian Islands**, **Scylla & Charybdis = Strait of Messina**, **Atlas Pillars = Strait of Gibraltar**). | Lotus-Eaters (`41, 4`), Cyclopes (`38, -2`), Aeolia (`38.5, 14.9`), Telepylus (`36, 0`), Aeaea (`32, 10`), Sirens (`30, 6`), Scylla/Charybdis (`38.25, 15.64`), Thrinacia (`29, 13`), Ogygia (`34, -2`). |
| **4. Cosmic World (Outer & Underworld Belt)** | `Lat -4°S..20°N`<br>`Lon -24°W..48°E`<br>*(plus Atlas Pillars `36°N, -5.6°W` & Mt. Atlas `31°N, -7°W`)* | Entirely symbolic cartography bounded by the encircling **River Oceanus**. Progressively darkens from West (`Lon -4°W`) to East (`Lon 48°E`). | Oceanus (`13, -4`) $\rightarrow$ Shore (`12, -2`) $\rightarrow$ Cimmeria (`11, -1`) $\rightarrow$ Trench (`10, 0`) $\rightarrow$ Erebus (`0, 20`) $\rightarrow$ Asphodel (`0, 31`) $\rightarrow$ Hades (`-2, 42`) $\rightarrow$ House of Hades (`-4, 48`). |

# The Composite / Cutaway Fantasy Basemap Strategy

## Why a Cutaway Basemap is Required by the Coordinates

In `Master_Travel_Gazetteer_QGIS_v.tsv`, the Mythological World blends three **hybrid real-world anchors** (**Atlas Pillars** at the Strait of Gibraltar `36.0°N, -5.6°W`; **Aeolia** at the Aeolian Islands `38.5°N, 14.9°E`; and **Scylla & Charybdis** at the Strait of Messina `38.25°N, 15.64°E`) with narrative topology west of `Lon ~16.5°E`. If plotted over uncut modern continental polygons (such as raw Natural Earth North Africa and Spain), **10 of the placed Mythological islands fall on dry land deep inside the Sahara Desert or inland Iberia**:
- `Aeaea (32°N, 10°E)`, `Sirens (30°N, 6°E)`, and `Thrinacia (29°N, 13°E)` sit 200–700 km inland inside the Algerian, Tunisian, and Libyan Sahara.
- `Ogygia (34°N, -2°W)` sits inland in eastern Morocco; `Cyclopes / Goat Island (38°N, -2°W)` sits inland in southeastern Spain.
- Similarly, in the Real World, `ID 28 Libya (26.335°N, 17.228°E)` uses the modern inland national centroid of Libya rather than the Cyrenaican coast.

## How `basemap.geojson` Resolves the Three Worlds

To prevent maritime islands and ship routes from sitting inside the Sahara Desert while keeping the Real World and hybrid anchors geographically recognizable, `basemap.geojson` is constructed as a **three-part composite fantasy basemap**:

1. **Real World Physical Coastlines (`Lon >= 16.5°E`) & Hybrid Recognizable Anchors:**
   - Renders accurate Mediterranean coastlines for **Greece, the Peloponnese, the Ionian and Aegean Islands, Asia Minor/Troad, Crete, Cyprus, the Levant/Phoenicia, the Nile Delta/Egypt, and the Cyrenaican coast of Libya** (with a soft coastal transition near `Lon ~16.5°E` at the Gulf of Sidra).
   - Preserves recognizable physical coastlines for the three hybrid anchors:
     - **Aeolia = Aeolian Islands (`ID 64, 65, 107, 108` at `38.5°N, 14.9°E`)** north of Sicily.
     - **Scylla & Charybdis = Strait of Messina (`ID 78, 79, 80` at `38.245°..38.267°N, 15.635°..15.714°E`)** between Calabria (`Scilla`) and northeastern Sicily (`Capo Peloro`).
     - **Atlas Pillars = Strait of Gibraltar (`ID 44` at `36.0°N, -5.6°W`)** and **Mount Atlas (`ID 110` at `31.0°N, -7.0°W`)**.
   - For `ID 28 Libya`, the compiler retains the raw gazetteer coordinate `(26.335, 17.228)` in metadata while providing a coastal display/route anchor on the Cyrenaican shore (`~32.1°N, 20.1°E`) so Menelaus' maritime route (`Egypt -> Libya -> Pharos`) sails along the coast rather than cutting deep across the desert.
2. **The Western "Sea of Wonders" (`Lon -6°W..16.5°E, Lat 13°N..42°N`):**
   - West of the `16.5°E` transition meridian (outside the hybrid Sicily/Calabria and Gibraltar anchors), modern North African and southern Iberian continental interiors dissolve into the **Wonder-World Sea**, styled with hand-drawn wave scrolls, mist banks, and compass rhumb lines.
   - Around each Mythological coordinate cluster, `basemap.geojson` includes **custom fantasy island, cliff, and strait polygons** scaled to be visible from regional down to local zoom:
     - **Ogygia (`34°N, -2°W`):** Solitary sea-girt island at the "Navel of the Sea."
     - **Cyclops Coast & Goat Island (`38°..38.6°N, -2°..-1.5°W`):** Rugged pastoral headland with an offshore wooded islet and sheltered cove.
     - **Lotus-Eaters Promontory (`41°N, 4°E`):** Sunlit coastal headland.
     - **Telepylus / Laestrygonian Fjord (`36°..36.4°N, 0°..0.2°E`):** Narrow cliff-ringed harbor basin.
     - **Aeaea (`32°N, 10°E`):** Prominent forested circular island with central inland heights, drawn larger than surrounding mythic islands to reflect its status as the **Crossroads of the Wonder World**.
     - **Island of the Sirens (`30°N, 6°E`):** Low meadow-reef silhouette.
     - **Strait of Scylla & Charybdis (`38.245°..38.267°N, 15.635°..15.714°E`):** Hybrid Strait of Messina narrows between the Calabrian rock crag of Scylla and the Sicilian whirlpool of Charybdis.
     - **Thrinacia (`29°..29.4°N, 13°E`):** Sacred three-pronged island with coastal pastures.
     - **Scheria (`35°..35.4°N, 16.7°..17.2°E`):** Liminal crescent island straddling the `17°E` boundary between the Wonder World and the Ionian Sea.
   - **Optional "Modern Coastline Ghost" Toggle:** Users can toggle an optional low-opacity (`15%`) dashed modern Mediterranean coastline overlay when inspecting scholarly identifications (`ModernEquivalent`), without letting modern Saharan landmass obscure the mythic sea.
3. **The Encircling River Oceanus & Southern Cosmic Belt (`Lat -10°S..20°N`):**
   - Rather than a flat horizontal line at `13°N` (which would leave `Ethiopia [10°N, 38°E]` inside the Underworld and `Gates of the Sun [20°N, 34°E]` / `Gates of Dreams [17°N, 32°E]` outside it), the **River Oceanus** is drawn as a **great encircling cosmic stream**:
     - It descends from the far-western cosmic anchors (`Atlas Pillars 36°N, -5.6°W` $\rightarrow$ `Mount Atlas 31°N, -7°W` $\rightarrow$ `Rock of Leucas 3°N, -24°W`) through `Oceanus (13°N, -4°W)` and `Shore of Oceanus (12°N, -2°W)`.
     - It sweeps eastward below the Wonder-World Sea (`Lat ~11°N..13°N`), then curves northeast along the `Gates of Dreams (17°N, 32°E)` and `Gates of the Sun (20°N, 34°E)` before arcing south of `Ethiopia (10°N, 38°E)` (keeping Homeric Ethiopia on the outer rim of the mortal world while placing `Elysium [6°N, 34°E]` and the Underworld progression `[Lat 0°..-4°S]` beyond the cosmic stream).
   - South and east of the Oceanus stream, the canvas darkens along a **West-to-East abyssal gradient**: from foggy twilight grey-violet at **Cimmeria (`11°N, -1°W`)** and **Underworld Trench (`10°N, 0°E`)** through obsidian-indigo at **Erebus (`0°, 20°E`)** and **Meadow of Asphodel (`0°, 31°E`)** to charcoal-black and bronze-crimson at **Hades (`-2°S, 42°E`)** and **House of Hades (`-4°S, 48°E`)**.

# Projection, Bounds, and Zoom Levels

## 1. Coordinate Reference System (CRS)

- **CRS:** `L.CRS.EPSG4326` (Equirectangular / Plate Carrée) with fractional zoom (`minZoom: 2.5`, `maxZoom: 12`, `zoomSnap: 0.25`, `zoomDelta: 0.5`).
- **Why `L.CRS.EPSG4326` is Preferred:**
  - In Web Mercator (`EPSG:3857`), latitudes from `-4°S` to `41°N` stretch northern Greece vertically by ~32% relative to the equatorial Cosmic Underworld band (`Lat -4°..13°`).
  - `L.CRS.EPSG4326` treats the coordinate grid as a uniform, distortion-free illustrated folio canvas while maintaining 100% compatibility with standard GeoJSON `[longitude, latitude]` coordinates exported from QGIS.

## 2. Viewport Bounds & Camera Presets

- **Full World Canvas Bounds (`maxBounds`):** `SouthWest: [-10, -28]`, `NorthEast: [46, 52]` (with soft bounce padding).
- **Named Camera Bookmarks (Quick-Jump & Auto-Focus Presets):**
  - **All Three Worlds (Default Overview, `zoom ~3.0`):** Fits `[-6, -10]` to `[43, 49]`
  - **Human / Aegean World (`zoom ~5.0`):** Fits `[30, 18]` to `[42, 36]`
  - **Ithaca & Ionian Detail (`zoom ~9.5`):** Fits `[37.7, 20.5]` to `[38.6, 21.0]`
  - **Mythological / Wonder World (`zoom ~4.5`):** Fits `[28, -4]` to `[42, 20]`
  - **Cosmic / Underworld Katabasis (`zoom ~3.5`):** Fits `[-6, -8]` to `[22, 50]`

## 3. Multi-Scale Display Levels (`DisplayLevel 1–3`)

`Master_Travel_Gazetteer_QGIS_v.tsv` assigns every record a `DisplayLevel` (`1`, `2`, or `3`) to prevent label and marker collisions across scales:

| DisplayLevel | Record Count | Role & Examples | Visibility Rule |
|---|---|---|---|
| **Level 1 (Major Anchors)** | 34 locations | Primary kingdoms, major islands, and cosmic realms (`Ithaca`, `Troy`, `Pylos`, `Sparta`, `Ogygia`, `Scheria`, `Aeaea`, `Oceanus`, `Hades`, `Olympus`). | **Always visible** at all zoom levels (`zoom >= 2.5`) when their World/Filter is active. |
| **Level 2 (Regional Sites & Sub-Nodes)** | 41 locations | Secondary islands, regional cities, palace centers, and cosmic portals (`Dulichium`, `Same`, `Pherae`, `Tenedos`, `Lesbos`, `House of Circe`, `Meadow of Asphodel`, `Gates of Dreams`, `Eumaeus' Farmstead`). | Visible at **Medium & Local Zoom** (`zoom >= 4.75`), or at any zoom when directly active in the current timeline step or selected in the drawer. |
| **Level 3 (Local Landmarks & Micro-Sites)** | 35 records *(32 points + 3 route passages)* | Harbors, caves, springs, palace rooms, and sea lanes (`Phorcys Harbor`, `Cave of the Naiads`, `Olive Tree of Athena`, `Cyclops Cave`, `Cloister Court`, `Pharos Harbor`). | Visible at **Local Zoom** (`zoom >= 7.0`), or when expanded via cluster click / active timeline step. |

# Handling Co-Located Landmarks & Revisit Aliases

## 1. Co-Located Sub-Landmark Clusters

Several `DisplayLevel 2` and `3` landmarks share identical or near-identical coordinates with their parent city or island:
- **Ithaca Cluster (`38.367, 20.717`):** 11 co-located records (`ID 2 Ithaca`, `11 Ithaca Harbor`, `12 Ithacan Shore`, `84 Phorcys Harbor`, `89 Hill of Hermes`, `92 Coast of Ithaca`, `94 Fountain of Ithaca`, `96 Stone Threshold`, `99 Outer Court`, `100 Cloister Court`, `106 Store Room`) plus 9 nearby Ithacan points within `0.03°`.
- **Scheria Cluster (`35.0, 17.0`):** `ID 45 Scheria` and `ID 52 Land of the Phaeacians` share `(35.0, 17.0)`, with 6 sub-landmarks (`ID 46–51`) within `0.2°..0.4°`.
- **Pharos Cluster (`31.213, 29.885`):** 3 co-located records (`ID 29 Pharos`, `30 Pharos Harbor`, `31 Pharos Waters`), plus nearby `ID 32 Sea of Proteus` (`31.10, 29.70`) and `ID 33 Proteus Cave` (`31.25, 29.80`).
- **Sparta / Lacedaemon (`37.075, 22.430`):** 2 co-located records (`ID 4 Sparta`, `15 Lacedaemon`).
- **Asteris (`38.454, 20.700`):** 2 co-located records (`ID 41 Asteris`, `42 Asteris Harbors`).
- **Strait of Messina / Scylla & Charybdis (`38.245..38.267, 15.635..15.714`):** 3 closely spaced records (`ID 78 Passage of Scylla and Charybdis`, `ID 79 Scylla` on the Calabrian side, `ID 80 Charybdis` on the Sicilian side, separated by `~0.06°`).
- **Crete / River Iardanos (`~35.24, 24.80`):** 2 records separated by `0.013°` (`ID 35 Crete`, `36 River Iardanos`).
- **Aeaea (`32.0, 10.0`) & Aeolia (`38.5, 14.9`):** Island and house/city share base coordinates (`69/70` and `64/65`).

**Cartographic Resolution:**
1. **Zoom Gating & Sub-Site Count Badges:** At overview zoom (`zoom < 4.75`), only the `DisplayLevel 1` parent marker (`Ithaca`, `Scheria`, `Sparta`, `Aeaea`, `Aeolia`, `Crete`) renders, with a compact count pill (e.g., `Ithaca (+19)`) indicating sub-landmarks within that site.
2. **Screen-Space Radial Spiderfying + Local Micro-Offsets:** Because `0.01°` is only `~1.8px` at `zoom 7` in `EPSG:4326`, clicking a parent cluster at intermediate zoom (`zoom 4.75..8.5`) triggers **screen-space radial spiderfying** (`28–45px` spokes with crisp leader lines) so all co-located sub-landmarks can be inspected without zooming to `zoom 11`. At high local zoom (`zoom >= 9`), deterministic geographic micro-offsets (`±0.004°..0.015°`, placing harbors along the shore and palace courts inland) separate the pins naturally on the island topography.

## 2. Revisit Alias IDs (`ID 107, 108, 109`)

- `ID 107 Aeolia (Second Visit)` (`38.5, 14.9`), `ID 108 Home of Aeolus (Second Visit)` (`38.5, 14.9`), and `ID 109 Aeaea (Return)` (`32.0, 10.0`) duplicate the coordinates of `ID 64`, `ID 65`, and `ID 69`.
- **Cartographic Resolution:** They do **not** spawn duplicate overlapping point pins. Instead, their route segments terminate at and depart from the canonical marker (`64`, `65`, `69`), and the marker displays a multi-visit badge when route numbering is active (e.g., stops `#8 & #11` on Aeolia; `#16 & #26` on Aeaea).

# Route Geometry & Normalization Rules

Auditing the raw route tables (`Odysseus_Route_Chronological.tsv`, `Odysseus_Route_Narrative.tsv`, `Telemachus_route.tsv`, and `Menelaus_Route.tsv`) identified six structural considerations that `compile_atlas_data.ps1` / `.py` normalizes when generating `routes.geojson`:

1. **Inserting `Cape Malea (ID 34)` as Odysseus' Threshold Waypoint (`Od. 9.80–81`):**
   - In both `Odysseus_Route_Chronological.tsv` (`Order 2 -> 3`) and `Odysseus_Route_Narrative.tsv` (`Order 9 -> 10`), `ID 58 Ismarus (40.89°N, 25.52°E)` jumps directly to `ID 59 Lotus-Eaters (41.0°N, 4.0°E)`, omitting `ID 34 Cape Malea (36.456°N, 23.200°E)`.
   - Without `ID 34`, Odysseus' route draws an unhistorical straight horizontal line due west at `41°N` across mainland northern Greece and Italy. The compiler inserts `ID 34 Cape Malea` as the maritime inflection waypoint between `Ismarus (58)` and `Lotus-Eaters (59)` so Odysseus sails south through the Aegean to Malea before the nine-day gale sweeps him west across the threshold into the Wonder World.
2. **Monotonic West-to-East Book 11 Katabasis Sequence:**
   - The raw route TSVs list the Book 11 Underworld stops in a non-monotonic spatial order (`72 Shore -> 71 Cimmeria -> 40 Oceanus [westward backtrack] -> 75 Trench -> 74 Erebus -> 73 Hades -> 76 House of Hades -> 102 Asphodel [17° westward backtrack]`).
   - Per [Atlas Objectives](/atlas-objectives.md), the Book 11 katabasis polyline follows the monotonic West-to-East spatial progression:
     `Aeaea (69) → Oceanus (40) → Shore of Oceanus (72) → Cimmeria (71) → Underworld Trench (75) → Erebus (74) → Meadow of Asphodel (102) → Hades (73) → House of Hades (76)` (and returns from the Underworld Trench/Oceanus back to `Aeaea Return [109/69]`).
3. **Separating the Suitors' `AmbushSubplot` (`ID 41–43`) from Telemachus' Personal Polyline:**
   - In `Telemachus_route.tsv`, Orders 7–9 (`ID 41 Asteris`, `42 Asteris Harbors`, `43 Strait of Ithaca and Samos`, `RouteGroup: AmbushSubplot`, `BookRange: 4-15`) sit between `Order 6 Lacedaemon` and `Order 10 Pherae`.
   - The compiler extracts `AmbushSubplot` (`Ithaca Harbor [11] -> Asteris [41/42] -> Strait of Ithaca and Samos [43]`) as a distinct dotted ambush-watch sub-layer active in Books 4–15, while Telemachus' personal travel polyline connects `Lacedaemon (15) → Pherae (14) → Pylos (3) → Coast of Ithaca (92) → Ithaca (2)`.
4. **Separating Menelaus' `FrameStory`, Physical Voyage, and `ProteusProphecy`:**
   - In `Menelaus_Route.tsv`, `Order 1` is `ID 15 Lacedaemon (FrameStory)` where Menelaus hosts Telemachus in Book 4, and `Order 2` is `ID 16 Troy (HomecomingBackstory)`.
   - The compiler does **not** draw a false travel line from Lacedaemon to Troy. Instead:
     - Menelaus' **Physical Voyage Polyline** starts at `ID 16 Troy`, follows his Aegean stops (`17–24`) and storm-driven eastern wanderings (`34–38, 25–28`, using the Cyrenaican coastal anchor for `ID 28 Libya`) to `Pharos / Proteus Cave (29–33)`, and concludes with a return leg to `Lacedaemon (15)`.
     - **`ProteusProphecy` (`ID 40 Oceanus -> ID 39 Elysium`, Orders 25–26):** Renders as a dashed golden prophetic vector rather than a physical ship voyage.
5. **Canonical `LineString` Geometries for the 3 Route-Only Gazetteer IDs (`ID 55, 56, 57`):**
   - **`ID 55 Ogygia-to-Scheria Route`:** Curved maritime path from `ID 1 Ogygia (34.0, -2.0)` to `ID 47 Scherian Coast (35.0, 16.7)` (Book 5 raft voyage).
   - **`ID 56 Phaeacian Convoy Route`:** Curved maritime path from `ID 49 Phaeacian Harbor (35.2, 17.2)` to `ID 84 Phorcys Harbor / ID 2 Ithaca (38.367, 20.717)` (Book 13 supernatural night voyage).
   - **`ID 57 Scherian Sea Lanes`:** Radiating maritime fan (`MultiLineString`) extending from `ID 49 Phaeacian Harbor (35.2, 17.2)` across the threshold meridian (`Od. 8.548–566`, illustrating the pilotless Phaeacian ships that know every city of men).
6. **Book 12 Clockwise Maritime Loop Around Sicily Through the Strait of Messina (`ID 77 -> 78/79/80 -> 81`):**
   - Because `ID 78–80` are anchored at the physical Strait of Messina (`38.25°N, 15.64°E`) while `ID 77 Island of the Sirens` sits at `(30°N, 6°E)` and `ID 81 Thrinacia` sits at `(29°N, 13°E)`, a straight line from the Sirens to Messina would cut overland across Sicily, and vertex-to-vertex stepping (`78 Passage -> 79 Scylla -> 80 Charybdis`) would zig-zag from shore to shore.
   - Instead, the compiler shapes the Book 12 route as a clean **clockwise maritime loop around Sicily**:
     - **Inbound (`ID 77 Sirens -> ID 78 Passage`):** Curves northwest of Sicily into the Tyrrhenian Sea approach (control point `~[12.0°E, 38.6°N]`) and enters the Strait of Messina from the north.
     - **Through the Narrows (`ID 78, 79, 80`):** Threads north-to-south down the water channel (`15.635°E`) while highlighting `Charybdis (80)` on the western Sicilian bank and `Scylla (79)` on the eastern Calabrian cliff.
     - **Outbound (`Strait of Messina -> ID 81 Thrinacia`):** Exits south-southeast into the Ionian/Sicilian Sea east of Sicily (control point `~[15.8°E, 36.4°N]`) before curving southwest to `Thrinacia (29°N, 13°E)`, followed by a wide western storm-drift arc to `Ogygia (34°N, -2°W)`.

# Visual Layer Stack & Symbology

The Leaflet map uses five ordered panes so the three worlds can be viewed independently or layered together cleanly:

## 1. `basemapPane` (Z-Index: 200) — Composite Canvas
- Warm aged-vellum background texture (`#f2e6cf` to `#e5d3b3`), classical border frame, muted sepia graticule lines, and compass rose.
- Recognizable Mediterranean coastlines (`Lon >= 16.5°E` + hybrid anchors), cutaway Western Wonder-World Sea with custom mythic island polygons (`Lon < 16.5°E`), optional `15%` opacity modern coastline ghost overlay, and the encircling River Oceanus + West-to-East Cosmic darkness gradient.

## 2. `thresholdPane` (Z-Index: 350) — Ontological Boundaries & Halos
Toggled by the **Thresholds & Liminal Zones** control (`showThresholds`):
- **Cape Malea Fracture Arc (`36.46°N, 23.20°E`):** Dashed crimson-gold maritime threshold arc south of the Peloponnese labeled *"Threshold of Malea — Exit from Known Geography"*.
- **Scheria Liminal Halo (`35.0°N, 17.0°E`):** Dual-ringed blue/gold boundary around the Phaeacian island cluster straddling the `17°E` transition meridian.
- **Aeaea Crossroads Rose (`32.0°N, 10.0°E`):** Radiating compass-hub motif beneath Circe's island emphasizing its role as the central crossroads of the Wonder World.
- **Oceanus Cosmic Boundary:** Illuminated celestial river stream separating mortal/mythic waters from the chthonic realm.

## 3. `routePane` (Z-Index: 450) — Traveler Routes & Sea-Passages
Renders curved cubic-Bézier polylines with opposite curvature offsets (`curvature: +0.18` outbound vs. `-0.18` return) so retraced legs (`Aeolia ↔ Coast of Ithaca`, `Aeaea ↔ Hades`, `Pylos ↔ Sparta`) never overlap:

| Traveler / Feature | Color & Stroke | Directional & Mode Encoding |
|---|---|---|
| **Odysseus (`Odysseus`)** | Terracotta Crimson (`#b8332a`), `3px` weight | Solid stroke for active journey; **dashed gold-crimson double stroke** during embedded flashback mode (Books 9–12 in Narrative Mode); animated directional ship/chevron markers along active segment. |
| **Telemachus (`Telemachus`)** | Ionian Cobalt Blue (`#255c99`), `2.5px` weight | Solid stroke connecting Ithaca $\rightarrow$ Pylos $\rightarrow$ Pherae $\rightarrow$ Sparta and return; separate dotted crimson-blue indicator for the Suitors' `AmbushSubplot` at Asteris (`ID 41–43`). |
| **Menelaus (`Menelaus`)** | Laconian Amber / Bronze (`#c47d1c`), `2.5px` weight | Physical voyage from Troy $\rightarrow$ Aegean $\rightarrow$ Malea $\rightarrow$ Crete $\rightarrow$ Cyprus $\rightarrow$ Phoenicia $\rightarrow$ Egypt $\rightarrow$ Cyrenaican Libya $\rightarrow$ Pharos/Proteus $\rightarrow$ Sparta; dashed golden prophetic vector for `ProteusProphecy` (`Oceanus -> Elysium`). |
| **Named Sea-Passages (`ID 55, 56, 57`)** | Luminous Cyan/Gold Sea Lanes | Selectable route geometries (`Ogygia-to-Scheria`, `Phaeacian Convoy`, `Scherian Sea Lanes`) that open their gazetteer card in `DetailDrawer` on click. |

## 4. `markerPane` (Z-Index: 600) — World, Kind, and Confidence Encoding

Every point marker combines **three visual channels**:

1. **Color by Primary `World`:**
   - **Real / Human World:** Aegean Emerald / Olive (`#2d6a4f`, warm gold trim)
   - **Mythological / Wonder World:** Mythic Gold / Ochre (`#d97706`, deep bronze trim)
   - **Cosmic World:** Chthonic Royal Purple (`#6d28d9`, silver-violet trim)
   - **Liminal / Dual (`Scheria`, `Olympus`):** Double-ringed badge (`Mythological + Real` for Scheria; `Real + Cosmic` for Olympus).
2. **Icon Glyph by `Kind` (7 Gazetteer Kinds):**
   - `cities` (walled citadel), `islands` (island peak over wave), `harbors` (anchor/cove), `coastlines` (headland cliff), `sea-passages` (twin wave channel), `realms` (crowned portal emblem), `misc_landmarks` (cave arch, mountain peak, sacred tree, or palace court).
3. **Outer Ring by Epistemic `Confidence` (`AGENTS.md` Rules 1 & 2):**
   - `High`: Solid crisp outer border.
   - `Medium`: Dashed outer ring.
   - `Low`: Dotted outer ring with an optional uncertainty halo.
   - `Mythological` / `Cosmic`: Ornate diamond/starburst frame signaling that coordinates represent **narrative/ontological topology** rather than physical survey points.

## 5. `labelPane` (Z-Index: 650) — Typography & Citation Badges
- Classical serif display (`"Cinzel"` / `"Cormorant Garamond"` / `"Georgia"`) for location and realm names; clean humanist sans-serif (`"Inter"` / system-ui) for book badges, route numbers, and UI controls.
- Realm titles (`HUMAN WORLD`, `WONDER WORLD`, `COSMOLOGICAL WORLD`) render as large, low-opacity tracked watermarks across their respective zones.
- When **Labels & Citations** is active, markers append compact citation pills (`Od. 10.135–198`) and route order badges (`#16`).

# Cross-References

- Up: [System Architecture](/system-architecture.md)
- Sibling Level 2 Designs:
  - [Data Architecture and Schema](/data-architecture.md)
  - [UI, Interaction, and Storytelling](/ui-and-interaction.md)
- Next Level Down:
  - [Implementation and Migration Plan](/implementation-plan.md)
