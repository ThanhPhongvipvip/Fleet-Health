import { config } from './config/env.js';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const logLevelMap: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLogLevel = logLevelMap[config.logLevel as LogLevel] || logLevelMap.info;

function shouldLog(level: LogLevel): boolean {
  return logLevelMap[level] >= currentLogLevel;
}

export const logger = {
  debug(message: string, ...args: unknown[]) {
    if (shouldLog('debug')) {
      console.log(`[DEBUG] ${message}`, ...args);
    }
  },
  info(message: string, ...args: unknown[]) {
    if (shouldLog('info')) {
      console.log(`[INFO] ${message}`, ...args);
    }
  },
  warn(message: string, ...args: unknown[]) {
    if (shouldLog('warn')) {
      console.warn(`[WARN] ${message}`, ...args);
    }
  },
  error(message: string, ...args: unknown[]) {
    if (shouldLog('error')) {
      console.error(`[ERROR] ${message}`, ...args);
    }
  },
};
