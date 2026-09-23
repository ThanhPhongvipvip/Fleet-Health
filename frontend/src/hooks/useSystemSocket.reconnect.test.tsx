import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createServer } from 'http';
import type { Server as HttpServer } from 'http';
import type { AddressInfo } from 'net';
import { Server as SocketIOServer } from 'socket.io';
import type { MetricsPayload } from '../types/metrics';

function makePayload(cpuUsage: number): MetricsPayload {
  return {
    timestamp: new Date().toISOString(),
    cpu: { usagePercent: cpuUsage, coreCount: 4, perCoreUsagePercent: [] },
    ram: { usagePercent: 10, usedBytes: 1, totalBytes: 2 },
    disk: { usagePercent: 10, usedBytes: 1, totalBytes: 2, mount: '/' },
  };
}

async function reserveFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, () => resolve()));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

function startServerOnPort(port: number): {
  httpServer: HttpServer;
  io: SocketIOServer;
  ready: Promise<void>;
} {
  const httpServer = createServer();
  const io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
  io.on('connection', (socket) => {
    socket.emit('system:metrics', makePayload(1));
  });
  const ready = new Promise<void>((resolve) => httpServer.listen(port, () => resolve()));
  return { httpServer, io, ready };
}

describe('useSystemSocket connection lifecycle', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('scenario 3: shows an error state when the backend is unavailable at startup, then connects once it becomes available', async () => {
    const port = await reserveFreePort();

    vi.stubEnv('VITE_SOCKET_URL', `http://localhost:${port}`);
    vi.resetModules();
    const { useSystemSocket } = await import('./useSystemSocket');

    // Render with NOTHING listening on `port` yet.
    const { result } = renderHook(() => useSystemSocket());

    await waitFor(() => expect(result.current.status).toBe('error'), {
      timeout: 5000,
    });
    expect(result.current.lastError).toBeTruthy();
    expect(result.current.latest).toBeNull();

    // Now bring the backend up on the exact port the hook is already
    // (repeatedly, per reconnectionAttempts: Infinity) trying to reach.
    const { httpServer, io, ready } = startServerOnPort(port);
    await ready;

    try {
      await waitFor(() => expect(result.current.status).toBe('connected'), {
        timeout: 10000,
      });
      await waitFor(() => expect(result.current.latest).not.toBeNull());
      expect(result.current.latest?.cpu.usagePercent).toBe(1);
    } finally {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });

  it('scenario 4: on mid-session disconnect the UI freezes last data, then resumes metrics after reconnect with no duplicate stream', async () => {
    const port = await reserveFreePort();
    let { httpServer, io, ready } = startServerOnPort(port);
    await ready;

    vi.stubEnv('VITE_SOCKET_URL', `http://localhost:${port}`);
    vi.resetModules();
    const { useSystemSocket } = await import('./useSystemSocket');

    const { result } = renderHook(() => useSystemSocket());

    await waitFor(() => expect(result.current.status).toBe('connected'));
    await waitFor(() => expect(result.current.latest).not.toBeNull());

    const preDisconnectValue = result.current.latest!.cpu.usagePercent;
    const preDisconnectHistoryLength = result.current.history.cpu.length;

    // Kill the server out from under the connected client.
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    await waitFor(() => expect(result.current.status).toBe('disconnected'), {
      timeout: 5000,
    });

    // Frozen, not blanked (§17): latest/history must survive the drop.
    expect(result.current.latest?.cpu.usagePercent).toBe(preDisconnectValue);
    expect(result.current.history.cpu.length).toBe(preDisconnectHistoryLength);

    // Restart a server on the SAME port.
    const restarted = startServerOnPort(port);
    await restarted.ready;

    try {
      await waitFor(() => expect(result.current.status).toBe('connected'), {
        timeout: 10000,
      });
      await waitFor(
        () =>
          expect(result.current.history.cpu.length).toBeGreaterThan(
            preDisconnectHistoryLength
          ),
        { timeout: 5000 }
      );

      // No duplicate stream: exactly one new point was appended for the one
      // broadcast the restarted server's connection handler sends, not two.
      expect(result.current.history.cpu.length).toBe(
        preDisconnectHistoryLength + 1
      );
    } finally {
      await new Promise<void>((resolve) => restarted.io.close(() => resolve()));
      await new Promise<void>((resolve) =>
        restarted.httpServer.close(() => resolve())
      );
    }
  });
});
