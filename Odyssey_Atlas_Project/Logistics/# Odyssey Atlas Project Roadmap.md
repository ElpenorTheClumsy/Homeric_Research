# Odyssey Atlas Project Roadmap

## Project Vision

Create an interactive digital atlas of Homer's *Odyssey* that combines:

- Historical geography
- Mythological geography
- Cosmological geography
- Narrative relationships
- Topography
- Artwork and visual culture
- Geographic descriptions from the text
- Interactive routes and timelines

The final goal is to build an explorable atlas that allows users to understand how Homer organizes the world into:

1. **Human World**
2. **Wonder World**
3. **Cosmological World**

Users should be able to toggle these worlds individually or view them all simultaneously.

---

# Core Thesis

> The Odyssey is best understood not as a simple Mediterranean travel narrative, but as an interconnected system of Human, Wonder, and Cosmological Worlds.

The atlas will emphasize:

- geography
- narrative relationships
- transitions between worlds
- degrees of reality

rather than only attempting to identify physical locations.

---

# Phase 1: Build the Odyssey Gazetteer

## Goal

Create the master database that will power the entire atlas.

Everything else in the project depends on this.

### Create a Spreadsheet

Suggested file:

```text
Odyssey_Gazetteer.xlsx
```

### Core Fields

| Field | Purpose |
|---------|----------|
| ID | Unique location number |
| Location Name | Name of place |
| World Type | Human / Wonder / Cosmological / Liminal |
| Books Appearing | Odyssey books |
| Characters | Associated figures |
| Major Events | What happens there |
| Geographic Description | Description from text |
| Narrative Function | Home, threshold, crossroads, etc. |
| Related Locations | Connected places |
| Historical Status | Historical / Mythological |
| Artwork References | Relevant artworks |
| Notes | Additional research |

---

# Phase 2: Geographic Evidence Extraction

## Goal

Identify every meaningful geographic description in the Odyssey.

### AI-Assisted Close Reading

For each book:

Ask:

```text
List every description of:

- islands
- harbors
- coastlines
- mountains
- caves
- forests
- rivers
- sailing routes
- weather
- distances
- travel times
- navigation landmarks
```

Extract all relevant passages.

---

## Create a Location File

Example:

### Aeaea

#### Geographic Evidence

- heavily wooded island
- palace visible from inland heights
- located beyond Telepylus
- launching point for Hades

#### Narrative Function

Crossroads of the Wonder World

#### Related Locations

- Telepylus
- Oceanus
- Sirens

---

# Phase 3: Build the Narrative Geography

## Goal

Map relationships rather than only locations.

Create another spreadsheet:

```text
Odyssey_Relationships.xlsx
```

### Fields

| From | To | Relationship |
|--------|--------|--------|
| Troy | Ismarus | Travel |
| Ismarus | Cape Malea | Travel |
| Aeaea | Hades | Gateway |
| Ogygia | Scheria | Travel |
| Scheria | Ithaca | Return |
| Oceanus | Hades | Boundary |

This becomes the backbone of your Three Worlds model.

---

# Phase 4: Build the World Classification System

Every location receives a classification.

## Human World

Examples:

- Troy
- Ithaca
- Sparta
- Pylos
- Mycenae

---

## Wonder World

Examples:

- Aeaea
- Cyclops Country
- Sirens
- Ogygia

---

## Cosmological World

Examples:

- Hades
- Acheron
- Cocytus
- Oceanus

---

## Liminal Realm

Examples:

- Scheria

---

## Boundary

Examples:

- Cape Malea
- Oceanus
- Land of the Cimmerians

---

# Phase 5: Build Artwork Database

## Goal

Attach visual culture to locations.

Create:

```text
Artwork/
├── Human/
├── Wonder/
└── Cosmological/
```

Track:

| Artwork | Artist | Date | Location |
|-----------|-----------|-----------|-----------|

Examples:

### Circe

- Waterhouse
- Pre-Raphaelite paintings

### Cyclops

- Greek vase paintings
- Romantic paintings

### Sirens

- Greek pottery
- Medieval depictions

### Hades

- Ancient Underworld scenes

---

# Phase 6: Design the Interactive Atlas

## Base Map

Use:

- Mediterranean coastline
- Topography
- Elevation
- Ancient locations

Users should be able to zoom from regional scale to local scale.

---

## Layer Controls

### Human World

🟢 Green

---

### Wonder World

🟡 Gold

---

### Cosmological World

🟣 Purple

---

### Liminal Layer

🔵 Blue

---

## Combined View

Allow users to activate:

```text
☑ Human World
☑ Wonder World
☑ Cosmological World
☑ Liminal Locations
```

This should become the primary view.

---

# Phase 7: Route Visualization

## Odysseus

```text
1. Troy
2. Ismarus
3. Cape Malea
4. Lotus-Eaters
5. Cyclops Country
6. Aeolia
7. Telepylus
8. Aeaea
9. Oceanus
10. Cimmerians
11. Hades
12. Return to Aeaea
13. Sirens
14. Scylla & Charybdis
15. Thrinacia
16. Ogygia
17. Scheria
18. Ithaca
```

---

## Telemachus

```text
1. Ithaca
2. Pylos
3. Sparta
4. Pylos
5. Ithaca
```

---

# Phase 8: Event Cards

Every major location should have:

## Template

### 📍 Geography

Quoted or summarized geographic description.

### 📖 Passage

Relevant Odyssey passage.

### ⚔ Events

What happens there.

### 🎨 Artwork

Paintings and artistic depictions.

### 🌎 World Type

Human / Wonder / Cosmological / Liminal

### 🔗 Related Locations

Connected places.

---

## Example

### Aeaea

📍 Geography

Wooded island ruled by Circe.

📖 Passage

Quoted geographic passage.

⚔ Events

- Crew transformed into swine
- Hermes intervenes
- Instructions for Hades

🎨 Artwork

Waterhouse's *Circe*

🌎 World Type

Wonder World

🔗 Related Locations

Oceanus, Hades, Sirens

---

# Phase 9: Timeline System

## Numbered Route

Locations display route numbers.

Example:

```text
8 = Aeaea
11 = Hades
16 = Ogygia
```

---

## Book Timeline

Allow users to view:

```text
Book 1
Book 2
...
Book 24
```

Map updates as the story progresses.

---

# Potential Software

## Recommended

### ArcGIS StoryMaps

Pros:

- Little coding required
- Supports maps
- Images
- Narrative text
- Timelines

Excellent for humanities projects.

---

## Advanced

### Leaflet.js

### Mapbox

### React + Mapbox

For later versions.

---

# Immediate Next Steps

## This Week

### 1. Create Gazetteer

```text
Odyssey_Gazetteer.xlsx
```

---

### 2. Create World Classifications

```text
Human
Wonder
Cosmological
Liminal
Boundary
```

---

### 3. Begin Geographic Description Extraction

Start with:

- Books 1–4
- Books 5–8
- Books 9–12

Collect every geographic description.

---

### 4. Create Relationship Database

Track:

```text
Location A
↓
Location B
↓
Relationship
```

---

### 5. Research ArcGIS StoryMaps

Do not start coding yet.

Focus on understanding what the software can do.

---

# Final Goal

Create an interactive Odyssey atlas that allows users to explore:

- Real Mediterranean geography
- Mythological geography
- Cosmological geography
- Narrative relationships
- Ancient and modern artwork
- Geographic descriptions from the text
- Route progression
- Timeline progression

all within a single explorable environment.

## One-Sentence Project Description

**An interactive literary atlas of the Odyssey that visualizes the overlapping Human, Wonder, and Cosmological Worlds of Homer through geography, narrative relationships, topography, artwork, and textual evidence.**