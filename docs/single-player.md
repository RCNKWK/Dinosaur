# Dino Jump 3D — Single player

The user requested a playable game and permitted reducing it to single player.
Keep the existing TypeScript, Three.js, Vite and pure shared rules described in
GAME-STARTER.md. The multiplayer/world/platform documents are future integration
references; local solo play does not require identity, rooms, bots or WebSockets.

## Design

Use the existing 3D runner and shared physics locally. A server-backed solo room
would retain connection failures; a separate new game would discard working
physics and rendering. The chosen local approach starts immediately in a browser.

Menu → running → game over → retry/menu. Space, Up, W, canvas tap and a visible
jump button trigger one grounded jump. Pause by button/P/Escape or hiding the tab;
resume explicitly without catching up time spent away. Store the best score when
possible, and continue playing if browser storage is unavailable. Restart clears
obstacles, score, time and pending input. No network dependency or multiplayer UI.

## Implementation plan

- [x] Add regression tests for solo start, fixed-step movement, jump, collision,
  pause/resume and restart. Watch the new suite fail before implementation.
- [x] Add a shared SoloGame controller wrapping the existing rules at 60 Hz.
- [x] Replace client room flow with solo UI, local snapshots and guarded storage.
  Keep existing server/net source for future use; default dev/start use Vite.
- [x] Use direct local poses and stop scene motion while paused/ended. Dispose
  removed obstacle resources so repeated retries do not accumulate GPU objects.
- [x] Run typecheck, all tests and build, then browser-play keyboard/touch,
  game-over/retry, pause, storage persistence and mobile layout.

## Acceptance

No WebSocket request in solo play. Start works without a backend. Collision ends
the run; retry works repeatedly. Background time never advances simulation.
The built dist directory can be served as a static site.

## Verification

Typecheck, shared rules tests, solo regression tests and production build passed.
Headless Chrome passed desktop and mobile start/jump/pause/resume/collision/retry,
persisted best score, and restricted-storage checks. No game WebSocket connection.
