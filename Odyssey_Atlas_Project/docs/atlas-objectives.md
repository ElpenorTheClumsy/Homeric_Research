---
type: Product Requirements
title: Odyssey Interactive Atlas Objectives
description: High-level product, cartographic, interaction, and data objectives for the static Odyssey atlas.
tags: [product, atlas, requirements, visualization]
timestamp: 2026-11-28T16:49:00-05:00
---

# Product Goal

Create **The Odyssey Interactive Atlas**, a web-based interactive GIS atlas that visualizes Homer's *Odyssey* geographically and chronologically.

This is not a historical reconstruction of where Odysseus really sailed. It is a visualization of how the poem's universe works, using a three-world interpretation and a fantasy-atlas presentation.

# Three Worlds

## Real World

Use recognizable real-world coastline shapes for Greece, Ithaca, Troy, Egypt, Phoenicia, Libya, Ethiopia, Mount Olympus, and the Atlas Pillars at Gibraltar.

## Mythological World

Use a hybrid geography: some locations draw on recognizable places while others are custom or deliberately displaced.

Examples:

- Aeolia may draw on the Aeolian Islands.
- Scylla and Charybdis may draw on the Strait of Messina.
- Ogygia is associated with Atlas and functions as the navel of the sea.
- Scheria is a custom liminal island between Real and Mythological worlds.
- Aeaea is the Mythological World's central crossroads and a gateway to the Underworld.

## Cosmic World

Create a custom, symbolic geography rather than treating these as ordinary modern coordinates. The intended progression is:

Oceanus -> Shore of Oceanus -> Cimmeria -> Underworld Trench -> Erebus -> Meadow of Asphodel -> Hades

The region should become progressively darker and more ominous from west to east. Other Cosmic locations include the House of Hades, Elysium, Gates of the Sun, and Gates of Dreams. Oceanus is a cosmic boundary, not an ordinary sea.

# Visual Direction

Aim for an illustrated fantasy atlas: parchment texture, decorative borders, hand-drawn coastlines, mountains, forests, rivers, a compass rose, and mythic details such as sea monsters. Real World geography must remain recognizable; Mythological geography blends recognizable and custom features; Cosmic geography is entirely custom.

The map should feel story-driven rather than like a modern GIS dashboard or standard street map.

# Interaction Requirements

## Map and Layers

- Smooth zooming, panning, and clickable locations.
- Independently toggleable Fantasy Basemap, Real World, Mythological World, Cosmic World, Character Routes, Timeline Events, and citations/labels.
- Multiple world and route layers may be visible together.

## Timeline Modes

- **Narrative Mode:** present events in the order Homer tells them.
- **Chronological Mode:** present events in the order they happened.
- Provide a Book 1–24 slider. Changing the book updates visible locations, routes, active characters, map focus, and route animation.

## Character Filters

Allow independent filtering for Odysseus, Telemachus, and Menelaus.

## Location Details

Clicking a location should show its name, world, books appearing, associated characters, description, and textual citations.

## Animated Routes

Animate journeys as they unfold, including:

- Odysseus' chronological wanderings and homecoming.
- Odysseus' narrative sequence, including the Phaeacian frame and embedded flashback.
- Telemachus' journey through Pylos, Pherae, and Sparta.
- Menelaus' homecoming, wanderings, and Proteus episode.
- The Book 11 sequence from Aeaea through Oceanus and Cimmeria to the Underworld.

# Client-Side and Hosting Constraints

- The delivered application must run in a browser using static files only.
- Do not require a backend, database server, API key, or paid hosted service for core functionality.
- Preferred initial stack: HTML, CSS, JavaScript, Leaflet, and GeoJSON.
- React, MapLibre, and vector tiles are optional choices, not requirements.
- A custom static fantasy basemap and locally hosted map data are preferred over dependence on standard hosted street-map tiles.

# Existing Research Data and Readiness

The repository already has gazetteer, route, and timeline materials, but the stated conceptual fields should not be mistaken for a verified current schema.

- The current [QGIS gazetteer](../Locations/Travelers/Travel_Gazetteer/Master_Travel_Gazetteer_QGIS_v.tsv) has `ID`, `Kind`, `Label`, `World`, `Latitude`, `Longitude`, `Confidence`, `ModernEquivalent`, `MapLayer`, and `DisplayLevel`. Its current `World` values are `Real`, `Myth`, and `Cosmic`.
- The current [master travel gazetteer](../Locations/Travelers/Travel_Gazetteer/Master_Travel_Gazetteer.tsv) has its own field set and does not by itself supply the proposed popup description/citation fields.
- The [master timeline](../Locations/Odyssey_Master_Timeline.tsv) currently has `Book`, `Character`, `RouteGroup`, and `Summary`; locations are embedded in the summary rather than in a dedicated `Location` column.
- Traveler route tables exist separately and contain important route and book-reference data. Telemachus and Menelaus route tables include `BookRange`; Menelaus' travel table includes passage citations. Odysseus has distinct [chronological](../Locations/Travelers/Odysseus/Odysseus_Route_Chronological.tsv) and [narrative](../Locations/Travelers/Odysseus/Odysseus_Route_Narrative.tsv) order files. These route sources have different schemas and should be reconciled together with the master timeline rather than replaced by it.
- In the current QGIS gazetteer, three rows have no point latitude/longitude because they are sea-passage routes rather than point locations:
  - ID 55, Ogygia-to-Scheria Route
  - ID 56, Phaeacian Convoy Route
  - ID 57, Scherian Sea Lanes
- Earlier unplaced point rows (`ID 32, 33, 85, 86`) and `ID 110 Mount Atlas` have since been populated in `Master_Travel_Gazetteer_QGIS_v.tsv`.

Preserving TSV as a format is not a hard constraint. The source tables may be mutated, normalized, or migrated into the best format for the job (such as GeoJSON and structured JSON) to represent locations, events, citations, routes, timeline order, and symbolic Cosmic positions cleanly.

# Related Concepts

- [Project Overview](/project-overview.md)
- [Repository Map](/repository-map.md)

# Citations

[1] [Project roadmap](../Logistics/%23%20Odyssey%20Atlas%20Project%20Roadmap.md)
[2] [Big-picture model](../Logistics/BIG%20PICTURE.md)
