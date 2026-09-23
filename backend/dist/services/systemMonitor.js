import si from 'systeminformation';
import { logger } from '../logger.js';
function toMessage(reason) {
    return reason instanceof Error ? reason.message : String(reason);
}
export async function readMetrics() {
    const results = await Promise.allSettled([
        si.currentLoad(),
        si.mem(),
        si.fsSize(),
    ]);
    const cpuResult = results[0];
    const ramResult = results[1];
    const diskResult = results[2];
    const cpuSuccess = cpuResult.status === 'fulfilled';
    const ramSuccess = ramResult.status === 'fulfilled';
    const diskSuccess = diskResult.status === 'fulfilled';
    if (!cpuSuccess && !ramSuccess && !diskSuccess) {
        const timestamp = new Date().toISOString();
        logger.error('All metric sources failed');
        return {
            message: 'Unable to read system metrics',
            timestamp,
        };
    }
    const timestamp = new Date().toISOString();
    let cpu = {
        usagePercent: 0,
        coreCount: 0,
        perCoreUsagePercent: [],
    };
    if (cpuSuccess) {
        const data = cpuResult.value;
        if (data != null) {
            cpu.usagePercent = Math.round(data.currentLoad * 10) / 10;
            cpu.coreCount = (data.cpus || []).length || 1;
            cpu.perCoreUsagePercent = (data.cpus || []).map((c) => Math.round(c.load * 10) / 10);
        }
        else {
            logger.warn('CPU metrics resolved with null/invalid data');
        }
    }
    else {
        logger.warn(`CPU metrics failed: ${toMessage(cpuResult.reason)}`);
    }
    let ram = {
        usagePercent: 0,
        usedBytes: 0,
        totalBytes: 0,
    };
    if (ramSuccess) {
        const data = ramResult.value;
        if (data != null) {
            ram.totalBytes = data.total || 0;
            ram.usedBytes = ram.totalBytes - (data.available || 0);
            ram.usagePercent = ram.totalBytes > 0
                ? Math.round((ram.usedBytes / ram.totalBytes) * 1000) / 10
                : 0;
        }
        else {
            logger.warn('RAM metrics resolved with null/invalid data');
        }
    }
    else {
        logger.warn(`RAM metrics failed: ${toMessage(ramResult.reason)}`);
    }
    let disk = {
        usagePercent: 0,
        usedBytes: 0,
        totalBytes: 0,
        mount: '',
    };
    if (diskSuccess) {
        const data = diskResult.value;
        if (Array.isArray(data) && data.length > 0) {
            const root = data.find((fs) => fs.mount === '/');
            const target = root ||
                data.reduce((largest, fs) => (fs.size > largest.size ? fs : largest));
            disk.mount = target.mount || '/';
            disk.totalBytes = target.size || 0;
            disk.usedBytes = target.used || 0;
            disk.usagePercent =
                target.use !== undefined ? Math.round(target.use * 10) / 10 : 0;
        }
    }
    else {
        logger.warn(`Disk metrics failed: ${toMessage(diskResult.reason)}`);
    }
    return {
        timestamp,
        cpu,
        ram,
        disk,
    };
}
//# sourceMappingURL=systemMonitor.js.map