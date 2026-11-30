# Odyssey Atlas Project Agent Guide

## Start Here

Read the curated OKF bundle before making substantial changes:

- [Documentation index](docs/index.md)
- [Project overview](docs/project-overview.md)
- [Atlas objectives](docs/atlas-objectives.md)
- [Repository map](docs/repository-map.md)

## Purpose

This repository supports a static, client-side interactive fantasy atlas of Homer’s *Odyssey*. It visualizes a Real, Mythological, and Cosmic world model; it is not intended as a historical reconstruction of Odysseus' route.

Preserve the distinction between ordinary, supernatural, and cosmological locations. Real World geography should remain recognizable; Mythological geography may be hybrid; Cosmic geography is custom and symbolic. Do not silently turn narrative or mythological geography into confirmed physical geography.

## Required Practices

1. Separate source evidence from interpretation, hypotheses, and modern identification.
2. Preserve uncertainty, especially for approximate coordinates and disputed locations.
3. Do not treat preserving TSV files or schemas as a hard rule—use the best data format for the job (e.g., GeoJSON, JSON, or cleaned/normalized tables), keeping location IDs coherent across data structures.
4. Make clear, reviewable changes when modifying or migrating research data and schemas.
5. Document substantial research or repository changes in the OKF bundle under `docs/`.
6. Update `docs/index.md` and `docs/log.md` when the knowledge structure changes significantly.

## OKF Format

The `docs/` directory is an Open Knowledge Format bundle. OKF concept files use Markdown with YAML frontmatter:

```markdown
---
type: Reference
title: Concept title
description: One-line summary.
tags: [odyssey, atlas]
timestamp: 2026-11-28T16:30:00-05:00
---

# Section

Content.
```

Rules:

- Every concept document must have a non-empty `type` field.
- `docs/index.md` is a directory listing and must not have frontmatter.
- `docs/log.md` records chronological changes and must not have frontmatter.
- Prefer bundle-relative absolute links such as `[Project overview](/project-overview.md)`.
- Unknown field types and broken links are tolerated; do not invent replacements for missing concepts.

## Repository Layout

- `Locations/` contains gazetteers, timelines, location research, and traveler routes.
- `Texts/` contains translated or source text extracts.
- `Logistics/` contains project vision, thesis, roadmap, and planning notes.
- `ai_queries/` contains AI prompts organized by Odyssey books.
- `docs/` contains curated OKF knowledge documents.
- `app/` is reserved for implementation but is not populated in the current snapshot.

## Data Flexibility

TSV is not a mandatory format. Data may be mutated, cleaned, normalized, or migrated into whichever format best fits the application (such as GeoJSON or structured JSON).

- Do not assume units or confidence values unless stated by the source or explicitly decided.
- Keep world classification, map layer, modern equivalent, and confidence clear when designing schemas.
- Keep route and gazetteer IDs synchronized when transforming, updating, or merging records.

## Validation

Before finishing documentation changes:

1. Verify every non-reserved Markdown file under `docs/` has YAML frontmatter and a non-empty `type`.
2. Check links added or changed.
3. Confirm `docs/index.md` links the available top-level concepts.
4. Append a concise entry to `docs/log.md`.
5. Review `git diff --stat` and the final diff for unintended changes.

No automated build or test suite is established in the current snapshot. Do not claim one ran unless it did.