import { Server as SocketIOServer } from 'socket.io';
import { readMetrics } from '../services/systemMonitor.js';
import { MetricsPayload, SystemErrorPayload } from '../types/metrics.js';
import { logger } from '../logger.js';

const EVENT_METRICS = 'system:metrics';
const EVENT_ERROR = 'system:error';

let lastKnownPayload: MetricsPayload | null = null;

function isMetricsPayload(
  payload: MetricsPayload | SystemErrorPayload
): payload is MetricsPayload {
  return 'cpu' in payload;
}

export function registerSocket(io: SocketIOServer): void {
  io.on('connection', (socket) => {
    logger.info(`Client connected: ${socket.id}`);

    if (lastKnownPayload) {
      socket.emit(EVENT_METRICS, lastKnownPayload);
    }

    socket.on('disconnect', (reason) => {
      logger.info(`Client disconnected: ${socket.id}, reason: ${reason}`);
    });
  });
}

export function startSampler(
  io: SocketIOServer,
  intervalMs: number
): NodeJS.Timeout {
  const tick = async () => {
    const result = await readMetrics();

    if (isMetricsPayload(result)) {
      lastKnownPayload = result;
      io.emit(EVENT_METRICS, result);
    } else {
      io.emit(EVENT_ERROR, result);
    }
  };

  return setInterval(tick, intervalMs);
}

export function stopSampler(handle: NodeJS.Timeout): void {
  clearInterval(handle);
}
