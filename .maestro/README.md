# DashQuest Maestro E2E (Phase 3)

This directory contains Phase 3 Android end-to-end flows for `com.dashquest.app`.

## Environment prerequisites

- Android SDK platform-tools (`adb`) on PATH
- Connected Android emulator/device (`adb devices`)
- DashQuest dev client installed: `com.dashquest.app`
- Maestro CLI installed on Windows
- Metro/dev server running for the Expo dev client when needed

## Windows Maestro install (official)

Maestro's Windows support is provided via WSL2 or a Java-based install. Recommended on Windows:

1. Install Java 17+ and set `JAVA_HOME`.
2. Download the latest Maestro release zip from the official Maestro GitHub releases.
3. Extract it (e.g. `C:\tools\maestro`).
4. Add `C:\tools\maestro\bin` to your PATH.
5. Verify:

```powershell
maestro --version
adb devices
```

If using WSL2, install Maestro in WSL and ensure ADB can see the Windows emulator (or run tests from the same environment where `adb devices` shows `emulator-5554`).

## App/test assumptions

- App package: `com.dashquest.app`
- Debug controls are rendered only in `__DEV__` builds (`DebugPanel` in `Phase3Game.tsx`).
- Existing testIDs/accessibility labels used by flows:
  - HUD: `hud-score` (`score:<n>`), `hud-coins` (`coins:<n>`), `hud-distance` (`distance:<n>`), `hud-phase` (`phase:<...>`)
  - Game over: `game-over-overlay`, `game-over-score`, `game-over-best`, `game-over-distance`, `game-over-coins`, `game-over-play-again`, `game-over-home`
  - Home: `home-play`, `home-best`, `home-lifetime-coins`, `home-games-played`
  - Debug: `debug-toggle`, `debug-force-game-over`, `debug-spawn-coin`, `debug-spawn-road-block` (dev-only)
- `hud-phase` is native text; Skia-rendered scene/debug text is not an Android accessibility selector.

## Flows

- `flows/01_launch.yaml` - launch and verify HUD.
- `flows/02_player_controls.yaml` - swipe gestures, responsiveness.
- `flows/03_game_over.yaml` - dev-only force game over and overlay assertions.
- `flows/04_restart.yaml` - Play Again returns to RUNNING gameplay.
- `flows/05_home.yaml` - Home navigation and persisted stat labels.
- `flows/06_persistence.yaml` - persistence smoke checks across relaunch; does not verify value changes or lifetime coin increments.
- `flows/07_coin_collection.yaml` - manual dev-only coin request followed by normal coin collection/score assertions.
- `flows/08_natural_collision.yaml` - manual dev-only road-block request followed by normal collision/game-over assertions.

## Running

From project root:

```powershell
maestro test .maestro/flows/01_launch.yaml
maestro test .maestro/flows
```

Capture artifacts:

```powershell
maestro test --format junit --output .maestro/results .maestro/flows
```

## Notes

- Flows 07 and 08 turn automatic spawning off and reset the debug runtime before issuing their manual request. These updated flows have not yet been verified; see `../docs/CURRENT_STATUS.md`.
- `FORCE GAME OVER` is dev-only and suitable for lifecycle/overlay/restart tests; it does not validate natural collision.
- Flow 06 checks that persisted-stat labels are present before and after relaunch, but does not compare values or verify a coin increment.
- Do not add new debug controls to production builds; gate any future controls behind `__DEV__`.
