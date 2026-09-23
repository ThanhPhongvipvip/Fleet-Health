import { Server as SocketIOServer } from 'socket.io';
export declare function registerSocket(io: SocketIOServer): void;
export declare function startSampler(io: SocketIOServer, intervalMs: number): NodeJS.Timeout;
export declare function stopSampler(handle: NodeJS.Timeout): void;
//# sourceMappingURL=registerSocket.d.ts.map