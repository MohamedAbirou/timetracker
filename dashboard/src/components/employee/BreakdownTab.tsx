import { CategoryDonutChart } from "@/components/charts/CategoryDonutChart";
import { HourlyActivityChart } from "@/components/charts/HourlyActivityChart";
import { TopAppsBarChart } from "@/components/charts/TopAppsBarChart";
import type { UserActivityData } from "@/types";
import { formatDuration } from "@/utils/displayTime";
import { Activity, Camera, Clock, Pause } from "lucide-react";

interface BreakdownTabProps {
  data: UserActivityData;
}

export function BreakdownTab({ data }: BreakdownTabProps) {
  const { summary } = data;

  const miniStats = [
    {
      label: "Worked",
      value: formatDuration(summary.totalWorkedSeconds),
      icon: Clock,
      iconColor: "text-brand-primary",
      iconBg: "bg-brand-primary/10",
    },
    {
      label: "Active Minutes",
      value: `${summary.totalActiveMinutes}m`,
      icon: Activity,
      iconColor: "text-signal-success",
      iconBg: "bg-signal-success/10",
    },
    {
      label: "Idle Minutes",
      value: `${summary.totalIdleMinutes}m`,
      icon: Pause,
      iconColor: "text-signal-warning",
      iconBg: "bg-signal-warning/10",
    },
    {
      label: "Screenshots",
      value: summary.totalScreenshots.toString(),
      icon: Camera,
      iconColor: "text-brand-accent",
      iconBg: "bg-brand-accent/10",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Mini stats strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {miniStats.map((stat) => (
          <div
            key={stat.label}
            className="flex items-center gap-3 rounded-lg bg-surface-overlay p-3"
          >
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-md ${stat.iconBg}`}
            >
              <stat.icon className={`h-4 w-4 ${stat.iconColor}`} />
            </div>
            <div>
              <p className="text-xs text-text-muted">{stat.label}</p>
              <p className="text-sm font-semibold text-text-primary">
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <CategoryDonutChart data={summary.categoryBreakdown} />
        <TopAppsBarChart data={summary.topApps} />
      </div>

      {/* Hourly activity */}
      <HourlyActivityChart data={summary.activityByHour} />
    </div>
  );
}
