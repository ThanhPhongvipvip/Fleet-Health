# Frontend Implementation Notes

Supplements GUIDE.md §8, §18–20 with the React/Recharts/Ant Design implementation details GUIDE.md's decisions depend on but don't spell out at the code level. Read GUIDE.md first — layout and component list are decided there (§20); this file is about *how* to implement them correctly.

## Component architecture — Context + a guarded custom hook

```tsx
const MetricsContext = createContext<SystemSocketState | undefined>(undefined);

export function useMetrics(): SystemSocketState {
  const ctx = useContext(MetricsContext);
  if (!ctx) throw new Error("useMetrics must be used within MetricsProvider");
  return ctx;
}
```

The throw-if-missing guard is not in GUIDE.md explicitly, but it's cheap insurance: without it, a component rendered outside `MetricsProvider` silently gets `undefined` and fails with a confusing "cannot read property of undefined" deep inside a chart, instead of a clear error at the exact point of misuse.

`MetricsProvider` calls `useSystemSocket()` (realtime-owned hook — do not reimplement any part of it here) exactly once and passes the result as the context value. `CpuPanel`/`RamPanel`/`DiskPanel`/`ConnectionBanner` all consume via `useMetrics()`, never by calling `useSystemSocket()` themselves.

## State shape you're consuming (owned by realtime, read-only from here)

```ts
interface SystemSocketState {
  status: "connecting" | "connected" | "reconnecting" | "disconnected" | "error";
  latest: MetricsPayload | null;
  history: {
    cpu: { timestamp: string; value: number }[];
    ram: { timestamp: string; value: number }[];
    disk: { timestamp: string; value: number }[];
  };
  lastError: string | null;
}
```

Treat this as read-only. If a panel seems to need to *modify* this state (e.g. "clear history on some UI action"), that's a feature not in GUIDE.md §2/§3 — don't build it.

## Recharts data structure — the concrete shape

```tsx
<ResponsiveContainer width="100%" height={80}>
  <LineChart data={history.cpu}>
    <XAxis dataKey="timestamp" tickFormatter={formatTime} tick={{ fontSize: 10 }} hide={false} />
    <YAxis domain={[0, 100]} hide />
    <Line type="monotone" dataKey="value" dot={false} isAnimationActive={false} stroke="var(--chart-line)" />
  </LineChart>
</ResponsiveContainer>
```

Notes not in GUIDE.md §19 but needed to implement it correctly:
- `dataKey="timestamp"` on `XAxis` must match the exact property name in the `history.cpu` array's objects — Recharts matches by string key, a mismatch fails silently (empty axis, no error).
- `dot={false}` on `Line` — with a new point arriving every 2s and 30 points on screen, per-point dot markers add visual noise and a small render cost for no benefit; GUIDE §19 doesn't mention this prop explicitly but it's consistent with the "keep redraw cost low" intent in §28.
- `YAxis domain={[0, 100]}` is mandatory per §19 (don't let it auto-scale) — pass the literal array, not a function, since the range never changes.

## Immutable history updates (this logic lives in realtime's hook, not here — documented for context)

The append+trim pattern in GUIDE §19 (`[...prev, point]` then trim) already produces a new array reference each time, which is what React needs to detect the state change and re-render the chart. If you ever see a chart not updating despite new data arriving, the first thing to check is whether somewhere the array was mutated in place (e.g. `.push()` or `.shift()` directly on the previous state array) instead of building a new array — React won't re-render on a same-reference mutation.

## Loading / disconnected / error state derivation

```ts
const isLoading = status !== "error" && latest === null;
const showReconnectBanner = status === "reconnecting" || status === "disconnected";
const showErrorBanner = status === "error" || lastError !== null;
```

- Loading: show a skeleton/spinner in place of the cards, not cards with `0%`/`0 B` — a real `0%` and "we haven't received data yet" look identical to a user unless you distinguish them explicitly.
- Reconnecting/disconnected: `ConnectionBanner` shows; the three cards keep rendering whatever `latest`/`history` last held (§17 — never blank them on disconnect).
- Error: same banner component, different `Alert` variant; also non-blocking, per §16.

## Ant Design specifics used in this project

- `Progress` threshold coloring: either use the `status` prop (`"success" | "exception" | "normal" | "active"`) mapped from the percentage, or pass `strokeColor` directly as a color string computed from the same threshold function GUIDE §20 describes (green `<70`, orange `70–90`, red `>90`). Pick one approach and use it consistently across all three cards — don't mix `status`-based coloring on one card and manual `strokeColor` on another.
- `Statistic`'s `suffix="%"` prop, not a manually concatenated string — keeps consistent typography with Ant Design's built-in formatting.
- `Alert`'s `type` prop values used here: `"warning"` (reconnecting), `"error"` (disconnected/error), and simply not rendering the `Alert` at all when `status === "connected"` — don't render an Alert with `type="success"` for the normal case, GUIDE §20 only calls for a banner in the non-normal states.
- `Row`/`Col` breakpoints: `xs={24} sm={24} md={8}` (or `span={8}` unconditionally plus a `xs={24}` override) gives the desktop 3-column / mobile 1-column layout §20 specifies — verify by actually resizing a browser window or using devtools' responsive mode, not just by reading the JSX.

## Cleanup outside the socket hook

Presentational components in this project (`MetricCard`, `CpuPanel`, `RamPanel`, `DiskPanel`, `ConnectionBanner`) are stateless/pure beyond what `useMetrics()` gives them — they should not need their own `useEffect` cleanup logic. If you find yourself adding a `useEffect` with a cleanup function inside one of these components, stop and check whether that logic actually belongs in the socket hook (realtime-owned) instead — see the Ownership Boundary in `agents/frontend.md`.
