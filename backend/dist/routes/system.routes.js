import { Router } from 'express';
import { readMetrics } from '../services/systemMonitor.js';
import { logger } from '../logger.js';
export function createSystemRoutes() {
    const router = Router();
    router.get('/health', (_req, res) => {
        res.json({ status: 'ok', uptimeSeconds: process.uptime() });
    });
    router.get('/system/snapshot', async (req, res) => {
        try {
            const metrics = await readMetrics();
            res.json(metrics);
        }
        catch (error) {
            logger.error(`GET /api/system/snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
            res.status(500).json({
                message: 'Failed to read system metrics',
                timestamp: new Date().toISOString(),
            });
        }
    });
    return router;
}
//# sourceMappingURL=system.routes.js.map