# Backend Implementation Notes

Supplements GUIDE.md §7, §12–16, §21, §26–27 with the `systeminformation` API specifics, async/error patterns, and shutdown sequencing GUIDE.md states as decisions but doesn't give at the code level. Read GUIDE.md first.

## systeminformation — exact calls and types

The package ships its own TypeScript definitions (no `@types/systeminformation` needed) under the `Systeminformation` namespace. Import pattern:

```ts
import si from "systeminformation";
import type { Systeminformation } from "systeminformation";

const load: Systeminformation.CurrentLoadData = await si.currentLoad();
const mem: Systeminformation.MemData = await si.mem();
const disks: Systeminformation.FsSizeData[] = await si.fsSize();
```

All three are async (Promise-based) — do not use the callback-style overloads some older `systeminformation` docs show, they're legacy compatibility, not the pattern this project uses.

### Cost/latency characteristics per call (this affects sampling interval choices)

- `si.currentLoad()` and `si.mem()` read from `/proc/stat` and `/proc/meminfo` on Linux (cheap, no subprocess spawn) — sub-millisecond typically.
- `si.fsSize()` is heavier: on Linux it commonly shells out to `df` via a child process; on Windows it uses WMIC/PowerShell, which is noticeably slower (can be tens of milliseconds, sometimes more on a loaded system). This is why the 1000ms floor in GUIDE §15 is a *minimum*, not a target — the default 2000ms interval exists partly to give the disk read comfortable headroom. Don't lower the default without testing actual `fsSize()` latency on the target OS first.
- In containers, `fsSize()`'s numbers reflect the container's mounted filesystem view, which may not match host-level cgroup quotas — not a concern for this project's single-host, non-containerized default target (§3 non-goals), but worth knowing if this ever gets dockerized.

## CPU calculation (§12) — why the "first call" caveat is real

`currentLoad.currentLoad` is computed by the library as a delta between two internal readings of cumulative CPU tick counters. The very first call after the process starts has no prior reading to diff against and will return an inaccurate value (often `0`). Do not add special-case code to "fix" this — it is expected to self-correct by the second sampler tick, which is why GUIDE §12 says this is acceptable as-is. Do not call `si.currentLoad()` faster than once per second; sub-second diffs are noisy because so few ticks have elapsed between reads.

## RAM calculation (§13)

Use `mem.available`, not `mem.free`. `available` already accounts for reclaimable page cache/buffers; `mem.total - mem.available` is the "used" number GUIDE §13 specifies. Don't be tempted to use `mem.active` instead — that excludes buffers/cache entirely and under-counts differently than `free` over-counts; `available` is the one the kernel itself considers a fair "usable" baseline.

## Disk calculation (§14)

`fsSize()` returns an array; find the root entry (`mount === "/"` on Linux/macOS) or the Windows-drive match. Use the `use` field directly for the percentage — it's already computed by the OS/library and can diverge slightly from a naive `used/size` calculation due to filesystem-reserved blocks (e.g. ext4's reserved 5% for root). Recomputing it yourself would produce a number that doesn't match what `df` reports, which is confusing to debug later.

## Async handling — Promise.allSettled pattern

```ts
const [cpuResult, memResult, diskResult] = await Promise.allSettled([
  si.currentLoad(),
  si.mem(),
  si.fsSize(),
]);
```

Each result is a discriminated union: `{ status: "fulfilled", value: T } | { status: "rejected", reason: unknown }`. `Promise.allSettled` itself never rejects — you must narrow each result with `.status === "fulfilled"` before touching `.value`. This is the mechanism behind GUIDE §16's per-section fallback: if `memResult.status === "rejected"`, substitute the last known good `RamMetrics` for that section only, and log at `warn`.

## Error handling — sanitizing before it reaches a client or a log line that might be shipped elsewhere

```ts
function toMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}
```

Never pass a raw `Error` object or its `.stack` into a `system:error` payload or a REST 500 body (§16, §27) — always reduce it to a plain string first. This also avoids JSON serialization surprises (some error-like objects have circular references or non-enumerable properties that don't survive `JSON.stringify` the way you'd expect).

## Graceful shutdown — exact sequence

```ts
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

async function shutdown() {
  logger.info("shutting down");
  stopSampler(samplerHandle);   // realtime-owned function; clears the setInterval
  io.close(() => {              // NOT httpServer.close() — see docs/architecture.md
    logger.info("shutdown complete");
    process.exit(0);
  });
}
```

`io.close()` (Socket.IO's own close, not the bare `http.Server`'s) disconnects all connected WebSocket clients *and* closes the underlying HTTP server in one call — calling `httpServer.close()` directly only stops new connections and can leave the process hanging on already-open WebSocket connections. Since `index.ts` constructs `io`, it already has the reference; no dependency on realtime's internals beyond the `stopSampler(handle)` contract already defined in `agents/backend.md`/`agents/realtime.md`.

Also add a process-level safety net (not primary error handling, just a last resort — §16):

```ts
process.on("unhandledRejection", (reason) => {
  logger.error("unhandled rejection", toMessage(reason));
});
```

## Sampler concurrency note

`readMetrics()` should be safe to call again even if a previous call hasn't resolved yet (no shared mutable state inside `systemMonitor.ts` beyond what each call constructs fresh). This matters because the sampler loop (realtime-owned) may choose to guard against overlapping ticks if a `fsSize()` call ever stalls past the interval — that guard lives in the sampler, not here, but only works correctly if `readMetrics()` itself has no internal state that a second concurrent call could corrupt. Keep it that way.
