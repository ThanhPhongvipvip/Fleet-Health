# Issues Log

Spec-level gaps, conflicts, and cross-agent boundary notes. Each entry is filed by the agent that found it.

---

## [REALTIME] Minimal frontend scaffold created ahead of Phase 5

**Section(s):** GUIDE.md §6, agents/frontend.md ownership boundary
**Problem:** `frontend/src/types/metrics.ts` and `frontend/src/hooks/useSystemSocket.ts` are realtime's owned files, but no `frontend/package.json`/`tsconfig.json` existed yet (frontend agent had not run) — so there was no way to install `socket.io-client`/`react`/`typescript` or run `tsc --noEmit` against the hook.
**Recommendation:** Created a minimal `frontend/package.json`, `frontend/tsconfig.json`, `frontend/.env.example`, and `frontend/src/vite-env.d.ts` containing only what §5 already specifies (React, TypeScript, socket.io-client as deps; `vite` as a devDependency solely for its `vite/client` ambient types needed by `import.meta.env.VITE_SOCKET_URL`). No `vite.config.ts`, `index.html`, `main.tsx`, or `App.tsx` were created — those remain frontend agent's Phase 5 responsibility, which will also add Recharts/Ant Design and any build scripts.
**Status:** non-blocking — frontend agent should extend (not replace) `package.json`/`tsconfig.json` in Phase 5.
**Phase 5 resolution:** confirmed — frontend agent extended the existing `package.json`/`tsconfig.json` (added `antd`, `recharts`, dev/build scripts, test tooling) rather than replacing them. Closed.

## [REALTIME] frontend/src/lib/constants.ts pre-created

**Section(s):** GUIDE.md §19
**Problem:** `agents/realtime.md` requires `useSystemSocket.ts`'s history ring-buffer logic to import `MAX_HISTORY_POINTS` from `frontend/src/lib/constants.ts`, which is explicitly owned by the frontend agent. That file didn't exist yet since frontend agent hasn't run.
**Recommendation:** Created `frontend/src/lib/constants.ts` containing only `export const MAX_HISTORY_POINTS = 30;` — the exact value fixed by GUIDE §19, so there was no ambiguity to arbitrate. Frontend agent owns this file going forward (e.g. if `lib/format.ts` or other constants are added alongside it in Phase 5), and should treat the existing constant as already correct rather than redefining it.
**Status:** non-blocking.
**Phase 5 resolution:** confirmed — frontend agent treated the existing constant as authoritative and did not redefine `MAX_HISTORY_POINTS` elsewhere. Closed.

## [REALTIME] Sampler start ordering in backend/src/index.ts differs slightly from §7's literal sequence

**Section(s):** GUIDE.md §7
**Problem:** §7 describes the boot sequence as: create app/httpServer/io → `registerSocket(io)` → `startSampler(io)` → `httpServer.listen(PORT)`. The Phase 3 backend implementation instead calls `startSampler` inside the `httpServer.listen()` callback (i.e., after the server begins listening, not before). This is backend's owned file (`index.ts`), so it was not edited during Phase 4 per the realtime/backend ownership boundary.
**Recommendation:** Functionally equivalent in practice (the sampler starting a few milliseconds after the port opens has no observable effect — no client can connect before `listen()`'s callback fires anyway), but flagging for backend agent or reviewer to confirm this ordering is acceptable or should be adjusted to match §7 literally.
**Status:** non-blocking / note.
**Phase 6 re-validation:** still present (`backend/src/index.ts:61-67` — `startSampler` is called inside the `httpServer.listen()` callback). No Phase 6 test exercises a path where this has observable effect; none of the new integration tests (StrictMode, history cap, backend-unavailable-at-startup, disconnect/reconnect) depend on sampler-start timing relative to `listen()`, and the live dev-server verification in Phase 5 showed no functional difference. Confirmed cosmetic-only relative to §7's literal wording. Not fixed — no backend source touched in Phase 6.
**Phase 7 classification:** ACCEPTABLE FOR V1 — cosmetic deviation, no observable effect, intentionally not fixed.
**Phase 8 disposition:** left unchanged per explicit Phase 8 scope (only the BLOCKER and SHOULD FIX items were fixed). This is the one remaining intentionally-retained issue going into final verification.

## [REALTIME] Disk usagePercent missing rounding per §14 formula

**Section(s):** GUIDE.md §14
**Problem:** §14 specifies `usagePercent = Math.round(fs.use * 10) / 10`. `backend/src/services/systemMonitor.ts` (line ~85, in the disk branch of `readMetrics()`) currently sets `disk.usagePercent = target.use !== undefined ? target.use : 0;` — it uses `fs.use` directly without applying the rounding. Noticed while cross-referencing §14 during Phase 4's contract review; not fixed here since `systemMonitor.ts` is backend's owned file, outside realtime's edit boundary.
**Recommendation:** Backend agent (or reviewer) should change that line to `disk.usagePercent = target.use !== undefined ? Math.round(target.use * 10) / 10 : 0;` for spec fidelity. Low impact in practice (`fs.use` from `systeminformation` is often already at 1-decimal precision), but should match §14 exactly.
**Status:** should-fix, non-blocking.
**Phase 6 re-validation:** still present (`backend/src/services/systemMonitor.ts:85`), confirmed by the live Phase 5 dev-server check (`/api/system/snapshot` returned `"usagePercent":3.57`, an un-rounded value from this host's actual disk) and unchanged by any Phase 6 edit. Functional impact assessed: **none visible in the dashboard UI** — `MetricCard`'s Ant Design `Statistic` is given `precision={1}`, which re-rounds the value for display regardless of the raw payload's precision, so the UI always shows one decimal place either way. The impact is limited to the **wire contract**: any consumer reading the raw REST/socket payload directly (`curl /api/system/snapshot`, a future non-UI consumer, or an exact-value assertion in a test) sees an unrounded number, which is a genuine deviation from §11's payload comment ("0-100, rounded to 1 decimal") even though it's invisible in this specific frontend. Not fixed — no backend source touched in Phase 6.
**Phase 8 resolution:** fixed. `systemMonitor.ts`'s disk branch now applies `Math.round(target.use * 10) / 10`, matching CPU/RAM's existing rounding and §11's wire contract exactly. Regression test added (`systemMonitor.test.ts`: "Disk: usagePercent is rounded to 1 decimal place on the wire payload"). **Closed.**

## [FRONTEND] /api/health response shape differs from §21

**Section(s):** GUIDE.md §21
**Problem:** §21 specifies `GET /api/health` returns `{ status: "ok", uptimeSeconds: number }`. `backend/src/routes/system.routes.ts` currently returns `{ status: "ok", timestamp: string }` (no `uptimeSeconds`, an extra `timestamp` field). Noticed during Phase 5 while cross-checking §21 (the frontend doesn't call this endpoint per §21's own note — "Used by process managers / manual checks, not by the frontend UI" — so this has no effect on the dashboard). Not fixed here since `system.routes.ts` is backend's owned file.
**Recommendation:** Backend agent should change the handler to `res.json({ status: 'ok', uptimeSeconds: process.uptime() })` for spec fidelity.
**Status:** should-fix, non-blocking.
**Phase 6 re-validation:** still present (`backend/src/routes/system.routes.ts:9`), reconfirmed by a live `curl http://localhost:4000/api/health` during this phase (`{"status":"ok","timestamp":...}`, no `uptimeSeconds`). No Phase 6 test targets this endpoint — none of the required scenarios (StrictMode, history cap, backend-unavailable, disconnect/reconnect, metrics contract) exercise `/api/health` at all, since the frontend never calls it. Confirmed zero functional impact on the dashboard, unchanged from Phase 5's assessment. Not fixed — no backend source touched in Phase 6.
**Phase 8 resolution:** fixed. Handler now returns exactly `{ status: 'ok', uptimeSeconds: process.uptime() }`, no extra fields. New regression test added (`backend/src/routes/system.routes.test.ts`), asserting the exact key set (`['status', 'uptimeSeconds']`) and field types. **Closed.**

## [TESTER] readMetrics() rejects entirely when a systeminformation source resolves with `null` — different (worse) failure mode than a rejected promise

**Section(s):** GUIDE.md §16
**Problem:** §16 says a single failing source should fall back to a last-known-good value for *that section only*, while the other sections and the overall tick proceed normally. `backend/src/services/systemMonitor.ts` handles a **rejected** promise from `si.currentLoad()`/`si.mem()`/`si.fsSize()` correctly this way (see the existing "partial failure" test). But if a source instead **resolves with `null`** (a *malformed*, not rejected, response — `agents/tester.md` explicitly calls out this case as distinct and required), the code does e.g. `data.currentLoad` on `data === null` at `systemMonitor.ts:43` (CPU) or `data.total` at `:60` (RAM), which throws synchronously inside the async function body. This makes the **entire `readMetrics()` call reject** — not just the malformed section — discarding whatever the other two (possibly perfectly valid) sources returned that tick. Proven by two new tests in `backend/src/services/systemMonitor.test.ts` ("CPU: null resolution causes readMetrics() to reject entirely" / "RAM: null resolution causes readMetrics() to reject entirely"), both passing (i.e., both confirm the reject-everything behavior actually occurs).
**Functional impact traced through both call sites:**
- `GET /api/system/snapshot` (`system.routes.ts:12-22`): the rejection **is** caught by the route's own try/catch, which returns a sanitized `500 { message, timestamp }`. Safe, no crash, no leaked stack — but the client gets a 500 instead of the partial data §16 says it should get.
- The Socket.IO sampler tick (`registerSocket.ts`'s `tick` function, called every `SAMPLE_INTERVAL_MS` by `setInterval`): **not** wrapped in try/catch. The rejection becomes an unhandled promise rejection, caught only by `index.ts`'s last-resort `process.on('unhandledRejection', ...)` log-and-continue guard. The process does not crash and the next tick fires normally — but for the affected tick, **neither `system:metrics` nor `system:error` is emitted at all**: connected clients simply receive no update that tick, silently. This is a different (and arguably worse, because silent) failure mode than §16's documented total-failure path, which guarantees an explicit `system:error` signal.
**Recommendation:** Not fixed here per instruction not to modify backend files to make tests pass, and because a real fix touches `systemMonitor.ts`'s architecture (each section's `if (xSuccess)` branch would need a defensive `data == null` guard, e.g. treating a null-valued fulfillment the same as a rejection) — a decision for the backend agent or the user, not something to patch silently mid-test-phase. If accepted as a real defect, the fix is small: guard each section with `if (xSuccess && data != null)` instead of just `if (xSuccess)`, and treat a null/non-object resolution as equivalent to that source's promise having rejected (fall back to last-known-good / zeroed defaults, log a warning, don't throw).
**Status:** should-fix — this is the one finding in this log with a demonstrated *functional* effect (a silently-dropped Socket.IO tick), not just a spec-fidelity nit. Still non-blocking for Phase 6/7 sign-off since it requires a genuinely malformed upstream response (not the rejections/empty-arrays `systeminformation` normally produces) to trigger.
**Phase 7 classification:** BLOCKER — must fix before Phase 8/production, since it violates §16's per-section fallback guarantee and causes silent data loss on the WebSocket.
**Phase 8 resolution:** fixed. Both the CPU and RAM branches in `systemMonitor.ts` now guard with `if (data != null)` before property access; a null-valued fulfillment is treated as a soft per-section failure (logged via `logger.warn`, section falls back to zero defaults) instead of throwing. `readMetrics()` no longer rejects for this case, so the Socket.IO sampler tick proceeds normally and emits `system:metrics` with the unaffected sections preserved. (Disk's existing `Array.isArray(data)` check already handled a null disk resolution safely and needed no change.) Both existing malformed-response tests were updated to assert the new non-rejecting behavior instead of the old defect. **Closed.**

## [TESTER] Disk fallback picks the first array entry, not the largest, when no `mount === "/"` match exists

**Section(s):** GUIDE.md §14
**Problem:** §14 says: "falling back to the first entry with the largest `size` if no exact match is found." `backend/src/services/systemMonitor.ts:80` implements this as `const target = root || data[0];` — when no root-mount match exists, it takes whatever happens to be the *first* array entry from `si.fsSize()`, not the entry with the largest `size`. Proven by a new test ("Disk: no entry with mount === '/' falls back to the FIRST array entry, not the largest") that constructs a case where the first entry is the smallest and a later entry is the largest, and confirms the code picks the (smaller) first entry.
**Functional impact:** Low/cosmetic on this project's primary target platform (Linux/macOS almost always have a `/` mount, so this fallback path is rarely hit in practice), but real on the platforms §14 explicitly designed the fallback for — a Windows host where the process's working-drive mount doesn't exactly match any entry, or an unusual filesystem layout, would silently report usage for the wrong (arbitrary, array-order-dependent) filesystem instead of the largest one.
**Recommendation:** Not fixed here (backend's owned file). If accepted as a defect, the fix is `data.reduce((largest, fs) => (fs.size > largest.size ? fs : largest))` in place of `data[0]`.
**Status:** should-fix, non-blocking (narrow platform/layout-dependent trigger condition).
**Phase 8 resolution:** fixed. Fallback now selects via `data.reduce((largest, fs) => (fs.size > largest.size ? fs : largest))` instead of `data[0]`, matching §14 exactly. Existing regression test updated to assert the largest entry is selected; a second regression test added covering the case where the largest entry is neither first nor second in the array. **Closed.**

## [TESTER] socket.io added as a frontend devDependency

**Section(s):** GUIDE.md §5, agents/tester.md operating rule 6
**Problem:** Phase 6's frontend hook integration tests (StrictMode double-mount, history cap, backend-unavailable-at-startup, disconnect/reconnect) need a **real** ephemeral Socket.IO server to test the real, unmocked `useSystemSocket` hook against — consistent with `docs/testing.md`'s "real server + real client" convention already used for the backend's `registerSocket.test.ts`. §5 only lists `socket.io-client` for the frontend (the server package is backend's), so this is a new dependency, logged per operating rule 6.
**Recommendation:** Added `socket.io` (server) to `frontend/package.json` devDependencies, test-only — not used by any application source file, only by the three new `*.test.tsx` files under `frontend/src/hooks/`. No production bundle impact (devDependencies aren't included in `vite build`, confirmed by the unchanged build output size after adding it).
**Status:** non-blocking / informational.
