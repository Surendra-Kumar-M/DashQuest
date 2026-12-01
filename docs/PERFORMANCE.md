# Performance standards

## Targets and constraints

- Target 60 FPS with smooth, stable gameplay.
- Keep simulation work in the existing Reanimated frame callback/worklet path.
- Do not drive per-frame React state updates.
- Avoid unnecessary per-frame allocations, array/object copying, and expensive rendering calculations.
- Reuse the existing fixed-size obstacle/coin pools and render buffers where applicable.
- Keep derived rendering values in Skia/Reanimated; review memory stability and component lifetimes.
- Handle background/resume delta-time spikes. The current Phase 3 listener resets its smoothed-frame measurement when the app leaves the active state, and the loop clamps frame deltas; this does not establish that gameplay is paused in the background.

The code currently clamps frame deltas with `MAX_FRAME_MS` and displays a smoothed approximate FPS/frame-time debug readout. These are instrumentation/mitigation, not a measured performance result.

## Build-mode comparison

Development builds include `__DEV__` debug UI and development tooling overhead. Preview and production builds differ in bundling and instrumentation. Do not compare development debug readings directly to a release target or claim a performance baseline without measuring a preview/release build on a named device.

## Measurement record

No measured FPS, frame time, janky-frame count, or memory baseline is recorded yet.

| Field | Measurement |
|---|---|
| Device | |
| OS | |
| Build type | |
| Test duration | |
| Scenario | |
| Average FPS | |
| Frame time | |
| Janky frames | |
| Memory | |
| Observations | |
| Result | |

## Profiling procedure

1. Record device, OS, build type, and app version.
2. Use a repeatable scenario and duration; include active gameplay, collision/coin effects, and background/resume if relevant.
3. Capture frame-time/FPS and memory evidence using the available device profiler.
4. Repeat in a preview/release build before drawing release-performance conclusions.
5. Store results and regressions with the task handoff; do not fill the template with estimates.
