# References

Official documentation consulted for this project's technical decisions. Prioritized over blog posts/tutorials wherever available. Each entry notes *why* it's relevant here, not a general description of the tool — read the linked page for full detail, don't expect this file to substitute for it.

## Node.js / Express

- [Node.js — Process signal events](https://nodejs.org/api/process.html#signal-events) — `SIGTERM`/`SIGINT` handling for graceful shutdown (§16, `docs/backend.md`).
- [Node.js — `process.on('unhandledRejection')`](https://nodejs.org/api/process.html#event-unhandledrejection) — the last-resort safety net described in §16.
- [Express.js 4.x API reference](https://expressjs.com/en/4x/api.html) — route/middleware/CORS setup for §21's REST endpoints. This project uses Express 4, not 5 — don't apply Express 5 async-error-handling assumptions (Express 5 auto-catches async handler rejections; Express 4 does not, so REST route handlers must `try/catch` explicitly, per §16).

## systeminformation

- [systeminformation — GitHub README / systeminformation.io](https://github.com/sebhildebrandt/systeminformation) — the source of truth for `currentLoad()`, `mem()`, `fsSize()` field names and behavior used throughout §12–14 and `docs/backend.md`. The package is written in TypeScript (v6+) and ships its own type definitions under the `Systeminformation` namespace — do not install `@types/systeminformation` separately.

## Socket.IO (server + client)

- [Socket.IO — Server API](https://socket.io/docs/v4/server-api/) — `Server` constructor options (`cors`), `io.emit`, `io.close()` behavior (closes underlying HTTP server + disconnects clients — see `docs/architecture.md`/`docs/backend.md` for why this project uses it over a bare `httpServer.close()`).
- [Socket.IO — Client API](https://socket.io/docs/v4/client-api/) — `io()` options (`reconnection`, `reconnectionAttempts`, `reconnectionDelay`, `timeout`), and the critical distinction between `Socket`-level events (`connect`, `disconnect`, `connect_error`) and `Manager`-level events accessed via `socket.io` (`reconnect_attempt`, `reconnect`, `reconnect_failed`) — this drives the exact listener wiring in `docs/realtime.md`.
- [Socket.IO — Tutorial: Handling disconnections](https://socket.io/docs/v4/tutorial/handling-disconnections) — disconnect `reason` values, and why `"io server disconnect"` specifically requires a manual `socket.connect()` call (§17).
- [Socket.IO — Troubleshooting connection issues](https://socket.io/docs/v4/troubleshooting-connection-issues/) — background on the reconnection state machine referenced when designing the frontend `status` values (§17, §18).
- [Socket.IO — How to use with React](https://socket.io/how-to/use-with-react) — the official pattern for `useEffect`-scoped connect/cleanup this project's `useSystemSocket` hook follows, including React 18 StrictMode's double-invoke behavior in dev (`docs/realtime.md`).

## React / Vite

- [React — `useEffect` reference](https://react.dev/reference/react/useEffect) — effect cleanup semantics underlying every listener-teardown pattern in `docs/realtime.md`/`docs/frontend.md`.
- [React — `useContext` reference](https://react.dev/reference/react/useContext) — the `MetricsProvider`/`useMetrics()` pattern in §8/`docs/frontend.md`.
- [Vite — Env Variables and Modes](https://vite.dev/guide/env-and-mode) — the `VITE_`-prefix requirement for any env var exposed to client code via `import.meta.env` (§22); a variable without the prefix is silently unavailable in the browser bundle, not an error.

## Recharts

- [Recharts — LineChart / examples](https://recharts.org/en-US/examples/SimpleLineChart) — `data`/`dataKey` wiring, `ResponsiveContainer` usage referenced in §19/`docs/frontend.md`. Recharts matches `dataKey` by string against object keys in the `data` array — a mismatch fails silently (empty chart, no thrown error), which is why `docs/frontend.md` calls this out explicitly.

## Ant Design

- [Ant Design — Components (Statistic, Progress, Card, Grid, Layout, Alert)](https://ant.design/components/overview) — the specific components §20/`docs/frontend.md` build the dashboard from. No general-purpose "getting started" reading needed beyond these six components' individual API pages.

## Vitest / Testing Library

- [Vitest — Mocking Modules](https://vitest.dev/guide/mocking) — `vi.mock` hoisting behavior and the `default` export key requirement when mocking `systeminformation` (`docs/testing.md`).
- [Testing Library — React Testing Library](https://testing-library.com/docs/react-testing-library/intro/) — `render`/`renderHook` patterns used for context-wrapped component tests in `docs/testing.md`.

## TypeScript

- [TypeScript Handbook — `strict` mode](https://www.typescriptlang.org/tsconfig#strict) — the baseline both `tsconfig.json`s use (§30); no `any` in the metrics data path.
