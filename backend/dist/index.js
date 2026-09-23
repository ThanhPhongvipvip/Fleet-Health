import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config/env.js';
import { logger } from './logger.js';
import { createSystemRoutes } from './routes/system.routes.js';
import { registerSocket, startSampler, stopSampler } from './socket/registerSocket.js';
const app = express();
const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
    cors: {
        origin: config.frontendOrigin,
        methods: ['GET', 'POST'],
    },
});
app.use(cors({
    origin: config.frontendOrigin,
    methods: ['GET', 'POST'],
}));
app.use(express.json());
app.use('/api', createSystemRoutes());
registerSocket(io);
let samplerHandle = null;
async function shutdown() {
    logger.info('Shutting down gracefully...');
    if (samplerHandle) {
        stopSampler(samplerHandle);
    }
    return new Promise((resolve) => {
        io.close(() => {
            logger.info('Socket.IO closed');
            resolve();
        });
    });
}
process.on('SIGTERM', async () => {
    await shutdown();
    process.exit(0);
});
process.on('SIGINT', async () => {
    await shutdown();
    process.exit(0);
});
process.on('unhandledRejection', (reason) => {
    logger.error(`Unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`);
});
const server = httpServer.listen(config.port, () => {
    logger.info(`Server running on port ${config.port}`);
    logger.info(`Frontend origin: ${config.frontendOrigin}`);
    logger.info(`Sample interval: ${config.sampleIntervalMs}ms`);
    samplerHandle = startSampler(io, config.sampleIntervalMs);
});
export { app, httpServer, io };
//# sourceMappingURL=index.js.map