import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import { createServer, get as httpGet } from 'http';
import { createSystemRoutes } from './system.routes.js';
function getJson(port, path) {
    return new Promise((resolve, reject) => {
        const req = httpGet({ hostname: 'localhost', port, path }, (res) => {
            let raw = '';
            res.on('data', (chunk) => (raw += chunk));
            res.on('end', () => {
                resolve({ status: res.statusCode, body: JSON.parse(raw) });
            });
        });
        req.on('error', reject);
    });
}
describe('GET /api/health', () => {
    let httpServer;
    let port;
    beforeEach(async () => {
        const app = express();
        app.use('/api', createSystemRoutes());
        httpServer = createServer(app);
        await new Promise((resolve) => httpServer.listen(0, resolve));
        port = httpServer.address().port;
    });
    afterEach(async () => {
        await new Promise((resolve) => httpServer.close(() => resolve()));
    });
    it('returns { status, uptimeSeconds } matching GUIDE.md §21, with no extra fields', async () => {
        const { status, body } = await getJson(port, '/api/health');
        expect(status).toBe(200);
        expect(body.status).toBe('ok');
        expect(typeof body.uptimeSeconds).toBe('number');
        expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
        expect(body).not.toHaveProperty('timestamp');
        expect(Object.keys(body).sort()).toEqual(['status', 'uptimeSeconds']);
    });
});
//# sourceMappingURL=system.routes.test.js.map