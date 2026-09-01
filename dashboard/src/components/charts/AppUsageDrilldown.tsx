import type { CategoryBreakdown, TopAppItem } from "@/types";
import { CATEGORY_COLORS } from "@/types";
import { formatMinutes } from "@/utils/activityUtils";
import { cn } from "@/utils/cn";
import { DonutChart } from "@tremor/react";
import { ArrowLeft, ChevronRight, Monitor } from "lucide-react";
import { useMemo, useState } from "react";

interface AppUsageDrilldownProps {
  topApps: TopAppItem[];
  /** Uses the `CategoryBreakdown` shape from the API: { category, minutes, percent, color, apps } */
  categoryBreakdown: CategoryBreakdown[];
  className?: string;
}

export function AppUsageDrilldown({
  topApps,
  categoryBreakdown,
  className,
}: AppUsageDrilldownProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"apps" | "categories">("apps");

  const filteredApps = useMemo(() => {
    if (!selectedCategory) return topApps;
    return topApps.filter((a) => a.category === selectedCategory);
  }, [topApps, selectedCategory]);

  // Max minutes in current (possibly filtered) view so the top bar is always 100% wide
  const maxMinutes = useMemo(
    () => Math.max(...filteredApps.map((a) => a.totalMinutes), 1),
    [filteredApps],
  );

  // Max percentage (over all apps, unfiltered) — used when no category filter applied
  const maxPercent = useMemo(
    () => Math.max(...topApps.map((a) => a.percentage), 1),
    [topApps],
  );

  const donutData = useMemo(
    () =>
      categoryBreakdown
        .filter((c) => c.minutes > 0)
        .map((c) => ({ name: c.category, value: c.minutes })),
    [categoryBreakdown],
  );

  const donutColors = useMemo(() => {
    const colorMap: Record<string, string> = {
      "#22c55e": "emerald",
      "#3b82f6": "blue",
      "#f59e0b": "amber",
      "#a855f7": "violet",
      "#06b6d4": "cyan",
      "#ef4444": "red",
      "#6b7280": "gray",
    };
    return categoryBreakdown
      .filter((c) => c.minutes > 0)
      .map((c) => {
        const hex = CATEGORY_COLORS[c.category] ?? CATEGORY_COLORS.Other;
        return colorMap[hex] ?? "gray";
      });
  }, [categoryBreakdown]);

  const grandTotal = useMemo(
    () => categoryBreakdown.reduce((s, c) => s + c.minutes, 0),
    [categoryBreakdown],
  );

  const hasData = topApps.length > 0;

  return (
    <div className={cn("card p-5 space-y-4", className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {selectedCategory ? (
            <button
              onClick={() => { setSelectedCategory(null); }}
              className="flex items-center gap-1 text-sm text-brand-primary hover:text-brand-hover"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Apps
            </button>
          ) : (
            <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              App Usage
            </h3>
          )}
          {selectedCategory && (
            <span className="text-sm font-medium text-text-primary">
              / {selectedCategory}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-border p-0.5">
          <button
            onClick={() => setViewMode("apps")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-colors",
              viewMode === "apps"
                ? "bg-brand-primary text-white"
                : "text-text-muted hover:text-text-primary",
            )}
          >
            Apps
          </button>
          <button
            onClick={() => setViewMode("categories")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-colors",
              viewMode === "categories"
                ? "bg-brand-primary text-white"
                : "text-text-muted hover:text-text-primary",
            )}
          >
            Categories
          </button>
        </div>
      </div>

      {!hasData ? (
        <p className="py-10 text-center text-sm text-text-muted">
          No app usage data for the selected period
        </p>
      ) : (
        <>
          {/* Category filter chips — only in apps view with no active filter */}
          {viewMode === "apps" && !selectedCategory && categoryBreakdown.filter((c) => c.minutes > 0).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {categoryBreakdown
                .filter((c) => c.minutes > 0)
                .map((cat) => (
                  <button
                    key={cat.category}
                    onClick={() => setSelectedCategory(cat.category)}
                    className="flex items-center gap-1.5 rounded-full border border-border bg-surface-overlay px-2.5 py-1 text-[11px] font-medium text-text-secondary hover:border-brand-primary/50 transition-colors"
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: CATEGORY_COLORS[cat.category] ?? CATEGORY_COLORS.Other }}
                    />
                    {cat.category}
                    <span className="text-text-muted">{formatMinutes(cat.minutes)}</span>
                    <ChevronRight className="h-3 w-3 text-text-muted" />
                  </button>
                ))}
            </div>
          )}

          {/* ── Apps list ── */}
          {viewMode === "apps" && (
            <div className="space-y-1.5">
              {filteredApps.length === 0 ? (
                <p className="py-6 text-center text-sm text-text-muted">
                  No apps in this category
                </p>
              ) : (
                filteredApps.map((app) => {
                  const color = CATEGORY_COLORS[app.category] ?? CATEGORY_COLORS.Other;
                  // Relative bar: when filtered by category use minutes ratio;
                  // when showing all apps normalise by max percentage so top bar = 100%
                  const barWidth = selectedCategory
                    ? (app.totalMinutes / maxMinutes) * 100
                    : (app.percentage / maxPercent) * 100;
                  return (
                    <div key={app.app} className="flex items-center gap-3">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                        title={app.category}
                      />
                      <span
                        className="w-28 shrink-0 truncate text-xs text-text-secondary"
                        title={app.app}
                      >
                        {app.app}
                      </span>
                      <div className="h-4 flex-1 overflow-hidden rounded bg-surface-hover">
                        <div
                          className="h-full rounded transition-all duration-500"
                          style={{ width: `${barWidth}%`, backgroundColor: color }}
                        />
                      </div>
                      <span className="w-24 shrink-0 text-right text-xs text-text-muted">
                        {formatMinutes(app.totalMinutes)} · {app.percentage}%
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ── Categories view ── */}
          {viewMode === "categories" && (
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="flex items-center justify-center">
                {donutData.length > 0 ? (
                  <DonutChart
                    className="h-52"
                    data={donutData}
                    category="value"
                    index="name"
                    colors={donutColors}
                    showAnimation
                    valueFormatter={(v) => `${formatMinutes(v)}`}
                  />
                ) : (
                  <p className="text-sm text-text-muted">Loading…</p>
                )}
              </div>
              <div className="space-y-1.5">
                {categoryBreakdown
                  .filter((c) => c.minutes > 0)
                  .sort((a, b) => b.minutes - a.minutes)
                  .map((cat) => {
                    const pct = grandTotal > 0
                      ? Math.round((cat.minutes / grandTotal) * 100)
                      : cat.percent;
                    return (
                      <button
                        key={cat.category}
                        onClick={() => {
                          setSelectedCategory(cat.category);
                          setViewMode("apps");
                        }}
                        className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-surface-hover transition-colors"
                      >
                        <span
                          className="h-3 w-3 rounded shrink-0"
                          style={{ backgroundColor: CATEGORY_COLORS[cat.category] ?? CATEGORY_COLORS.Other }}
                        />
                        <span className="flex-1 text-xs font-medium text-text-primary">{cat.category}</span>
                        <span className="text-xs text-text-muted">{formatMinutes(cat.minutes)}</span>
                        <span className="w-8 text-right text-xs font-semibold text-text-primary">{pct}%</span>
                        <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
