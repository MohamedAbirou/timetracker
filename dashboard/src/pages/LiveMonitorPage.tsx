import { ActivityBadge } from "@/components/ui/ActivityBadge";
import { PageHeader } from "@/components/ui/PageHeader";
import UpgradeBanner from "@/components/ui/UpgradeBanner";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { usePlanFeatures } from "@/hooks/usePlanFeatures";
import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/displayTime";
import {
  Clock,
  Monitor,
  Pause,
  Radio,
  Search,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

type StatusFilter = "all" | "active" | "paused" | "offline";

const INITIAL_COUNT = 24;
const LOAD_MORE_COUNT = 16;

export default function LiveMonitorPage() {
  // const { hasFeature, isLoading: featuresLoading } = usePlanFeatures();
  // TEST: feature gate bypassed
  // if (!featuresLoading && !hasFeature("liveMonitor")) {
  //   return <UpgradeBanner feature="liveMonitor" featureLabel="Live Monitor" />;
  // }
  const navigate = useNavigate();
  const { data: employees, isLoading } = useEmployeesOverview();
  const { isAdminUser } = useAuthStore();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [visibleCount, setVisibleCount] = useState(INITIAL_COUNT);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    if (!employees) return [];
    let result = [...employees];

    // Search filter
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.fullName.toLowerCase().includes(q) ||
          e.jobTitle?.toLowerCase().includes(q),
      );
    }

    // Status filter
    if (statusFilter !== "all") {
      result = result.filter((e) => {
        if (statusFilter === "active")
          return e.isCheckedIn && !e.isCurrentlyPaused;
        if (statusFilter === "paused")
          return e.isCheckedIn && e.isCurrentlyPaused;
        if (statusFilter === "offline") return !e.isCheckedIn;
        return true;
      });
    }

    // Sort: active first, then paused, then offline; within each group by activity %
    return result.sort((a, b) => {
      const aScore = a.isCheckedIn ? (a.isCurrentlyPaused ? 1 : 2) : 0;
      const bScore = b.isCheckedIn ? (b.isCurrentlyPaused ? 1 : 2) : 0;
      if (aScore !== bScore) return bScore - aScore;
      return b.avgActivityPercent - a.avgActivityPercent;
    });
  }, [employees, search, statusFilter]);

  const counts = useMemo(() => {
    if (!employees) return { active: 0, paused: 0, offline: 0, total: 0 };
    return {
      active: employees.filter((e) => e.isCheckedIn && !e.isCurrentlyPaused)
        .length,
      paused: employees.filter((e) => e.isCheckedIn && e.isCurrentlyPaused)
        .length,
      offline: employees.filter((e) => !e.isCheckedIn).length,
      total: employees.length,
    };
  }, [employees]);

  const filters: {
    key: StatusFilter;
    label: string;
    count: number;
    color: string;
  }[] = [
    {
      key: "all",
      label: "All",
      count: counts.total,
      color: "text-text-secondary",
    },
    {
      key: "active",
      label: "Active",
      count: counts.active,
      color: "text-signal-success",
    },
    {
      key: "paused",
      label: "Paused",
      count: counts.paused,
      color: "text-signal-warning",
    },
    {
      key: "offline",
      label: "Offline",
      count: counts.offline,
      color: "text-text-muted",
    },
  ];

  // Reset visible count when filters change
  useEffect(() => {
    setVisibleCount(INITIAL_COUNT);
  }, [search, statusFilter]);

  // Progressive loading: load more when sentinel is visible
  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const target = entries[0];
      if (target?.isIntersecting) {
        setVisibleCount((prev) =>
          Math.min(prev + LOAD_MORE_COUNT, filtered.length),
        );
      }
    },
    [filtered.length],
  );

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(handleObserver, {
      rootMargin: "200px",
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [handleObserver]);

  const visibleEmployees = filtered.slice(0, visibleCount);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Live Monitor"
          description={`${counts.active} active · ${counts.paused} paused · ${counts.offline} offline`}
        />
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-2 animate-pulse rounded-full bg-signal-success" />
          <span className="text-xs font-medium text-signal-success">
            Live — updates every 60s
          </span>
        </div>
      </div>

      {/* Search + Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employees..."
            className="w-full rounded-lg border border-border bg-surface-overlay py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
          />
        </div>
        <div className="flex gap-1">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                statusFilter === f.key
                  ? "bg-brand-primary/10 text-brand-primary"
                  : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
              )}
            >
              {f.label}
              <span className="rounded-full bg-surface-overlay px-1.5 py-0.5 text-[10px] ring-1 ring-border">
                {f.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card animate-pulse p-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-surface-hover" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-28 rounded bg-surface-hover" />
                  <div className="h-3 w-20 rounded bg-surface-hover" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty */}
      {!isLoading && filtered.length === 0 && (
        <div className="py-16 text-center">
          <Radio className="mx-auto h-12 w-12 text-text-muted mb-3" />
          <p className="text-sm font-medium text-text-secondary">
            No employees match your filter
          </p>
          <p className="text-xs text-text-muted mt-1">
            Try adjusting your search or status filter.
          </p>
        </div>
      )}

      {/* Employee grid */}
      {!isLoading && filtered.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleEmployees.map((emp) => {
            const status = emp.isCheckedIn
              ? emp.isCurrentlyPaused
                ? "paused"
                : "active"
              : "offline";
            const borderColor =
              status === "active"
                ? "hover:border-signal-success/50"
                : status === "paused"
                  ? "hover:border-signal-warning/50"
                  : "hover:border-border";

            return (
              <button
                key={emp.id}
                onClick={() => {
                  navigate(
                    isAdminUser()
                      ? `/admin/employees/${emp.id}`
                      : `/employees/${emp.id}`,
                  );
                }}
                className={cn(
                  "card p-4 text-left transition-all",
                  borderColor,
                  status === "offline" && "opacity-60",
                )}
              >
                {/* Header */}
                <div className="flex items-center gap-3 mb-3">
                  <div className="relative">
                    <UserAvatar
                      name={emp.fullName}
                      isCheckedIn={emp.isCheckedIn}
                      isCurrentlyPaused={emp.isCurrentlyPaused}
                      size="md"
                    />
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface-card",
                        status === "active" && "bg-signal-success",
                        status === "paused" && "bg-signal-warning",
                        status === "offline" && "bg-text-muted",
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {emp.fullName}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      {emp.jobTitle || "—"}
                    </p>
                  </div>
                  <ActivityBadge percent={emp.avgActivityPercent} />
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-md bg-surface-overlay p-2 text-center">
                    <Clock className="mx-auto h-3 w-3 text-brand-primary mb-0.5" />
                    <p className="text-xs font-semibold text-text-primary">
                      {formatDuration(emp.totalWorkedSeconds)}
                    </p>
                    <p className="text-[9px] text-text-muted">Worked</p>
                  </div>
                  <div className="rounded-md bg-surface-overlay p-2 text-center">
                    <Pause className="mx-auto h-3 w-3 text-signal-warning mb-0.5" />
                    <p className="text-xs font-semibold text-text-primary">
                      {formatDuration(emp.totalPausedSeconds)}
                    </p>
                    <p className="text-[9px] text-text-muted">Paused</p>
                  </div>
                  <div className="rounded-md bg-surface-overlay p-2 text-center">
                    <Monitor className="mx-auto h-3 w-3 text-brand-accent mb-0.5" />
                    <p className="text-xs font-semibold text-text-primary">
                      {emp.eventCount}
                    </p>
                    <p className="text-[9px] text-text-muted">Screens</p>
                  </div>
                </div>

                {/* Status bar */}
                <div className="mt-3 flex items-center gap-2">
                  {status === "active" ? (
                    <Wifi className="h-3 w-3 text-signal-success" />
                  ) : status === "paused" ? (
                    <Pause className="h-3 w-3 text-signal-warning" />
                  ) : (
                    <WifiOff className="h-3 w-3 text-text-muted" />
                  )}
                  <span
                    className={cn(
                      "text-[10px] font-medium capitalize",
                      status === "active" && "text-signal-success",
                      status === "paused" && "text-signal-warning",
                      status === "offline" && "text-text-muted",
                    )}
                  >
                    {status}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Progressive load sentinel */}
      {!isLoading && visibleCount < filtered.length && (
        <div ref={sentinelRef} className="flex justify-center py-4">
          <span className="text-xs text-text-muted">
            Showing {visibleCount} of {filtered.length} employees…
          </span>
        </div>
      )}
    </div>
  );
}
