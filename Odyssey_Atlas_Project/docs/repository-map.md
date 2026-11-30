---
type: Reference
title: Repository Map
description: Where project research, source extracts, routes, timelines, and planning documents live.
tags: [repository, files, navigation]
timestamp: 2026-11-28T16:30:00-05:00
---

# Top-Level Areas

| Path | Role |
|---|---|
| `AGENTS.md` | Repository-wide agent instructions |
| `README.md` | Short repository description |
| `Logistics/` | Project vision, thesis, roadmap, and planning notes |
| `Locations/` | Location inventories, gazetteers, timelines, and traveler routes |
| `Texts/` | Butler, Murray, and Greek text extracts |
| `ai_queries/` | Prompt and close-reading sets organized by Odyssey books |
| `docs/` | Curated OKF knowledge bundle and architectural design documents |
| `scripts/` | Deterministic PowerShell/C# data compiler (`compile_atlas_data.ps1`) and procedural composite basemap generator (`generate_basemap.ps1`) |
| `app/` | Static, client-side Odyssey Interactive Atlas web application (`index.html`, `css/`, `js/`, `vendor/`, and compiled `data/` GeoJSON/JSON assets) |

# Location Research

- `Locations/Locations_real_vs_mythological.md` and `.txt` inventory locations by historical and mythological status.
- `Locations/homeric_odyssey_locations.md` argues for narrative topology and identifies major geographic transitions.
- `Locations/Odyssey_Master_Timeline.tsv` associates books, characters, route groups, and place summaries.
- `Locations/Travelers/<Traveler>/` contains route tables for Odysseus, Telemachus, and Menelaus.
- `Locations/Travel_Gazetteer/` contains master gazetteer data and a QGIS-oriented variant.
- `Locations/Travelers/Travel_Gazetteer/Master_Travel_Gazetteer_QGIS_v.tsv` is the current coordinate source for map locations. It provides `World`, `Latitude`, `Longitude`, `Confidence`, `ModernEquivalent`, `MapLayer`, and `DisplayLevel` fields. `MapLayer` distinguishes Historical, Mythological, and Cosmic entries.

# Text Extracts

The files in `Texts/` contain Butler, Murray, and Greek source material. Preserve CTS-style identifiers when present, and distinguish source text from later interpretation.

# Query Corpus

Files in `ai_queries/` contain research prompts and query sets. Treat them as work aids, not as authoritative evidence unless their claims are verified against text or cited sources.

# Planning and Data Boundary

Planning documents establish the conceptual goal. TSV and Markdown files contain current research material, including explicit uncertainty. Neither planning prose nor AI prompts alone should be treated as confirmed geographic fact.

The QGIS gazetteer (`Master_Travel_Gazetteer_QGIS_v.tsv`) contains 107 point locations with populated coordinates and 3 route-only sea-passage records (`ID 55–57`) without point coordinates.

# Citations

[1] [Project roadmap](../Logistics/%23%20Odyssey%20Atlas%20Project%20Roadmap.md)
