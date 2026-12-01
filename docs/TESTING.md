# Testing strategy

Testing results must be reported truthfully. A selector being visible or a screenshot looking correct does not prove simulation behavior. Never remove gameplay assertions to obtain a passing UI flow. Maestro selectors should be checked against the actual Android accessibility hierarchy.

## TypeScript

```powershell
npx tsc --noEmit -p tsconfig.json
```

## Expo Doctor

```powershell
npx expo-doctor
```

If `npx` proposes downloading/installing a package, stop and seek approval rather than installing it implicitly.

## Simulation verification

The repository includes:

- `scripts/verifyPhase2.ts` — obstacle avoidance/collision scenarios and stop/reset behavior.
- `scripts/verifyPhase3.ts` — coin collection/lane behavior, distance score, game-over timing, frozen game-over state, and reset behavior.

There are no corresponding npm scripts. `package.json` does not declare `tsx`, and the inspected local `node_modules/.bin` does not contain `tsx` or `ts-node`. If a TypeScript runner is made available with approval, run it without allowing `npx` to fetch packages:

```powershell
npx --no-install tsx scripts/verifyPhase2.ts
npx --no-install tsx scripts/verifyPhase3.ts
```

At the time this document was written these commands are **BLOCKED** unless `tsx` is already available in the user's environment. No runner was installed for this documentation task.

## Maestro Android flows

Maestro flows use `com.dashquest.app`. Run an individual flow from the repository root:

```powershell
maestro test .maestro/flows/01_launch.yaml
maestro test .maestro/flows/02_player_controls.yaml
maestro test .maestro/flows/03_game_over.yaml
maestro test .maestro/flows/04_restart.yaml
maestro test .maestro/flows/05_home.yaml
maestro test .maestro/flows/06_persistence.yaml
maestro test .maestro/flows/07_coin_collection.yaml
maestro test .maestro/flows/08_natural_collision.yaml
```

Run the configured suite with:

```powershell
maestro test .maestro/flows
```

The flows cover launch/HUD, gestures, debug-triggered game over, restart, Home, persistence smoke checks, normal coin collection, and natural road-block collision. Flows that use debug controls require a development build because `DebugPanel` is gated by `__DEV__`. Flow 03 uses the force-game-over debug control; it verifies the overlay/lifecycle, not natural collision. Flow 06 checks persisted-stat labels after relaunch but does not prove values changed or lifetime coins increased.

Latest known user-run results are recorded in [CURRENT_STATUS.md](CURRENT_STATUS.md); do not infer passing status from earlier flows reaching their final steps.

## Manual device checks

On Android, use a portrait emulator/device and verify:

- left/right lane changes, jump, and slide;
- actual coin collection, one-time count increment, and score increment;
- a normal obstacle collision and game-over transition;
- Play Again and Home;
- best score, lifetime coins, and games played across multiple completed runs and an application relaunch;
- no crash, duplicate game-over callback, or unexpected state reset.

Repeat on iOS when an appropriate device/build environment is available. Record device, OS, build type, steps, result, and artifacts. Keep simulation assertions and device evidence separate.

## Build and runtime modes

| Mode | Project command/profile | Use |
|---|---|---|
| Metro/dev server | `npm start` | Development bundle/service; does not by itself establish preview/release performance. |
| Local Android development build | `npm run android` | Runs `expo run:android`; requires Android native build tooling. |
| EAS development build | `eas build --profile development --platform android` | Internal APK with development client; debug controls are available in dev mode. |
| EAS preview build | `eas build --profile preview --platform android` | Internal APK without development client; use for preview behavior and performance. |
| EAS production build | `eas build --profile production --platform android` | Production build profile. |
| Local iOS build | `npm run ios` | `expo run:ios`; requires macOS and iOS tooling. |

Maestro flows depending on `__DEV__` controls should use a development client. Measure performance separately in a preview/release build; do not treat development-build FPS as a release baseline. EAS CLI/device/build results have not been verified by this documentation task.

## Result vocabulary

Use `PASS` only for an executed check with observed successful output. Use `FAIL` for an executed check that did not meet its assertion, `NOT TESTED` when not executed, `BLOCKED` when a prerequisite prevents execution, `PENDING` for outstanding acceptance, and `NEEDS REVIEW` when evidence is incomplete.
