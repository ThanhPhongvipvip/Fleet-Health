export interface CpuMetrics {
    usagePercent: number;
    coreCount: number;
    perCoreUsagePercent: number[];
}
export interface RamMetrics {
    usagePercent: number;
    usedBytes: number;
    totalBytes: number;
}
export interface DiskMetrics {
    usagePercent: number;
    usedBytes: number;
    totalBytes: number;
    mount: string;
}
export interface MetricsPayload {
    timestamp: string;
    cpu: CpuMetrics;
    ram: RamMetrics;
    disk: DiskMetrics;
}
export interface SystemErrorPayload {
    message: string;
    timestamp: string;
}
//# sourceMappingURL=metrics.d.ts.map