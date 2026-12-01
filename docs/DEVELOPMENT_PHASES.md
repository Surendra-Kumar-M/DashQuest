# Development phases

Phase status is controlled by explicit user approval. A completed phase does not authorize work on the next phase.

| Phase | Scope | Status |
|---|---|---|
| 0 — Foundation | Skia canvas and frame timing foundation | **Completed and approved** |
| 1 — Player Movement | Three-lane movement, swipe input, jump, and slide | **Completed and approved** |
| 2 — Obstacles and Collision | Obstacle spawning, rendering, avoidance, and collision | **Completed and approved** |
| 3 — Coins, Score, Game Over, Results, Persistence | Integrated gameplay and local statistics | **Implemented; final verification pending** |
| 4 | Future phase | **NOT AUTHORIZED** |

Phases 0–2 approval/status follows the current project brief; the source tree contains their implementations. Phase 3 status is not equivalent to acceptance: the latest user-provided Maestro runs for coin collection and natural collision failed, and the updated flows have not yet been rerun.

## Phase 3 acceptance requirements

All items remain pending until supported by recorded verification evidence:

- [ ] Actual coin collection verified on device.
- [ ] Coin count increments correctly.
- [ ] Score increments correctly.
- [ ] Coins are collected only once.
- [ ] Natural collision transitions correctly to game over.
- [ ] Persistence across application relaunch.
- [ ] Best-score behavior.
- [ ] Lifetime-coins persistence.
- [ ] Total-games-played persistence.
- [ ] Multiple consecutive sessions.
- [ ] No crashes or duplicate callbacks.
- [ ] Preview APK testing.
- [ ] Performance baseline in a preview/release build.

## Standard phase workflow

1. Planning and scope definition.
2. Explicit user approval for the work and phase.
3. Implementation within the approved scope.
4. Automated verification.
5. Device testing.
6. Review.
7. Documentation and status update.
8. User acceptance.
9. Explicit user approval before starting another phase.

Future phases remain placeholders until the user defines and authorizes them. See [CURRENT_STATUS.md](CURRENT_STATUS.md) for the active task, evidence, and next recommended action.
