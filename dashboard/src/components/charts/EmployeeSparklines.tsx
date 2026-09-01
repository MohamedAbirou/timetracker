import { ActivityBadge } from "@/components/ui/ActivityBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuthStore } from "@/store/useAuthStore";
import type { EmployeeOverview } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/displayTime";
import { Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface EmployeeSparklinesProps {
  employees: EmployeeOverview[];
  className?: string;
}

const WORK_DAY_SECONDS = 8 * 3600;

export function EmployeeSparklines({
  employees,
  className,
}: EmployeeSparklinesProps) {
  const navigate = useNavigate();
  const { isAdminUser } = useAuthStore();

  // Sort: clocked-in first, then paused, then offline; within each group by activity %
  const sorted = [...employees].sort((a, b) => {
    const aScore = a.isCheckedIn ? (a.isCurrentlyPaused ? 1 : 2) : 0;
    const bScore = b.isCheckedIn ? (b.isCurrentlyPaused ? 1 : 2) : 0;
    if (aScore !== bScore) return bScore - aScore;
    return b.avgActivityPercent - a.avgActivityPercent;
  });

  return (
    <div className={cn("card p-6", className)}>
      <h3 className="mb-4 text-sm font-medium text-text-secondary">
        Employee Overview
      </h3>
      <div className="max-h-[400px] overflow-y-auto space-y-1 pr-1">
        {sorted.slice(0, 30).map((emp) => {
          const workedRatio = Math.min(
            emp.totalWorkedSeconds / WORK_DAY_SECONDS,
            1,
          );
          const barColor =
            emp.avgActivityPercent >= 70
              ? "bg-signal-success"
              : emp.avgActivityPercent >= 40
                ? "bg-signal-mid"
                : "bg-signal-low";

          return (
            <button
              key={emp.id}
              onClick={() =>
                navigate(
                  isAdminUser()
                    ? `/admin/employees/${emp.id}`
                    : `/employees/${emp.id}`,
                )
              }
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-surface-hover"
            >
              <UserAvatar
                name={emp.fullName}
                isCheckedIn={emp.isCheckedIn}
                isCurrentlyPaused={emp.isCurrentlyPaused}
                size="sm"
              />
              <div className="flex-1 min-w-0 text-left">
                <p className="truncate text-sm font-medium text-text-primary">
                  {emp.fullName}
                </p>
                <p className="truncate text-xs text-text-muted">
                  {emp.jobTitle}
                </p>
              </div>
              {/* Real worked hours progress bar */}
              <div className="hidden sm:flex items-center gap-2 w-32">
                <div className="flex-1 h-1.5 rounded-full bg-surface-hover overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      barColor,
                    )}
                    style={{ width: `${workedRatio * 100}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-text-muted whitespace-nowrap flex items-center gap-0.5">
                  <Clock className="h-2.5 w-2.5" />
                  {formatDuration(emp.totalWorkedSeconds)}
                </span>
              </div>
              <div className="text-right min-w-[60px]">
                <ActivityBadge percent={emp.avgActivityPercent} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
