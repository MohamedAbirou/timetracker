import type { EmployeeOverview } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/displayTime";
import { BarChart } from "@tremor/react";
import { GitCompareArrows, X } from "lucide-react";
import { useMemo, useState } from "react";

interface ComparisonViewProps {
  employees: EmployeeOverview[];
  onClose: () => void;
}

const MAX_COMPARE = 4;

const COLORS = [
  "text-brand-primary",
  "text-signal-success",
  "text-signal-warning",
  "text-signal-error",
];
const BAR_COLORS = ["blue", "emerald", "amber", "rose"] as const;

export function ComparisonView({ employees, onClose }: ComparisonViewProps) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const selectedEmployees = useMemo(
    () => employees.filter((e) => selectedIds.includes(e.id)),
    [employees, selectedIds],
  );

  function toggleEmployee(id: number) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  }

  const chartData = useMemo(() => {
    if (selectedEmployees.length === 0) return [];

    return [
      {
        metric: "Activity %",
        ...Object.fromEntries(
          selectedEmployees.map((e) => [
            e.fullName,
            Math.round(e.avgActivityPercent),
          ]),
        ),
      },
      {
        metric: "Worked Hours",
        ...Object.fromEntries(
          selectedEmployees.map((e) => [
            e.fullName,
            +(e.totalWorkedSeconds / 3600).toFixed(1),
          ]),
        ),
      },
      {
        metric: "Break Hours",
        ...Object.fromEntries(
          selectedEmployees.map((e) => [
            e.fullName,
            +(e.totalPausedSeconds / 3600).toFixed(1),
          ]),
        ),
      },
      {
        metric: "Screenshots",
        ...Object.fromEntries(
          selectedEmployees.map((e) => [e.fullName, e.eventCount]),
        ),
      },
    ];
  }, [selectedEmployees]);

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border p-4">
        <div className="flex items-center gap-2">
          <GitCompareArrows className="h-5 w-5 text-brand-primary" />
          <h3 className="text-sm font-semibold text-text-primary">
            Compare Employees
          </h3>
          <span className="text-xs text-text-muted">
            (select up to {MAX_COMPARE})
          </span>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Employee selector chips */}
      <div className="flex flex-wrap gap-2 border-b border-border p-4">
        {employees.map((emp) => {
          const isSelected = selectedIds.includes(emp.id);
          const idx = selectedIds.indexOf(emp.id);
          return (
            <button
              key={emp.id}
              onClick={() => toggleEmployee(emp.id)}
              disabled={!isSelected && selectedIds.length >= MAX_COMPARE}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
                isSelected
                  ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                  : "border-border text-text-secondary hover:border-brand-primary/50 disabled:opacity-40 disabled:cursor-not-allowed",
              )}
            >
              {isSelected && (
                <span
                  className={cn(
                    "inline-block h-2 w-2 rounded-full",
                    idx === 0 && "bg-blue-500",
                    idx === 1 && "bg-emerald-500",
                    idx === 2 && "bg-amber-500",
                    idx === 3 && "bg-rose-500",
                  )}
                />
              )}
              {emp.fullName.split(" ")[0]}
            </button>
          );
        })}
      </div>

      {/* Comparison content */}
      {selectedEmployees.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-sm text-text-muted">
          Select employees above to compare their metrics
        </div>
      ) : (
        <div className="p-4 space-y-6">
          {/* Side-by-side stat cards */}
          <div
            className="grid gap-4"
            style={{
              gridTemplateColumns: `repeat(${selectedEmployees.length}, 1fr)`,
            }}
          >
            {selectedEmployees.map((emp, i) => (
              <div
                key={emp.id}
                className="rounded-lg border border-border p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "h-2.5 w-2.5 rounded-full",
                      i === 0 && "bg-blue-500",
                      i === 1 && "bg-emerald-500",
                      i === 2 && "bg-amber-500",
                      i === 3 && "bg-rose-500",
                    )}
                  />
                  <span className="font-semibold text-text-primary text-sm truncate">
                    {emp.fullName}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-text-muted">Activity</span>
                    <span className="font-semibold text-text-primary">
                      {Math.round(emp.avgActivityPercent)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Worked</span>
                    <span className="font-semibold text-text-primary">
                      {formatDuration(emp.totalWorkedSeconds)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Breaks</span>
                    <span className="font-semibold text-text-primary">
                      {formatDuration(emp.totalPausedSeconds)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Efficiency</span>
                    <span className="font-semibold text-text-primary">
                      {emp.totalWorkedSeconds + emp.totalPausedSeconds > 0
                        ? Math.round(
                            (emp.totalWorkedSeconds /
                              (emp.totalWorkedSeconds +
                                emp.totalPausedSeconds)) *
                              100,
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Screenshots</span>
                    <span className="font-semibold text-text-primary">
                      {emp.eventCount}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Grouped bar chart */}
          <div className="space-y-2">
            <h4 className="text-xs font-medium text-text-secondary">
              Metric Comparison
            </h4>
            <BarChart
              className="h-64"
              data={chartData}
              index="metric"
              categories={selectedEmployees.map((e) => e.fullName)}
              colors={BAR_COLORS.slice(0, selectedEmployees.length) as string[]}
              showAnimation
              showLegend
              yAxisWidth={48}
            />
          </div>

          {/* Mini bar comparison for break ratio */}
          <div className="space-y-2">
            <h4 className="text-xs font-medium text-text-secondary">
              Break Ratio
            </h4>
            <div className="space-y-2">
              {selectedEmployees.map((emp, i) => {
                const total = emp.totalWorkedSeconds + emp.totalPausedSeconds;
                const ratio = total > 0 ? emp.totalPausedSeconds / total : 0;
                return (
                  <div key={emp.id} className="flex items-center gap-3">
                    <span className="w-24 truncate text-xs text-text-secondary">
                      {emp.fullName.split(" ")[0]}
                    </span>
                    <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-hover">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          i === 0 && "bg-blue-500",
                          i === 1 && "bg-emerald-500",
                          i === 2 && "bg-amber-500",
                          i === 3 && "bg-rose-500",
                        )}
                        style={{ width: `${Math.round(ratio * 100)}%` }}
                      />
                    </div>
                    <span className="w-10 text-right text-xs font-medium text-text-muted">
                      {Math.round(ratio * 100)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
