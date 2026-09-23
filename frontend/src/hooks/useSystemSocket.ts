import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { MetricsPayload, SystemErrorPayload } from '../types/metrics';
import { MAX_HISTORY_POINTS } from '../lib/constants';

const EVENT_METRICS = 'system:metrics';
const EVENT_ERROR = 'system:error';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';

export type ConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

interface HistoryPoint {
  timestamp: string;
  value: number;
}

interface MetricsHistory {
  cpu: HistoryPoint[];
  ram: HistoryPoint[];
  disk: HistoryPoint[];
}

export interface SystemSocketState {
  status: ConnectionStatus;
  latest: MetricsPayload | null;
  history: MetricsHistory;
  lastError: string | null;
}

function appendPoint(
  prev: HistoryPoint[],
  timestamp: string,
  value: number
): HistoryPoint[] {
  const next = [...prev, { timestamp, value }];
  if (next.length > MAX_HISTORY_POINTS) {
    next.shift();
  }
  return next;
}

export function useSystemSocket(): SystemSocketState {
  const socketRef = useRef<Socket | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [latest, setLatest] = useState<MetricsPayload | null>(null);
  const [history, setHistory] = useState<MetricsHistory>({
    cpu: [],
    ram: [],
    disk: [],
  });
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    });
    socketRef.current = socket;

    const onConnect = () => {
      setStatus('connected');
    };

    const onDisconnect = (reason: Socket.DisconnectReason) => {
      setStatus('disconnected');
      if (reason === 'io server disconnect') {
        socket.connect();
      }
    };

    const onConnectError = (err: Error) => {
      setStatus('error');
      setLastError(err.message);
    };

    const onReconnectAttempt = () => {
      setStatus('reconnecting');
    };

    const onMetrics = (payload: MetricsPayload) => {
      setLatest(payload);
      setLastError(null);
      setHistory((prev) => ({
        cpu: appendPoint(prev.cpu, payload.timestamp, payload.cpu.usagePercent),
        ram: appendPoint(prev.ram, payload.timestamp, payload.ram.usagePercent),
        disk: appendPoint(prev.disk, payload.timestamp, payload.disk.usagePercent),
      }));
    };

    const onSystemError = (payload: SystemErrorPayload) => {
      setLastError(payload.message);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.on(EVENT_METRICS, onMetrics);
    socket.on(EVENT_ERROR, onSystemError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.off(EVENT_METRICS, onMetrics);
      socket.off(EVENT_ERROR, onSystemError);
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  return { status, latest, history, lastError };
}
