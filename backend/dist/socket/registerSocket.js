import { readMetrics } from '../services/systemMonitor.js';
import { logger } from '../logger.js';
const EVENT_METRICS = 'system:metrics';
const EVENT_ERROR = 'system:error';
let lastKnownPayload = null;
function isMetricsPayload(payload) {
    return 'cpu' in payload;
}
export function registerSocket(io) {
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
export function startSampler(io, intervalMs) {
    const tick = async () => {
        const result = await readMetrics();
        if (isMetricsPayload(result)) {
            lastKnownPayload = result;
            io.emit(EVENT_METRICS, result);
        }
        else {
            io.emit(EVENT_ERROR, result);
        }
    };
    return setInterval(tick, intervalMs);
}
export function stopSampler(handle) {
    clearInterval(handle);
}
//# sourceMappingURL=registerSocket.js.map