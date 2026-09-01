import { exportReportsXLSX } from "@/api/dashboard.api";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import UpgradeBanner from "@/components/ui/UpgradeBanner";
import { useActivityHeatmap } from "@/hooks/useActivityHeatmap";
import { useAttendance } from "@/hooks/useAttendance";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { usePlanFeatures } from "@/hooks/usePlanFeatures";
import { useTopApps } from "@/hooks/useTopApps";
import { useDateStore } from "@/store/useDateStore";
import type { HeatmapDataPoint } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration, toDisplayDayjs } from "@/utils/displayTime";
import {
  DonutChart,
  AreaChart as TremorAreaChart,
  BarChart as TremorBarChart,
} from "@tremor/react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Camera,
  Clock,
  Coffee,
  Download,
  FileBarChart,
  FileSpreadsheet,
  Search,
  TrendingUp,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type SortKey =
  | "fullName"
  | "totalWorkedSeconds"
  | "totalPausedSeconds"
  | "avgActivityPercent"
  | "eventCount"
  | "breakRatio"
  | "efficiency";
type SortDir = "asc" | "desc";

export default function ReportsPage() {
  const { hasFeature, isLoading: featuresLoading } = usePlanFeatures();
  // TEST: feature gate bypassed
  // if (!featuresLoading && !hasFeature("reportsExport")) {
  //   return <UpgradeBanner feature="reportsExport" featureLabel="Reports" />;
  // }
  const { startDate, endDate } = useDateStore();
  const { data: employees, isLoading } = useEmployeesOverview();
  const { data: topAppsData } = useTopApps({ limit: 5 });
  const { data: heatmap } = useActivityHeatmap();
  const { data: attendance } = useAttendance();
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("totalWorkedSeconds");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [exporting, setExporting] = useState(false);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  // Compute break ratio and efficiency for each employee
  const employeesWithMetrics = useMemo(() => {
    if (!employees) return [];
    return employees.map((emp) => {
      const totalTime = emp.totalWorkedSeconds + emp.totalPausedSeconds;
      const breakRatio = totalTime > 0 ? emp.totalPausedSeconds / totalTime : 0;
      const efficiency =
        emp.totalWorkedSeconds > 0
          ? (emp.avgActivityPercent * emp.totalWorkedSeconds) / (8 * 3600)
          : 0;
      return { ...emp, breakRatio, efficiency: Math.min(efficiency, 100) };
    });
  }, [employees]);

  const filtered = useMemo(() => {
    let result = [...employeesWithMetrics];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.fullName.toLowerCase().includes(q) ||
          e.jobTitle?.toLowerCase().includes(q),
      );
    }
    result.sort((a, b) => {
      let aVal: number | string;
      let bVal: number | string;
      switch (sortKey) {
        case "fullName":
          aVal = a.fullName;
          bVal = b.fullName;
          break;
        case "breakRatio":
          aVal = a.breakRatio;
          bVal = b.breakRatio;
          break;
        case "efficiency":
          aVal = a.efficiency;
          bVal = b.efficiency;
          break;
        default:
          aVal = a[sortKey] as number;
          bVal = b[sortKey] as number;
      }
      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDir === "asc"
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }
      return sortDir === "asc"
        ? (aVal as number) - (bVal as number)
        : (bVal as number) - (aVal as number);
    });
    return result;
  }, [employeesWithMetrics, search, sortKey, sortDir]);

  // Activity distribution for donut
  const activityDistribution = useMemo(() => {
    if (!employees) return [];
    const high = employees.filter((e) => e.avgActivityPercent >= 70).length;
    const mid = employees.filter(
      (e) => e.avgActivityPercent >= 40 && e.avgActivityPercent < 70,
    ).length;
    const low = employees.filter((e) => e.avgActivityPercent < 40).length;
    return [
      { name: "High (70%+)", value: high },
      { name: "Medium (40-69%)", value: mid },
      { name: "Low (<40%)", value: low },
    ];
  }, [employees]);

  // Daily activity trend from heatmap data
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
        date: toDisplayDayjs(date).format("MMM D"),
        "Avg Activity %": Math.round(sum / count),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [heatmap]);

  // Daily worked hours from attendance
  const dailyWorkedData = useMemo(() => {
    if (!attendance || attendance.length === 0) return [];
    const dayMap = new Map<string, number>();
    for (const entry of attendance) {
      const existing = dayMap.get(entry.date) || 0;
      dayMap.set(entry.date, existing + entry.totalWorkedSeconds);
    }
    return [...dayMap.entries()]
      .map(([date, seconds]) => ({
        date: toDisplayDayjs(date).format("MMM D"),
        Hours: Number((seconds / 3600).toFixed(1)),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [attendance]);

  // Attendance rate per day
  const attendanceRateData = useMemo(() => {
    if (!attendance || attendance.length === 0) return [];
    const dayMap = new Map<string, { total: number; present: number }>();
    for (const entry of attendance) {
      const existing = dayMap.get(entry.date) || { total: 0, present: 0 };
      existing.total++;
      if (entry.status !== "no_data") existing.present++;
      dayMap.set(entry.date, existing);
    }
    return [...dayMap.entries()]
      .map(([date, { total, present }]) => ({
        date: toDisplayDayjs(date).format("MMM D"),
        "Attendance %": total > 0 ? Math.round((present / total) * 100) : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [attendance]);

  function exportCSV() {
    if (!filtered || filtered.length === 0) return;
    const headers = [
      "Employee ID",
      "Name",
      "Job Title",
      "Status",
      "Active Time (s)",
      "Pause Time (s)",
      "Break Ratio %",
      "Avg Activity %",
      "Efficiency Score",
      "Screenshots",
    ];
    const rows = filtered.map((emp) => [
      emp.id,
      `"${emp.fullName}"`,
      `"${emp.jobTitle || ""}"`,
      emp.isCheckedIn
        ? emp.isCurrentlyPaused
          ? "paused"
          : "active"
        : "offline",
      emp.totalWorkedSeconds,
      emp.totalPausedSeconds,
      Math.round(emp.breakRatio * 100),
      emp.avgActivityPercent,
      Math.round(emp.efficiency),
      emp.eventCount,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `activity-report-${startDate}-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV report downloaded");
  }

  async function handleExportXLSX() {
    setExporting(true);
    try {
      const blob = await exportReportsXLSX({ startDate, endDate });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `activity-report_${startDate}_${endDate}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("XLSX report downloaded");
    } catch {
      toast.error("Failed to export XLSX report");
    } finally {
      setExporting(false);
    }
  }

  function handlePrintPDF() {
    document.body.classList.add("printing-report");
    // Small timeout so the class takes effect before the print dialog
    setTimeout(() => {
      window.print();
      document.body.classList.remove("printing-report");
    }, 100);
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column)
      return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Reports"
          description={`Activity data and analytics · ${toDisplayDayjs(startDate).format("MMM D")} – ${toDisplayDayjs(endDate).format("MMM D, YYYY")}`}
        />
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrintPDF}
            className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover"
          >
            <Download className="h-4 w-4" />
            PDF
          </button>
          <button
            onClick={exportCSV}
            disabled={!filtered || filtered.length === 0}
            className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            onClick={handleExportXLSX}
            disabled={exporting}
            className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {exporting ? "Exporting..." : "XLSX"}
          </button>
        </div>
      </div>

      {/* Summary cards */}
      {employees && employees.length > 0 && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <Users className="h-4 w-4 text-brand-primary" />
              <span className="text-xs text-text-muted">Employees</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {employees.length}
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="h-4 w-4 text-signal-success" />
              <span className="text-xs text-text-muted">Avg Active Time</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {formatDuration(
                Math.round(
                  employees.reduce((s, e) => s + e.totalWorkedSeconds, 0) /
                    employees.length,
                ),
              )}
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <Activity className="h-4 w-4 text-brand-accent" />
              <span className="text-xs text-text-muted">Avg Activity</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {Math.round(
                employees.reduce((s, e) => s + e.avgActivityPercent, 0) /
                  employees.length,
              )}
              %
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <Camera className="h-4 w-4 text-signal-mid" />
              <span className="text-xs text-text-muted">Screenshots</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {employees.reduce((s, e) => s + e.eventCount, 0)}
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <Coffee className="h-4 w-4 text-signal-warning" />
              <span className="text-xs text-text-muted">Avg Break Ratio</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {Math.round(
                (employees.reduce((s, e) => {
                  const total = e.totalWorkedSeconds + e.totalPausedSeconds;
                  return s + (total > 0 ? e.totalPausedSeconds / total : 0);
                }, 0) /
                  employees.length) *
                  100,
              )}
              %
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="h-4 w-4 text-brand-secondary" />
              <span className="text-xs text-text-muted">Total Hours</span>
            </div>
            <p className="text-2xl font-bold text-text-primary">
              {formatDuration(
                employees.reduce((s, e) => s + e.totalWorkedSeconds, 0),
              )}
            </p>
          </div>
        </div>
      )}

      {/* Charts row 1: Activity trend + Worked hours — always rendered */}
      {employees && employees.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-4 pb-2">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">
              Daily Activity Trend
            </h3>
            {dailyTrendData.length >= 2 ? (
              <TremorAreaChart
                data={dailyTrendData}
                index="date"
                categories={["Avg Activity %"]}
                colors={["indigo"]}
                showLegend={false}
                showAnimation
                className="-mx-2 h-44"
                yAxisWidth={52}
                curveType="monotone"
                valueFormatter={(v: number) => `${v}%`}
              />
            ) : (
              <div className="flex h-44 items-center justify-center text-sm text-text-muted">
                Select a wider date range to see the trend
              </div>
            )}
          </div>

          <div className="card p-4 pb-2">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">
              Daily Worked Hours
            </h3>
            {dailyWorkedData.length >= 2 ? (
              <TremorBarChart
                data={dailyWorkedData}
                index="date"
                categories={["Hours"]}
                colors={["violet"]}
                showLegend={false}
                showAnimation
                className="-mx-2 h-44"
                yAxisWidth={52}
                valueFormatter={(v: number) => `${v}h`}
              />
            ) : (
              <div className="flex h-44 items-center justify-center text-sm text-text-muted">
                Select a wider date range to see daily hours
              </div>
            )}
          </div>
        </div>
      )}

      {/* Charts row 2: Distribution + Attendance rate + Top apps — always rendered */}
      {employees && employees.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="card p-4">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">
              Activity Distribution
            </h3>
            {activityDistribution.some((d) => d.value > 0) ? (
              <DonutChart
                data={activityDistribution}
                category="value"
                index="name"
                colors={["emerald", "amber", "rose"]}
                className="h-48"
                showLabel
                showAnimation
              />
            ) : (
              <div className="flex h-48 items-center justify-center text-sm text-text-muted">
                No activity data
              </div>
            )}
          </div>

          <div className="card p-4 pb-2">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">
              Attendance Rate
            </h3>
            {attendanceRateData.length >= 2 ? (
              <TremorAreaChart
                data={attendanceRateData}
                index="date"
                categories={["Attendance %"]}
                colors={["emerald"]}
                showLegend={false}
                showAnimation
                className="-mx-2 h-44"
                yAxisWidth={52}
                curveType="monotone"
                valueFormatter={(v: number) => `${v}%`}
              />
            ) : (
              <div className="flex h-44 items-center justify-center text-sm text-text-muted">
                Select a wider date range to see rate
              </div>
            )}
          </div>

          <div className="card p-4">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">
              Top Applications
            </h3>
            {topAppsData && topAppsData.topApps.length > 0 ? (
              <div className="space-y-3">
                {topAppsData.topApps.slice(0, 5).map((app) => (
                  <div key={app.app} className="flex items-center gap-3">
                    <span className="w-28 truncate text-sm text-text-primary font-medium">
                      {app.app}
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-surface-hover overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand-primary transition-all"
                        style={{ width: `${app.percentage}%` }}
                      />
                    </div>
                    <span className="text-xs font-mono text-text-muted w-12 text-right">
                      {Math.round(app.totalMinutes)}m
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-48 items-center justify-center text-sm text-text-muted">
                No app data for selected period
              </div>
            )}
          </div>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-24">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
        </div>
      )}

      {/* Empty */}
      {!isLoading && (!employees || employees.length === 0) && (
        <EmptyState
          icon={FileBarChart}
          title="No data available"
          description="No employee activity data found for the selected period."
        />
      )}

      {/* Report table */}
      {!isLoading && employees && employees.length > 0 && (
        <>
          {/* Search */}
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employees..."
              className="w-full rounded-lg border border-border bg-surface-overlay py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
          </div>

          <div className="card overflow-hidden">
            <div className="max-h-[600px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-surface-overlay">
                  <tr className="text-xs text-text-muted">
                    <th className="px-4 py-3 text-left font-medium">#</th>
                    <th className="px-4 py-3 text-left font-medium">
                      <button
                        onClick={() => toggleSort("fullName")}
                        className="flex items-center gap-1 hover:text-text-primary"
                      >
                        Employee <SortIcon column="fullName" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left font-medium">
                      Job Title
                    </th>
                    <th className="px-4 py-3 text-left font-medium">Status</th>
                    <th className="px-4 py-3 text-left font-medium">
                      <button
                        onClick={() => toggleSort("totalWorkedSeconds")}
                        className="flex items-center gap-1 hover:text-text-primary"
                      >
                        Active Time <SortIcon column="totalWorkedSeconds" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left font-medium">
                      <button
                        onClick={() => toggleSort("totalPausedSeconds")}
                        className="flex items-center gap-1 hover:text-text-primary"
                      >
                        Pause Time <SortIcon column="totalPausedSeconds" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        onClick={() => toggleSort("avgActivityPercent")}
                        className="flex items-center gap-1 ml-auto hover:text-text-primary"
                      >
                        Activity <SortIcon column="avgActivityPercent" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        onClick={() => toggleSort("breakRatio" as SortKey)}
                        className="flex items-center gap-1 ml-auto hover:text-text-primary"
                      >
                        Break % <SortIcon column={"breakRatio" as SortKey} />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        onClick={() => toggleSort("efficiency" as SortKey)}
                        className="flex items-center gap-1 ml-auto hover:text-text-primary"
                      >
                        Efficiency <SortIcon column={"efficiency" as SortKey} />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        onClick={() => toggleSort("eventCount")}
                        className="flex items-center gap-1 ml-auto hover:text-text-primary"
                      >
                        Screenshots <SortIcon column="eventCount" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((emp, idx) => (
                    <tr
                      key={emp.id}
                      className="border-t border-border-subtle hover:bg-surface-hover/50"
                    >
                      <td className="px-4 py-3 text-text-muted">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-text-primary">
                        {emp.fullName}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {emp.jobTitle || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize",
                            emp.isCheckedIn
                              ? "bg-signal-success/10 text-signal-success"
                              : "bg-text-muted/10 text-text-muted",
                          )}
                        >
                          {emp.isCheckedIn
                            ? emp.isCurrentlyPaused
                              ? "paused"
                              : "active"
                            : "offline"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-text-primary">
                        {formatDuration(emp.totalWorkedSeconds)}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {formatDuration(emp.totalPausedSeconds)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={cn(
                            "font-medium",
                            emp.avgActivityPercent >= 60
                              ? "text-signal-success"
                              : emp.avgActivityPercent >= 40
                                ? "text-signal-warning"
                                : "text-signal-error",
                          )}
                        >
                          {Math.round(emp.avgActivityPercent)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={cn(
                            "font-medium",
                            emp.breakRatio < 0.1
                              ? "text-signal-success"
                              : emp.breakRatio < 0.25
                                ? "text-signal-warning"
                                : "text-signal-error",
                          )}
                        >
                          {Math.round(emp.breakRatio * 100)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-surface-hover overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                emp.efficiency >= 70
                                  ? "bg-signal-success"
                                  : emp.efficiency >= 40
                                    ? "bg-signal-mid"
                                    : "bg-signal-low",
                              )}
                              style={{
                                width: `${Math.min(emp.efficiency, 100)}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-mono text-text-muted w-8 text-right">
                            {Math.round(emp.efficiency)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-text-secondary">
                        {emp.eventCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Results count */}
          <p className="text-xs text-text-muted text-center">
            Showing {filtered.length} of {employees.length} employees
          </p>
        </>
      )}
    </div>
  );
}
