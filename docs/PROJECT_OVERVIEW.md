# DashQuest project overview

DashQuest is an offline-first mobile endless runner. The player runs along a pseudo-3D road, changes between three lanes, jumps or slides to avoid hazards, collects coins, and tries to improve their score and distance.

## Product and gameplay

- **Platforms:** Android and iOS, with a portrait layout configured in `app.json`.
- **Core loop:** Run continuously, move left/right between three lanes, jump, slide, avoid obstacles, and collect coins.
- **Hazards:** Road blocks require a lane change; low barriers can be jumped; overhead barriers can be slid under.
- **Scoring:** Distance contributes to score; each collected coin adds score. A collision ends the run after the collision transition.
- **Results and restart:** Game over presents run score, best score, distance, and coins, with Play Again and Home actions.
- **Persistence:** Best score, lifetime coins, and games played are stored locally. Core play does not require network access.

## Current development objectives

Phases 0–2 are recorded as completed and approved. Phase 3 is implemented, with final device and acceptance verification still pending. Phase 4 is **NOT AUTHORIZED**. See [DEVELOPMENT_PHASES.md](DEVELOPMENT_PHASES.md) and [CURRENT_STATUS.md](CURRENT_STATUS.md) for the live status and blockers.
