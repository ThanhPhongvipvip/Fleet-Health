# Architecture Notes — System Monitoring Dashboard

This supplements GUIDE.md §4/§6/§7/§8/§9 with the runtime/process-level details GUIDE.md states as decisions but doesn't spell out mechanically. Read GUIDE.md first — this file doesn't repeat what's already decided there, only what's missing to actually implement it.

## Process topology

One Node.js process. `backend/src/index.ts` creates exactly one `http.Server` (via `express()` + `http.createServer(app)`) and exactly one Socket.IO `Server` attached to it. Both the REST routes (§21) and the WebSocket upgrade happen on the **same port** (`PORT`, default 4000) — there is no separate port for Socket.IO. The frontend dev server (Vite, port 5173) is a second, independent process; it does not proxy anything to the backend in dev (§23) — the browser talks to `VITE_SOCKET_URL` directly, which is why `FRONTEND_ORIGIN` (backend CORS) must match the Vite dev port exactly.

## No monorepo — the type contract is a manual-sync discipline, not a build-time guarantee

`backend/` and `frontend/` are two independent `package.json`s with no npm workspaces, no path aliases across packages, and no shared `types` package (§6 deliberately keeps this simple for two packages). This means `backend/src/types/metrics.ts` and `frontend/src/types/metrics.ts` are **physically separate files** — TypeScript cannot enforce they match. There is no compiler error if they drift. This is why the realtime agent's "contract check" step (see `docs/realtime.md` and `agents/realtime.md`) is a manual verification step, not something `tsc` catches for you. If this project ever grows a third consumer of the schema, promoting `types/metrics.ts` to an npm workspace package becomes worth the complexity — not before (§29-style future extension, not a v1 concern).

## Config loading order (a real footgun)

`dotenv.config()` must run **before** any module that reads `process.env` is imported, because ES module imports are hoisted and evaluated at load time. Concretely: `backend/src/index.ts` must call `import "dotenv/config"` (or `dotenv.config()`) as its **first** statement/import, before importing `./config/env.ts`. If `config/env.ts` reads `process.env.PORT` at module top-level and gets imported before dotenv has loaded `.env`, it silently sees `undefined` and falls through to whatever default you coded — which can mask a misconfigured `.env` file as "it's using the default, which happens to look fine." Test this explicitly: set a non-default `PORT` in `.env` and confirm the server actually binds to it.

## ESM specifics (both packages use `"type": "module"`, per GUIDE §5/§30)

- No `require()`, no `__dirname`/`__filename` (use `import.meta.url` if a file path is ever needed — unlikely in this project).
- Relative imports of local `.ts` files must resolve the way your build tool expects: `tsx` (backend dev) and Vite (frontend) both handle extensionless/`.ts` imports transparently in dev; the compiled backend (`tsc` → `dist/`) requires imports to already be written in a way `tsc`'s configured `module`/`moduleResolution` settings accept — use `"moduleResolution": "bundler"` or `"NodeNext"` consistently (pick one, document the choice in `backend/tsconfig.json`, don't mix import styles across files).
- `systeminformation` ships a default export; import it as `import si from "systeminformation";`, not named imports.

## Dev vs. production topology difference

Dev: two processes, two ports, CORS required. Production: still two artifacts (`backend/dist/`, `frontend/dist/`), but §24 allows (not requires) serving the frontend's static build from the same Express process via `express.static`, which would eliminate the CORS requirement entirely (same-origin). If that path is taken, `FRONTEND_ORIGIN`/CORS config becomes unnecessary for the static assets but Socket.IO's `cors.origin` check still applies to the WebSocket handshake unless the frontend is served from literally the same origin as the backend. Don't assume one topology when implementing — check which one this deployment actually uses before hardcoding CORS assumptions.

## Why backend owns `io.close()`, not just `httpServer.close()`

Socket.IO's `Server.close()` disconnects all connected clients cleanly *and* closes the underlying HTTP server it was attached to — calling `httpServer.close()` alone stops new connections but does not disconnect already-open WebSocket connections, which can leave the process hanging on shutdown. Since `index.ts` (backend-owned) is the file that constructs the `io` instance in the first place (`new Server(httpServer, {...})`), it already holds the reference needed to call `io.close()` during graceful shutdown — no cross-agent coordination needed, just don't reach for `httpServer.close()` out of habit. See `docs/backend.md` for the exact shutdown sequence.
