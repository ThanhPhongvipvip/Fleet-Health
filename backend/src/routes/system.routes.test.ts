import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import { createServer, get as httpGet } from 'http';
import type { Server as HttpServer } from 'http';
import type { AddressInfo } from 'net';
import { createSystemRoutes } from './system.routes.js';

function getJson(port: number, path: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = httpGet({ hostname: 'localhost', port, path }, (res) => {
      let raw = '';
      res.on('data', (chunk: Buffer) => (raw += chunk));
      res.on('end', () => {
        resolve({ status: res.statusCode as number, body: JSON.parse(raw) });
      });
    });
    req.on('error', reject);
  });
}

describe('GET /api/health', () => {
  let httpServer: HttpServer;
  let port: number;

  beforeEach(async () => {
    const app = express();
    app.use('/api', createSystemRoutes());
    httpServer = createServer(app);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    port = (httpServer.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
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
