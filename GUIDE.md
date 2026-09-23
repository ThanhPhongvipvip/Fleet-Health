# GUIDE.md — System Monitoring Dashboard (Single Host)

This is the authoritative technical specification for this project. It is written so that an AI coding agent (or a human engineer) can implement the project end-to-end without asking clarifying questions. Every ambiguous decision has been resolved below — follow it as the source of truth. If code and this document ever disagree, this document wins until it is deliberately updated.

---

## 1. Project Overview

A realtime web dashboard that monitors the **single machine** running the Node.js backend. The backend samples CPU, RAM, and Disk metrics at a fixed interval using `systeminformation`, and pushes them to connected browser clients over a Socket.IO WebSocket channel. The React frontend renders live numeric gauges and rolling-window line charts.

This is **not** a fleet/multi-host monitoring tool (despite the working directory name). There is exactly one backend process and it always reports on `localhost`, the machine it runs on.

## 2. Goals

- Show live CPU usage (%), RAM usage (% + used/total bytes), and Disk usage (% + used/total bytes) for the host machine.
- Update the UI automatically via WebSocket push — no polling/refresh button required.
- Keep a short rolling history (last N samples) visible as line charts per metric.
- Be resilient to transient sensor read failures and client disconnects without crashing or leaking memory.
- Ship a clean extension point for future metrics (network, temperature, process list, static system info) without restructuring the core.

## 3. Non-Goals (v1)

- Multi-host / fleet monitoring, agent-to-collector architecture, or any concept of "which machine" — there is only one.
- Historical persistence (database, time-series storage). All data is in-memory and lost on server restart.
- Authentication/authorization, multi-tenant access control. Assumed to run on a trusted local network or localhost only (see §27 Security).
- Alerting, thresholds, notifications.
- Mobile app / native client.
- Horizontal scaling of the backend (single process, single instance by design — see §28).

## 4. Architecture

```
┌────────────────────────────────────────────────────────────┐
│                        Host Machine                          │
│                                                              │
│  ┌────────────────────────────────────────────────────┐    │
│  │  Node.js Backend (Express + Socket.IO)               │    │
│  │                                                       │    │
│  │  setInterval loop (SAMPLE_INTERVAL_MS)                │    │
│  │       │                                               │    │
│  │       ▼                                               │    │
│  │  systeminformation (si.currentLoad, si.mem, si.fsSize)│    │
│  │       │                                               │    │
│  │       ▼                                               │    │
│  │  buildMetricsPayload()  ──► io.emit("system:metrics") │    │
│  │                                                       │    │
│  │  Express: GET /api/health, GET /api/system/snapshot   │    │
│  └───────────────────────┬───────────────────────────────┘    │
└────────────────────────────┼──────────────────────────────────┘
                             │ WebSocket (Socket.IO protocol)
                             ▼
┌────────────────────────────────────────────────────────────┐
│                      React Frontend (Vite)                   │
│                                                              │
│  useSocket() hook — single socket instance, connect on mount │
│       │                                                       │
│       ▼                                                       │
│  MetricsContext (latest sample + rolling history arrays)      │
│       │                                                       │
│       ▼                                                       │
│  Dashboard                                                    │
│   ├── CpuCard (Statistic + Progress + Recharts LineChart)      │
│   ├── RamCard (Statistic + Progress + Recharts LineChart)      │
│   └── DiskCard (Statistic + Progress + Recharts LineChart)     │
│                                                              │
│  ConnectionBanner (shows connect/reconnecting/offline state)  │
└────────────────────────────────────────────────────────────┘
```

**Key architectural decision: one sampling loop, not one per client.** The backend runs a single `setInterval` that samples the OS once and broadcasts (`io.emit`, not `socket.emit`) to all connected sockets. This is what prevents both wasted CPU work and the classic "N clients = N intervals" memory/CPU leak.

## 5. Technology Stack

**Backend**
- Node.js 20 LTS+ (ES modules, `"type": "module"`)
- TypeScript (compiled with `tsc`, run in dev via `tsx`)
- Express.js 4.x — serves the REST endpoints and hosts the HTTP server that Socket.IO attaches to
- Socket.IO 4.x (server) — realtime push channel
- `systeminformation` — cross-platform OS metrics
- `dotenv` — environment variable loading
- `cors` — restrict allowed origins

**Frontend**
- React 18
- Vite 5+ — dev server and build tool
- TypeScript
- `socket.io-client` 4.x (must match major version of server)
- Recharts — line charts
- **Ant Design** — component library (see decision rationale below)

### UI library decision: Ant Design over Tailwind CSS

**Chosen: Ant Design.**

Rationale: this dashboard is fundamentally a data-display admin surface — cards, statistics, progress bars, a status table (future process list), a responsive grid layout. Ant Design ships these as finished, accessible components (`Card`, `Statistic`, `Progress`, `Row`/`Col`, `Table`, `Badge`, `Tag`, `Alert`) that map almost 1:1 onto the widgets this spec defines (§20), so the team writes dashboard logic instead of rebuilding a progress ring or a stat tile from scratch. Tailwind is a better fit when the UI has bespoke, highly custom visual design — that is not the priority here; consistency and speed of building standard admin-dashboard widgets is. Ant Design's `Progress` component (circle/line, with built-in color thresholds) is used directly for the CPU/RAM/Disk usage indicators. If a future redesign needs fully custom visuals, Tailwind can be introduced for layout utility classes alongside Ant Design components — the two are not mutually exclusive — but v1 uses Ant Design only, to keep one styling system.

**TypeScript on both ends** is a deliberate decision (not in the user's original stack list) because this spec defines a strict payload schema (§11) that must be identical on client and server. A shared `types/metrics.ts` file (duplicated or symlinked between `backend/` and `frontend/`, see §6) is the enforcement mechanism; using plain JS would let the two drift silently.

## 6. Project Directory Structure

```
Fleet_health/
├── GUIDE.md
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   ├── src/
│   │   ├── index.ts                 # entrypoint: creates Express app + HTTP server + Socket.IO, starts sampler
│   │   ├── config/
│   │   │   └── env.ts               # reads & validates process.env, exports typed config object
│   │   ├── services/
│   │   │   └── systemMonitor.ts     # wraps systeminformation calls, builds MetricsPayload, error handling
│   │   ├── socket/
│   │   │   └── registerSocket.ts    # io.on("connection", ...), initial snapshot emit, disconnect logging
│   │   ├── routes/
│   │   │   └── system.routes.ts     # GET /api/health, GET /api/system/snapshot
│   │   ├── types/
│   │   │   └── metrics.ts           # MetricsPayload, CpuMetrics, RamMetrics, DiskMetrics, ErrorPayload
│   │   └── logger.ts                # thin console-based logger (see §26)
│   └── dist/                        # tsc build output (gitignored)
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── .env.example
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── types/
        │   └── metrics.ts           # mirrors backend/src/types/metrics.ts exactly
        ├── hooks/
        │   └── useSystemSocket.ts   # owns the socket lifecycle, returns { status, latest, history, lastError }
        ├── context/
        │   └── MetricsProvider.tsx  # wraps useSystemSocket, exposes via React context
        ├── components/
        │   ├── ConnectionBanner.tsx
        │   ├── MetricCard.tsx       # generic card: title, Statistic, Progress, sparkline
        │   ├── CpuPanel.tsx
        │   ├── RamPanel.tsx
        │   └── DiskPanel.tsx
        └── lib/
            └── format.ts            # bytes→human-readable, percentage rounding helpers
```

Two independent `package.json`/npm workspaces (`backend/`, `frontend/`); no monorepo tool (Turborepo/Nx) — unnecessary for 2 packages. A root `package.json` may add convenience scripts (`npm run dev` → runs both via `concurrently`) but is optional.

## 7. Backend Architecture

- `src/index.ts` bootstraps: create Express `app`, create `http.Server` from it, attach `new Server(httpServer, { cors: {...} })` (Socket.IO), call `registerSocket(io)`, call `startSampler(io)`, then `httpServer.listen(PORT)`.
- `src/services/systemMonitor.ts` exports `async function readMetrics(): Promise<MetricsPayload>` — the single place that calls `systeminformation`. It uses `Promise.allSettled` across the three metric sources so that one failing sensor does not block the others (see §16).
- `src/socket/registerSocket.ts` exports `registerSocket(io: Server)`. On `io.on("connection", socket => ...)`: log the connection, immediately `socket.emit("system:metrics", lastKnownPayload)` if one exists (so a newly-connected client doesn't wait up to `SAMPLE_INTERVAL_MS` for its first paint), and register `socket.on("disconnect", reason => ...)` for logging only — no per-socket state or intervals are created.
- The sampler itself (`startSampler`) lives in `index.ts` (or `src/sampler.ts` if it grows): a single `setInterval(tick, SAMPLE_INTERVAL_MS)` calling `readMetrics()` and `io.emit("system:metrics", payload)`. The interval handle is stored so it can be `clearInterval`'d on graceful shutdown (`SIGTERM`/`SIGINT`).
- REST routes (`src/routes/system.routes.ts`) are Express routes mounted at `/api`, independent of Socket.IO — see §21.

## 8. Frontend Architecture

- `useSystemSocket.ts` is the **only** place `io()` is called. It creates the socket once (via `useRef`, not `useState`, so it survives re-renders without recreating the connection), registers listeners in a `useEffect`, and returns the current connection status, the latest sample, and the rolling history arrays.
- `MetricsProvider.tsx` calls `useSystemSocket()` once at the top of the tree and exposes the result via `React.createContext`, so `App.tsx` and all cards consume the same single socket instance instead of each opening their own connection.
- Presentational components (`CpuPanel`, `RamPanel`, `DiskPanel`) are dumb: they read from context and render `MetricCard` (Ant Design `Card` + `Statistic` + `Progress`) plus a Recharts `LineChart` fed by the relevant slice of `history`.
- `ConnectionBanner.tsx` reads `status` from context and renders an Ant Design `Alert` (`type="warning"` while reconnecting, `type="error"` when disconnected, hidden when connected).

## 9. Data Flow

1. Backend boots, starts the sampling interval.
2. Every `SAMPLE_INTERVAL_MS`, backend reads CPU/RAM/Disk via `systeminformation`, assembles a `MetricsPayload` (§11), stores it as `lastKnownPayload`, and broadcasts it to all connected sockets with `io.emit("system:metrics", payload)`.
3. Browser loads the app → `useSystemSocket` calls `io(VITE_SOCKET_URL)` → connection established → server immediately sends the last known payload to that socket only (`socket.emit`, not broadcast) so the UI isn't blank.
4. Client listens for `"system:metrics"`: on each event, it sets `latest = payload` and appends to each metric's rolling `history` array, trimming to `MAX_HISTORY_POINTS` (§19).
5. React re-renders the three cards and charts from context state. No polling occurs at any point; the browser is purely reactive to server pushes.
6. On tab close / component unmount, the `useEffect` cleanup calls `socket.off(...)` for every listener and `socket.disconnect()`.

## 10. Socket.IO Event Design

All events are on the **default namespace** (`/`) — a dedicated namespace is unnecessary complexity for one data stream in v1.

| Event name | Direction | Payload | Purpose |
|---|---|---|---|
| `connect` | built-in, server→client (local event) | — | Socket.IO lifecycle event; used to flip `status` to `"connected"` |
| `disconnect` | built-in, server→client (local event) | `reason: string` | Used to flip `status` to `"disconnected"`; if `reason === "io server disconnect"` the client must call `socket.connect()` manually (server-initiated disconnects do not auto-reconnect — see §17) |
| `connect_error` | built-in, server→client (local event) | `Error` | Used to flip `status` to `"error"` and surface `lastError` |
| `system:metrics` | server→client, broadcast every tick + once on new connection | `MetricsPayload` (§11) | The core data push |
| `system:error` | server→client, emitted only when a sampling tick fails entirely | `{ message: string, timestamp: string }` | Lets the UI show "metrics temporarily unavailable" instead of silently freezing |

No client→server custom events exist in v1 (the client never requests anything beyond the initial connection; REST covers one-shot fetches — §21). This keeps the protocol one-directional and simple to reason about. A future `system:request-snapshot` event can be added without breaking this contract.

## 11. Data Schema / Payload Format

Defined once in `types/metrics.ts` and mirrored verbatim on both sides.

```ts
export interface MetricsPayload {
  timestamp: string;       // ISO 8601, e.g. "2026-09-23T10:04:12.345Z"
  cpu: CpuMetrics;
  ram: RamMetrics;
  disk: DiskMetrics;
}

export interface CpuMetrics {
  usagePercent: number;    // 0-100, rounded to 1 decimal
  coreCount: number;
  perCoreUsagePercent: number[]; // usagePercent per logical core, same rounding
}

export interface RamMetrics {
  usagePercent: number;    // 0-100, rounded to 1 decimal
  usedBytes: number;
  totalBytes: number;
}

export interface DiskMetrics {
  usagePercent: number;    // 0-100, rounded to 1 decimal
  usedBytes: number;
  totalBytes: number;
  mount: string;           // e.g. "/" on Linux/macOS, "C:" on Windows
}

export interface SystemErrorPayload {
  message: string;
  timestamp: string;
}
```

Example `system:metrics` payload on the wire:

```json
{
  "timestamp": "2026-09-23T10:04:12.345Z",
  "cpu": { "usagePercent": 23.4, "coreCount": 8, "perCoreUsagePercent": [30.1, 18.2, 25.0, 19.9, 22.1, 24.4, 21.0, 26.5] },
  "ram": { "usagePercent": 61.2, "usedBytes": 10485760000, "totalBytes": 17179869184 },
  "disk": { "usagePercent": 47.8, "usedBytes": 214748364800, "totalBytes": 512110190592, "mount": "/" }
}
```

Byte values are always raw integers (bytes); human-readable formatting (GB/MB) happens **only** in the frontend (`lib/format.ts`), never on the wire — this keeps the payload machine-friendly and avoids locale/unit decisions leaking into the protocol.

## 12. CPU Monitoring

- Source: `si.currentLoad()` from `systeminformation`.
- `usagePercent` = `Math.round(currentLoad.currentLoad * 10) / 10` (the library already computes overall load percentage across all cores as a delta between two internal tick snapshots).
- `perCoreUsagePercent` = `currentLoad.cpus.map(c => Math.round(c.load * 10) / 10)`.
- **Important caveat from the library**: `currentLoad` is computed from the delta between consecutive calls to internal CPU tick counters, not an instantaneous read. This means the very first call after process start may return `0` or an inaccurate spike. This is acceptable in v1 (it self-corrects on the second tick, ≤`SAMPLE_INTERVAL_MS` later) and does not need special-casing — do not call `si.currentLoad()` faster than once per second, since sub-second deltas produce noisy readings.

## 13. RAM Monitoring

- Source: `si.mem()`.
- Use `available` (potentially available memory, accounting for reclaimable cache/buffers) rather than raw `free`, because `free` alone under-reports usable memory on Linux (page cache counts as "used" but is reclaimable). Formula:
  - `usedBytes = mem.total - mem.available`
  - `totalBytes = mem.total`
  - `usagePercent = Math.round((usedBytes / totalBytes) * 1000) / 10`
- Swap is **not** surfaced in v1 (out of scope; `swaptotal`/`swapused` are available from the same call for a future extension).

## 14. Disk Monitoring

- Source: `si.fsSize()`, which returns an array of mounted filesystems.
- v1 monitors **the root filesystem only** (single-machine, single "disk usage" number as specified in requirements): pick the entry where `mount === "/"` on Linux/macOS. On Windows, pick the entry whose `mount` matches the drive the process is running from (`process.cwd()` drive letter), falling back to the first entry with the largest `size` if no exact match is found.
- Fields map directly: `usedBytes = fs.used`, `totalBytes = fs.size`, `usagePercent = Math.round(fs.use * 10) / 10` (the library already provides `use` as a percentage; do not recompute it from `used/size`, since some filesystems reserve blocks that make a manual calculation diverge slightly from `df`-reported usage).
- Multi-partition/multi-disk reporting is an explicit future extension (§29), not v1.

## 15. Sampling Interval

- Default: **2000 ms (2 seconds)**.
- Configurable via `SAMPLE_INTERVAL_MS` environment variable (backend), minimum enforced floor of **1000 ms** in code (reject/clamp lower values at startup with a logged warning) because of the CPU delta caveat in §12.
- One single `setInterval` for the whole process (see §4, §7) — never one interval per connected socket.

## 16. Error Handling

**Backend:**
- Each sampling tick calls `Promise.allSettled([si.currentLoad(), si.mem(), si.fsSize()])`.
- If a given source rejects, that section of the payload falls back to the **last known good value** for that section (not the whole payload) plus the tick still emits `system:metrics` normally — a transient CPU-read failure should not blank out RAM/Disk too.
- If **all three** sources fail on the same tick (e.g. the whole `systeminformation` layer is broken), emit `system:error` with a message instead of `system:metrics`, and log the error server-side with `logger.error`. Do not crash the process or stop the interval — the next tick tries again.
- Never forward raw `Error.stack` or native error objects to the client; always send a sanitized `message` string (see §27).
- Express routes wrap handlers in try/catch and return `500 { error: "..." }` on failure; no unhandled promise rejections should reach the process (add an `process.on("unhandledRejection", ...)` log-and-continue guard as a last resort safety net, not as primary error handling).

**Frontend:**
- Listen for `system:error` and show it via `ConnectionBanner` (non-blocking `Alert`) without clearing existing `latest`/`history` state — stale-but-present data is preferable to a blank dashboard during a brief backend hiccup.

## 17. Connection Handling

**Client-side (`socket.io-client`) configuration:**
```ts
io(SOCKET_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
});
```
- Default Socket.IO client behavior already reconnects automatically with exponential backoff for network-level drops (`"ping timeout"`, `"transport close"`, `"transport error"`) — no custom logic needed for those.
- **Exception the code must handle explicitly**: if `disconnect` fires with `reason === "io server disconnect"` (the server deliberately disconnected the socket, e.g. during a graceful backend shutdown), Socket.IO does **not** auto-reconnect for that reason. The handler must call `socket.connect()` itself in that branch.
- Connection status state machine exposed by `useSystemSocket`: `"connecting" | "connected" | "reconnecting" | "disconnected" | "error"`. Map events: `connect` → `connected`; `disconnect` → `disconnected` (then immediately attempt reconnect per above); Socket.IO Manager's `reconnect_attempt` → `reconnecting`; `connect_error` → `error`.
- `ConnectionBanner` renders based on this state; charts and cards keep showing the last received data (frozen) while disconnected, rather than clearing to zero — this avoids a misleading "usage dropped to 0%" flash.

**Server-side CORS**: Socket.IO server `cors.origin` must be set explicitly to `FRONTEND_ORIGIN` from env (never `"*"` — see §27), with `methods: ["GET", "POST"]`.

## 18. Frontend State Management

- No external state library (Redux/Zustand) — unnecessary for one data stream. React Context (`MetricsProvider`) + hooks is sufficient and keeps the dependency surface small.
- State owned by `useSystemSocket`:
  ```ts
  interface SystemSocketState {
    status: ConnectionStatus;
    latest: MetricsPayload | null;
    history: {
      cpu: { timestamp: string; value: number }[];
      ram: { timestamp: string; value: number }[];
      disk: { timestamp: string; value: number }[];
    };
    lastError: string | null;
  }
  ```
- History arrays are updated with a fixed-size ring-buffer pattern (append, then slice) — see §19 for the exact size and the memory-leak rationale.
- The socket instance itself lives in a `useRef`, never in `useState` — putting a mutable, non-serializable object in state is unnecessary and risks re-render loops if ever compared by value.

## 19. Chart Design

- Library: Recharts, `ResponsiveContainer` + `LineChart` + single `Line` (no `Legend` needed for a single-series chart; card title already labels it).
- **Rolling window size: `MAX_HISTORY_POINTS = 30`** — at the default 2s sampling interval, this is exactly **60 seconds of history** visible per chart. This number is a named constant in `frontend/src/lib/constants.ts`, not a magic number inline, so it can be tuned later.
- Update pattern (append + trim, applied identically to cpu/ram/disk arrays on every `system:metrics` event):
  ```ts
  const next = [...prev, { timestamp: payload.timestamp, value: payload.cpu.usagePercent }];
  if (next.length > MAX_HISTORY_POINTS) next.shift(); // or next.slice(-MAX_HISTORY_POINTS)
  ```
  This bounded-array pattern is the primary defense against unbounded memory growth on the frontend (see §28) — history can never grow past 30 entries per metric regardless of how long the tab stays open.
- Axes: `XAxis` uses `timestamp` formatted to `HH:mm:ss` (via `lib/format.ts`) with `tick={{ fontSize: 10 }}` and no axis label (space is tight in a card); `YAxis` domain fixed to `[0, 100]` for all three charts since all values are percentages — fixing the domain avoids the chart auto-rescaling and looking jumpy tick-to-tick.
- Animation: disable Recharts' built-in entry animation (`isAnimationActive={false}`) on the `Line` — with a new point arriving every 2s, animating each redraw is unnecessary motion and cheaper to skip.

## 20. UI Layout

- Single-page dashboard, Ant Design `Layout`: a slim `Header` (app title + `ConnectionBanner`) and a `Content` area with a responsive `Row`/`Col` grid (`gutter={16}`, 3 columns on desktop `span={8}` each, stacking to 1 column on mobile `xs={24}`).
- Each metric is a `MetricCard`: Ant Design `Card` containing:
  - Title (e.g. "CPU")
  - `Statistic` showing the current percentage (large number, `suffix="%"`)
  - `Progress` bar/circle colored by threshold: green `<70%`, orange `70–90%`, red `>90%` (Ant Design `Progress` `status` prop or manual `strokeColor`)
  - For RAM/Disk cards, a secondary line of text below the `Statistic`: `"{usedBytes formatted} / {totalBytes formatted}"` via `lib/format.ts`'s `formatBytes()`
  - The Recharts sparkline/line chart (§19) below that
- This layout is the v1 baseline; §29 covers how future widgets (network, temperature, process table) slot into the same grid.

## 21. API Design

Socket.IO is the primary channel; a minimal REST surface exists only for cases a WebSocket doesn't fit well:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness check: `{ status: "ok", uptimeSeconds: number }`. Used by process managers / manual checks, not by the frontend UI. |
| `GET` | `/api/system/snapshot` | One-shot current `MetricsPayload`, same shape as the socket event. Lets the frontend (or `curl`, or a future non-realtime consumer) fetch current metrics without opening a WebSocket. Backed by the same `readMetrics()` function the sampler uses. |

No other REST endpoints in v1. Both routes are mounted under `/api` in `system.routes.ts` (§7) and return JSON with `Content-Type: application/json` and appropriate 4xx/5xx status codes on failure (never a bare 200 with an error message inside).

## 22. Environment Variables

**`backend/.env.example`:**
```
PORT=4000
SAMPLE_INTERVAL_MS=2000
FRONTEND_ORIGIN=http://localhost:5173
LOG_LEVEL=info
```

**`frontend/.env.example`:**
```
VITE_SOCKET_URL=http://localhost:4000
```
Per Vite's documented convention, only variables prefixed `VITE_` are exposed to client code via `import.meta.env` — any env var without that prefix is silently unavailable in the browser bundle, so backend secrets/config must never be given that prefix even accidentally.

Both `.env` files are gitignored; only the `.env.example` templates are committed.

## 23. Development Setup

```bash
# Terminal 1 — backend
cd backend
cp .env.example .env
npm install
npm run dev          # tsx watch src/index.ts, listens on PORT (default 4000)

# Terminal 2 — frontend
cd frontend
cp .env.example .env
npm install
npm run dev           # vite, default http://localhost:5173
```
Open `http://localhost:5173`. The frontend dev server does **not** proxy `/api` or the socket path through Vite in v1 — it connects directly to `VITE_SOCKET_URL` — so `FRONTEND_ORIGIN` (backend) and the Vite dev port must match for CORS to succeed.

Node version pinned via `backend/.nvmrc` and `frontend/.nvmrc` (`20`).

## 24. Production Build

- **Backend**: `npm run build` → `tsc` compiles `src/` to `dist/`; run with `node dist/index.js`. Process manager (pm2, systemd, or a Docker `CMD`) restarts it on crash — the app itself has no built-in respawn.
- **Frontend**: `npm run build` → Vite outputs static assets to `frontend/dist/`. Serve these as static files from any web server (nginx, or Express `express.static` from the same backend process if a single-deployable is preferred — optional, not required for v1).
- Production `FRONTEND_ORIGIN` and `VITE_SOCKET_URL` must be set to the real deployed URLs (not `localhost`) at build time for the frontend (Vite inlines `VITE_*` vars at build time, so changing them requires a rebuild, not just an env change at runtime).
- No containerization is prescribed as mandatory for v1, but both apps run cleanly in separate minimal Node 20 Docker images if the deployment target needs it.

## 25. Testing Strategy

- **Backend** (Vitest or Jest — pick one, Vitest recommended for consistency with a Vite-based frontend toolchain):
  - Unit test `systemMonitor.ts`'s pure formatting/calculation logic (usagePercent rounding, `usedBytes = total - available`, disk mount selection) by mocking `systeminformation`'s exports.
  - Unit test the `Promise.allSettled` partial-failure fallback path (§16): mock one source to reject, assert the payload still includes the other two sections plus the stale fallback for the failed one.
  - Integration test: spin up the real Express + Socket.IO server on an ephemeral port, connect with a real `socket.io-client` instance in the test, assert a `system:metrics` event arrives within `SAMPLE_INTERVAL_MS * 2`.
- **Frontend**:
  - Component tests (Vitest + React Testing Library) for `MetricCard`, `CpuPanel`/`RamPanel`/`DiskPanel` rendering given a mock `MetricsPayload`.
  - Test `useSystemSocket`'s ring-buffer trimming logic in isolation (feed it 40 mock events, assert `history.cpu.length === 30`).
  - Test the `disconnect` reason branch (§17): simulate `reason: "io server disconnect"` and assert `socket.connect()` was called.
  - No end-to-end (Playwright/Cypress) suite is required for v1; may be added later once the UI stabilizes.

## 26. Logging

- v1 uses a thin wrapper around `console` (`backend/src/logger.ts`) with four levels (`debug`, `info`, `warn`, `error`), each prefixing `ISO timestamp + level`, gated by `LOG_LEVEL` env var. This avoids pulling in a full logging library (pino/winston) for a single-process app with no log aggregation target yet.
- Log at `info`: server start, port bound, each client connect/disconnect (with `socket.id` and disconnect `reason`).
- Log at `warn`: a single metric source failing on a tick (partial failure, §16).
- Log at `error`: all metric sources failing on a tick; unhandled promise rejections.
- Never log full `MetricsPayload` contents on every tick at `info` level in production — that's effectively logging every 2 seconds forever and will flood any log storage; that volume belongs at `debug` only, off by default.
- Migrating to `pino` is a listed future extension (§29) if structured/shippable logs become necessary.

## 27. Security Considerations

- **Threat model for v1**: trusted local network / localhost only. This app has no authentication and exposes real-time OS resource metrics of the host — do not deploy it to a public-facing interface without adding auth first.
- CORS: `FRONTEND_ORIGIN` must be an explicit origin string, never `"*"`, on both the Express CORS middleware and the Socket.IO server's `cors.origin` option.
- Error messages sent to the client (`system:error`, REST 500 bodies) are sanitized strings only — never leak stack traces, file paths, or raw `Error` objects (§16).
- No user input is ever passed to a shell command or file path — `systeminformation` calls take no dynamic arguments from the client, so there is no injection surface in v1's feature set.
- If/when this is exposed beyond localhost (§3 non-goal for v1, but noted for future): add either a reverse proxy with basic auth, or a lightweight token check on the Socket.IO handshake (`io.use((socket, next) => ...)`), before deployment.
- Keep `systeminformation`, `socket.io`, and `express` updated — CVE fixes in these packages should be picked up via routine `npm audit`/dependency updates, not deferred.

## 28. Performance Considerations

- Single sampling interval per process, not per socket (§4, §7) — this is the main safeguard against both CPU waste and memory growth as client count grows; N connected browser tabs cost one extra `io.emit` fan-out per tick, not N extra `systeminformation` calls.
- `si.currentLoad()` involves a short internal delay reading `/proc/stat`-equivalent counters twice; do not call it more often than the enforced 1000 ms floor (§15) — sub-second polling produces both noisy data and needless syscall overhead.
- Frontend memory is bounded by the `MAX_HISTORY_POINTS = 30` ring buffer per metric (§19) — this is the primary frontend memory-leak safeguard; the array never grows unbounded no matter how long the tab is left open.
- The other frontend leak vector is **stale socket listeners**: `useSystemSocket`'s `useEffect` must register listeners and return a cleanup function calling `socket.off("system:metrics", handler)`, `socket.off("system:error", handler)`, etc. for every `.on(...)` it registers, and must guard against React 18 StrictMode's dev-only double-invoke (mount → cleanup → mount) by re-creating the socket and listeners fresh each effect run rather than relying on module-level singletons that survive the fake unmount.
- Recharts re-renders on every new data point (every 2s); with only 3 charts of 30 points each this is cheap, but `isAnimationActive={false}` (§19) and memoizing `CpuPanel`/`RamPanel`/`DiskPanel` with `React.memo` (they only need to re-render when their own slice of context changes) keeps redraw cost low if more widgets are added later.
- Backend broadcast uses `io.emit`, which Socket.IO internally handles efficiently for the default namespace/room; no manual room management is needed for a single-namespace, broadcast-to-all use case.

## 29. Future Extensions

Each is additive and should not require restructuring what's built in v1:

- **Network usage**: `si.networkStats()` per tick, new `NetworkMetrics` field on `MetricsPayload`, new `NetworkPanel` component. Watch for multiple interfaces — will need the same "pick primary" logic disk mount selection uses (§14).
- **CPU temperature**: `si.cpuTemperature()`; note this returns `-1` or `null` on many platforms/VMs without sensor access — must be handled as "unavailable" in the UI, not as `0°C`.
- **Process list**: `si.processes()`, likely on a slower/separate interval (process enumeration is heavier than the current three calls) and delivered as a paginated/top-N REST endpoint rather than a full broadcast every 2s, or a distinct lower-frequency socket event (e.g. `system:processes`, every 5–10s).
- **Static system info** (hostname, OS, CPU model, total RAM installed): fetched once via REST (`GET /api/system/info`) on app load, not part of the recurring socket stream at all, since it never changes for the life of the process.
- **Multi-disk/multi-partition reporting**: extend `DiskMetrics` to an array, update `DiskPanel` to render one card/row per mount.
- **Structured logging**: swap `logger.ts`'s console wrapper for `pino` if/when logs need to ship to an aggregator.
- **Auth**: token-based Socket.IO handshake auth + REST middleware, required before any non-localhost deployment (§27).

## 30. Coding Conventions

- TypeScript `strict: true` on both `tsconfig.json`s — no `any` in the metrics data path; the payload types (§11) are the contract and must not be widened.
- ES modules throughout (`"type": "module"` in both `package.json`s); no `require`/`module.exports`.
- Functional React components + hooks only; no class components.
- One component per file, filename matches the default export's name (`MetricCard.tsx` exports `MetricCard`).
- No default exports for non-component modules (services, hooks, types) — named exports only, for consistent import statements and better refactor tooling support.
- Formatting/linting: ESLint + Prettier, shared config at each package root; run in pre-commit or CI, not prescribed further here beyond "must exist and pass."
- Comments only where a decision is non-obvious from the code (e.g. the `available` vs `free` choice in §13, the `io server disconnect` special case in §17) — do not narrate what the code obviously does.

## 31. Definition of Done

v1 is complete when all of the following hold:

- [ ] Backend starts, samples CPU/RAM/Disk every `SAMPLE_INTERVAL_MS` (default 2000ms) using a single interval, and broadcasts `system:metrics` matching the exact schema in §11.
- [ ] A newly-connected client receives the last known payload immediately, not just on the next tick.
- [ ] Frontend renders three cards (CPU, RAM, Disk) each with a live percentage, a used/total readout (RAM & Disk), a threshold-colored progress indicator, and a 30-point rolling line chart.
- [ ] Killing/restarting the backend and bringing it back up causes the frontend to show reconnecting → connected states correctly, without a page reload, and without duplicated event listeners (verified by toggling backend on/off a few times and confirming chart updates don't double-append).
- [ ] Simulating a single failed metric source (e.g. temporarily throw inside the mocked `si.mem()`) does not blank the CPU/Disk cards, and clears once the source recovers.
- [ ] `GET /api/health` and `GET /api/system/snapshot` both work independently of any open WebSocket connection.
- [ ] Frontend tab left open for an extended period does not show unbounded memory growth in DevTools (history arrays stay capped at 30 entries per metric; no accumulating detached DOM nodes or listeners after repeated reconnects).
- [ ] `.env.example` files exist and are accurate for both packages; `CORS`/`FRONTEND_ORIGIN` reject an untrusted origin in a manual check.
- [ ] Backend and frontend each build cleanly for production (`tsc` / `vite build`) with zero type errors.
- [ ] Test suites described in §25 exist and pass in CI or locally.

---

### Sources consulted

- [systeminformation README](https://github.com/sebhildebrandt/systeminformation) — `currentLoad()`, `mem()`, `fsSize()`, `cpuTemperature()`, `networkStats()` field shapes and async behavior.
- [Socket.IO — How to use with React](https://socket.io/how-to/use-with-react) and [socketio/socket.io Discussion #4657](https://github.com/socketio/socket.io/discussions/4657) — `useEffect` connect/cleanup pattern, StrictMode double-mount handling.
- [Socket.IO — Troubleshooting connection issues](https://socket.io/docs/v4/troubleshooting-connection-issues/) and [Client API docs](https://socket.io/docs/v4/client-api/) — disconnect reasons, `io server disconnect` requiring manual reconnect, Manager-level `reconnect_attempt`/`reconnect_failed` events.
- Recharts real-time/live-data community patterns (GitHub issues [#246](https://github.com/recharts/recharts/issues/246), [#287](https://github.com/recharts/recharts/issues/287)) — bounded-array append/trim pattern for streaming `LineChart` data.
- Vite documentation convention for `VITE_`-prefixed env variable exposure via `import.meta.env`.
