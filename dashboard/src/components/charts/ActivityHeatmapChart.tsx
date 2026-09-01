import type { HeatmapDataPoint } from "@/types";
import { cn } from "@/utils/cn";
import { AreaChart } from "@tremor/react";

interface ActivityHeatmapChartProps {
  data: HeatmapDataPoint[];
  title?: string;
  className?: string;
}

export function ActivityHeatmapChart({
  data,
  title = "Peak Hours — When is your team most productive?",
  className,
}: ActivityHeatmapChartProps) {
  // Transform data for Tremor AreaChart: pivot by date
  const dates = [...new Set(data.map((d) => d.date))].sort();

  const chartData = Array.from({ length: 24 }, (_, hour) => {
    const row: Record<string, any> = {
      hour: `${hour.toString().padStart(2, "0")}:00`,
    };
    for (const date of dates) {
      const point = data.find((d) => d.date === date && d.hour === hour);
      row[date] = point?.activityPercent || 0;
    }
    return row;
  }).filter((row) => {
    const h = parseInt(row.hour);
    return h >= 7 && h <= 21;
  });

  return (
    <div className={cn("card p-6", className)}>
      <h3 className="mb-4 text-sm font-medium text-text-secondary">{title}</h3>
      <AreaChart
        data={chartData}
        index="hour"
        categories={dates}
        colors={["indigo", "violet", "cyan", "emerald", "amber", "rose", "blue"]}
        showLegend={dates.length > 1}
        showAnimation
        className="h-64"
        yAxisWidth={40}
        curveType="monotone"
      />
    </div>
  );
}
