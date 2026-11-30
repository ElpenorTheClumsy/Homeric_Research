---
type: Project
title: Odyssey Atlas Project Overview
description: Scope, thesis, and intended capabilities for the Odyssey atlas.
tags: [odyssey, atlas, project]
timestamp: 2026-11-28T16:30:00-05:00
---

# Purpose

The Odyssey Atlas is a static, browser-based interactive fantasy atlas that visualizes the *Odyssey* geographically and chronologically. It combines Real, Mythological, and Cosmic worlds, narrative relationships, routes, timelines, and textual evidence.

It is not a historical reconstruction of where Odysseus really sailed. It visualizes a three-world interpretation of how Homer's universe works.

# Central Research Question

How does the *Odyssey* organize space, and what changes when locations are mapped according to narrative relationships rather than only modern geography?

# Core Thesis

The *Odyssey* is more than a straightforward travel narrative. It contains an interconnected system of Human, Wonder, and Cosmological Worlds. Mapping both geography and narrative relationships reveals how the poem structures reality across multiple layers.

# Intended Experiences

- Explore a hand-illustrated fantasy map with smooth zoom, pan, clickable locations, and interactive routes.
- Toggle Real, Mythological, and Cosmic worlds, character routes, timeline events, and labels/citations.
- Switch between narrative and chronological storytelling and browse Books 1–24.
- Filter by Odysseus, Telemachus, and Menelaus.
- Inspect location details, associated books and characters, descriptions, and textual citations.
- Keep the Real World geographically recognizable while treating Mythological and Cosmic geography as partly or wholly symbolic.

See [Atlas Objectives](/atlas-objectives.md) for the fuller product requirements and current data readiness notes.

# Map Location Layers

The initial map location data source is [Master_Travel_Gazetteer_QGIS_v.tsv](../Locations/Travelers/Travel_Gazetteer/Master_Travel_Gazetteer_QGIS_v.tsv). The map should allow users to turn each location layer on or off independently and to show multiple layers together.

The source file's `MapLayer` field currently contains `Historical`, `Mythological`, and `Cosmic`. Its `World` field separately contains `Real`, `Myth`, and `Cosmic`. The intended user-facing world filters are Real, Mythological, and Cosmic; do not equate `MapLayer` and `World` without an explicit data-mapping decision.

The coordinate file includes route features without point latitude/longitude (`ID 55–57`). Preserving TSV files is not a hard constraint—the data may be cleaned, restructured, or converted into whichever format best fits the atlas implementation (e.g., GeoJSON or structured JSON).

# World Model

Existing project notes identify these categories:

- **Human World:** historically identifiable kingdoms, cities, regions, and ordinary routes
- **Wonder World:** supernatural islands, creatures, magical places, and folk-geography
- **Cosmological World:** Oceanus, Hades, the Underworld, and other outer-reality locations
- **Liminal:** places that function as thresholds between worlds
- **Boundary:** locations that mark transitions, such as Cape Malea or Cimmeria

# Repository Status

The repository contains research notes, source extracts, prompts, gazetteers, route tables, planning documents, the data compiler pipeline in `scripts/`, and the static client-side interactive atlas implementation in `app/`.

Do not infer that a gazetteer, website, or visualization is complete merely because a planning document describes it.

# Existing Planning Sources

- [Project roadmap](../Logistics/%23%20Odyssey%20Atlas%20Project%20Roadmap.md)
- [Big-picture model](../Logistics/BIG%20PICTURE.md)
- [QGIS gazetteer source](../Locations/Travelers/Travel_Gazetteer/Master_Travel_Gazetteer_QGIS_v.tsv)

# Citations

[1] [Project roadmap](../Logistics/%23%20Odyssey%20Atlas%20Project%20Roadmap.md)
[2] [Big-picture model](../Logistics/BIG%20PICTURE.md)
