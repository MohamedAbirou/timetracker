import type { CategoryBreakdown } from "@/types";
import { formatMinutes, getCategoryColor } from "@/utils/activityUtils";
import { cn } from "@/utils/cn";
import { DonutChart } from "@tremor/react";

interface CategoryDonutChartProps {
  data: CategoryBreakdown[];
  title?: string;
  className?: string;
}

export function CategoryDonutChart({
  data,
  title = "Time by Category",
  className,
}: CategoryDonutChartProps) {
  const chartData = data.map((d) => ({
    name: d.category,
    value: d.minutes,
  }));

  const colors = data.map((d) => {
    const cat = d.category.toLowerCase();
    switch (cat) {
      case "productivity":
        return "emerald";
      case "communication":
        return "blue";
      case "browsing":
        return "amber";
      case "design":
        return "violet";
      case "documents":
        return "cyan";
      case "entertainment":
        return "red";
      default:
        return "gray";
    }
  });

  return (
    <div className={cn("card p-6", className)}>
      <h3 className="mb-4 text-sm font-medium text-text-secondary">{title}</h3>
      <DonutChart
        data={chartData}
        category="value"
        index="name"
        colors={colors as any}
        showAnimation
        showTooltip
      />
      <div className="mt-4 space-y-2">
        {data.map((d) => (
          <div key={d.category} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: getCategoryColor(d.category) }}
              />
              <span className="text-text-secondary">{d.category}</span>
            </div>
            <span className="font-medium text-text-primary">
              {formatMinutes(d.minutes)} ({d.percent}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
