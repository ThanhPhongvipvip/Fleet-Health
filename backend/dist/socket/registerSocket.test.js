import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { registerSocket, startSampler, stopSampler } from './registerSocket.js';
vi.mock('systeminformation', () => ({
    default: {
        currentLoad: vi.fn(),
        mem: vi.fn(),
        fsSize: vi.fn(),
    },
}));
import si from 'systeminformation';
function mockHealthySources() {
    vi.mocked(si.currentLoad).mockResolvedValue({
        currentLoad: 12.3,
        cpus: [{ load: 10 }, { load: 15 }],
    });
    vi.mocked(si.mem).mockResolvedValue({
        total: 16000000000,
        available: 12000000000,
    });
    vi.mocked(si.fsSize).mockResolvedValue([
        { mount: '/', size: 1000000000000, used: 200000000000, use: 20 },
    ]);
}
describe('registerSocket + startSampler (integration)', () => {
    let httpServer;
    let io;
    let port;
    let samplerHandle;
    beforeEach(async () => {
        vi.clearAllMocks();
        mockHealthySources();
        httpServer = createServer();
        io = new SocketIOServer(httpServer, {
            cors: { origin: '*', methods: ['GET', 'POST'] },
        });
        registerSocket(io);
        await new Promise((resolve) => {
            httpServer.listen(0, () => resolve());
        });
        port = httpServer.address().port;
    });
    afterEach(async () => {
        if (samplerHandle)
            stopSampler(samplerHandle);
        await new Promise((resolve) => io.close(() => resolve()));
    });
    it('broadcasts system:metrics to a connected client within intervalMs * 2', async () => {
        samplerHandle = startSampler(io, 50);
        const client = ioClient(`http://localhost:${port}`);
        const payload = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('timed out waiting for system:metrics')), 2000);
            client.once('system:metrics', (data) => {
                clearTimeout(timeout);
                resolve(data);
            });
        });
        expect(payload).toHaveProperty('cpu');
        expect(payload).toHaveProperty('ram');
        expect(payload).toHaveProperty('disk');
        expect(payload.cpu.usagePercent).toBe(12.3);
        client.close();
    });
    it('sends the last known payload immediately to a newly-connected client', async () => {
        samplerHandle = startSampler(io, 50);
        const firstClient = ioClient(`http://localhost:${port}`);
        await new Promise((resolve) => {
            firstClient.once('system:metrics', () => resolve());
        });
        firstClient.close();
        const secondClient = ioClient(`http://localhost:${port}`);
        const receivedImmediately = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('did not receive immediate payload')), 500);
            secondClient.once('system:metrics', (data) => {
                clearTimeout(timeout);
                resolve(data);
            });
        });
        expect(receivedImmediately).toHaveProperty('cpu');
        secondClient.close();
    });
    it('does not create duplicate listeners across multiple connect/disconnect cycles', async () => {
        samplerHandle = startSampler(io, 1000);
        for (let i = 0; i < 5; i++) {
            const client = ioClient(`http://localhost:${port}`);
            await new Promise((resolve) => client.once('connect', () => resolve()));
            client.close();
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(io.sockets.sockets.size).toBe(0);
    });
    it('emits system:error when all metric sources fail on a tick', async () => {
        vi.mocked(si.currentLoad).mockRejectedValue(new Error('cpu down'));
        vi.mocked(si.mem).mockRejectedValue(new Error('ram down'));
        vi.mocked(si.fsSize).mockRejectedValue(new Error('disk down'));
        samplerHandle = startSampler(io, 50);
        const client = ioClient(`http://localhost:${port}`);
        const errorPayload = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('timed out waiting for system:error')), 2000);
            client.once('system:error', (data) => {
                clearTimeout(timeout);
                resolve(data);
            });
        });
        expect(errorPayload).toHaveProperty('message');
        expect(errorPayload).toHaveProperty('timestamp');
        expect(errorPayload).not.toHaveProperty('cpu');
        client.close();
    });
});
//# sourceMappingURL=registerSocket.test.js.map