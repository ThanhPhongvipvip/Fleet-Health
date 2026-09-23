import { Router, Request, Response } from 'express';
import { readMetrics } from '../services/systemMonitor.js';
import { logger } from '../logger.js';

export function createSystemRoutes(): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', uptimeSeconds: process.uptime() });
  });

  router.get('/system/snapshot', async (req: Request, res: Response) => {
    try {
      const metrics = await readMetrics();
      res.json(metrics);
    } catch (error) {
      logger.error(`GET /api/system/snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
      res.status(500).json({
        message: 'Failed to read system metrics',
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
