import type { HourlyActivity } from "@/types";
import { cn } from "@/utils/cn";
import { AreaChart } from "@tremor/react";

interface HourlyActivityChartProps {
  data: HourlyActivity[];
  title?: string;
  className?: string;
}

export function HourlyActivityChart({
  data,
  title = "Activity by Hour",
  className,
}: HourlyActivityChartProps) {
  const chartData = data.map((d) => ({
    hour: `${d.hour.toString().padStart(2, "0")}:00`,
    "Activity %": d.avgPercent,
    "Minutes Tracked": d.minutesTracked,
  }));

  return (
    <div className={cn("card p-6", className)}>
      <h3 className="mb-4 text-sm font-medium text-text-secondary">{title}</h3>
      <AreaChart
        data={chartData}
        index="hour"
        categories={["Activity %"]}
        colors={["indigo"]}
        showLegend={false}
        showAnimation
        className="h-48"
        yAxisWidth={40}
        curveType="monotone"
      />
    </div>
  );
}
