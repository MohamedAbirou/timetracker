import { useDevices } from "@/hooks/useDevices";
import { cn } from "@/utils/cn";
import { toDisplayDayjs } from "@/utils/displayTime";
import {
  HardDrive,
  Laptop,
  Monitor,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";

interface DevicesTabProps {
  employeeId: number;
}

function getPlatformIcon(platform: string | null) {
  if (!platform) return HardDrive;
  const p = platform.toLowerCase();
  if (p.includes("win")) return Monitor;
  if (p.includes("mac") || p.includes("darwin")) return Laptop;
  if (p.includes("linux")) return Monitor;
  if (p.includes("android") || p.includes("ios")) return Smartphone;
  return HardDrive;
}

function formatPlatform(platform: string | null) {
  if (!platform) return "Unknown";
  const p = platform.toLowerCase();
  if (p.includes("win32") || p.includes("windows")) return "Windows";
  if (p.includes("darwin") || p.includes("mac")) return "macOS";
  if (p.includes("linux")) return "Linux";
  return platform;
}

function isRecentlyActive(lastSeen: string): boolean {
  const diff = Date.now() - new Date(lastSeen).getTime();
  return diff < 10 * 60 * 1000; // 10 minutes
}

export function DevicesTab({ employeeId }: DevicesTabProps) {
  const { data: devices, isLoading } = useDevices(employeeId);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="animate-pulse rounded-lg border border-border p-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-surface-hover" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-32 rounded bg-surface-hover" />
                <div className="h-3 w-24 rounded bg-surface-hover" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!devices || devices.length === 0) {
    return (
      <div className="py-12 text-center">
        <HardDrive className="mx-auto mb-3 h-10 w-10 text-text-muted" />
        <p className="text-sm font-medium text-text-secondary">
          No devices registered
        </p>
        <p className="mt-1 text-xs text-text-muted">
          This employee hasn't registered any tracking devices yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-text-muted">
          {devices.length} device{devices.length !== 1 ? "s" : ""} registered
        </p>
      </div>

      {devices.map((device) => {
        const Icon = getPlatformIcon(device.platform);
        const active = isRecentlyActive(device.lastSeen);

        return (
          <div
            key={device.id}
            className={cn(
              "rounded-lg border p-4 transition-colors",
              active
                ? "border-signal-success/30 bg-signal-success/5"
                : "border-border bg-surface-overlay",
            )}
          >
            <div className="flex items-start gap-4">
              <div
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-lg",
                  active ? "bg-signal-success/10" : "bg-surface-hover",
                )}
              >
                <Icon
                  className={cn(
                    "h-5 w-5",
                    active ? "text-signal-success" : "text-text-muted",
                  )}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-text-primary truncate">
                    {device.hostname || "Unknown Device"}
                  </p>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                      active
                        ? "bg-signal-success/10 text-signal-success"
                        : "bg-surface-hover text-text-muted",
                    )}
                  >
                    {active ? (
                      <Wifi className="h-2.5 w-2.5" />
                    ) : (
                      <WifiOff className="h-2.5 w-2.5" />
                    )}
                    {active ? "Online" : "Offline"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                  <span>Platform: {formatPlatform(device.platform)}</span>
                  <span>
                    First seen:{" "}
                    {toDisplayDayjs(device.firstSeen).format("MMM D, YYYY")}
                  </span>
                  <span>
                    Last active:{" "}
                    {toDisplayDayjs(device.lastSeen).format(
                      "MMM D, YYYY HH:mm",
                    )}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-text-muted">
                  ID: {device.deviceId.slice(0, 16)}...
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
