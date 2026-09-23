# Tester Test Plan — Phase 6

Framework: Vitest for both packages (architect's closed decision). Runner commands: `npm test -- --run` in `backend/` and `frontend/`.

## 1. React StrictMode double-mount (frontend, integration-level)

Uses a **real** ephemeral `socket.io` server + the real, unmocked `useSystemSocket` hook rendered inside `<React.StrictMode>` via `@testing-library/react`'s `renderHook`. Chosen over mocking `socket.io-client` because the real library's Manager/namespace caching behavior (multiple `io(url)` calls against the same URL can return a shared underlying connection unless `forceNew` is used) is exactly the kind of subtlety a hand-rolled mock would paper over — GUIDE.md §8/§17 and docs/realtime.md's cleanup requirements are about the real library's behavior, not an idealized one.

- Render the hook inside `StrictMode` (mount → cleanup → mount happens synchronously in dev).
- Assert final `status` reaches `"connected"` (not stuck from a half-torn-down first mount).
- Assert exactly one `system:metrics` event per server broadcast reaches `history` (no double-append from two live listener sets).
- Server-side: assert `io.sockets.sockets.size === 1` after the double-mount settles (not 2 — proves the first mount's socket was actually disconnected, not leaked).
- Unmount and assert `io.sockets.sockets.size === 0` (cleanup on unmount, not just on remount).

## 2. History cap (frontend, integration-level)

- Real ephemeral `socket.io` server broadcasting synthetic `system:metrics` payloads on a fast interval (~10ms) with a monotonically increasing CPU value per tick (so ordering is verifiable).
- Wait until the server has broadcast at least 45 payloads (tracked via a counter, not a timer guess).
- Assert `history.cpu.length === 30`, `history.ram.length === 30`, `history.disk.length === 30` (never more).
- Assert the retained points are the **most recent** 30 (i.e., the oldest retained value is `broadcastCount - 30`, not `1`) — proves `shift()` trims from the front, not the back.

## 3. Backend unavailable at startup (frontend, integration-level)

- Reserve a free port (bind to port 0 once, read the assigned port, close immediately) — a port nothing is listening on.
- Point the hook at that port via `vi.stubEnv('VITE_SOCKET_URL', ...)` + fresh module import (the hook reads `import.meta.env.VITE_SOCKET_URL` at module load time).
- Render the hook with no server listening; assert `status` reaches `"error"` (via `connect_error`) rather than hanging in `"connecting"` forever.
- Start a real `socket.io` server on that exact port.
- Assert `status` eventually reaches `"connected"` and `latest` becomes non-null — Socket.IO's built-in `reconnectionAttempts: Infinity` finds the now-live server without any app-level retry logic.

## 4. Socket disconnect/reconnect mid-session (frontend, integration-level)

- Real ephemeral server; hook connects and receives at least one tick.
- Close the server (`io.close()`); assert `status` → `"disconnected"`, and `latest`/`history` are **not** cleared (§17 frozen-not-blanked).
- Restart a server on the same port; assert `status` → `"connected"` again and a new tick is received.
- Assert no duplicate data stream: count of appended history points equals count of broadcasts actually sent across both the pre-disconnect and post-reconnect segments (proves the reconnect didn't leave a second listener set from before the drop).

Server-side duplicate-listener coverage for repeated connect/disconnect cycles is already covered by `backend/src/socket/registerSocket.test.ts` from Phase 4 (re-run as a regression check here, not reimplemented).

## 5. Metrics contract

- **Schema parity**: re-run the `diff backend/src/types/metrics.ts frontend/src/types/metrics.ts` check from Phase 4 as a regression (types are static files; a diff is the actual proof, not a runtime test).
- **Malformed/invalid metrics handled safely** (backend, unit-level, added to `backend/src/services/systemMonitor.test.ts`):
  - `si.currentLoad()` resolves with a shape missing `currentLoad`/`cpus` (e.g. `{}`) — document actual behavior (does it throw, or produce `NaN`?).
  - `si.currentLoad()` resolves with `null` — document actual behavior (this is a *different* failure mode than an empty object, since property access on `null` throws synchronously).
  - `si.mem()` resolves with a shape missing `total`/`available` — document actual behavior.
  - `si.mem()` resolves with `null` — document actual behavior.
  - `si.fsSize()` resolves with `[]` (disk unavailable, explicitly called out in `agents/tester.md`) — assert graceful fallback, not a crash.
  - `si.fsSize()` resolves with an array containing no `mount === "/"` entry — document which fallback entry is actually chosen and compare against §14's documented fallback ("largest `size` entry").

These are written to **observe and document actual behavior**, not to assert an idealized fixed behavior — per the instruction not to modify backend files merely to make tests pass. Where a test reveals a genuine defect, it is reported as a finding in `agents/ISSUES.md`, not silently patched.

## 6. Existing `agents/ISSUES.md` entries — re-validation only, no fixes

For each of the three flagged items (disk rounding, sampler-start ordering, `/api/health` response shape): re-read the current source, confirm whether the deviation is still present, and determine whether any Phase 6 test exercises a path where it has an observable functional effect (as opposed to a cosmetic/spec-fidelity-only deviation). Report status; do not change backend source to resolve them.

## Test files to be created/modified

- `backend/src/services/systemMonitor.test.ts` — append malformed-data test cases (existing 3 tests kept as regression).
- `frontend/src/hooks/useSystemSocket.strictmode.test.tsx` — new.
- `frontend/src/hooks/useSystemSocket.historycap.test.tsx` — new.
- `frontend/src/hooks/useSystemSocket.reconnect.test.tsx` — new (covers both scenario 3 and scenario 4).
- `frontend/package.json` — add `socket.io` as a devDependency (server, test-only) to host the ephemeral servers these integration tests need. Justification logged to `agents/ISSUES.md` per operating rule 6 (no new dependency without logging it).

No implementation files (`backend/src/services/systemMonitor.ts`, `backend/src/socket/registerSocket.ts`, `backend/src/index.ts`, `backend/src/routes/system.routes.ts`, `frontend/src/hooks/useSystemSocket.ts`) are modified in this phase.
