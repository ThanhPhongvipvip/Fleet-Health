import { config } from './config/env.js';
const logLevelMap = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
};
const currentLogLevel = logLevelMap[config.logLevel] || logLevelMap.info;
function shouldLog(level) {
    return logLevelMap[level] >= currentLogLevel;
}
export const logger = {
    debug(message, ...args) {
        if (shouldLog('debug')) {
            console.log(`[DEBUG] ${message}`, ...args);
        }
    },
    info(message, ...args) {
        if (shouldLog('info')) {
            console.log(`[INFO] ${message}`, ...args);
        }
    },
    warn(message, ...args) {
        if (shouldLog('warn')) {
            console.warn(`[WARN] ${message}`, ...args);
        }
    },
    error(message, ...args) {
        if (shouldLog('error')) {
            console.error(`[ERROR] ${message}`, ...args);
        }
    },
};
//# sourceMappingURL=logger.js.map