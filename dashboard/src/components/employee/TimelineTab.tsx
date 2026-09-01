import type { TrackedActivity, UserActivityData } from "@/types";
import { CATEGORY_COLORS } from "@/types";
import { getActivityColor } from "@/utils/activityUtils";
import { toDisplayDayjs, todayDisplayDate } from "@/utils/displayTime";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

interface TimelineTabProps {
  data: UserActivityData;
}

export function TimelineTab({ data }: TimelineTabProps) {
  const timelineRef = useRef<HTMLDivElement>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [timelineLoaded, setTimelineLoaded] = useState(false);

  const { sessions, activities, events, screenshots, date } = data;

  // Dynamic import vis-timeline
  useEffect(() => {
    let mounted = true;
    let timeline: any = null;

    async function initTimeline() {
      if (!timelineRef.current) return;

      const [{ Timeline, DataSet }] = await Promise.all([
        import("vis-timeline/standalone"),
      ]);

      if (!mounted || !timelineRef.current) return;

      const groups = new DataSet([
        { id: "sessions", content: "Sessions" },
        { id: "apps", content: "Apps" },
        { id: "events", content: "Events" },
      ]);

      const items = new DataSet<any>();

      // Session items
      sessions.forEach((sess, idx) => {
        items.add({
          id: `session-${idx}`,
          group: "sessions",
          start: new Date(sess.checkIn),
          end: sess.checkOut ? new Date(sess.checkOut) : new Date(),
          content: "",
          style: "background-color: #22c55e33; border-color: #22c55e;",
          type: "range",
        });

        // Pause overlays
        sess.pauses.forEach((pause, pIdx) => {
          items.add({
            id: `pause-${idx}-${pIdx}`,
            group: "sessions",
            start: new Date(pause.start),
            end: pause.end ? new Date(pause.end) : new Date(),
            content: "",
            style: "background-color: #ef444433; border-color: #ef4444;",
            type: "range",
          });
        });
      });

      // App items — merge consecutive same-app activities
      const GAP_TOLERANCE_MS = 3 * 60 * 1000;
      const appActivities = activities.filter(
        (a) => a.app !== "System" && a.app !== null,
      );

      let currentSegment: {
        app: string;
        category: string;
        start: Date;
        end: Date;
      } | null = null;

      appActivities.forEach((act, i) => {
        const ts = new Date(act.timestamp);
        const displayName = act.displayName || act.app || "Unknown";
        const category = act.category || "Other";

        if (
          !currentSegment ||
          currentSegment.app !== displayName ||
          ts.getTime() - currentSegment.end.getTime() > GAP_TOLERANCE_MS
        ) {
          if (currentSegment) {
            const color =
              CATEGORY_COLORS[currentSegment.category] || CATEGORY_COLORS.Other;
            items.add({
              id: `app-${i - 1}`,
              group: "apps",
              start: currentSegment.start,
              end: currentSegment.end,
              content: currentSegment.app,
              style: `background-color: ${color}33; border-color: ${color}; color: var(--color-text-primary); font-size: 10px;`,
              type: "range",
              title: `${currentSegment.app} (${currentSegment.category})\n${toDisplayDayjs(currentSegment.start).format("HH:mm")} – ${toDisplayDayjs(currentSegment.end).format("HH:mm")}`,
            });
          }
          currentSegment = { app: displayName, category, start: ts, end: ts };
        } else {
          currentSegment.end = ts;
        }
      });

      // Flush last segment
      if (currentSegment) {
        const seg = currentSegment as {
          app: string;
          category: string;
          start: Date;
          end: Date;
        };
        const color = CATEGORY_COLORS[seg.category] || CATEGORY_COLORS.Other;
        items.add({
          id: "app-last",
          group: "apps",
          start: seg.start,
          end: seg.end,
          content: seg.app,
          style: `background-color: ${color}33; border-color: ${color}; color: var(--color-text-primary); font-size: 10px;`,
          type: "range",
          title: `${seg.app} (${seg.category})\n${toDisplayDayjs(seg.start).format("HH:mm")} – ${toDisplayDayjs(seg.end).format("HH:mm")}`,
        });
      }

      // Event items
      const eventIcons: Record<string, string> = {
        check_in: "▶",
        check_out: "■",
        pause: "⏸",
        resume: "▶",
      };
      const eventColors: Record<string, string> = {
        check_in: "#22c55e",
        check_out: "#ef4444",
        pause: "#f59e0b",
        resume: "#3b82f6",
      };

      events.forEach((evt, i) => {
        items.add({
          id: `event-${i}`,
          group: "events",
          start: new Date(evt.timestamp),
          content: eventIcons[evt.action] || "●",
          style: `color: ${eventColors[evt.action] || "#6b7280"}; font-size: 14px;`,
          type: "point",
          title: `${evt.action} at ${toDisplayDayjs(evt.timestamp).format("HH:mm:ss")}${evt.location ? ` (${evt.location})` : ""}`,
        });
      });

      // Calculate time range
      let start: Date, end: Date;
      if (sessions.length > 0) {
        start = new Date(sessions[0].checkIn);
        end = sessions[sessions.length - 1].checkOut
          ? new Date(sessions[sessions.length - 1].checkOut!)
          : new Date();
        start = new Date(start.getTime() - 30 * 60 * 1000);
        end = new Date(end.getTime() + 30 * 60 * 1000);
      } else {
        start = toDisplayDayjs(date).hour(10).minute(0).toDate();
        end = toDisplayDayjs(date).hour(19).minute(0).toDate();
      }

      const isToday = date === todayDisplayDate();

      const options = {
        start,
        end,
        min: toDisplayDayjs(date).startOf("day").toDate(),
        max: toDisplayDayjs(date).endOf("day").toDate(),
        zoomMin: 15 * 60 * 1000,
        zoomMax: 24 * 60 * 60 * 1000,
        orientation: { axis: "top" as const },
        stack: false,
        showCurrentTime: isToday,
        height: "200px",
      };

      timeline = new Timeline(timelineRef.current, items, groups, options);
      setTimelineLoaded(true);
    }

    initTimeline();

    return () => {
      mounted = false;
      if (timeline) timeline.destroy();
    };
  }, [sessions, activities, events, date]);

  // Activity log table
  const displayActivities = useMemo(() => {
    return activities
      .filter((a) => a.windowTitle !== "Block Summary")
      .slice(0, 100);
  }, [activities]);

  const totalActivities = activities.filter(
    (a) => a.windowTitle !== "Block Summary",
  ).length;

  // Group by hour
  const hourGroups = useMemo(() => {
    const groups: Record<number, TrackedActivity[]> = {};
    for (const act of displayActivities) {
      const hour = toDisplayDayjs(act.timestamp).hour();
      if (!groups[hour]) groups[hour] = [];
      groups[hour].push(act);
    }
    return Object.entries(groups)
      .map(([hour, acts]) => ({ hour: parseInt(hour), activities: acts }))
      .sort((a, b) => a.hour - b.hour);
  }, [displayActivities]);

  return (
    <div className="space-y-4">
      {/* Timeline scoped styles — override vis-timeline defaults for our design system */}
      <style>{`
        .vis-timeline {
          border: 1px solid var(--color-border-default) !important;
          background: var(--color-surface-overlay) !important;
          border-radius: var(--radius-md);
          font-family: var(--font-sans);
        }
        .vis-timeline .vis-panel.vis-top,
        .vis-timeline .vis-panel.vis-bottom {
          border-color: var(--color-border-default) !important;
        }
        .vis-timeline .vis-panel.vis-background {
          background: var(--color-surface-overlay) !important;
        }
        .vis-timeline .vis-time-axis .vis-text {
          color: var(--color-text-secondary) !important;
          font-size: 11px;
        }
        .vis-timeline .vis-time-axis .vis-grid.vis-minor {
          border-color: var(--color-border-subtle) !important;
        }
        .vis-timeline .vis-time-axis .vis-grid.vis-major {
          border-color: var(--color-border-default) !important;
        }
        .vis-timeline .vis-labelset .vis-label {
          color: var(--color-text-secondary) !important;
          border-color: var(--color-border-default) !important;
          background: var(--color-surface-raised) !important;
          font-size: 11px;
          font-weight: 500;
        }
        .vis-timeline .vis-foreground .vis-group {
          border-color: var(--color-border-subtle) !important;
          background: transparent !important;
        }
        .vis-timeline .vis-item {
          border-radius: 4px;
          font-size: 10px;
          font-family: var(--font-sans);
        }
        .vis-timeline .vis-item.vis-range {
          box-shadow: none !important;
        }
        .vis-timeline .vis-item.vis-selected {
          box-shadow: 0 0 0 2px var(--color-brand-primary) !important;
        }
        .vis-timeline .vis-item .vis-item-content {
          padding: 1px 5px;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }
        .vis-timeline .vis-item.vis-point .vis-dot {
          border-width: 3px;
        }
        .vis-timeline .vis-current-time {
          background-color: var(--color-brand-primary) !important;
          width: 2px !important;
        }
        .vis-tooltip {
          background: var(--color-surface-overlay) !important;
          border: 1px solid var(--color-border-default) !important;
          border-radius: var(--radius-md) !important;
          color: var(--color-text-primary) !important;
          font-family: var(--font-sans) !important;
          font-size: 12px !important;
          padding: 6px 10px !important;
          box-shadow: var(--shadow-card) !important;
          white-space: pre-line !important;
        }
      `}</style>

      {/* vis-timeline container */}
      <div ref={timelineRef} className="min-h-[200px]" />

      {/* Screenshot strip */}
      {screenshots.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Screenshots
          </h4>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {screenshots.map((ss) => (
              <button
                key={ss.id}
                onClick={() => setLightboxUrl(ss.screenshotUrl)}
                className="group relative flex-shrink-0 overflow-hidden rounded-lg border border-border transition-all hover:border-brand-primary"
              >
                <img
                  src={ss.screenshotUrl}
                  alt={`Screenshot at ${toDisplayDayjs(ss.timestamp).format("HH:mm")}`}
                  loading="lazy"
                  className="h-20 w-32 object-cover"
                />
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                  {toDisplayDayjs(ss.timestamp).format("HH:mm")}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Activity log table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Activity Log
          </h4>
          {totalActivities > 100 && (
            <span className="text-xs text-text-muted">
              Showing 100 of {totalActivities} events
            </span>
          )}
        </div>

        <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-overlay">
              <tr className="text-xs text-text-muted">
                <th className="px-3 py-2 text-left font-medium">Time</th>
                <th className="px-3 py-2 text-left font-medium">App</th>
                <th className="px-3 py-2 text-left font-medium">
                  Window Title
                </th>
                <th className="px-3 py-2 text-left font-medium">Input</th>
                <th className="px-3 py-2 text-right font-medium">Activity %</th>
              </tr>
            </thead>
            <tbody>
              {hourGroups.map((group) => (
                <>
                  <tr key={`hour-${group.hour}`}>
                    <td
                      colSpan={5}
                      className="sticky top-8 border-y border-border-subtle bg-surface-hover px-3 py-1 text-xs font-semibold text-brand-primary"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-primary/60" />
                        {group.hour.toString().padStart(2, "0")}:00
                        <span className="font-normal text-text-muted">
                          · {group.activities.length} event
                          {group.activities.length !== 1 ? "s" : ""}
                        </span>
                      </span>
                    </td>
                  </tr>
                  {group.activities.map((act) => (
                    <tr
                      key={act.id}
                      className="border-t border-border-subtle hover:bg-surface-hover/50"
                    >
                      <td className="whitespace-nowrap px-3 py-1.5 text-text-secondary">
                        {toDisplayDayjs(act.timestamp).format("HH:mm")}
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2 w-2 flex-shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                CATEGORY_COLORS[act.category] ||
                                CATEGORY_COLORS.Other,
                            }}
                          />
                          <span className="truncate text-text-primary max-w-[120px]">
                            {act.displayName}
                          </span>
                        </div>
                      </td>
                      <td
                        className="max-w-[200px] truncate px-3 py-1.5 text-text-muted"
                        title={act.windowTitle || ""}
                      >
                        {act.windowTitle || "—"}
                      </td>
                      <td className="px-3 py-1.5 text-text-muted">
                        {act.input || "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <span
                          style={{
                            color: getActivityColor(act.activityPercent),
                          }}
                          className="font-medium"
                        >
                          {act.activityPercent != null
                            ? `${act.activityPercent}%`
                            : "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-surface-overlay p-2 text-text-primary hover:bg-surface-hover"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Screenshot full view"
            className="max-h-[90vh] max-w-[90vw] rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
