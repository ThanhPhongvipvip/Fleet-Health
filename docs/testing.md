# Testing Implementation Notes

Supplements GUIDE.md §25 (testing strategy) with the concrete Vitest/Socket.IO/React Testing Library patterns needed to actually write the tests, and expands the edge-case list referenced in `agents/tester.md`. Read GUIDE.md first.

## Test strategy — framework and environments

Vitest for both packages (architect's resolved decision for the open "Vitest or Jest" choice in GUIDE §25 — see `agents/CHECKLIST.md`). Backend tests run in Vitest's default `node` environment; frontend component tests need `environment: "jsdom"` set in `frontend/vite.config.ts`'s `test` block (or a separate `vitest.config.ts`) plus `@testing-library/react` and `@testing-library/jest-dom` as dev dependencies — the only test-related additions to §5's dependency list, and they need to be logged in `agents/ISSUES.md` as a justified addition per the shared "no new dependencies unless needed" rule, not silently added.

## Unit testing — mocking `systeminformation`

`systeminformation` has a default export (`import si from "systeminformation"`), so the mock factory must provide a `default` key:

```ts
vi.mock("systeminformation", () => ({
  default: {
    currentLoad: vi.fn(),
    mem: vi.fn(),
    fsSize: vi.fn(),
  },
}));
```

`vi.mock` calls are hoisted above imports by Vitest, so this must be at module top-level in the test file, before importing `readMetrics`. To simulate the **rejection** case (§16's partial-failure path): `vi.mocked(si.mem).mockRejectedValueOnce(new Error("boom"))`. To simulate the **malformed-response** case (distinct from rejection — a source resolves successfully but with garbage): `vi.mocked(si.fsSize).mockResolvedValueOnce([])` (empty array, no root mount found) or `vi.mocked(si.mem).mockResolvedValueOnce({} as any)` (missing fields) — assert `readMetrics()` still returns a valid-shaped payload (falling back to last-known-good, per §16) rather than propagating `NaN`/`undefined` into the response.

## Integration testing — real server, real client, ephemeral port

```ts
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } }); // test-only CORS, not production config
registerSocket(io);
const samplerHandle = startSampler(io, 100); // short interval for fast tests

await new Promise<void>((resolve) => httpServer.listen(0, resolve));
const port = (httpServer.address() as AddressInfo).port;
const client = ioClient(`http://localhost:${port}`);

await new Promise<void>((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("timed out waiting for system:metrics")), 2000);
  client.once("system:metrics", (payload) => { clearTimeout(timeout); resolve(); });
});

// cleanup — always, even on assertion failure (use afterEach/afterAll):
client.close();
stopSampler(samplerHandle);
io.close();
```

Always close the client, stop the sampler, and close `io` in `afterEach`/`afterAll` — leaked open handles (a client that never disconnects, an interval that never clears) cause Vitest to hang or print open-handle warnings after the test file otherwise, and can make unrelated later tests flaky by leaving a port bound.

### Simulating "backend unavailable" and "backend restart"

- *Unavailable at client startup*: point a client at a port nothing is listening on (e.g. a port you know is free, don't `listen()` a server on it) — assert the client's status reaches `"disconnected"`/`"error"` rather than hanging, per `agents/tester.md`'s edge case list.
- *Connection loss mid-session*: after a client has connected, call `io.close()` (or just `httpServer.close()`) server-side without closing the client — assert the client transitions toward reconnecting.
- *Restart*: after closing the server, start a **new** `httpServer`/`io` pair bound to the **same port** (only possible after the OS has released it — closing cleanly in the previous step matters here) — assert the still-running client reconnects and resumes receiving `system:metrics` automatically.
- *Server-initiated disconnect*: from the server side, get the connected socket (`io.sockets.sockets.get(id)`) and call `.disconnect(true)` — assert the client sees `reason === "io server disconnect"` and its manual `socket.connect()` branch fires (per `docs/realtime.md`).

## React Testing Library — testing components without a real socket

Presentational components consume `useMetrics()` (context), not the socket directly (per `docs/frontend.md`'s architecture). This makes them testable without any real Socket.IO connection — wrap with a raw context provider carrying a fixed mock state:

```tsx
render(
  <MetricsContext.Provider value={{ status: "connected", latest: mockPayload, history: mockHistory, lastError: null }}>
    <CpuPanel />
  </MetricsContext.Provider>
);
```

This is faster and more deterministic than mounting a real `MetricsProvider` with a live/mocked socket for component-level tests — reserve real socket connections for the integration tests described above.

### Ring-buffer / listener-duplication tests (targets `useSystemSocket`, realtime-owned, but tested from the frontend test suite since it's a frontend hook)

- Feed the hook (via `renderHook` from `@testing-library/react`) 40+ mock `system:metrics` events through a test double for the socket — assert `history.cpu.length === 30` and equals the *last* 30 values pushed, not the first 30 (confirms trim direction is correct, not just length).
- Render, unmount, and re-render the hook/provider a few times in a row — assert the underlying socket's listener count doesn't grow with each cycle (Socket.IO exposes listener introspection via the standard Node `EventEmitter` API — `socket.listeners(eventName).length` — assert it stays constant across cycles rather than accumulating).

## Edge cases — full list (cross-reference `agents/tester.md` for the authoritative version; kept here for how-to-test detail only)

| Edge case | How to test |
|---|---|
| Connection loss | Integration test, server-side close mid-session |
| Invalid systeminformation response | Unit test, mock resolves with malformed/empty data |
| Disk unavailable (no matching mount) | Unit test, mock `fsSize()` resolving `[]` |
| Backend unavailable at startup | Integration test, client pointed at a port nothing listens on |
| Frontend reconnect after backend restart | Integration test, close+relisten on same port |
| Memory leak / listener duplication | `renderHook` cycle test + `socket.listeners(...).length` assertion |

## Acceptance criteria

Testing is "done" when every checkbox in GUIDE.md §31 (Definition of Done) that references test-observable behavior has a corresponding passing test — not just when a coverage percentage target is hit. There is no numeric coverage threshold specified for this project; don't invent one. If a §31 item can't be verified by an automated test (e.g. "responsive layout at phone width"), it's verified manually per `agents/frontend.md`'s definition of done, not skipped — note in the tester's completion report which §31 items are automated vs. manually verified.
