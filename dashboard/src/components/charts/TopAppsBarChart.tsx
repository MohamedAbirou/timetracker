import { CATEGORY_COLORS } from "@/types";
import { cn } from "@/utils/cn";

interface TopAppsBarChartProps {
  data: Array<{ app: string; minutes: number; percent: number; category: string }>;
  title?: string;
  className?: string;
}

export function TopAppsBarChart({ data, title = "Top Apps", className }: TopAppsBarChartProps) {
  const maxPercent = Math.max(...data.map((d) => d.percent), 1);

  return (
    <div className={cn("card p-6 space-y-2", className)}>
      <h3 className="mb-4 text-sm font-medium text-text-secondary">{title}</h3>
      {data.map((d) => {
        const color = CATEGORY_COLORS[d.category] ?? CATEGORY_COLORS.Other;
        const barWidth = (d.percent / maxPercent) * 100;
        return (
          <div key={d.app} className="flex items-center gap-3">
            <span className="w-28 shrink-0 truncate text-right text-xs text-text-secondary" title={d.app}>
              {d.app}
            </span>
            <div className="h-5 flex-1 overflow-hidden rounded bg-surface-hover">
              <div
                className="h-full rounded transition-all duration-500"
                style={{ width: `${barWidth}%`, backgroundColor: color }}
              />
            </div>
            <span className="w-20 shrink-0 text-right text-xs text-text-muted">
              {d.minutes}m &middot; {d.percent}%
            </span>
          </div>
        );
      })}
    </div>
  );
}
