import { cn } from "@/utils/cn";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface DailyTrendChartProps {
  data: Array<{ date: string; avgActivity: number; hours?: number }>;
  title?: string;
  className?: string;
}

function barColor(value: number) {
  if (value >= 70) return "#10b981"; // emerald
  if (value >= 50) return "#f59e0b"; // amber
  return "#f43f5e"; // rose
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const value: number = payload[0].value;
  return (
    <div className="rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-xs shadow-lg">
      <p className="font-medium text-text-primary">{label}</p>
      <p className="mt-0.5 font-semibold" style={{ color: barColor(value) }}>
        {value}% avg activity
      </p>
    </div>
  );
}

export function DailyTrendChart({
  data,
  title = "Daily Activity Pulse",
  className,
}: DailyTrendChartProps) {
  const chartData = useMemo(
    () => data.map((d) => ({ ...d, date: d.date.length > 7 ? d.date.slice(5) : d.date })),
    [data],
  );

  return (
    <div className={cn("card flex flex-col p-4 pb-3", className)} style={{ minHeight: 0 }}>
      {/* Header row */}
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <h3 className="text-sm font-medium text-text-secondary">{title}</h3>
        <div className="flex items-center gap-3 text-[11px] text-text-muted">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" />
            ≥70%
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-amber-400" />
            50–70%
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-rose-500" />
            &lt;50%
          </span>
        </div>
      </div>

      {data.length < 2 ? (
        <div className="flex flex-1 items-center justify-center py-16 text-sm text-text-muted">
          At least 2 days of data needed to show trend
        </div>
      ) : (
        <div className="flex-1" style={{ minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "currentColor" }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              className="text-text-muted"
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]}
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 10, fill: "currentColor" }}
              tickLine={false}
              axisLine={false}
              width={42}
              className="text-text-muted"
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
            {/* Reference lines at performance thresholds */}
            <ReferenceLine
              y={70}
              stroke="#10b981"
              strokeDasharray="4 3"
              strokeOpacity={0.45}
              strokeWidth={1}
            />
            <ReferenceLine
              y={50}
              stroke="#f59e0b"
              strokeDasharray="4 3"
              strokeOpacity={0.45}
              strokeWidth={1}
            />
            <Bar dataKey="avgActivity" radius={[3, 3, 0, 0]} maxBarSize={28}>
              {chartData.map((entry, i) => (
                <Cell key={i} fill={barColor(entry.avgActivity)} fillOpacity={0.82} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
