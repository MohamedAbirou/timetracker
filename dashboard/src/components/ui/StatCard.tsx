import { cn } from "@/utils/cn";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: number;
  trendLabel?: string;
  icon?: React.ReactNode;
  className?: string;
}

export function StatCard({
  title,
  value,
  subtitle,
  trend,
  trendLabel = "vs prev period",
  icon,
  className,
}: StatCardProps) {
  return (
    <div className={cn("card p-5", className)}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-text-secondary">{title}</p>
          <p className="mt-2 text-3xl font-semibold text-text-primary">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-text-muted">{subtitle}</p>
          )}
        </div>
        {icon && (
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-overlay ring-1 ring-border">
            {icon}
          </div>
        )}
      </div>
      {trend !== undefined && (
        <div className="mt-3 flex items-center gap-1">
          {trend > 0 ? (
            <TrendingUp className="h-3.5 w-3.5 text-signal-high" />
          ) : trend < 0 ? (
            <TrendingDown className="h-3.5 w-3.5 text-signal-low" />
          ) : (
            <Minus className="h-3.5 w-3.5 text-text-muted" />
          )}
          <span
            className={cn(
              "text-xs font-medium",
              trend > 0
                ? "text-signal-high"
                : trend < 0
                  ? "text-signal-low"
                  : "text-text-muted"
            )}
          >
            {trend > 0 ? "+" : ""}
            {trend}% {trendLabel}
          </span>
        </div>
      )}
    </div>
  );
}
