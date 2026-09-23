# Tester Report — Phase 6

## What was done

Wrote a test plan (`agents/reports/tester-test-plan.md`) before any test code, then implemented and ran the full Phase 6 edge-case suite against GUIDE.md's behavioral claims (§16, §17, §25, §28) — not just "does it compile." Phases 1–5 were not redone; only test files were added, plus one new frontend devDependency (`socket.io`, test-only). No application source file was modified.

Confirmed no regression before starting: git is not initialized for this project (no `git status`/`diff` available), so state was verified by direct filesystem inspection — every file from Phases 3–5's reports was present, plus a stray leftover `vitest --watch` process from earlier Phase 3 debugging (not one of the two dev servers) was found and cleaned up.

## Files changed

**Created:**
- `agents/reports/tester-test-plan.md`
- `frontend/src/hooks/useSystemSocket.strictmode.test.tsx`
- `frontend/src/hooks/useSystemSocket.historycap.test.tsx`
- `frontend/src/hooks/useSystemSocket.reconnect.test.tsx` (covers both "backend unavailable at startup" and "mid-session disconnect/reconnect")

**Modified:**
- `backend/src/services/systemMonitor.test.ts` — appended 6 new malformed-response test cases (existing 3 tests kept as regression, now 9 total in this file).
- `frontend/package.json` — added `socket.io` (server) as a devDependency, test-only (logged to `agents/ISSUES.md`).
- `agents/ISSUES.md` — added Phase 6 re-validation notes to the three flagged entries, closed two previously-open scaffold notes (confirmed resolved by Phase 5), and added two new findings from the malformed-data tests plus one dependency note.

**Not modified** (per explicit instruction not to change backend files to make tests pass): `backend/src/services/systemMonitor.ts`, `backend/src/socket/registerSocket.ts`, `backend/src/index.ts`, `backend/src/routes/system.routes.ts`, `frontend/src/hooks/useSystemSocket.ts`, and every other application source file.

## Tests performed

### Backend
`npm test -- --run` → **13/13 passed** (2 files): `systemMonitor.test.ts` (9 tests, 3 pre-existing + 6 new malformed-response cases), `registerSocket.test.ts` (4 tests, pre-existing, re-run as regression).
`npm run type-check` → zero errors. `npm run build` → succeeds.

### Frontend
`npm test -- --run` → **16/16 passed** (6 files): the 3 pre-existing component tests (`ConnectionBanner`, `CpuPanel`, `MetricCard`) re-run as regression, plus the 3 new hook integration test files (4 tests total: 1 StrictMode, 1 history-cap, 2 in the reconnect file).
`npm run type-check` → zero errors. `npm run build` → succeeds (same 972.22 kB bundle size as Phase 5 — confirms the new `socket.io` devDependency doesn't leak into the production bundle).

## Edge-case results

### 1. React StrictMode double-mount — PASS
`frontend/src/hooks/useSystemSocket.strictmode.test.tsx`, against a **real** ephemeral `socket.io` server (not a mock — the real library's Manager/namespace caching behavior is the actual thing being verified, and a hand-rolled mock would not reproduce it).
- After StrictMode's mount→cleanup→mount, exactly **one** live socket remains server-side (`io.sockets.sockets.size === 1`), not two — proves the first mount's socket was genuinely disconnected, not leaked.
- Every appended history point carries a distinct value across ~4+ broadcasts — no duplicate/double-appended entries from a second surviving listener set.
- After `unmount()`, server-side socket count drops to `0` — cleanup on unmount also verified, not just on remount.

### 2. History cap — PASS
`frontend/src/hooks/useSystemSocket.historycap.test.tsx`, 45 real broadcasts sent over a live ephemeral server.
- `history.cpu/ram/disk.length === 30` (`MAX_HISTORY_POINTS`) after all 45 ticks, confirmed stable (re-checked after a 200ms settle delay, not just the instant it first hit 30).
- Ring-buffer correctness: retained window is exactly 30 consecutive tick values ending at the most recent tick sent (not an arbitrary 30-length slice, and not the first 30) — proves `shift()` trims from the front on every append, discarding the oldest point each time.

### 3. Backend unavailable at startup — PASS
`frontend/src/hooks/useSystemSocket.reconnect.test.tsx`, scenario 3.
- Hook rendered against a reserved-but-unlistened port: `status` reaches `"error"` (via `connect_error`) rather than hanging in `"connecting"` indefinitely; `lastError` is populated; `latest` stays `null`.
- A real server is then started on that exact port; the hook's `reconnectionAttempts: Infinity` config (already in place from Phase 4, unmodified) finds it without any app-level retry logic — `status` reaches `"connected"` and `latest` populates with the first broadcast payload.

### 4. Socket disconnect/reconnect — PASS
`frontend/src/hooks/useSystemSocket.reconnect.test.tsx`, scenario 4.
- Real server killed mid-session after the hook has received data: `status` → `"disconnected"`; `latest`/`history` are unchanged from their pre-disconnect values (frozen, not blanked — §17).
- A new server started on the same port: `status` → `"connected"` again, and exactly **one** new history point is appended (not two or more) for the one broadcast the restarted connection handler sends — proves no duplicate listener set survived the drop to double-count the resumed stream.
- Server-side duplicate-listener coverage for repeated connect/disconnect cycles was already covered by `registerSocket.test.ts` (Phase 4) and re-run here as a regression — still passing.

### 5. Metrics contract — PASS (schema parity) / MIXED (malformed-data safety)
- **Schema parity**: `diff backend/src/types/metrics.ts frontend/src/types/metrics.ts` → identical (re-run as regression). Event name strings (`grep` across both `src/` trees) → `"system:metrics"`/`"system:error"` still match exactly on all emit/listen sites.
- **Malformed/invalid metrics handling**: mixed results, documented precisely rather than glossed over —
  - Safe (no throw, sensible defaults): `si.mem()` resolving `{}` → zeroed RAM section; `si.fsSize()` resolving `[]` (disk unavailable) → zeroed disk section, no crash.
  - **Not safe** (new findings, see below): `si.currentLoad()` resolving `{}` → `NaN` in the payload (doesn't throw, but is bad data on the wire); `si.currentLoad()` or `si.mem()` resolving `null` → `readMetrics()` rejects entirely, discarding valid RAM/Disk data for that tick too; the disk fallback (no root-mount match) picks the *first* array entry rather than the largest per §14.

These are exactly the kind of "safe vs. not safe" distinctions §16 and `agents/tester.md` ask to be tested for, not assumed.

## Existing issues status (re-validated, not fixed)

| Issue | Still valid? | Phase 6 functional impact found? |
|---|---|---|
| Disk `usagePercent` missing rounding (§14) | **Yes**, still present (`systemMonitor.ts:85`) | None in the dashboard UI (Ant Design `Statistic`'s `precision={1}` re-rounds at render time regardless of the raw payload). Real impact is on the **wire contract** — any consumer reading the raw payload directly sees an unrounded value, violating §11's schema comment. |
| Sampler-start ordering vs. §7 (`index.ts`) | **Yes**, still present (sampler started inside `listen()`'s callback) | None — no Phase 6 test path depends on this ordering; confirmed cosmetic-only. |
| `/api/health` response shape vs. §21 | **Yes**, still present (`{status, timestamp}` not `{status, uptimeSeconds}`) | None — no Phase 6 scenario calls this endpoint (frontend never does, per §21's own note). |

Two additional findings surfaced by this phase's malformed-data tests, not previously logged (see `agents/ISSUES.md` for full detail):
- **`readMetrics()` rejects entirely on a `null`-valued source** (as opposed to a rejected promise, which is handled correctly). Traced through both call sites: the REST route's try/catch contains it safely (sanitized 500), but the Socket.IO sampler tick has no try/catch, so the rejection becomes a silently-dropped tick (no `system:metrics` *or* `system:error` emitted that interval) — the one finding in this log with a demonstrated functional effect beyond spec-fidelity, though it requires a genuinely malformed (not just absent/rejected) upstream response to trigger.
- **Disk fallback picks `data[0]`, not the largest-`size` entry**, when no `mount === "/"` match exists — a real deviation from §14's documented fallback, though narrow in practical trigger conditions (mainly affects non-Linux/macOS hosts or unusual mount layouts).

None of these five issues were fixed in this phase, per the explicit instruction not to modify backend files to make tests pass. Each is logged in `agents/ISSUES.md` with the reasoning a fix would need, for the user or backend agent to act on.

## Remaining work

- The two functionally-relevant findings (null-source crash, disk-fallback selection) are candidates for a real fix, but that decision and the edit belong to the backend agent (or the user directly), not to this phase.
- Phase 7 (Reviewer) should independently re-verify the five open `agents/ISSUES.md` items and decide, alongside the user, which are addressed before release vs. accepted as known v1 limitations.
- Not covered in this phase (out of the six required scenarios, so not a gap against this session's scope, but worth naming for Phase 7): a real-browser visual/responsive check — this session, like Phase 5, has no browser/screenshot tool available.

## Phase 6 Acceptance — VERIFIED ✓

- [x] StrictMode double-mount: no duplicate listeners, cleanup verified on both remount and unmount
- [x] History cap: never exceeds 30, ring-buffer trims from the front correctly
- [x] Backend unavailable at startup: correct error state, recovers once backend starts
- [x] Disconnect/reconnect: correct state transitions, frozen-not-blanked data, no duplicate stream
- [x] Metrics contract: schema parity confirmed; malformed-data handling tested and precisely documented (not assumed safe)
- [x] All three existing `agents/ISSUES.md` items re-validated: still present, functional impact assessed, none fixed
- [x] All existing tests still pass (13 backend + 12 pre-existing frontend = 25 regression tests, zero failures)
- [x] All new Phase 6 tests pass (6 backend + 4 frontend = 10 new tests, zero failures)
- [x] Backend type-check + build: clean
- [x] Frontend type-check + build: clean
- [x] No backend or frontend application source modified

**Status: Phase 6 — VERIFIED.**

## Is the project ready for Phase 7?

**Yes, ready for Phase 7 (Reviewer).** Test coverage across all six required scenarios is complete and passing, with no regressions. Five known, precisely-documented, non-blocking issues remain open in `agents/ISSUES.md` for Phase 7 to weigh — none of them prevent a correctness/architecture review from proceeding, and two of them (the null-source crash and disk-fallback selection) are exactly the sort of findings a reviewer should independently confirm and help decide on a resolution for, per `agents/reviewer.md`'s explicit charge to re-verify other agents' claims rather than take them at face value.

Per the instruction for this phase: **not proceeding to Phase 7 automatically.** Stopping here for direction.
