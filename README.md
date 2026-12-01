# DashQuest --- Complete Project Flow

## 1. Project overview

DashQuest is an offline-first, three-lane endless runner built with
React Native and Expo. The player runs forward continuously, changes
lanes to avoid obstacles, jumps over low barriers, slides under overhead
barriers, collects coins, and tries to beat their personal best.

**Platforms:** Android and iOS\
**Orientation:** Portrait\
**Rendering:** React Native Skia with pseudo-3D perspective\
**Gameplay:** Offline-first\
**Current development status:** Phases 0--2 completed and approved;
Phase 3 implemented but final verification is pending; Phase 4 is not
authorized.

> This document describes the project flow and the known implementation.
> Where behavior is described conceptually, it is not intended to
> replace verification against the current source code.

------------------------------------------------------------------------

## 2. Overall player journey

``` mermaid
flowchart TD
    A[Launch DashQuest] --> B[Initialize App]
    B --> C[Load Saved Data]
    C --> D[Home Screen]
    D --> E[Tap Play]
    E --> F[Initialize Game Session]
    F --> G[READY]
    G --> H[RUNNING]
    H --> I{Gameplay Event}
    I -->|Collect coin| J[Update Coins and Score]
    J --> H
    I -->|Avoid obstacle| H
    I -->|Collision| K[COLLIDED]
    K --> L[Game-over transition]
    L --> M[GAME_OVER]
    M --> N[Finalize Results]
    N --> O[Save Persistent Data]
    O --> P[Results Screen]
    P --> Q{Player Choice}
    Q -->|Play Again| F
    Q -->|Home| D
```

The core player loop is:

**Start running → change lanes / jump / slide → avoid obstacles →
collect coins → increase score → collide → view results → play again or
return home.**

------------------------------------------------------------------------

## 3. Application startup

When the player opens DashQuest:

1.  Expo and React Native initialize the application.
2.  The app initializes the required native modules and UI
    infrastructure, including Gesture Handler, Reanimated, and Skia.
3.  The app loads saved player statistics from AsyncStorage.
4.  The Home screen is displayed with the available player statistics.

### Persistent data

The current implementation uses these AsyncStorage keys:

  -----------------------------------------------------------------------
  Key                                 Purpose
  ----------------------------------- -----------------------------------
  `@dashquest/bestScore`              Highest score achieved

  `@dashquest/lifetimeCoins`          Total coins collected across
                                      completed sessions

  `@dashquest/totalGames`             Number of completed games
  -----------------------------------------------------------------------

Example data (illustrative only):

``` json
{
  "bestScore": 12500,
  "lifetimeCoins": 240,
  "totalGames": 18
}
```

The actual values are loaded from the device and may differ.

------------------------------------------------------------------------

## 4. Home screen

The Home screen is the entry point to gameplay.

Known Home screen functionality includes:

-   Play button.
-   Best score.
-   Lifetime coins.
-   Games played.

The current project has an in-app Home screen flow. Do not assume that
future screens such as Settings, Shop, Missions, or Leaderboards are
already implemented.

When the player taps **Play**, the app initializes a fresh game session.

------------------------------------------------------------------------

## 5. Starting a game session

A new session must reset session-specific state without clearing
persistent player progress.

``` mermaid
flowchart TD
    A[Tap Play] --> B[Create New Session]
    B --> C[Reset Player State]
    C --> D[Reset Obstacles]
    D --> E[Reset Coins]
    E --> F[Reset Score and Distance]
    F --> G[Reset Collision State]
    G --> H[Reset Session Timers and Input]
    H --> I[READY]
    I --> J[RUNNING]
```

Typical session values:

  Property                Session initialization
  ----------------------- ------------------------
  Player lane             Center lane
  Player movement state   Running
  Score                   0
  Session coins           0
  Distance                0
  Obstacles               Reset / inactive
  Coins                   Reset / inactive
  Collision state         Clear
  Lifecycle               Ready, then Running

The exact initialization sequence should remain consistent with the
existing session reset implementation.

Persistent values such as best score and lifetime coins must not be
reset when starting a new game.

------------------------------------------------------------------------

## 6. Player controls

Gesture Handler detects swipe input and forwards player actions to the
gameplay system.

  Input         Action
  ------------- ---------------------
  Swipe left    Move one lane left
  Swipe right   Move one lane right
  Swipe up      Jump
  Swipe down    Slide
  No input      Continue running

The three lanes are represented conceptually as:

``` text
LEFT          CENTER          RIGHT
  0              1               2
```

Lane movement should be bounded so the player cannot move beyond the
left or right lane. Movement between lanes is animated smoothly rather
than appearing as an instantaneous teleport.

### Player movement states

``` mermaid
stateDiagram-v2
    [*] --> RUNNING
    RUNNING --> JUMPING: Swipe up
    JUMPING --> RUNNING: Jump completes
    RUNNING --> SLIDING: Swipe down
    SLIDING --> RUNNING: Slide completes
    RUNNING --> COLLIDED: Obstacle collision
    JUMPING --> COLLIDED: Collision condition
    SLIDING --> COLLIDED: Collision condition
```

-   **RUNNING:** Default movement state.
-   **JUMPING:** Applies jump motion for a limited duration.
-   **SLIDING:** Applies the slide pose/height for a limited duration.
-   **COLLIDED:** Player has hit an obstacle and the session transitions
    toward game over.

The actual collision rules must be determined by the collision
implementation, not inferred solely from the state diagram.

------------------------------------------------------------------------

## 7. Road and pseudo-3D rendering

DashQuest uses 2D rendering with perspective calculations to create a
pseudo-3D road. It does not currently require a full 3D engine.

The rendering creates the impression that:

-   The road extends toward a horizon.
-   Obstacles and coins approach the player.
-   Objects appear larger as they get closer.
-   Road markings move toward the player.
-   The player remains near the lower portion of the screen.

Conceptually:

``` text
                 HORIZON
                    |
               Far objects
                    |
             Medium-distance objects
                    |
               Near objects
                    |
                  PLAYER
```

React Native Skia draws the game world. Perspective projection and
render buffers determine where game objects appear on the Canvas.

------------------------------------------------------------------------

## 8. Obstacle system

The current obstacle system supports three obstacle types:

  Obstacle type        Required response
  -------------------- --------------------------
  `ROAD_BLOCK`         Change lanes to avoid it
  `LOW_BARRIER`        Jump over it
  `OVERHEAD_BARRIER`   Slide under it

### Obstacle lifecycle

``` mermaid
flowchart TD
    A[Game Loop] --> B[Obstacle Spawner]
    B --> C[Choose Obstacle Type and Lane]
    C --> D[Check Spawn Safety]
    D --> E{Valid Pattern?}
    E -->|No| F[Adjust or Regenerate]
    F --> D
    E -->|Yes| G[Activate Pool Slot]
    G --> H[Advance Obstacle]
    H --> I[Render with Perspective]
    I --> J[Check Collision]
    J --> K{Collision?}
    K -->|Yes| L[Trigger Collision State]
    K -->|No| M{Passed Player?}
    M -->|No| H
    M -->|Yes| N[Recycle Pool Slot]
```

The spawning system uses deterministic seeded generation and safety
checks intended to avoid impossible combinations.

### Object pooling

Frequently spawned entities should be reused rather than repeatedly
allocated and discarded:

1.  Create a fixed-size pool.
2.  Activate an available slot.
3.  Update its position and properties.
4.  Deactivate it after it passes the player or is otherwise finished.
5.  Reuse the slot for a later entity.

This reduces allocation pressure during gameplay. The current project
uses pooled obstacle and coin entities; preserve the actual pool
implementation and capacity unless a change is approved.

------------------------------------------------------------------------

## 9. Coin system

Coins are spawned ahead of the player in lanes and patterns. The current
implementation supports individual coins and coin lines, with a
fixed-size active coin pool.

### Coin lifecycle

``` mermaid
flowchart TD
    A[Coin Spawner] --> B[Choose Coin Pattern]
    B --> C[Activate Coin Pool Slots]
    C --> D[Advance Coins]
    D --> E[Render Coins]
    E --> F{Player Lane Matches?}
    F -->|No| D
    F -->|Yes| G{Within Collection Range?}
    G -->|No| D
    G -->|Yes| H{Already Collected?}
    H -->|Yes| I[Do Not Reward Again]
    H -->|No| J[Mark Collected]
    J --> K[Increment Session Coin Count]
    K --> L[Add Coin Score]
    L --> M[Play Collection Animation]
    M --> N[Recycle Coin]
```

A coin should be rewarded only once. Collection depends on the current
lane and the configured collection distance/range.

### Current coin reward

The current implementation awards:

-   `+1` to session coin count per collected coin.
-   `+100` score points per collected coin.

Example:

  Value             Before   After collecting 3 coins
  --------------- -------- --------------------------
  Session coins          0                          3
  Score              1,250                      1,550

The normal collection path must be used in tests. Debug controls must
not directly increment the score or coin count.

------------------------------------------------------------------------

## 10. Distance and score

The current score combines distance-based score and coin rewards.

The distance score is updated using the current simulation delta
distance:

``` ts
score += deltaDistance * 0.1;
```

Each collected coin adds 100 points.

Conceptually:

\[ `\text{Total Score}`{=tex} = `\text{Distance Score}`{=tex} +
`\text{Coin Bonus}`{=tex} \]

Example:

  Component           Value
  ----------------- -------
  Distance score      2,000
  Coins collected        10
  Coin bonus          1,000
  Total score         3,000

The displayed score follows the rounding/flooring behavior in the actual
implementation. Avoid introducing a second score calculation in the UI.

The HUD displays session values such as score, coins, and distance. The
current implementation uses a throttled bridge for HUD updates so the
React UI does not need to rerender every game frame.

------------------------------------------------------------------------

## 11. Main game loop

The game loop is the continuous update mechanism for gameplay.

The current architecture uses Reanimated's frame callback and shared
values/worklets, with Skia rendering the game world. Gameplay must not
depend on React state updates every frame.

``` mermaid
flowchart TD
    A[Frame Callback] --> B[Calculate Delta Time]
    B --> C[Check Lifecycle]
    C --> D{RUNNING?}
    D -->|No| E[Skip Gameplay Simulation]
    D -->|Yes| F[Update Player]
    F --> G[Update Road]
    G --> H[Update Obstacles]
    H --> I[Update Coins]
    I --> J[Collision Detection]
    J --> K[Coin Collection]
    K --> L[Update Distance and Score]
    L --> M[Update Render Buffers]
    M --> N[Skia Draws Frame]
    N --> O[Next Frame]
    O --> A
```

A conceptual representation:

``` ts
function gameLoop(deltaTime: number) {
  updatePlayer(deltaTime);
  updateRoad(deltaTime);
  updateObstacles(deltaTime);
  updateCoins(deltaTime);

  detectCollisions();
  collectCoins();

  updateDistance(deltaTime);
  updateScore(deltaTime);

  updateRenderBuffers();
}
```

This is illustrative pseudocode, not a claim that the project has a
single function with this exact implementation or call order.

### Frame-time considerations

-   Calculate elapsed time using frame timestamps.
-   Handle large delta-time spikes, especially after
    background/foreground transitions.
-   Avoid React state updates on every frame.
-   Reuse pooled entities and render buffers.
-   Pause or stop simulation updates when the lifecycle is not
    `RUNNING`.
-   Profile performance on preview/release-like builds separately from
    development builds.

------------------------------------------------------------------------

## 12. Collision detection

Collision detection considers the player's lane, obstacle lane, relative
distance, obstacle type, and player movement state.

  Obstacle           Player action             Expected outcome
  ------------------ ------------------------- ------------------
  Road block         Same lane                 Collision
  Road block         Different lane            Avoided
  Low barrier        Running                   Collision
  Low barrier        Jumping at a valid time   Avoided
  Overhead barrier   Running                   Collision
  Overhead barrier   Sliding at a valid time   Avoided

The actual collision thresholds and timing are defined by the simulation
code.

### Collision-to-game-over flow

``` mermaid
flowchart TD
    A[Obstacle Approaches] --> B[Collision System]
    B --> C[Compare Lane and Distance]
    C --> D[Check Obstacle and Player State]
    D --> E{Collision?}
    E -->|No| F[Continue Gameplay]
    E -->|Yes| G[COLLIDED]
    G --> H[Stop Normal Gameplay Updates]
    H --> I[Game-over Transition]
    I --> J[GAME_OVER]
    J --> K[Finalize Session]
```

The current implementation transitions from `COLLIDED` to `GAME_OVER`
after approximately 900 milliseconds. Gameplay must not continue
awarding coins or score after the session has ended.

------------------------------------------------------------------------

## 13. Game lifecycle

The current game lifecycle includes:

-   `READY`
-   `RUNNING`
-   `PAUSED`
-   `COLLIDED`
-   `GAME_OVER`

``` mermaid
stateDiagram-v2
    [*] --> READY
    READY --> RUNNING: Start
    RUNNING --> PAUSED: Pause
    PAUSED --> RUNNING: Resume
    RUNNING --> COLLIDED: Collision
    COLLIDED --> GAME_OVER: Transition completes
    GAME_OVER --> READY: Restart
    GAME_OVER --> [*]: Home
```

  -----------------------------------------------------------------------
  State                               Responsibility
  ----------------------------------- -----------------------------------
  `READY`                             Session initialized and ready to
                                      run

  `RUNNING`                           Active simulation, spawning,
                                      collection, scoring and collision
                                      checks

  `PAUSED`                            Gameplay simulation is paused

  `COLLIDED`                          Collision occurred; transition
                                      toward game over

  `GAME_OVER`                         Session is finished; results and
                                      persistence are handled
  -----------------------------------------------------------------------

The existence of a lifecycle state does not necessarily mean a
user-facing pause button is implemented.

------------------------------------------------------------------------

## 14. Results and game-over screen

When the lifecycle reaches `GAME_OVER`, the results overlay displays the
completed session information:

-   Final score.
-   Best score.
-   Distance travelled.
-   Coins collected during the session.
-   Play Again action.
-   Home action.

Example (illustrative):

``` text
              GAME OVER

              SCORE: 3,450
              BEST:  5,200
              DISTANCE: 2,400
              COINS: 14

             [ PLAY AGAIN ]

                 [ HOME ]
```

The best score is the greater of the previous best and the current
session score:

``` ts
newBestScore = Math.max(previousBestScore, currentScore);
```

This is a conceptual expression of the rule; use the actual storage
implementation when changing code.

------------------------------------------------------------------------

## 15. Persistence flow

The current persistence layer uses AsyncStorage.

At the end of a completed session, the app updates:

1.  Best score, if the current score exceeds the previous best.
2.  Lifetime coins, by adding the session's collected coins.
3.  Total games, by incrementing the completed game count.

``` mermaid
flowchart TD
    A[GAME_OVER] --> B[Finalize Session Values]
    B --> C[Compare Current Score with Best]
    C --> D[Calculate Lifetime Coins]
    D --> E[Increment Completed Games]
    E --> F[Save Persistent Values]
    F --> G[Show Results]
    G --> H[Home Loads Saved Statistics]
```

The current implementation includes a session-save guard to prevent
duplicate saves for the same completed session.

Persistence verification must establish that values survive application
relaunches and that repeated callbacks do not duplicate updates.

------------------------------------------------------------------------

## 16. Play Again flow

Play Again creates a new gameplay session without requiring the
application to restart.

``` mermaid
flowchart TD
    A[Results Screen] --> B[Tap Play Again]
    B --> C[Initialize New Session]
    C --> D[Reset Player]
    D --> E[Reset Obstacles and Coins]
    E --> F[Reset Score and Distance]
    F --> G[Reset Collision and Session State]
    G --> H[Start New Session]
```

Reset session-specific values:

-   Current score.
-   Current distance.
-   Session coin count.
-   Player lane and movement state.
-   Active obstacles.
-   Active coins.
-   Collision state.
-   Session timers and input state.

Preserve persistent values:

-   Best score.
-   Lifetime coins.
-   Total games played.

------------------------------------------------------------------------

## 17. Home flow

When the player selects Home from the results screen:

1.  The completed session has already been finalized and its persistent
    data saved.
2.  The app returns to the Home screen.
3.  The Home screen displays the latest saved statistics.
4.  The player can start another session.

The current Home flow is implemented within the app's screen/state
structure; do not assume a separate navigation stack unless the source
code confirms one.

------------------------------------------------------------------------

## 18. Technical data flow

The following diagram summarizes how input, simulation, rendering, UI,
and persistence relate.

``` mermaid
flowchart TD
    A[Gesture Handler] --> B[Player Input]
    B --> C[Player Simulation]

    D[Reanimated Frame Callback] --> C
    D --> E[Obstacle Simulation]
    D --> F[Coin Simulation]
    D --> G[Distance / Score Simulation]

    C --> H[Gameplay State]
    E --> H
    F --> H
    G --> H

    H --> I[Collision Detection]
    H --> J[Coin Collection]
    J --> K[Score Update]

    H --> L[Render Buffers]
    L --> M[Skia Canvas]

    K --> N[Throttled HUD Bridge]
    N --> O[HUD]

    I --> P[Game Lifecycle]
    P --> Q[Game-over / Results UI]
    Q --> R[Persistence Layer]
    R --> S[AsyncStorage]
    S --> T[Home Statistics]
```

### Layer responsibilities

  -----------------------------------------------------------------------
  Layer                               Responsibility
  ----------------------------------- -----------------------------------
  Input                               Detect gestures and player actions

  Player                              Lane movement, jumping and sliding

  Simulation                          Advance gameplay over time

  Obstacles                           Spawn, move, recycle obstacles

  Coins                               Spawn, collect and recycle coins

  Collision                           Detect obstacle hits

  Scoring                             Calculate distance score and coin
                                      rewards

  Lifecycle                           Control ready, running, paused,
                                      collided and game-over states

  Renderer                            Draw road, player, obstacles and
                                      coins

  HUD                                 Display score, coins and distance

  UI                                  Home, results and player actions

  Persistence                         Save and load player statistics
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 19. Development phases

DashQuest is developed through explicit, user-approved phases.

  -----------------------------------------------------------------------
  Phase                   Scope                   Current status
  ----------------------- ----------------------- -----------------------
  Phase 0                 Foundation, Expo setup, Completed and approved
                          TypeScript, Skia and    
                          game-loop foundation    

  Phase 1                 Player movement, lanes, Completed and approved
                          jump and slide          

  Phase 2                 Obstacles, spawning and Completed and approved
                          collision               

  Phase 3                 Coins, score, game      Implemented; final
                          over, results, restart  verification pending
                          and persistence         

  Phase 4                 Future development      **Not authorized**
  -----------------------------------------------------------------------

### Phase workflow

``` mermaid
flowchart TD
    A[Define Requirements] --> B[Plan Architecture]
    B --> C[User Approval]
    C --> D[Implementation]
    D --> E[Automated Testing]
    E --> F[Device Testing]
    F --> G[Code Review]
    G --> H[Documentation Update]
    H --> I[User Acceptance]
    I --> J[Explicit Approval for Next Phase]
```

No AI coding agent may start a future phase without explicit user
approval.

------------------------------------------------------------------------

## 20. Testing flow

Testing should cover code correctness, simulation behavior, UI
automation, real-device gameplay, persistence, and performance.

### 20.1 TypeScript validation

``` powershell
npx tsc --noEmit -p tsconfig.json
```

### 20.2 Expo validation

``` powershell
npx expo-doctor
```

### 20.3 Simulation verification

Run the existing simulation verification scripts using their actual
repository commands. Inspect `package.json` and `scripts/` rather than
assuming a command name.

Simulation coverage should include:

-   Coin collected once.
-   Coin count increments correctly.
-   Coin score is awarded correctly.
-   Wrong-lane coin is not collected.
-   Road-block collision triggers the expected lifecycle.
-   No gameplay updates after game over.
-   Reset clears session pools and values.

### 20.4 Maestro UI automation

The project contains these flows:

``` powershell
maestro test .maestro/flows/01_launch.yaml
maestro test .maestro/flows/02_player_controls.yaml
maestro test .maestro/flows/03_game_over.yaml
maestro test .maestro/flows/04_restart.yaml
maestro test .maestro/flows/05_home.yaml
maestro test .maestro/flows/06_persistence.yaml
maestro test .maestro/flows/07_coin_collection.yaml
maestro test .maestro/flows/08_natural_collision.yaml
```

These are commands to execute the flows, not a claim that every flow
currently passes.

Automation must preserve meaningful gameplay assertions. If a selector
fails, inspect the Android accessibility hierarchy and correct the
selector or accessibility implementation rather than removing the
assertion.

Screenshots alone do not prove that gameplay logic, scoring, or
persistence works.

### 20.5 Manual device testing

Verify:

-   Lane movement.
-   Jump and slide timing.
-   Obstacle avoidance.
-   Natural coin collection.
-   Coin count and score accuracy.
-   Collision and game-over transition.
-   Restart state reset.
-   Home navigation.
-   Persistence after relaunch.
-   Multiple consecutive sessions.
-   Background/foreground lifecycle behavior.

### 20.6 Performance testing

Use preview/release-like builds for representative performance
measurements. Do not treat a debug Metro measurement as a release
performance result.

------------------------------------------------------------------------

## 21. Build and deployment flow

DashQuest uses different build types for different purposes.

  -----------------------------------------------------------------------
  Build type                          Purpose
  ----------------------------------- -----------------------------------
  Development client                  Development, Metro, debugging and
                                      rapid iteration

  Preview                             Standalone internal testing,
                                      offline checks, Maestro and
                                      performance evaluation

  Production                          Final release validation and store
                                      distribution
  -----------------------------------------------------------------------

The planned Android preview build command is:

``` powershell
eas build --platform android --profile preview
```

This command assumes the EAS project and `preview` profile are
configured. Confirm `eas.json` before running it.

A standalone preview build is especially useful for confirming that the
app works without relying on Metro.

------------------------------------------------------------------------

## 22. Current Phase 3 acceptance checklist

Phase 3 is implemented, but final verification remains pending. Do not
mark it complete until the required evidence is available.

-   [ ] Actual coin collection verified on device.
-   [ ] Coin count increments correctly.
-   [ ] Score increments correctly.
-   [ ] A coin cannot be collected more than once.
-   [ ] Wrong-lane coins are not collected.
-   [ ] Natural road-block collision triggers `COLLIDED`.
-   [ ] Collision transitions to `GAME_OVER`.
-   [ ] Gameplay does not continue awarding rewards after game over.
-   [ ] Best score persists across relaunch.
-   [ ] Lifetime coins persist across relaunch.
-   [ ] Total games played persists across relaunch.
-   [ ] Repeated sessions do not cause crashes or duplicate callbacks.
-   [ ] Restart clears session state but preserves persistent
    statistics.
-   [ ] Home displays saved statistics.
-   [ ] Preview APK is tested independently of Metro.
-   [ ] Preview/release performance baseline is measured.

**Phase 4 remains unauthorized until the user explicitly approves it.**

------------------------------------------------------------------------

## 23. Future project flow and scope

Future features should be documented and prioritized only after the
current phase is accepted. Possible product directions may include
additional environments, character customization, missions,
achievements, power-ups, sound/music settings, or leaderboards. These
are ideas, not claims about existing functionality or approved
commitments.

Any feature that requires online services must preserve the
offline-first core gameplay experience unless the user explicitly
approves a change.

------------------------------------------------------------------------

## 24. Summary

### Player-facing flow

**Launch → Load progress → Home → Play → Run → Move / Jump / Slide →
Avoid obstacles → Collect coins → Increase score → Collision → Results →
Save progress → Play Again or Home.**

### Technical flow

**Gesture input → Player simulation → Game loop → Obstacle and coin
simulation → Collision and collection → Score and lifecycle → Render
buffers → Skia rendering → HUD and UI → Persistence.**

### Development flow

**Requirements → Architecture plan → User approval → Implementation →
Automated tests → Device tests → Review → Documentation update → User
acceptance → Explicit approval for the next phase.**

The immediate development priority is to finish Phase 3 verification,
especially real coin collection, natural collision, persistence,
repeated sessions, and standalone preview-build testing. Phase 4 must
not begin until the user approves it.
