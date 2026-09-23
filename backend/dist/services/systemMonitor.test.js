import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readMetrics } from './systemMonitor.js';
vi.mock('systeminformation', () => ({
    default: {
        currentLoad: vi.fn(),
        mem: vi.fn(),
        fsSize: vi.fn(),
    },
}));
import si from 'systeminformation';
describe('readMetrics', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });
    it('should return metrics when all sources succeed', async () => {
        vi.mocked(si.currentLoad).mockResolvedValueOnce({
            currentLoad: 45.5,
            cores: 8,
            cpus: [
                { load: 40 },
                { load: 50 },
                { load: 45 },
                { load: 46 },
                { load: 44 },
                { load: 48 },
                { load: 45 },
                { load: 47 },
            ],
        });
        vi.mocked(si.mem).mockResolvedValueOnce({
            total: 16000000000,
            available: 8000000000,
        });
        vi.mocked(si.fsSize).mockResolvedValueOnce([
            {
                mount: '/',
                size: 1000000000000,
                used: 500000000000,
                use: 50,
            },
        ]);
        const result = await readMetrics();
        expect(result).toHaveProperty('timestamp');
        expect(result).toHaveProperty('cpu');
        expect(result).toHaveProperty('ram');
        expect(result).toHaveProperty('disk');
        const metrics = result;
        expect(metrics.cpu.usagePercent).toBe(45.5);
        expect(metrics.cpu.coreCount).toBe(8);
        expect(metrics.ram.usagePercent).toBe(50);
        expect(metrics.ram.usedBytes).toBe(8000000000);
        expect(metrics.disk.usagePercent).toBe(50);
        expect(metrics.disk.mount).toBe('/');
    });
    it('should handle partial failure (CPU fails, RAM/Disk succeed)', async () => {
        vi.mocked(si.currentLoad).mockRejectedValueOnce(new Error('CPU error'));
        vi.mocked(si.mem).mockResolvedValueOnce({
            total: 16000000000,
            available: 8000000000,
        });
        vi.mocked(si.fsSize).mockResolvedValueOnce([
            {
                mount: '/',
                size: 1000000000000,
                used: 500000000000,
                use: 50,
            },
        ]);
        const result = await readMetrics();
        expect(result).toHaveProperty('timestamp');
        expect(result).toHaveProperty('cpu');
        expect(result).toHaveProperty('ram');
        expect(result).toHaveProperty('disk');
        const metrics = result;
        expect(metrics.cpu.usagePercent).toBe(0);
        expect(metrics.ram.usagePercent).toBe(50);
        expect(metrics.disk.usagePercent).toBe(50);
    });
    it('should return error payload when all sources fail', async () => {
        vi.mocked(si.currentLoad).mockRejectedValueOnce(new Error('CPU error'));
        vi.mocked(si.mem).mockRejectedValueOnce(new Error('RAM error'));
        vi.mocked(si.fsSize).mockRejectedValueOnce(new Error('Disk error'));
        const result = await readMetrics();
        expect(result).toHaveProperty('message');
        expect(result).toHaveProperty('timestamp');
        expect(result).not.toHaveProperty('cpu');
    });
    // --- Phase 6/8: malformed/invalid response shapes (distinct from rejection) ---
    //
    // These tests document ACTUAL behavior of the current implementation. The
    // null-resolution cases were defects identified in Phase 6 (readMetrics()
    // rejected entirely, discarding valid sections) and fixed in Phase 8 per
    // GUIDE.md §16: a null-valued fulfillment is now treated like a soft
    // per-section failure (zeroed defaults, logged warning), not a hard
    // rejection of the whole tick.
    describe('malformed responses', () => {
        it('CPU: {} (missing currentLoad/cpus) resolves without throwing, but produces NaN in the payload', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({});
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/', size: 1000000000000, used: 500000000000, use: 50 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            // Documents current (defective) behavior: usagePercent is NaN, not a
            // safe fallback value, when the mocked source resolves with a shape
            // missing the fields readMetrics() expects.
            expect(Number.isNaN(metrics.cpu.usagePercent)).toBe(true);
            // RAM/Disk are unaffected by CPU's malformed shape.
            expect(metrics.ram.usagePercent).toBe(50);
            expect(metrics.disk.usagePercent).toBe(50);
        });
        it('CPU: null resolution no longer rejects readMetrics() — CPU falls back to zero defaults, RAM/Disk are preserved (Phase 8 fix)', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce(null);
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/', size: 1000000000000, used: 500000000000, use: 50 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics).toHaveProperty('cpu');
            expect(metrics.cpu.usagePercent).toBe(0);
            expect(metrics.cpu.coreCount).toBe(0);
            expect(metrics.cpu.perCoreUsagePercent).toEqual([]);
            // RAM/Disk are unaffected by CPU's null resolution — the tick still
            // emits a normal MetricsPayload per §16, not a rejection.
            expect(metrics.ram.usagePercent).toBe(50);
            expect(metrics.disk.usagePercent).toBe(50);
        });
        it('RAM: {} (missing total/available) resolves without throwing, using safe zero defaults', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce({});
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/', size: 1000000000000, used: 500000000000, use: 50 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics.ram.usagePercent).toBe(0);
            expect(metrics.ram.usedBytes).toBe(0);
            expect(metrics.ram.totalBytes).toBe(0);
            expect(Number.isNaN(metrics.ram.usagePercent)).toBe(false);
        });
        it('RAM: null resolution no longer rejects readMetrics() — RAM falls back to zero defaults, CPU/Disk are preserved (Phase 8 fix)', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce(null);
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/', size: 1000000000000, used: 500000000000, use: 50 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics).toHaveProperty('ram');
            expect(metrics.ram.usagePercent).toBe(0);
            expect(metrics.ram.usedBytes).toBe(0);
            expect(metrics.ram.totalBytes).toBe(0);
            // CPU/Disk are unaffected by RAM's null resolution.
            expect(metrics.cpu.usagePercent).toBe(10);
            expect(metrics.disk.usagePercent).toBe(50);
        });
        it('Disk unavailable: [] falls back to safe zero defaults, not a crash', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            vi.mocked(si.fsSize).mockResolvedValueOnce([]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics.disk.usagePercent).toBe(0);
            expect(metrics.disk.usedBytes).toBe(0);
            expect(metrics.disk.totalBytes).toBe(0);
            expect(metrics.disk.mount).toBe('');
        });
        it('Disk: no entry with mount === "/" falls back to the LARGEST-size entry, not the first (Phase 8 fix, per §14)', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            // First entry is the smallest; second entry is the largest. GUIDE.md
            // §14 specifies falling back to the largest-size entry when no exact
            // "/" match exists.
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/data', size: 500, used: 100, use: 20 },
                { mount: '/home', size: 2000, used: 800, use: 40 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics.disk.mount).toBe('/home');
            expect(metrics.disk.usagePercent).toBe(40);
        });
        it('Disk: fallback still picks the largest entry when the largest is not first in the array', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/home', size: 2000, used: 800, use: 40 },
                { mount: '/data', size: 500, used: 100, use: 20 },
                { mount: '/big', size: 5000, used: 1000, use: 20 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            expect(metrics.disk.mount).toBe('/big');
            expect(metrics.disk.totalBytes).toBe(5000);
        });
        it('Disk: usagePercent is rounded to 1 decimal place on the wire payload (§14)', async () => {
            vi.mocked(si.currentLoad).mockResolvedValueOnce({
                currentLoad: 10,
                cpus: [{ load: 10 }],
            });
            vi.mocked(si.mem).mockResolvedValueOnce({
                total: 16000000000,
                available: 8000000000,
            });
            vi.mocked(si.fsSize).mockResolvedValueOnce([
                { mount: '/', size: 1000000000000, used: 500000000000, use: 47.849 },
            ]);
            const result = await readMetrics();
            const metrics = result;
            // Math.round(47.849 * 10) / 10 === 47.8, not the raw unrounded value.
            expect(metrics.disk.usagePercent).toBe(47.8);
        });
    });
});
//# sourceMappingURL=systemMonitor.test.js.map