import { ActivityBadge } from "@/components/ui/ActivityBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useUserActivity } from "@/hooks/useUserActivity";
import type { EmployeeOverview } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/displayTime";
import { ChevronDown, Clock, Monitor, Pause } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { BreakdownTab } from "./BreakdownTab";
import { ScreenshotsTab } from "./ScreenshotsTab";
import { TimelineTab } from "./TimelineTab";

interface EmployeeCardProps {
  employee: EmployeeOverview;
  defaultExpanded?: boolean;
  /** Controlled expanded state. When provided, the card is fully controlled by the parent. */
  expanded?: boolean;
  /** Called when the user clicks the card header in controlled mode. */
  onToggle?: () => void;
}

type TabKey = "breakdown" | "timeline" | "screenshots";

export const EmployeeCard = memo(function EmployeeCard({
  employee,
  defaultExpanded = false,
  expanded: expandedProp,
  onToggle,
}: EmployeeCardProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const isControlled = expandedProp !== undefined;
  const expanded = isControlled ? expandedProp : internalExpanded;

  function handleToggle() {
    if (isControlled) {
      onToggle?.();
    } else {
      setInternalExpanded((v) => !v);
    }
  }

  const [activeTab, setActiveTab] = useState<TabKey>("breakdown");

  const { data: activityData, isLoading, error } = useUserActivity(employee.id);

  const tabs: { key: TabKey; label: string }[] = [
    { key: "breakdown", label: "Breakdown" },
    { key: "timeline", label: "Timeline" },
    { key: "screenshots", label: "Screenshots" },
  ];

  const statusColor = useMemo(() => {
    if (employee.isCheckedIn && employee.isCurrentlyPaused)
      return "bg-signal-warning";
    if (employee.isCheckedIn) return "bg-signal-success";
    return "bg-text-muted";
  }, [employee.isCheckedIn, employee.isCurrentlyPaused]);

  const statusLabel = employee.isCheckedIn
    ? employee.isCurrentlyPaused
      ? "paused"
      : "active"
    : "offline";

  return (
    <div
      className={cn(
        "card transition-all",
        expanded && "ring-1 ring-brand-primary/30",
      )}
    >
      {/* Collapsed header */}
      <button
        onClick={handleToggle}
        className="flex w-full items-center gap-4 p-4 text-left"
      >
        <div className="relative">
          <UserAvatar
            name={employee.fullName}
            isCheckedIn={employee.isCheckedIn}
            isCurrentlyPaused={employee.isCurrentlyPaused}
            size="md"
          />
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface-card",
              statusColor,
            )}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-text-primary">
              {employee.fullName}
            </span>
            <span className="text-xs text-text-muted capitalize">
              {statusLabel}
            </span>
          </div>
          {employee.jobTitle && (
            <p className="truncate text-xs text-text-muted">
              {employee.jobTitle}
            </p>
          )}
        </div>

        {/* Stats strip */}
        <div className="hidden items-center gap-6 md:flex">
          <div className="flex items-center gap-1.5 text-sm text-text-secondary">
            <Clock className="h-3.5 w-3.5 text-brand-primary/70" />
            <span>{formatDuration(employee.totalWorkedSeconds)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-text-secondary">
            <Monitor className="h-3.5 w-3.5 text-brand-accent/70" />
            <span>{employee.eventCount}</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-text-secondary">
            <Pause className="h-3.5 w-3.5 text-signal-warning/80" />
            <span>{formatDuration(employee.totalPausedSeconds)}</span>
          </div>
          <ActivityBadge percent={employee.avgActivityPercent} />
        </div>

        <ChevronDown
          className={cn(
            "h-5 w-5 flex-shrink-0 text-text-muted transition-transform",
            expanded && "rotate-180",
          )}
        />
      </button>

      {/* Mobile stats */}
      <div className="flex items-center gap-4 border-t border-border-subtle px-4 py-2 md:hidden">
        <div className="flex items-center gap-1 text-xs text-text-secondary">
          <Clock className="h-3 w-3" />
          {formatDuration(employee.totalWorkedSeconds)}
        </div>
        <div className="flex items-center gap-1 text-xs text-text-secondary">
          <Monitor className="h-3 w-3" />
          {employee.eventCount}
        </div>
        <div className="flex items-center gap-1 text-xs text-text-secondary">
          <Pause className="h-3 w-3" />
          {formatDuration(employee.totalPausedSeconds)}
        </div>
        <ActivityBadge percent={employee.avgActivityPercent} />
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="border-t border-border">
          {/* Tabs */}
          <div className="flex border-b border-border-subtle">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "px-4 py-2.5 text-sm font-medium transition-colors",
                  activeTab === tab.key
                    ? "border-b-2 border-brand-primary text-brand-primary"
                    : "text-text-muted hover:text-text-secondary",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="p-4">
            {isLoading && (
              <div className="flex items-center justify-center py-12">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
              </div>
            )}
            {error && (
              <div className="rounded-lg bg-signal-error/10 p-4 text-center text-sm text-signal-error">
                Failed to load activity data. Please try again.
              </div>
            )}
            {activityData && !isLoading && (
              <>
                {activeTab === "breakdown" && (
                  <BreakdownTab data={activityData} />
                )}
                {activeTab === "timeline" && (
                  <TimelineTab data={activityData} />
                )}
                {activeTab === "screenshots" && (
                  <ScreenshotsTab screenshots={activityData.screenshots} />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
