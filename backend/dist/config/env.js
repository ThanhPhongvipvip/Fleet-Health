import dotenv from 'dotenv';
dotenv.config();
const MINIMUM_SAMPLE_INTERVAL_MS = 1000;
function getEnv(key, defaultValue) {
    const value = process.env[key];
    if (!value && defaultValue === undefined) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value || defaultValue;
}
function getNumber(key, defaultValue) {
    const value = process.env[key];
    if (value === undefined)
        return defaultValue;
    const parsed = parseInt(value, 10);
    if (isNaN(parsed)) {
        throw new Error(`Invalid number for ${key}: ${value}`);
    }
    return parsed;
}
const sampleIntervalMs = getNumber('SAMPLE_INTERVAL_MS', 2000);
if (sampleIntervalMs < MINIMUM_SAMPLE_INTERVAL_MS) {
    console.warn(`SAMPLE_INTERVAL_MS (${sampleIntervalMs}ms) is below minimum (${MINIMUM_SAMPLE_INTERVAL_MS}ms). ` +
        `Using minimum to avoid CPU delta inaccuracy.`);
}
export const config = {
    port: getNumber('PORT', 4000),
    nodeEnv: getEnv('NODE_ENV', 'development'),
    frontendOrigin: getEnv('FRONTEND_ORIGIN', 'http://localhost:5173'),
    sampleIntervalMs: Math.max(sampleIntervalMs, MINIMUM_SAMPLE_INTERVAL_MS),
    logLevel: getEnv('LOG_LEVEL', 'info'),
};
//# sourceMappingURL=env.js.map