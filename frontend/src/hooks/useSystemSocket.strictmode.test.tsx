import { describe, it, expect, afterEach, vi } from 'vitest';
import { StrictMode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { createServer } from 'http';
import type { Server as HttpServer } from 'http';
import type { AddressInfo } from 'net';
import { Server as SocketIOServer } from 'socket.io';
import type { MetricsPayload } from '../types/metrics';

// Real ephemeral socket.io server + the real, unmocked hook, rendered under
// React.StrictMode. This deliberately avoids mocking socket.io-client: the
// real library's Manager/namespace caching (repeated io(url) calls against
// the same URL can share an underlying connection) is exactly the kind of
// behavior a hand-rolled mock would fail to reproduce, and it's the real
// behavior docs/realtime.md's cleanup requirements are guarding against.
//
// The hook reads `import.meta.env.VITE_SOCKET_URL` into a module-scope
// const at import time, so each test stubs the env var and re-imports the
// module fresh (vi.resetModules) rather than mutating the URL after import.

function makePayload(cpuUsage: number): MetricsPayload {
  return {
    timestamp: new Date().toISOString(),
    cpu: { usagePercent: cpuUsage, coreCount: 4, perCoreUsagePercent: [] },
    ram: { usagePercent: 10, usedBytes: 1, totalBytes: 2 },
    disk: { usagePercent: 10, usedBytes: 1, totalBytes: 2, mount: '/' },
  };
}

describe('useSystemSocket under React.StrictMode', () => {
  let httpServer: HttpServer;
  let io: SocketIOServer;

  afterEach(async () => {
    if (io) {
      await new Promise<void>((resolve) => io.close(() => resolve()));
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('does not leak a duplicate connection or double-append history across the dev double-mount', async () => {
    httpServer = createServer();
    io = new SocketIOServer(httpServer, { cors: { origin: '*' } });

    io.on('connection', (socket) => {
      socket.emit('system:metrics', makePayload(1));
    });

    await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
    const port = (httpServer.address() as AddressInfo).port;

    vi.stubEnv('VITE_SOCKET_URL', `http://localhost:${port}`);
    vi.resetModules();
    const { useSystemSocket } = await import('./useSystemSocket');

    const { result, unmount } = renderHook(() => useSystemSocket(), {
      wrapper: StrictMode,
    });

    await waitFor(() => expect(result.current.status).toBe('connected'));

    // StrictMode's mount -> cleanup -> mount should leave exactly ONE live
    // socket connected server-side, not two (which would indicate the first
    // mount's socket was never actually disconnected during the dev
    // double-invoke).
    await waitFor(() => expect(io.sockets.sockets.size).toBe(1));

    let broadcastCount = 0;
    const broadcastInterval = setInterval(() => {
      broadcastCount++;
      io.emit('system:metrics', makePayload(2 + broadcastCount));
    }, 20);

    await waitFor(() =>
      expect(result.current.history.cpu.length).toBeGreaterThanOrEqual(4)
    );
    clearInterval(broadcastInterval);

    // Every appended point has a distinct value (values are
    // monotonically increasing in this test) — if a second, leaked
    // listener set were also appending, we'd see each broadcast value
    // appear twice in a row.
    const values = result.current.history.cpu.map((p) => p.value);
    const uniqueValues = new Set(values);
    expect(uniqueValues.size).toBe(values.length);

    unmount();

    // Cleanup on unmount actually disconnects — server-side count drops to 0.
    await waitFor(() => expect(io.sockets.sockets.size).toBe(0));
  });
});
