# Architecture decisions

This is a lightweight record of confirmed decisions. Dates are marked **Not recorded** rather than inferred.

| ID | Date | Decision | Reason / evidence | Status |
|---|---|---|---|---|
| DQ-001 | Not recorded | Use Expo, React Native, and TypeScript for the mobile application. | Declared in project configuration and dependencies. | Confirmed |
| DQ-002 | Not recorded | Render the runner as pseudo-3D with React Native Skia rather than a true 3D engine. | Existing road perspective and entities are drawn in Skia canvases. | Confirmed |
| DQ-003 | Not recorded | Advance gameplay through the existing Reanimated frame callback/worklet architecture and shared values. | Current Phase 1–3 loops and simulation modules implement this path. | Confirmed |
| DQ-004 | Not recorded | Keep core gameplay offline and store run statistics locally with AsyncStorage. | Product requirement and current persistence implementation. | Confirmed |
| DQ-005 | Not recorded | Use fixed-size pools/render buffers for frequently spawned obstacles and coins. | Current Phase 2/3 tuning and system implementations. | Confirmed |
| DQ-006 | Not recorded | Develop in explicit phases; require user approval before a phase transition. | Project governance requirement. Phase 4 is not authorized. | Confirmed |

No decision is recorded here about future architecture, networking, audio behavior, or replacing existing systems. `expo-audio` and Zustand are declared dependencies but had no imports in the inspected app/source; their intended future use requires confirmation.
