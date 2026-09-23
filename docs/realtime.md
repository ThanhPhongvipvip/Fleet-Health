# Realtime (Socket.IO) Implementation Notes

Supplements GUIDE.md §7, §9, §10, §11, §15–17, §28 with the Socket.IO API specifics GUIDE.md's decisions depend on but don't spell out at the code level. Read GUIDE.md first — event names and payload schema are defined there (§10, §11); this file is about *how* to implement those decisions correctly with the actual Socket.IO API.

## Topology in this project

Default namespace (`/`), no custom namespaces, no rooms. `io.emit(event, payload)` broadcasts to every connected socket in the default namespace — exactly what GUIDE §10's "broadcast every tick" requires, with no room-management code needed.

## Event name constants — avoid silent string-typo drift

Backend and frontend are separate packages (see `docs/architecture.md` — no shared types package), so a typo in an event-name string on one side is invisible to the compiler on the other. Define the two event names as a `const` object on each side rather than repeating raw string literals inline:

```ts
export const SOCKET_EVENTS = {
  METRICS: "system:metrics",
  ERROR: "system:error",
} as const;
```

Backend: `backend/src/socket/registerSocket.ts` (or a small co-located `events.ts`). Frontend: `frontend/src/hooks/useSystemSocket.ts` (or a co-located `socketEvents.ts`). This doesn't prevent drift by itself (the two files are still independent), but it means a typo shows up once, in one constant, instead of scattered across every `.emit`/`.on` call site — makes the manual contract-parity check (below) faster and less error-prone.

## Server → client flow, precisely

1. `registerSocket(io)` registers `io.on("connection", (socket) => { ... })`.
2. Inside that handler: log the connection (`socket.id`), then if a `lastKnownPayload` exists (module-level variable updated by the sampler each tick), `socket.emit(SOCKET_EVENTS.METRICS, lastKnownPayload)` — **to that one socket**, not a broadcast, since only the newly-joined client needs the catch-up.
3. `socket.on("disconnect", (reason) => { ... })` — log `socket.id` and `reason`, nothing else (no per-socket cleanup needed since no per-socket state exists — see §4/§28's "one interval, not per-socket").
4. `startSampler(io, intervalMs)` owns a single `setInterval` calling `readMetrics()` (backend's function) and then `io.emit(SOCKET_EVENTS.METRICS, payload)` on success, or `io.emit(SOCKET_EVENTS.ERROR, { message, timestamp })` on total failure (§16). Update `lastKnownPayload` on every successful tick so step 2 always has fresh data for new connections.

## Client-side event registration — two different objects, this is easy to get wrong

Since Socket.IO v3+, reconnection-related events are **not** emitted on the `Socket` instance — they're on the `Manager` instance, accessed via `socket.io`:

```ts
socket.on("connect", () => { /* status: connected */ });
socket.on("disconnect", (reason) => { /* status: disconnected; see below */ });
socket.on("connect_error", (err) => { /* status: error */ });
socket.on(SOCKET_EVENTS.METRICS, handleMetrics);
socket.on(SOCKET_EVENTS.ERROR, handleError);

// Manager-level — note socket.io, not socket:
socket.io.on("reconnect_attempt", () => { /* status: reconnecting */ });
socket.io.on("reconnect_failed", () => { /* out of attempts — with reconnectionAttempts: Infinity per §17, this never fires */ });
```

Registering `socket.on("reconnect_attempt", ...)` (on the wrong object) silently does nothing — no error, the handler just never fires. This is the single most common mistake implementing GUIDE §17's status state machine; double-check which object each listener is attached to.

## The `"io server disconnect"` branch

```ts
socket.on("disconnect", (reason) => {
  setStatus("disconnected");
  if (reason === "io server disconnect") {
    socket.connect(); // server-initiated disconnects do not auto-reconnect
  }
});
```

Every other `reason` value (`"ping timeout"`, `"transport close"`, `"transport error"`, etc.) is already covered by the client's built-in reconnection logic per the `reconnection: true` config in §17 — do not add manual `.connect()` calls for those, it would race with Socket.IO's own reconnection attempt.

## Cleanup checklist — every `.on` needs a matching `.off`, with the *same function reference*

```ts
useEffect(() => {
  const socket = io(SOCKET_URL, { /* §17 config */ });
  socketRef.current = socket;

  const onConnect = () => setStatus("connected");
  const onDisconnect = (reason: string) => { /* ... */ };
  const onConnectError = () => setStatus("error");
  const onMetrics = (payload: MetricsPayload) => { /* ... */ };
  const onError = (payload: SystemErrorPayload) => { /* ... */ };
  const onReconnectAttempt = () => setStatus("reconnecting");

  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.on("connect_error", onConnectError);
  socket.on(SOCKET_EVENTS.METRICS, onMetrics);
  socket.on(SOCKET_EVENTS.ERROR, onError);
  socket.io.on("reconnect_attempt", onReconnectAttempt);

  return () => {
    socket.off("connect", onConnect);
    socket.off("disconnect", onDisconnect);
    socket.off("connect_error", onConnectError);
    socket.off(SOCKET_EVENTS.METRICS, onMetrics);
    socket.off(SOCKET_EVENTS.ERROR, onError);
    socket.io.off("reconnect_attempt", onReconnectAttempt);
    socket.disconnect();
  };
}, []);
```

Inline arrow functions passed directly to `.on(...)` **cannot** be removed with `.off(event, differentArrowInstance)` — `.off` matches by function reference. Every handler must be a named local variable (as above) so the cleanup closure can reference the exact same function. This is the root cause of most "duplicate event fired twice" bugs in Socket.IO + React code.

## Avoiding duplicate connections

`useSystemSocket` must be called exactly once in the component tree (by `MetricsProvider`, per GUIDE §8) — calling `io(url)` a second time elsewhere creates a second, independent `Manager`/`Socket` pair (Socket.IO does not automatically dedupe separate `io()` calls into one connection unless you reuse the same `Manager` explicitly). There is no `forceNew` concern here since this project never intentionally creates a second connection — just don't call the hook from more than one place.

## Why this matters in React 18 StrictMode (dev only)

StrictMode intentionally double-invokes effects in development: mount → cleanup → mount. With the pattern above, this means a real socket connects, disconnects, and reconnects once on every component mount in dev — this is expected, not a bug, and does not happen in production builds. If you see a brief `connecting → disconnected → connecting → connected` flash in dev tools on page load, that's StrictMode, not a real issue. What *would* be a real bug: listeners still firing from the first (cleaned-up) socket after the second mount — the named-handler-reference discipline above is what prevents that.

## Performance

Payload size is small (a handful of numbers, well under 1KB serialized) — no compression or payload-size optimization is warranted. `io.emit` cost scales with connected client count, but this is a single-machine dashboard expected to have a handful of browser tabs at most, not hundreds of concurrent clients — no room/namespace partitioning is needed. Default Socket.IO transport negotiation (HTTP long-polling upgrading to WebSocket) works fine on localhost/LAN without extra configuration; don't force `transports: ["websocket"]` unless a specific environment is later found to need it.
