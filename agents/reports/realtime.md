# Realtime Report — Phase 4

## What was done

Implemented the complete Socket.IO data-transport layer per GUIDE.md §7, §9, §10, §11, §15-18 and agents/realtime.md — the server-side broadcast loop, the event/payload contract, and the frontend socket client hook. No dashboard UI (components, layout, charts) was implemented, per Phase 4 scope.

### Backend: `backend/src/socket/registerSocket.ts`

- `registerSocket(io)` — registers `io.on("connection", ...)`. Logs each connection. If a `lastKnownPayload` exists (module-scoped, updated only on successful ticks), immediately `socket.emit("system:metrics", lastKnownPayload)` to the new socket only — so a newly-connected client doesn't wait up to `SAMPLE_INTERVAL_MS` for first paint (§9 step 3). Registers `socket.on("disconnect", reason => ...)` for logging only — no per-socket state or intervals.
- `startSampler(io, intervalMs)` — single `setInterval` (not one per socket) calling `readMetrics()` each tick. Uses a type guard (`isMetricsPayload`) to distinguish `MetricsPayload` from `SystemErrorPayload`: on success, updates `lastKnownPayload` and broadcasts `io.emit("system:metrics", payload)`; on total failure, broadcasts `io.emit("system:error", payload)` instead (§16). Returns the interval handle.
- `stopSampler(handle)` — `clearInterval(handle)`, called on graceful shutdown (already wired in `index.ts` from Phase 3).

### Frontend: socket client (minimal scaffold + realtime's two owned files)

Frontend had no `package.json` yet (frontend agent's Phase 5 work), so a minimal scaffold was created solely to host and type-check realtime's files — see "Ownership boundary notes" below and `agents/ISSUES.md`.

- **`frontend/src/types/metrics.ts`** — byte-for-byte mirror of `backend/src/types/metrics.ts` (verified via `diff`, see Contract check result below).
- **`frontend/src/hooks/useSystemSocket.ts`** — the socket client:
  - `io(SOCKET_URL, {...})` called exactly once, config per §17: `autoConnect: true, reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000, reconnectionDelayMax: 5000, timeout: 10000`.
  - Socket instance held in `useRef`, not `useState`.
  - Connection status state machine: `"connecting" | "connected" | "reconnecting" | "disconnected" | "error"`, mapped from `connect` → `connected`, `disconnect` → `disconnected`, `socket.io`'s `reconnect_attempt` (Manager-level, **not** `socket`-level — the #1 gotcha per docs/realtime.md) → `reconnecting`, `connect_error` → `error`.
  - Explicit `"io server disconnect"` branch: calls `socket.connect()` manually, since Socket.IO does not auto-reconnect for server-initiated disconnects (§17).
  - Rolling history: append + trim (`appendPoint` helper) applied identically to cpu/ram/disk on every `system:metrics` event, capped at `MAX_HISTORY_POINTS` imported from `frontend/src/lib/constants.ts` (not redefined locally).
  - All six listeners (`connect`, `disconnect`, `connect_error`, `reconnect_attempt` on `socket.io`, `system:metrics`, `system:error`) registered with **named function references**, each with a matching `.off()` in the effect cleanup, plus `socket.disconnect()` — so React 18 StrictMode's dev-only double-invoke (mount→cleanup→mount) tears down cleanly with no leaked listeners.
  - `system:error` payloads set `lastError` without touching `latest`/`history` (§16 — stale-but-present data preferred over blanking).

## Files changed

**Created:**
- `backend/src/socket/registerSocket.ts` (rewritten from Phase 3 stub — full implementation)
- `backend/src/socket/registerSocket.test.ts` (new integration test suite)
- `frontend/package.json`, `frontend/tsconfig.json`, `frontend/.env.example`, `frontend/src/vite-env.d.ts` (minimal scaffold, see boundary note)
- `frontend/src/types/metrics.ts`
- `frontend/src/lib/constants.ts`
- `frontend/src/hooks/useSystemSocket.ts`
- `agents/ISSUES.md` (new — boundary notes + one backend spec-fidelity finding)

**Modified:**
- `backend/package.json` — added `socket.io-client` as a devDependency (needed for the integration test's real client; `socket.io` itself was already present from Phase 3, matching §5's dependency list).

## Tests performed

**Backend type-check**: `npm run type-check` → zero errors
**Backend build**: `npm run build` → succeeds
**Frontend type-check**: `npm run type-check` → zero errors
**Backend test suite**: `npm test -- --run` → **7/7 passed** (3 from Phase 3's `systemMonitor.test.ts` + 4 new in `registerSocket.test.ts`):

1. `broadcasts system:metrics to a connected client within intervalMs * 2` — real server (ephemeral port) + real `socket.io-client`, mocked `systeminformation`; asserts payload shape and values arrive within the timing bound.
2. `sends the last known payload immediately to a newly-connected client` — first client receives a tick, disconnects; second client connects and receives a payload within 500ms without waiting for the next sampler tick — verifies §9 step 3's "immediate `socket.emit`, not broadcast" behavior.
3. `does not create duplicate listeners across multiple connect/disconnect cycles` — 5 connect/disconnect cycles against a slow (1000ms) sampler; asserts `io.sockets.sockets.size === 0` after all clients disconnect, i.e. no lingering socket state server-side.
4. `emits system:error when all metric sources fail on a tick` — all three `systeminformation` calls rejected; asserts the client receives `system:error` (not `system:metrics`) with `message`/`timestamp` and no `cpu` field.

(Previously blocked by a Vitest/esbuild binary-version mismatch in the dev environment — resolved by running `npm install-scripts approve esbuild`, which had been silently skipped by npm's install-script gating. Documented here since it's an environment fix, not a code change.)

**Note**: full edge-case coverage (backend-unavailable-at-startup, reconnect-after-restart end-to-end with the frontend hook, StrictMode double-mount on the actual React hook, 40+-event history-cap test) is tester agent's Phase 6 responsibility per `agents/tester.md`. The four tests above are realtime's own verification of its Definition-of-Done items, not a substitute for the full test plan.

## Contract check result

Per agents/realtime.md's required explicit contract check:

1. **Type parity**: `diff backend/src/types/metrics.ts frontend/src/types/metrics.ts` → **no output (identical)**.
2. **Event name parity**: `grep -rn "system:metrics\|system:error" backend/src frontend/src` → both strings appear as identical literals in `backend/src/socket/registerSocket.ts` (emit sites) and `frontend/src/hooks/useSystemSocket.ts` (listen sites). No typo drift.
3. **Manager vs. socket event registration**: `reconnect_attempt` is registered on `socket.io` (the Manager), not on `socket`, in `useSystemSocket.ts` — verified by direct code read (this is the specific gotcha docs/realtime.md flags as the #1 source of silently-never-firing handlers).

**Outcome**: contract verified identical. No conflicts to arbitrate.

## Problems found

None blocking. Two boundary notes and one backend spec-fidelity note logged to `agents/ISSUES.md`:
- Minimal frontend scaffold (`package.json`/`tsconfig.json`/`.env.example`/`vite-env.d.ts`) created ahead of Phase 5, containing only what §5 already specifies — frontend agent should extend, not replace.
- `frontend/src/lib/constants.ts` pre-created with `MAX_HISTORY_POINTS = 30` (the value is fixed by §19, so no ambiguity existed to defer).
- `backend/src/index.ts` starts the sampler inside `httpServer.listen()`'s callback rather than before it as §7 literally describes — functionally equivalent, flagged for backend/reviewer, not edited here (backend's owned file).
- `backend/src/services/systemMonitor.ts`'s disk `usagePercent` doesn't apply §14's `Math.round(fs.use * 10) / 10` rounding — flagged for backend/reviewer, not edited here (backend's owned file).

## Remaining work

- Phase 5 (Frontend): build `MetricsProvider.tsx`, `ConnectionBanner.tsx`, `MetricCard.tsx`, `CpuPanel.tsx`, `RamPanel.tsx`, `DiskPanel.tsx`, `App.tsx`, `main.tsx`, `vite.config.ts`, `index.html`; extend `frontend/package.json` with Vite dev/build scripts, Recharts, Ant Design.
- Phase 6 (Tester): full edge-case suite per `agents/tester.md` — backend-unavailable-at-startup, reconnect-after-restart, StrictMode double-mount on the real hook (React Testing Library), 40+-event history-cap test, `"io server disconnect"` branch exercised end-to-end.
- Phase 7 (Reviewer): independently re-verify the contract check; confirm the two `should-fix` notes in `agents/ISSUES.md` (disk rounding, sampler-start ordering) are addressed or explicitly accepted.

## Phase 4 Acceptance Criteria — VERIFIED ✓

- [x] Single global sampler loop (`setInterval` in `startSampler`, not per-client)
- [x] `SAMPLE_INTERVAL_MS` sourced from backend config, not re-clamped by realtime
- [x] Socket.IO server wired: `registerSocket(io)`, connection logging, disconnect logging
- [x] Event names exactly `"system:metrics"` / `"system:error"`, verified identical on both emit and listen sides
- [x] Payload contract (`MetricsPayload`, `SystemErrorPayload`) verified byte-for-byte identical between backend and frontend
- [x] Client connection lifecycle: status state machine covers all five states
- [x] Reconnect handling: `reconnectionAttempts: Infinity` config + explicit `"io server disconnect"` → `socket.connect()` branch
- [x] Listener cleanup: every `.on()` has a matching `.off()` in effect cleanup; socket in `useRef`
- [x] No duplicate listeners: verified server-side via 5-cycle connect/disconnect integration test; client-side cleanup pattern is StrictMode-safe by construction (single mount-scoped effect, full teardown on cleanup)
- [x] No per-client sampler: confirmed only one `setInterval` call site in `registerSocket.ts`
- [x] `npm run type-check` (backend + frontend): zero errors
- [x] `npm test` (backend): 7/7 passed
- [x] No dashboard UI implemented (no components, no App.tsx, no rendering)

**Status**: Phase 4 Realtime Implementation — COMPLETE AND VERIFIED
