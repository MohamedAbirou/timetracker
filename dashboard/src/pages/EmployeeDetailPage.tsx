import { BreakdownTab } from "@/components/employee/BreakdownTab";
import { DevicesTab } from "@/components/employee/DevicesTab";
import { ScreenshotsTab } from "@/components/employee/ScreenshotsTab";
import { TimelineTab } from "@/components/employee/TimelineTab";
import { StatCard } from "@/components/ui/StatCard";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import { useUserActivity } from "@/hooks/useUserActivity";
import { useUserStats } from "@/hooks/useUserStats";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import type { AttendanceAuditLogEntry, UserActivityData } from "@/types";
import { cn } from "@/utils/cn";
import { formatDuration, toDisplayDayjs } from "@/utils/displayTime";
import {
  Activity,
  ArrowLeft,
  Calendar,
  Camera,
  Clock,
  History,
  Pause,
  Star,
} from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

type TabKey =
  | "breakdown"
  | "timeline"
  | "screenshots"
  | "attendance"
  | "devices";

export default function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { startDate, endDate } = useDateStore();
  const { isAdminUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState<TabKey>("breakdown");

  const employeeId = Number(id);
  const { data, isLoading, error } = useUserActivity(employeeId);
  const { data: userStats } = useUserStats(employeeId);
  const { data: auditLogs } = useAuditLogs(employeeId);

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: "breakdown", label: "Breakdown" },
    { key: "timeline", label: "Timeline" },
    {
      key: "screenshots",
      label: "Screenshots",
      count: data?.screenshots?.length,
    },
    { key: "attendance", label: "Attendance", count: auditLogs?.length },
    { key: "devices", label: "Devices" },
  ];

  const isSingleDay = startDate === endDate;

  return (
    <div className="space-y-6">
      {/* Back button + Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={() =>
              navigate(isAdminUser() ? "/admin/employees" : "/employees")
            }
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          {data && (
            <UserAvatar
              name={data.employee?.fullName || "User"}
              isCheckedIn={data.employee?.isCheckedIn}
              isCurrentlyPaused={data.employee?.isCurrentlyPaused}
              size="lg"
            />
          )}
          <div>
            <h1 className="text-xl font-bold text-text-primary">
              {data?.employee?.fullName || `Employee #${id}`}
            </h1>
            {data?.employee?.jobTitle && (
              <p className="text-sm text-text-muted">
                {data.employee.jobTitle}
              </p>
            )}
            <p className="text-xs text-text-muted">
              {isSingleDay
                ? toDisplayDayjs(startDate).format("MMM D, YYYY")
                : `${toDisplayDayjs(startDate).format("MMM D")} – ${toDisplayDayjs(endDate).format("MMM D, YYYY")}`}
            </p>
          </div>
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-24">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-signal-error/10 p-6 text-center text-sm text-signal-error">
          Failed to load employee data. Please try again.
        </div>
      )}

      {data && !isLoading && (
        <>
          {/* Summary stats */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <StatCard
              title="Active Time"
              value={formatDuration(data.summary?.totalWorkedSeconds || 0)}
              icon={<Clock className="h-5 w-5 text-signal-success" />}
            />
            <StatCard
              title="Avg Activity"
              value={`${Math.round(data.summary?.avgActivityPercent || 0)}%`}
              icon={<Activity className="h-5 w-5 text-brand-primary" />}
            />
            <StatCard
              title="Screenshots"
              value={data.screenshots?.length || 0}
              icon={<Camera className="h-5 w-5 text-brand-accent" />}
            />
            <StatCard
              title="Pause Time"
              value={formatDuration(data.summary?.totalPausedSeconds || 0)}
              icon={<Pause className="h-5 w-5 text-signal-warning" />}
            />
            {userStats ? (
              <>
                <StatCard
                  title="Active Days"
                  value={`${userStats.activeDays}/${userStats.totalDays}`}
                  icon={<Calendar className="h-5 w-5 text-brand-secondary" />}
                />
                <StatCard
                  title="Top App"
                  value={userStats.topApp || "—"}
                  icon={<Star className="h-5 w-5 text-signal-mid" />}
                />
              </>
            ) : (
              <>
                <StatCard
                  title="Active Days"
                  value="—"
                  icon={<Calendar className="h-5 w-5 text-brand-secondary" />}
                />
                <StatCard
                  title="Top App"
                  value="—"
                  icon={<Star className="h-5 w-5 text-signal-mid" />}
                />
              </>
            )}
          </div>

          {/* Tabs */}
          <div className="card">
            <div className="flex border-b border-border overflow-x-auto">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "flex items-center gap-2 whitespace-nowrap px-5 py-3 text-sm font-medium transition-colors",
                    activeTab === tab.key
                      ? "border-b-2 border-brand-primary text-brand-primary"
                      : "text-text-muted hover:text-text-secondary",
                  )}
                >
                  {tab.label}
                  {tab.count !== undefined && tab.count > 0 && (
                    <span className="rounded-full bg-surface-overlay px-1.5 py-0.5 text-[10px] font-medium text-text-muted ring-1 ring-border">
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="p-5">
              {activeTab === "breakdown" && <BreakdownTab data={data} />}
              {activeTab === "timeline" && <TimelineTab data={data} />}
              {activeTab === "screenshots" && (
                <ScreenshotsTab screenshots={data.screenshots} />
              )}
              {activeTab === "attendance" && (
                <AttendanceTab data={data} auditLogs={auditLogs || []} />
              )}
              {activeTab === "devices" && (
                <DevicesTab employeeId={employeeId} />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Attendance Tab ───────────────────────────────────────────────────────────

function AttendanceTab({
  data,
  auditLogs,
}: {
  data: UserActivityData;
  auditLogs: AttendanceAuditLogEntry[];
}) {
  const { sessions, events } = data;

  return (
    <div className="space-y-6">
      {/* Sessions */}
      {sessions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Sessions
          </h4>
          <div className="space-y-2">
            {sessions.map((sess, i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-lg border border-border bg-surface-overlay p-3"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-signal-success/10">
                  <Clock className="h-4 w-4 text-signal-success" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-sm text-text-primary">
                    <span className="font-mono">
                      {toDisplayDayjs(sess.checkIn).format("HH:mm")}
                    </span>
                    <span className="text-text-muted">→</span>
                    <span className="font-mono">
                      {sess.checkOut
                        ? toDisplayDayjs(sess.checkOut).format("HH:mm")
                        : "Active"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-text-muted mt-0.5">
                    <span>Worked: {formatDuration(sess.workedSeconds)}</span>
                    {sess.pausedSeconds > 0 && (
                      <span>Paused: {formatDuration(sess.pausedSeconds)}</span>
                    )}
                    {sess.pauses.length > 0 && (
                      <span>
                        {sess.pauses.length} break
                        {sess.pauses.length !== 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Events */}
      {events.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Events
          </h4>
          <div className="rounded-lg border border-border overflow-hidden">
            {events.map((evt, i) => (
              <div
                key={`${evt.id}-${i}`}
                className={cn(
                  "flex items-center gap-3 px-4 py-2 text-sm",
                  i > 0 && "border-t border-border-subtle",
                )}
              >
                <span className="w-16 shrink-0 font-mono text-xs text-text-muted">
                  {toDisplayDayjs(evt.timestamp).format("HH:mm:ss")}
                </span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 font-mono text-[10px] font-medium",
                    evt.action === "check_in" &&
                      "bg-signal-success/10 text-signal-success",
                    evt.action === "check_out" &&
                      "bg-brand-primary/10 text-brand-primary",
                    evt.action === "pause" &&
                      "bg-signal-warning/10 text-signal-warning",
                    evt.action === "resume" &&
                      "bg-brand-accent/10 text-brand-accent",
                  )}
                >
                  {evt.action.replace("_", " ")}
                </span>
                {evt.ip && (
                  <span className="text-xs text-text-muted">{evt.ip}</span>
                )}
                {evt.location && (
                  <span className="text-xs text-text-muted">
                    {evt.location}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit logs */}
      {auditLogs.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
            <History className="h-3.5 w-3.5" />
            Change History
          </h4>
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-lg border border-border bg-surface-overlay p-3"
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-signal-warning/10 text-signal-warning">
                      {log.changeType.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-text-muted">
                      {toDisplayDayjs(log.date).format("MMM D, YYYY")}
                    </span>
                  </div>
                  <span className="text-[10px] text-text-muted">
                    {toDisplayDayjs(log.createdAt).format("MMM D HH:mm")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="text-text-secondary">
                    by{" "}
                    <span className="font-medium text-text-primary">
                      {log.changedByName}
                    </span>
                  </span>
                  {log.oldCheckInTime && log.newCheckInTime && (
                    <span className="text-text-muted">
                      Check-in:{" "}
                      {toDisplayDayjs(log.oldCheckInTime).format("HH:mm")} →{" "}
                      <span className="text-text-primary font-medium">
                        {toDisplayDayjs(log.newCheckInTime).format("HH:mm")}
                      </span>
                    </span>
                  )}
                  {log.oldCheckOutTime && log.newCheckOutTime && (
                    <span className="text-text-muted">
                      Check-out:{" "}
                      {toDisplayDayjs(log.oldCheckOutTime).format("HH:mm")} →{" "}
                      <span className="text-text-primary font-medium">
                        {toDisplayDayjs(log.newCheckOutTime).format("HH:mm")}
                      </span>
                    </span>
                  )}
                  {!log.oldCheckInTime && log.newCheckInTime && (
                    <span className="text-text-muted">
                      Check-in:{" "}
                      <span className="text-text-primary font-medium">
                        {toDisplayDayjs(log.newCheckInTime).format("HH:mm")}
                      </span>
                    </span>
                  )}
                  {!log.oldCheckOutTime && log.newCheckOutTime && (
                    <span className="text-text-muted">
                      Check-out:{" "}
                      <span className="text-text-primary font-medium">
                        {toDisplayDayjs(log.newCheckOutTime).format("HH:mm")}
                      </span>
                    </span>
                  )}
                </div>
                {log.reason && (
                  <p className="mt-1.5 text-xs italic text-text-muted">
                    "{log.reason}"
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {sessions.length === 0 &&
        events.length === 0 &&
        auditLogs.length === 0 && (
          <div className="py-12 text-center text-sm text-text-muted">
            No attendance data for this period.
          </div>
        )}
    </div>
  );
}
