import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createServer } from 'http';
import type { Server as HttpServer } from 'http';
import type { AddressInfo } from 'net';
import { Server as SocketIOServer } from 'socket.io';
import type { MetricsPayload } from '../types/metrics';
import { MAX_HISTORY_POINTS } from '../lib/constants';

function makePayload(tick: number): MetricsPayload {
  return {
    timestamp: new Date(2026, 0, 1, 0, 0, tick).toISOString(),
    // Monotonically increasing value so we can verify *which* points survive
    // the trim, not just how many.
    cpu: { usagePercent: tick, coreCount: 4, perCoreUsagePercent: [] },
    ram: { usagePercent: tick, usedBytes: 1, totalBytes: 2 },
    disk: { usagePercent: tick, usedBytes: 1, totalBytes: 2, mount: '/' },
  };
}

describe('useSystemSocket history cap', () => {
  let httpServer: HttpServer;
  let io: SocketIOServer;

  afterEach(async () => {
    if (io) {
      await new Promise<void>((resolve) => io.close(() => resolve()));
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('never exceeds MAX_HISTORY_POINTS after 45+ events, and retains only the most recent points', async () => {
    expect(MAX_HISTORY_POINTS).toBe(30);

    httpServer = createServer();
    io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
    await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
    const port = (httpServer.address() as AddressInfo).port;

    vi.stubEnv('VITE_SOCKET_URL', `http://localhost:${port}`);
    vi.resetModules();
    const { useSystemSocket } = await import('./useSystemSocket');

    const { result } = renderHook(() => useSystemSocket());

    await waitFor(() => expect(result.current.status).toBe('connected'));

    const TOTAL_TICKS = 45;
    let sent = 0;
    const interval = setInterval(() => {
      sent++;
      io.emit('system:metrics', makePayload(sent));
      if (sent >= TOTAL_TICKS) clearInterval(interval);
    }, 10);

    await waitFor(
      () => expect(result.current.history.cpu.length).toBe(MAX_HISTORY_POINTS),
      { timeout: 5000 }
    );

    // Give any straggling in-flight ticks a moment to land, then assert the
    // cap holds steady rather than momentarily hitting 30 and creeping past it.
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(result.current.history.cpu.length).toBe(MAX_HISTORY_POINTS);
    expect(result.current.history.ram.length).toBe(MAX_HISTORY_POINTS);
    expect(result.current.history.disk.length).toBe(MAX_HISTORY_POINTS);

    // Ring-buffer correctness: the retained values must be the most recent
    // MAX_HISTORY_POINTS ticks (highest values), not the first 30 sent.
    const values = result.current.history.cpu.map((p) => p.value);
    const oldestRetained = values[0];
    const newestRetained = values[values.length - 1];

    // TOTAL_TICKS (45) > MAX_HISTORY_POINTS (30), so at least the first
    // (45 - 30) = 15 ticks must have been dropped: the oldest surviving
    // tick number must be > 15.
    expect(oldestRetained).toBeGreaterThan(TOTAL_TICKS - MAX_HISTORY_POINTS);
    // The retained window is exactly MAX_HISTORY_POINTS consecutive tick
    // numbers (proves shift() trims one from the front per append, not a
    // batch trim that could skip values).
    expect(newestRetained - oldestRetained).toBe(MAX_HISTORY_POINTS - 1);
    // And it ends at (or very near) the last tick actually sent — confirms
    // the retained window is the *tail* of the stream, not an arbitrary
    // 30-length slice.
    expect(newestRetained).toBeGreaterThanOrEqual(TOTAL_TICKS - 2);
  });
});
