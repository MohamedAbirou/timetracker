import { getActivityBadgeClass } from "@/utils/activityUtils";
import { cn } from "@/utils/cn";

interface ActivityBadgeProps {
  percent: number | null | undefined;
  className?: string;
  showLabel?: boolean;
}

export function ActivityBadge({
  percent,
  className,
  showLabel = true,
}: ActivityBadgeProps) {
  const badgeClass = getActivityBadgeClass(percent);

  return (
    <span className={cn("font-semibold text-sm", badgeClass, className)}>
      {percent != null ? `${percent}%` : showLabel ? "—" : ""}
    </span>
  );
}
