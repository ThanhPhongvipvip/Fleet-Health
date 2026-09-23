# Implementation Plan — Phase 1 & 2 Report

## Phase 1: Planning Review

### 1. Requirements Clarity ✓

**Primary Goal**: Single-host realtime monitoring dashboard (CPU/RAM/Disk) via Node.js backend + React frontend, WebSocket realtime push.

**Scope (v1)**:
- CPU usage % + per-core breakdown
- RAM usage % + used/total bytes
- Disk usage % + used/total bytes (root mount only)
- Realtime charts with rolling 30-point history
- Connection state UI (loading, connected, reconnecting, disconnected, error)
- No auth, no persistence, no multi-host

**All clearly specified in GUIDE.md §1–3. No ambiguity.**

### 2. Architecture Soundness ✓

**Backend topology** (GUIDE §4, §7):
- Single `http.Server` + Socket.IO `Server` on one port
- Single `setInterval` sampler loop, **not** per-client (prevents N-client CPU/memory leak)
- Samples systeminformation → builds `MetricsPayload` → `io.emit("system:metrics")` to all clients
- On new client connect: immediately `socket.emit(last_known_payload)` so client doesn't wait

**Frontend topology** (GUIDE §8, §18):
- `useSystemSocket` hook creates one socket instance (in `useRef`, not `useState`)
- `MetricsProvider` wraps it once at tree top
- All panels consume via context
- History arrays capped at 30 points (ring buffer: append → trim)

**No topology ambiguity. Clear one-interval, no-per-socket-state design.**

### 3. Dependencies Completeness ✓

**Backend (§5)**:
- Node.js 20 LTS, TypeScript, Express 4.x, Socket.IO 4.x
- `systeminformation`, `dotenv`, `cors`
- Dev: `tsx`, `tsc`

**Frontend (§5)**:
- React 18, Vite 5+, TypeScript
- `socket.io-client` 4.x (must match server major version)
- Recharts, Ant Design
- Dev: Vite bundler, TypeScript

**Testing** (§25):
- Vitest (both packages, consistent with Vite toolchain) — **architect's closed decision in agents/CHECKLIST.md**
- `@testing-library/react` for frontend component tests
- Backend: mock `systeminformation` via `vi.mock()`

**All declared explicitly. No gaps.**

### 4. Backend/Frontend Responsibilities ✓

**Ownership Boundary (from agents/architect.md):**

| Concern | Owner | Notes |
|---|---|---|
| `backend/src/types/metrics.ts` (source of truth) | backend | Authoritative schema |
| `backend/src/services/systemMonitor.ts` + readMetrics() | backend | Data layer, no Socket.IO |
| `backend/src/socket/registerSocket.ts` (Socket.IO server, sampler loop) | **realtime** | Calls backend's readMetrics() |
| `frontend/src/types/metrics.ts` (mirror) | **realtime** | Must match backend exactly (contract audit required) |
| `frontend/src/hooks/useSystemSocket.ts` (socket client, history rings) | **realtime** | Connection state machine, cleanup |
| `frontend/src/context/MetricsProvider.tsx`, components, charts | **frontend** | Consumes hook output only |

**Clear separation. No ownership conflicts. Realtime agent responsible for contract parity check.**

### 5. Socket.IO Contract ✓

**Event Names** (§10):
- `system:metrics` — server broadcasts every tick + once on new connection
- `system:error` — server emits only if all three sources fail

**Built-in events**:
- `connect`, `disconnect` (on socket)
- `reconnect_attempt` (on socket.io Manager)
- `connect_error` (on socket)

**Payload Schema** (§11):
```ts
interface MetricsPayload {
  timestamp: string;  // ISO 8601
  cpu: { usagePercent, coreCount, perCoreUsagePercent[] }
  ram: { usagePercent, usedBytes, totalBytes }
  disk: { usagePercent, usedBytes, totalBytes, mount }
}
```

**Connection Status State Machine** (frontend):
`connecting → connected → (optional: reconnecting on loss) → disconnected | error`

**All explicitly defined. No schema drift risk if backend/frontend mirror exactly.**

### 6. Testing Strategy ✓

**Coverage areas (§25, docs/testing.md)**:
- Backend unit tests: `readMetrics()`, partial/total failure, malformed responses
- Integration tests: real server + real client, reconnection, connection loss
- Frontend component tests: cards/charts consume context correctly
- Listener cleanup tests: React 18 StrictMode double-mount, no accumulation

**Clear test plan per category. Realtime agent owns the contract-parity verification.**

---

## Phase 2: Architecture Validation (Architect Agent Logic)

### Scan for Conflicts in GUIDE.md

#### ✓ No internal contradictions found:
- §4 topology matches §7/§8 implementation descriptions
- §10 event names consistent across data flow (§9), event design (§10), connection handling (§17)
- §11 payload schema never re-specified; no drift between mentions
- §15 interval floor (1000ms) consistently cited for `si.currentLoad()` delta latency reason
- §16 error handling (Promise.allSettled, partial fallback) matches all sections that reference it

#### ✓ Known intentional ambiguities (already resolved in architect decision):
1. **Test framework choice** (§25 "Vitest or Jest — pick one"): **Resolved → Vitest** (Vite consistency)
2. **Sampler file location** (§7 "index.ts or src/sampler.ts"): **Left to realtime agent** (Socket.IO's domain)
3. **Frontend progress/threshold colors** (§20 describes semantically): **Ant Design Progress `status` prop** implementation choice — left to frontend agent

#### ✓ No actual gaps:
- §19 references `frontend/src/lib/constants.ts` (MAX_HISTORY_POINTS) — **intentional omission from §6 tree, ownership stays clear** (frontend defines it, realtime imports it)
- All required files appear in §6 directory tree or are explained in §7/§8
- Every decision in §5 (tech stack) is used somewhere in §12–28

### Check Agent Responsibilities Against Spec

| Agent | Scope in GUIDE.md | Spec Coverage | Conflicts | Status |
|---|---|---|---|---|
| backend.md | §5, §6, §7, §12–16, §21–24, §26–27 | `readMetrics()`, REST, logging, graceful shutdown | None | ✓ Clear |
| realtime.md | §7, §9, §10, §11, §15–18 | Sampler loop, Socket.IO events, contract audit | None | ✓ Clear |
| frontend.md | §5, §6, §8, §18–20 | Layout, components, chart history | None | ✓ Clear |
| tester.md | §25, §28 + edge cases | Unit/integration/component tests | None | ✓ Clear |
| reviewer.md | §31 + all sections | §31 Definition of Done checklist | None | ✓ Clear |

**No overlap. No responsibilities assigned to multiple agents.** ✓

### Verify Socket.IO Contract — Backend/Frontend Parity

**To be verified by realtime agent:**
1. `backend/src/types/metrics.ts` and `frontend/src/types/metrics.ts` byte-for-byte identical
2. Event name strings: `"system:metrics"`, `"system:error"` appear in both emit + listen sides
3. Manager vs Socket event registration: reconnect_attempt on `socket.io`, not `socket` ← this is the #1 gotcha

**Mechanism**: realtime agent explicitly performs diff/comparison before marking done (see agents/realtime.md § "The contract check you must perform").

---

## Summary: Ready to Proceed to Phase 3

### No Blocking Issues Found ✓

- All requirements traceable to code sections
- No requirement conflicts
- No agent responsibilities overlap
- Socket.IO contract audit procedure explicit
- Testing strategy covers specified edge cases
- Dependency list complete and justified

### Proceed with Confidence

Phases 3–9 can proceed as planned:
1. **Phase 3 (Backend)**: Node.js + Express + systeminformation
2. **Phase 4 (Realtime)**: Socket.IO server/client + contract audit
3. **Phase 5 (Frontend)**: React + Vite + Ant Design
4. **Phase 6 (Testing)**: Vitest suite per docs/testing.md
5. **Phase 7–9 (Review/Fix/Verify)**: Quality gates + final check

---

## Files Ready for Implementation

- ✓ GUIDE.md (source of truth, 31 sections)
- ✓ agents/backend.md, realtime.md, frontend.md, tester.md, reviewer.md
- ✓ docs/architecture.md, backend.md, realtime.md, frontend.md, testing.md, references.md
- ✓ Directory structure defined (§6)
- ✓ Package.json templates: backend/.env.example, frontend/.env.example described (§22)

No blocking spec issues. Proceed to Phase 3 (Backend implementation).
