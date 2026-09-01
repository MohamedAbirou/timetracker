import type { AttendanceHistoryEntry } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration, toDisplayDayjs } from "@/utils/displayTime";
import {
  AlertTriangle,
  Award,
  Clock,
  Coffee,
  LogOut,
  TrendingDown,
  Zap,
} from "lucide-react";
import { useMemo } from "react";

interface InsightsPanelProps {
  entries: AttendanceHistoryEntry[];
}

interface EmployeeInsight {
  id: number;
  fullName: string;
  jobTitle: string | null;
}

const LATE_THRESHOLD_HOUR = 11.5; // 11:30 AM local display time
const EARLY_CHECKOUT_HOUR = 18; // 6:00 PM local display time
const EXCESSIVE_BREAK_RATIO = 0.25;
const WORK_DAY_SECONDS = 8 * 3600;

function toDecimalHour(iso: string | null): number | null {
  if (!iso) return null;
  const d = toDisplayDayjs(iso);
  return d.hour() + d.minute() / 60;
}

export function InsightsPanel({ entries }: InsightsPanelProps) {
  const insights = useMemo(() => {
    if (!entries || entries.length === 0) return null;

    // Group entries by employee
    const empMap = new Map<
      number,
      {
        employee: EmployeeInsight;
        entries: AttendanceHistoryEntry[];
        daysPresent: number;
        daysLate: number;
        daysEarlyCheckout: number;
        totalBreakRatio: number;
        totalWorked: number;
        missingCheckouts: number;
      }
    >();

    for (const entry of entries) {
      if (!entry.employee) continue;
      const id = entry.employee.id;

      if (!empMap.has(id)) {
        empMap.set(id, {
          employee: entry.employee,
          entries: [],
          daysPresent: 0,
          daysLate: 0,
          daysEarlyCheckout: 0,
          totalBreakRatio: 0,
          totalWorked: 0,
          missingCheckouts: 0,
        });
      }

      const emp = empMap.get(id)!;
      emp.entries.push(entry);

      if (entry.status === "no_data") continue;

      emp.daysPresent++;
      emp.totalWorked += entry.totalWorkedSeconds;

      // Check for late arrival
      const checkInHour = toDecimalHour(entry.clockIn);
      if (checkInHour !== null && checkInHour > LATE_THRESHOLD_HOUR) {
        emp.daysLate++;
      }

      // Check for early checkout
      const checkOutHour = toDecimalHour(entry.clockOut);
      if (checkOutHour !== null && checkOutHour < EARLY_CHECKOUT_HOUR) {
        emp.daysEarlyCheckout++;
      }

      // Break ratio
      const total = entry.totalWorkedSeconds + entry.totalPausedSeconds;
      if (total > 0) {
        emp.totalBreakRatio += entry.totalPausedSeconds / total;
      }

      // Missing checkout (clock in but no clock out and not "still_in")
      if (entry.clockIn && !entry.clockOut && entry.status !== "still_in") {
        emp.missingCheckouts++;
      }
    }

    // Compute insights
    const consistentlyLate: Array<
      EmployeeInsight & { lateDays: number; totalDays: number }
    > = [];
    const earlyDepartures: Array<EmployeeInsight & { earlyDays: number }> = [];
    const excessiveBreaks: Array<EmployeeInsight & { avgBreakRatio: number }> =
      [];
    const perfectAttendance: EmployeeInsight[] = [];
    const missingCheckouts: Array<EmployeeInsight & { count: number }> = [];
    const lowHours: Array<EmployeeInsight & { avgDaily: number }> = [];

    const totalDaysInRange = new Set(entries.map((e) => e.date)).size;

    for (const [, emp] of empMap) {
      if (emp.daysPresent === 0) continue;

      // Consistently late (>30% of days)
      if (emp.daysLate > 0 && emp.daysLate / emp.daysPresent >= 0.3) {
        consistentlyLate.push({
          ...emp.employee,
          lateDays: emp.daysLate,
          totalDays: emp.daysPresent,
        });
      }

      // Early departures
      if (
        emp.daysEarlyCheckout > 0 &&
        emp.daysEarlyCheckout / emp.daysPresent >= 0.3
      ) {
        earlyDepartures.push({
          ...emp.employee,
          earlyDays: emp.daysEarlyCheckout,
        });
      }

      // Excessive breaks
      const avgBreakRatio = emp.totalBreakRatio / emp.daysPresent;
      if (avgBreakRatio >= EXCESSIVE_BREAK_RATIO) {
        excessiveBreaks.push({
          ...emp.employee,
          avgBreakRatio,
        });
      }

      // Perfect attendance (present every day, never late)
      if (emp.daysPresent >= totalDaysInRange && emp.daysLate === 0) {
        perfectAttendance.push(emp.employee);
      }

      // Missing checkouts
      if (emp.missingCheckouts > 0) {
        missingCheckouts.push({
          ...emp.employee,
          count: emp.missingCheckouts,
        });
      }

      // Low average daily hours
      const avgDaily = emp.totalWorked / emp.daysPresent;
      if (avgDaily < WORK_DAY_SECONDS * 0.75 && emp.daysPresent >= 2) {
        lowHours.push({
          ...emp.employee,
          avgDaily,
        });
      }
    }

    return {
      consistentlyLate: consistentlyLate.sort(
        (a, b) => b.lateDays - a.lateDays,
      ),
      earlyDepartures: earlyDepartures.sort(
        (a, b) => b.earlyDays - a.earlyDays,
      ),
      excessiveBreaks: excessiveBreaks.sort(
        (a, b) => b.avgBreakRatio - a.avgBreakRatio,
      ),
      perfectAttendance,
      missingCheckouts: missingCheckouts.sort((a, b) => b.count - a.count),
      lowHours: lowHours.sort((a, b) => a.avgDaily - b.avgDaily),
    };
  }, [entries]);

  if (!insights) return null;

  const hasInsights =
    insights.consistentlyLate.length > 0 ||
    insights.earlyDepartures.length > 0 ||
    insights.excessiveBreaks.length > 0 ||
    insights.perfectAttendance.length > 0 ||
    insights.missingCheckouts.length > 0 ||
    insights.lowHours.length > 0;

  if (!hasInsights) return null;

  return (
    <div className="card p-4 space-y-4">
      <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
        <Zap className="h-4 w-4 text-brand-primary" />
        Attendance Insights
      </h3>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {/* Perfect attendance */}
        {insights.perfectAttendance.length > 0 && (
          <InsightCard
            icon={<Award className="h-4 w-4 text-signal-success" />}
            title="Perfect Attendance"
            color="success"
            items={insights.perfectAttendance.map((e) => ({
              name: e.fullName,
              detail: "100% on-time",
            }))}
          />
        )}

        {/* Consistently late */}
        {insights.consistentlyLate.length > 0 && (
          <InsightCard
            icon={<Clock className="h-4 w-4 text-signal-warning" />}
            title="Frequently Late"
            color="warning"
            items={insights.consistentlyLate.map((e) => ({
              name: e.fullName,
              detail: `${e.lateDays}/${e.totalDays} days late`,
            }))}
          />
        )}

        {/* Early departures */}
        {insights.earlyDepartures.length > 0 && (
          <InsightCard
            icon={<LogOut className="h-4 w-4 text-signal-mid" />}
            title="Early Departures"
            color="mid"
            items={insights.earlyDepartures.map((e) => ({
              name: e.fullName,
              detail: `${e.earlyDays} days early`,
            }))}
          />
        )}

        {/* Excessive breaks */}
        {insights.excessiveBreaks.length > 0 && (
          <InsightCard
            icon={<Coffee className="h-4 w-4 text-signal-error" />}
            title="Excessive Breaks"
            color="error"
            items={insights.excessiveBreaks.map((e) => ({
              name: e.fullName,
              detail: `${Math.round(e.avgBreakRatio * 100)}% avg break time`,
            }))}
          />
        )}

        {/* Missing checkouts */}
        {insights.missingCheckouts.length > 0 && (
          <InsightCard
            icon={<AlertTriangle className="h-4 w-4 text-signal-error" />}
            title="Missing Checkouts"
            color="error"
            items={insights.missingCheckouts.map((e) => ({
              name: e.fullName,
              detail: `${e.count} missing checkout${e.count > 1 ? "s" : ""}`,
            }))}
          />
        )}

        {/* Low hours */}
        {insights.lowHours.length > 0 && (
          <InsightCard
            icon={<TrendingDown className="h-4 w-4 text-signal-low" />}
            title="Below Target Hours"
            color="low"
            items={insights.lowHours.map((e) => ({
              name: e.fullName,
              detail: `Avg ${formatDuration(Math.round(e.avgDaily))}/day`,
            }))}
          />
        )}
      </div>
    </div>
  );
}

function InsightCard({
  icon,
  title,
  color,
  items,
}: {
  icon: React.ReactNode;
  title: string;
  color: "success" | "warning" | "mid" | "error" | "low";
  items: Array<{ name: string; detail: string }>;
}) {
  const borderColor = {
    success: "border-signal-success/30",
    warning: "border-signal-warning/30",
    mid: "border-signal-mid/30",
    error: "border-signal-error/30",
    low: "border-signal-low/30",
  }[color];

  const bgColor = {
    success: "bg-signal-success/5",
    warning: "bg-signal-warning/5",
    mid: "bg-signal-mid/5",
    error: "bg-signal-error/5",
    low: "bg-signal-low/5",
  }[color];

  return (
    <div className={cn("rounded-lg border p-3", borderColor, bgColor)}>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-xs font-semibold text-text-primary">{title}</span>
        <span className="ml-auto text-[10px] font-medium text-text-muted">
          {items.length}
        </span>
      </div>
      <div className="space-y-1">
        {items.slice(0, 5).map((item) => (
          <div
            key={item.name}
            className="flex items-center justify-between text-[11px]"
          >
            <span className="truncate text-text-secondary font-medium">
              {item.name}
            </span>
            <span className="ml-2 shrink-0 text-text-muted">{item.detail}</span>
          </div>
        ))}
        {items.length > 5 && (
          <p className="text-[10px] text-text-muted">
            +{items.length - 5} more
          </p>
        )}
      </div>
    </div>
  );
}
