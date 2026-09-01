import { ActivityHeatmapChart } from "@/components/charts/ActivityHeatmapChart";
import { AppUsageDrilldown } from "@/components/charts/AppUsageDrilldown";
import { DailyTrendChart } from "@/components/charts/DailyTrendChart";
import { EmployeeSparklines } from "@/components/charts/EmployeeSparklines";
import { CardSkeleton } from "@/components/ui/LoadingSkeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useActivityHeatmap } from "@/hooks/useActivityHeatmap";
import { useDashboardOverview } from "@/hooks/useDashboardOverview";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { usePreviousPeriodOverview } from "@/hooks/usePreviousPeriodOverview";
import { useTopApps } from "@/hooks/useTopApps";
import { useDateStore } from "@/store/useDateStore";
import type { HeatmapDataPoint } from "@/types";
import { formatHours, toDisplayDayjs } from "@/utils/displayTime";
import {
  Activity,
  Camera,
  Clock,
  Pause,
  TrendingUp,
  Users,
} from "lucide-react";
import { useMemo } from "react";

// Compute trend percentages versus previous period
function trendPct(
  current: number,
  previous: number | undefined,
): number | undefined {
  if (previous === undefined || previous === 0)
    return current > 0 ? 100 : undefined;
  return Math.round(((current - previous) / previous) * 100);
}

export default function DashboardPage() {
  const { startDate, endDate } = useDateStore();
  const { data: overview, isLoading: overviewLoading } = useDashboardOverview();
  const { data: prevOverview } = usePreviousPeriodOverview();
  const { data: heatmap, isLoading: heatmapLoading } = useActivityHeatmap();
  const { data: topAppsData, isLoading: appsLoading } = useTopApps({
    limit: 12,
  });
  const { data: employees } = useEmployeesOverview();

  const { topApps, categoryBreakdown } = topAppsData || {
    topApps: [],
    categoryBreakdown: [],
  };

  // Human-readable label describing what the previous period is
  const trendLabel = useMemo(() => {
    const start = toDisplayDayjs(startDate);
    const end = toDisplayDayjs(endDate);
    const days = end.diff(start, "day") + 1;
    if (days === 1) return "vs yesterday";
    if (days === 7) return "vs prev 7 days";
    if (days === 30) return "vs prev 30 days";
    return `vs prev ${days} days`;
  }, [startDate, endDate]);

  const stats = useMemo(() => {
    if (!overview) {
      return {
        activeNow: 0,
        totalOnline: 0,
        avgActivity: 0,
        totalHours: "0h",
        totalScreenshots: 0,
        totalPause: "0h",
        trendActiveNow: undefined as number | undefined,
        trendOnline: undefined as number | undefined,
        trendActivity: undefined as number | undefined,
        trendHours: undefined as number | undefined,
        trendScreenshots: undefined as number | undefined,
        trendPause: undefined as number | undefined,
      };
    }
    return {
      activeNow: overview.activeNowCount,
      totalOnline: overview.todayClockedIn,
      avgActivity: Math.round(overview.avgActivityPercent),
      totalHours: formatHours(overview.totalWorkedSeconds),
      totalScreenshots: overview.totalScreenshotsToday,
      totalPause: formatHours(overview.totalPauseSeconds),
      trendActiveNow: trendPct(
        overview.activeNowCount,
        prevOverview?.activeNowCount,
      ),
      trendOnline: trendPct(
        overview.todayClockedIn,
        prevOverview?.todayClockedIn,
      ),
      trendActivity: trendPct(
        overview.avgActivityPercent,
        prevOverview?.avgActivityPercent,
      ),
      trendHours: trendPct(
        overview.totalWorkedSeconds,
        prevOverview?.totalWorkedSeconds,
      ),
      trendScreenshots: trendPct(
        overview.totalScreenshotsToday,
        prevOverview?.totalScreenshotsToday,
      ),
      trendPause: prevOverview
        ? -1 *
          (trendPct(
            overview.totalPauseSeconds,
            prevOverview.totalPauseSeconds,
          ) ?? 0) // Invert: less pause is good
        : undefined,
    };
  }, [overview, prevOverview]);

  // Compute daily trend data from heatmap (aggregate hourly → daily)
  const dailyTrendData = useMemo(() => {
    if (!heatmap || heatmap.length === 0) return [];
    const dayMap = new Map<string, { sum: number; count: number }>();
    for (const point of heatmap as HeatmapDataPoint[]) {
      const existing = dayMap.get(point.date);
      if (existing) {
        existing.sum += point.activityPercent;
        existing.count++;
      } else {
        dayMap.set(point.date, { sum: point.activityPercent, count: 1 });
      }
    }
    return [...dayMap.entries()]
      .map(([date, { sum, count }]) => ({
        date,
        avgActivity: Math.round(sum / count),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [heatmap]);

  return (
    <div className="space-y-6">
      {/* Row 1: Stat cards */}
      {overviewLoading ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <StatCard
            title="Active Now"
            value={stats.activeNow}
            icon={<Users className="h-5 w-5 text-signal-success" />}
            trend={stats.trendActiveNow}
            trendLabel={trendLabel}
          />
          <StatCard
            title="Online Today"
            value={stats.totalOnline}
            icon={<TrendingUp className="h-5 w-5 text-brand-primary" />}
            trend={stats.trendOnline}
            trendLabel={trendLabel}
          />
          <StatCard
            title="Avg Activity"
            value={`${stats.avgActivity}%`}
            icon={<Activity className="h-5 w-5 text-signal-mid" />}
            trend={stats.trendActivity}
            trendLabel={trendLabel}
          />
          <StatCard
            title="Total Hours"
            value={stats.totalHours}
            icon={<Clock className="h-5 w-5 text-brand-secondary" />}
            trend={stats.trendHours}
            trendLabel={trendLabel}
          />
          <StatCard
            title="Screenshots"
            value={stats.totalScreenshots}
            icon={<Camera className="h-5 w-5 text-brand-accent" />}
            trend={stats.trendScreenshots}
            trendLabel={trendLabel}
          />
          <StatCard
            title="Total Pause"
            value={stats.totalPause}
            icon={<Pause className="h-5 w-5 text-signal-warning" />}
            trend={stats.trendPause}
            trendLabel={trendLabel}
          />
        </div>
      )}

      {/* Row 2: Heatmap + Daily Trend — always rendered, DailyTrendChart shows empty state if <2 points */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-medium text-text-secondary">
            Activity Heatmap
          </h3>
          {heatmapLoading ? (
            <div className="h-48 animate-pulse rounded bg-surface-hover" />
          ) : heatmap ? (
            <ActivityHeatmapChart data={heatmap} />
          ) : (
            <div className="flex h-48 items-center justify-center text-sm text-text-muted">
              No heatmap data for selected period
            </div>
          )}
        </div>

        <DailyTrendChart data={dailyTrendData} title="Daily Activity Trend" />
      </div>

      {/* Row 3: App usage drilldown — always rendered */}
      {appsLoading ? (
        <div className="card p-4">
          <div className="h-64 animate-pulse rounded bg-surface-hover" />
        </div>
      ) : (
        <AppUsageDrilldown
          topApps={topApps ?? []}
          categoryBreakdown={categoryBreakdown ?? []}
        />
      )}

      {/* Row 4: Employee sparklines */}
      {employees && employees.length > 0 && (
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-medium text-text-secondary">
            Employee Overview
          </h3>
          <EmployeeSparklines employees={employees} />
        </div>
      )}
    </div>
  );
}
