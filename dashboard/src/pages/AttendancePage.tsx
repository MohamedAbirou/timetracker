import {
  exportMonthlyAttendance,
  updateAttendance,
} from "@/api/attendance.api";
import { InsightsPanel } from "@/components/attendance/InsightsPanel";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAttendance } from "@/hooks/useAttendance";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import type { AttendanceAuditLogEntry, AttendanceHistoryEntry } from "@/types";
import { formatMinutes } from "@/utils/activityUtils";
import { cn } from "@/utils/cn";
import { formatDuration, toDisplayDayjs } from "@/utils/displayTime";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarX,
  ChevronDown,
  Clock,
  Coffee,
  FileSpreadsheet,
  History,
  LogIn,
  LogOut,
  Pencil,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

// ── Types ──────────────────────────────────────────────────────────────────
interface EmployeeGroup {
  employee: NonNullable<AttendanceHistoryEntry["employee"]>;
  entries: AttendanceHistoryEntry[];
  daysPresent: number;
  totalWorkedSeconds: number;
  totalPausedSeconds: number;
  avgCheckInHour: number | null;
  latestEntry: AttendanceHistoryEntry | null;
}

// ── Constants ──────────────────────────────────────────────────────────────
const WORK_DAY_SECONDS = 8 * 3600;
const LATE_THRESHOLD_HOUR = 11.5;

// ── Helpers ────────────────────────────────────────────────────────────────
function toDecimalHour(iso: string | null): number | null {
  if (!iso) return null;
  const d = toDisplayDayjs(iso);
  return d.hour() + d.minute() / 60;
}

function formatHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh.toString().padStart(2, "0")}:${mm.toString().padStart(2, "0")}`;
}

function pauseRating(workedS: number, pausedS: number) {
  if (workedS === 0) return null;
  const ratio = pausedS / (workedS + pausedS);
  if (ratio < 0.1)
    return { label: "Minimal breaks", color: "text-signal-success" };
  if (ratio < 0.25) return { label: "Normal breaks", color: "text-signal-mid" };
  return { label: "Excessive breaks", color: "text-signal-low" };
}

function isSuperAdmin(accessLevel: string | null | undefined): boolean {
  if (!accessLevel) return false;
  return accessLevel
    .split(",")
    .map((l) => l.trim())
    .includes("super-admin");
}

// ── Status Badge ───────────────────────────────────────────────────────────
function StatusBadge({ entry }: { entry: AttendanceHistoryEntry | null }) {
  if (!entry || entry.status === "no_data") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-surface-hover px-2 py-0.5 text-xs font-medium text-text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-text-muted" />
        Absent
      </span>
    );
  }
  if (entry.status === "still_in") {
    const last = entry.events[entry.events.length - 1];
    if (last?.type === "break_start") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-signal-warning/10 px-2 py-0.5 text-xs font-medium text-signal-warning">
          <span className="h-1.5 w-1.5 rounded-full bg-signal-warning" />
          On Break
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-signal-success/10 px-2 py-0.5 text-xs font-medium text-signal-success">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-success" />
        Working Now
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/10 px-2 py-0.5 text-xs font-medium text-brand-primary">
      <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" />
      Done
    </span>
  );
}

// ── Manual entry badge ─────────────────────────────────────────────────────
function ManualBadge({ entry }: { entry: AttendanceHistoryEntry }) {
  if (!entry.isManualEntry) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-signal-warning/10 px-2 py-0.5 text-xs font-medium text-signal-warning"
      title={entry.manualEntryNote || "Manually edited by admin"}
    >
      <Pencil className="h-2.5 w-2.5" />
      Edited
    </span>
  );
}

// ── Punctuality chip ───────────────────────────────────────────────────────
function PunctualityChip({ checkInHour }: { checkInHour: number | null }) {
  if (checkInHour === null) return null;
  const diffMin = Math.round((checkInHour - LATE_THRESHOLD_HOUR) * 60);
  if (diffMin <= 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-signal-success">
        <Zap className="h-3 w-3" />
        On time
      </span>
    );
  }
  const color = diffMin < 30 ? "text-signal-mid" : "text-signal-low";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[10px] font-medium",
        color,
      )}
    >
      <AlertTriangle className="h-3 w-3" />
      {formatMinutes(diffMin)} late
    </span>
  );
}

// ── Hours progress bar ─────────────────────────────────────────────────────
function HoursBar({ workedSeconds }: { workedSeconds: number }) {
  const ratio = Math.min(workedSeconds / WORK_DAY_SECONDS, 1);
  const isOver = workedSeconds > WORK_DAY_SECONDS;
  const barColor = isOver
    ? "bg-signal-mid"
    : ratio >= 0.875
      ? "bg-signal-success"
      : ratio >= 0.5
        ? "bg-brand-primary"
        : "bg-signal-low";
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
      <div
        className={cn("h-full rounded-full transition-all", barColor)}
        style={{ width: `${Math.min(ratio * 100, 100)}%` }}
      />
    </div>
  );
}

// ── Attendance Edit Modal (Super-Admin Only) ───────────────────────────────
function EditAttendanceModal({
  employee,
  entry,
  onClose,
}: {
  employee: NonNullable<AttendanceHistoryEntry["employee"]>;
  entry: AttendanceHistoryEntry;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [checkIn, setCheckIn] = useState(
    entry.clockIn ? toDisplayDayjs(entry.clockIn).format("HH:mm") : "09:00",
  );
  const [checkOut, setCheckOut] = useState(
    entry.clockOut ? toDisplayDayjs(entry.clockOut).format("HH:mm") : "",
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!checkIn) {
      toast.error("Check-in time is required");
      return;
    }
    setSaving(true);
    try {
      const date = entry.date;
      const checkInTime = toDisplayDayjs(`${date} ${checkIn}`).toISOString();
      const checkOutTime = checkOut
        ? toDisplayDayjs(`${date} ${checkOut}`).toISOString()
        : undefined;

      await updateAttendance({
        employeeId: employee.id,
        date,
        checkInTime,
        checkOutTime,
        reason: reason || undefined,
      });

      toast.success("Attendance updated successfully");
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      onClose();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || "Failed to update attendance",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-border bg-surface-raised p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary">
            Edit Attendance
          </h3>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-text-muted hover:bg-surface-hover hover:text-text-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 rounded-lg bg-surface-overlay p-3">
          <p className="text-sm font-medium text-text-primary">
            {employee.fullName}
          </p>
          <p className="text-xs text-text-muted">
            {toDisplayDayjs(entry.date).format("dddd, MMM D, YYYY")}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Check-in time
            </label>
            <input
              type="time"
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Check-out time
            </label>
            <input
              type="time"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
            <p className="mt-1 text-[10px] text-text-muted">
              Leave empty if employee hasn't checked out yet.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Reason for change
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Employee forgot to check in"
              rows={2}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary resize-none"
            />
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !checkIn}
            className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Employee card ──────────────────────────────────────────────────────────
function EmployeeCardInner({
  group,
  isSingleDay,
  canEdit,
}: {
  group: EmployeeGroup;
  isSingleDay: boolean;
  canEdit: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editEntry, setEditEntry] = useState<AttendanceHistoryEntry | null>(
    null,
  );
  const latest = group.latestEntry;
  const isAbsent = group.daysPresent === 0;
  const checkInHour =
    isSingleDay && latest
      ? toDecimalHour(latest.clockIn)
      : group.avgCheckInHour;
  const pr = pauseRating(group.totalWorkedSeconds, group.totalPausedSeconds);
  const overUnder =
    group.totalWorkedSeconds - group.daysPresent * WORK_DAY_SECONDS;

  return (
    <>
      <div className={cn("card overflow-hidden", isAbsent && "opacity-60")}>
        {/* Header */}
        <div className="flex items-start gap-3 p-4">
          <UserAvatar
            name={group.employee.fullName}
            isCheckedIn={
              latest?.status === "still_in" || latest?.status === "complete"
            }
            size="md"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-text-primary">
                {group.employee.fullName}
              </span>
              <StatusBadge entry={latest} />
              {latest && <ManualBadge entry={latest} />}
            </div>
            {group.employee.jobTitle && (
              <p className="mt-0.5 text-xs text-text-muted">
                {group.employee.jobTitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canEdit && isSingleDay && latest && (
              <button
                onClick={() => setEditEntry(latest)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-brand-primary"
                title="Edit attendance"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {!isSingleDay && (
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold text-text-primary">
                  {group.daysPresent}
                </p>
                <p className="text-[10px] text-text-muted">days present</p>
              </div>
            )}
          </div>
        </div>

        {isAbsent ? (
          <div className="border-t border-border-subtle px-4 py-3">
            <p className="text-xs text-text-muted">
              No attendance record for this period.
            </p>
            {canEdit && isSingleDay && (
              <button
                onClick={() =>
                  setEditEntry({
                    date: useDateStore.getState().startDate,
                    employee: group.employee,
                    clockIn: null,
                    clockOut: null,
                    totalWorkedSeconds: 0,
                    totalPausedSeconds: 0,
                    status: "no_data",
                    events: [],
                  })
                }
                className="mt-2 text-xs font-medium text-brand-primary hover:underline"
              >
                + Add attendance record
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Metrics strip */}
            <div className="grid grid-cols-3 gap-px border-t border-border-subtle bg-border-subtle">
              <div className="flex flex-col items-center gap-0.5 bg-surface-raised px-2 py-3">
                <LogIn className="h-3.5 w-3.5 text-signal-success" />
                <span className="text-xs font-semibold text-text-primary">
                  {isSingleDay && latest?.clockIn
                    ? toDisplayDayjs(latest.clockIn).format("HH:mm")
                    : checkInHour !== null
                      ? formatHour(checkInHour)
                      : "—"}
                </span>
                <span className="text-[10px] text-text-muted">
                  {isSingleDay ? "Check-in" : "Avg in"}
                </span>
              </div>
              <div className="flex flex-col items-center gap-0.5 bg-surface-raised px-2 py-3">
                <LogOut className="h-3.5 w-3.5 text-brand-primary" />
                <span className="text-xs font-semibold text-text-primary">
                  {isSingleDay && latest
                    ? latest.clockOut
                      ? toDisplayDayjs(latest.clockOut).format("HH:mm")
                      : latest.status === "still_in"
                        ? "Active"
                        : "—"
                    : "—"}
                </span>
                <span className="text-[10px] text-text-muted">Check-out</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 bg-surface-raised px-2 py-3">
                <Clock className="h-3.5 w-3.5 text-brand-accent" />
                <span className="text-xs font-semibold text-text-primary">
                  {formatDuration(group.totalWorkedSeconds)}
                </span>
                <span className="text-[10px] text-text-muted">
                  {isSingleDay ? "Worked" : "Total hrs"}
                </span>
              </div>
            </div>

            {/* Progress + insight chips */}
            <div className="space-y-2 px-4 py-3">
              <div className="flex items-center gap-2">
                <HoursBar workedSeconds={group.totalWorkedSeconds} />
                <span className="shrink-0 font-mono text-[10px] text-text-muted">
                  {isSingleDay
                    ? `${formatDuration(group.totalWorkedSeconds)} / 8h`
                    : `${group.daysPresent}d × 8h`}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <PunctualityChip checkInHour={checkInHour} />
                {pr && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[10px] font-medium",
                      pr.color,
                    )}
                  >
                    <Coffee className="h-3 w-3" />
                    {pr.label} ({formatDuration(group.totalPausedSeconds)})
                  </span>
                )}
                {overUnder > 600 && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-signal-mid">
                    <TrendingUp className="h-3 w-3" />+
                    {formatDuration(overUnder)} OT
                  </span>
                )}
                {overUnder < -1800 && !isAbsent && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-signal-low">
                    <AlertTriangle className="h-3 w-3" />
                    {formatDuration(Math.abs(overUnder))} short
                  </span>
                )}
              </div>
            </div>

            {/* Expandable details */}
            {((!isSingleDay && group.entries.length > 0) ||
              (isSingleDay && latest && latest.events.length > 0)) && (
              <div className="border-t border-border-subtle">
                <button
                  className="flex w-full items-center justify-between px-4 py-2 text-xs text-text-muted hover:bg-surface-hover/60"
                  onClick={() => setExpanded(!expanded)}
                >
                  <span>
                    {isSingleDay
                      ? `${latest!.events.length} attendance events`
                      : `Daily breakdown (${group.entries.length} days)`}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform",
                      expanded && "rotate-180",
                    )}
                  />
                </button>

                {expanded && !isSingleDay && (
                  <div className="pb-1">
                    {group.entries.map((e) => (
                      <div
                        key={e.date}
                        className={cn(
                          "flex items-center gap-3 px-4 py-1.5 text-xs",
                          e.status === "no_data" && "opacity-50",
                        )}
                      >
                        <span className="w-16 shrink-0 font-mono text-text-muted">
                          {toDisplayDayjs(e.date).format("MMM D")}
                        </span>
                        <StatusBadge entry={e} />
                        <ManualBadge entry={e} />
                        {e.clockIn && (
                          <span className="text-text-secondary">
                            {toDisplayDayjs(e.clockIn).format("HH:mm")}
                            {" → "}
                            {e.clockOut
                              ? toDisplayDayjs(e.clockOut).format("HH:mm")
                              : "Active"}
                          </span>
                        )}
                        <span className="ml-auto text-text-muted">
                          {formatDuration(e.totalWorkedSeconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {expanded && isSingleDay && latest && (
                  <div className="pb-1">
                    {latest.events.map((ev, i) => (
                      <div
                        key={`${ev.id}-${i}`}
                        className="flex items-center gap-3 px-4 py-1.5 text-xs"
                      >
                        <span className="w-16 shrink-0 font-mono text-text-muted">
                          {toDisplayDayjs(ev.timestamp).format("HH:mm:ss")}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 font-mono text-[10px]",
                            ev.type === "clock_in" &&
                              "bg-signal-success/10 text-signal-success",
                            ev.type === "clock_out" &&
                              "bg-brand-primary/10 text-brand-primary",
                            ev.type === "break_start" &&
                              "bg-signal-warning/10 text-signal-warning",
                            ev.type === "break_end" &&
                              "bg-brand-accent/10 text-brand-accent",
                          )}
                        >
                          {ev.type}
                        </span>
                        {(ev.note || ev.location || ev.ip) && (
                          <span className="truncate text-text-muted">
                            {ev.note || ev.location || ev.ip}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Edit modal */}
      {editEntry && (
        <EditAttendanceModal
          employee={group.employee}
          entry={editEntry}
          onClose={() => setEditEntry(null)}
        />
      )}
    </>
  );
}

const EmployeeCard = memo(EmployeeCardInner);

// ── Main Page ──────────────────────────────────────────────────────────────
export default function AttendancePage() {
  const { startDate, endDate } = useDateStore();
  const { user } = useAuthStore();
  const { data: entries, isLoading } = useAttendance();
  const { data: auditLogs } = useAuditLogs(null);
  const isSingleDay = startDate === endDate;
  const canEdit =
    isSuperAdmin(user?.accessLevel) ||
    (user?.accessLevel || "").split(",").includes("hr");
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [exporting, setExporting] = useState(false);
  const INITIAL_CARDS = 18;
  const LOAD_MORE_CARDS = 12;
  const [visibleCount, setVisibleCount] = useState(INITIAL_CARDS);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  async function handleExportXLSX() {
    setExporting(true);
    try {
      const month = toDisplayDayjs(startDate).format("YYYY-MM");
      const blob = await exportMonthlyAttendance(month);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance_${month}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Attendance report downloaded");
    } catch {
      toast.error("Failed to export attendance report");
    } finally {
      setExporting(false);
    }
  }

  const groups = useMemo<EmployeeGroup[]>(() => {
    if (!entries || entries.length === 0) return [];

    const map = new Map<number, EmployeeGroup>();

    for (const entry of entries) {
      if (!entry.employee) continue;
      const id = entry.employee.id;

      if (!map.has(id)) {
        map.set(id, {
          employee: entry.employee,
          entries: [],
          daysPresent: 0,
          totalWorkedSeconds: 0,
          totalPausedSeconds: 0,
          avgCheckInHour: null,
          latestEntry: null,
        });
      }

      const g = map.get(id)!;
      g.entries.push(entry);

      if (entry.status !== "no_data") {
        g.daysPresent++;
        g.totalWorkedSeconds += entry.totalWorkedSeconds;
        g.totalPausedSeconds += entry.totalPausedSeconds;
      }

      if (!g.latestEntry || entry.date >= g.latestEntry.date) {
        g.latestEntry = entry;
      }
    }

    for (const g of map.values()) {
      const hours = g.entries
        .map((e) => toDecimalHour(e.clockIn))
        .filter((h): h is number => h !== null);
      if (hours.length > 0)
        g.avgCheckInHour = hours.reduce((a, b) => a + b, 0) / hours.length;
    }

    return [...map.values()].sort((a, b) => {
      if (a.daysPresent > 0 && b.daysPresent === 0) return -1;
      if (b.daysPresent > 0 && a.daysPresent === 0) return 1;
      return a.employee.fullName.localeCompare(b.employee.fullName);
    });
  }, [entries]);

  const summary = useMemo(() => {
    const present = groups.filter((g) => g.daysPresent > 0).length;
    const absent = groups.filter((g) => g.daysPresent === 0).length;
    const totalWorked = groups.reduce((s, g) => s + g.totalWorkedSeconds, 0);
    const avgWorked = present > 0 ? Math.round(totalWorked / present) : 0;
    return { present, absent, total: groups.length, avgWorked };
  }, [groups]);

  // Reset visible count when data changes
  useEffect(() => {
    setVisibleCount(INITIAL_CARDS);
  }, [entries]);

  // Progressive loading: load more when sentinel is visible
  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const target = entries[0];
      if (target?.isIntersecting) {
        setVisibleCount((prev) =>
          Math.min(prev + LOAD_MORE_CARDS, groups.length),
        );
      }
    },
    [groups.length],
  );

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(handleObserver, {
      rootMargin: "200px",
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [handleObserver]);

  const visibleGroups = groups.slice(0, visibleCount);

  const dateLabel = isSingleDay
    ? toDisplayDayjs(startDate).format("dddd, MMM D")
    : `${toDisplayDayjs(startDate).format("MMM D")} – ${toDisplayDayjs(endDate).format("MMM D")}`;

  return (
    <div className="space-y-6">
      {/* Header with export buttons */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Attendance"
          description={
            groups.length > 0
              ? `${summary.present} present · ${summary.absent} absent · ${dateLabel}`
              : dateLabel
          }
        />
        <div className="flex items-center gap-2">
          {(auditLogs?.length ?? 0) > 0 && (
            <button
              onClick={() => setShowAuditLogs(!showAuditLogs)}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                showAuditLogs
                  ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                  : "border-border text-text-secondary hover:bg-surface-hover",
              )}
            >
              <History className="h-4 w-4" />
              Audit Log
              <span className="rounded-full bg-surface-overlay px-1.5 py-0.5 text-[10px] ring-1 ring-border">
                {auditLogs?.length}
              </span>
            </button>
          )}
          <button
            onClick={handleExportXLSX}
            disabled={exporting}
            className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {exporting ? "Exporting..." : "Export XLSX"}
          </button>
        </div>
      </div>

      {/* Audit log panel */}
      {showAuditLogs && auditLogs && auditLogs.length > 0 && (
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
            <History className="h-4 w-4" />
            Recent Changes
          </h3>
          <div className="max-h-64 overflow-y-auto space-y-2">
            {auditLogs.map((log) => (
              <AuditLogRow key={log.id} log={log} />
            ))}
          </div>
        </div>
      )}

      {/* Summary stats */}
      {!isLoading && groups.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="card flex items-center gap-3 p-4">
            <div className="rounded-lg bg-signal-success/10 p-2">
              <CalendarCheck className="h-5 w-5 text-signal-success" />
            </div>
            <div>
              <p className="text-xl font-bold text-text-primary">
                {summary.present}
              </p>
              <p className="text-xs text-text-muted">Present</p>
            </div>
          </div>
          <div className="card flex items-center gap-3 p-4">
            <div className="rounded-lg bg-signal-low/10 p-2">
              <CalendarX className="h-5 w-5 text-signal-low" />
            </div>
            <div>
              <p className="text-xl font-bold text-text-primary">
                {summary.absent}
              </p>
              <p className="text-xs text-text-muted">Absent</p>
            </div>
          </div>
          <div className="card flex items-center gap-3 p-4">
            <div className="rounded-lg bg-brand-primary/10 p-2">
              <Users className="h-5 w-5 text-brand-primary" />
            </div>
            <div>
              <p className="text-xl font-bold text-text-primary">
                {summary.total}
              </p>
              <p className="text-xs text-text-muted">Employees</p>
            </div>
          </div>
          <div className="card flex items-center gap-3 p-4">
            <div className="rounded-lg bg-brand-accent/10 p-2">
              <Clock className="h-5 w-5 text-brand-accent" />
            </div>
            <div>
              <p className="text-xl font-bold text-text-primary">
                {formatDuration(summary.avgWorked)}
              </p>
              <p className="text-xs text-text-muted">Avg hours</p>
            </div>
          </div>
        </div>
      )}

      {/* Attendance insights */}
      {!isLoading && entries && entries.length > 0 && (
        <InsightsPanel entries={entries} />
      )}

      {/* Loading */}
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card animate-pulse p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-surface-hover" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 rounded bg-surface-hover" />
                  <div className="h-3 w-24 rounded bg-surface-hover" />
                </div>
              </div>
              <div className="mt-4 h-2 w-full rounded-full bg-surface-hover" />
            </div>
          ))}
        </div>
      )}

      {/* Empty */}
      {!isLoading && groups.length === 0 && (
        <EmptyState
          icon={CalendarCheck}
          title="No attendance data"
          description="No attendance records found for the selected date range."
        />
      )}

      {/* Employee cards */}
      {!isLoading && groups.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleGroups.map((g) => (
            <EmployeeCard
              key={g.employee.id}
              group={g}
              isSingleDay={isSingleDay}
              canEdit={canEdit}
            />
          ))}
        </div>
      )}

      {/* Progressive load sentinel */}
      {!isLoading && visibleCount < groups.length && (
        <div ref={sentinelRef} className="flex justify-center py-4">
          <span className="text-xs text-text-muted">
            Showing {visibleCount} of {groups.length} employees…
          </span>
        </div>
      )}
    </div>
  );
}

// ── Audit log row ──────────────────────────────────────────────────────────
function AuditLogRow({ log }: { log: AttendanceAuditLogEntry }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-overlay p-2 text-xs">
      <span className="rounded px-1.5 py-0.5 font-medium bg-signal-warning/10 text-signal-warning text-[10px]">
        {log.changeType.replace(/_/g, " ")}
      </span>
      <span className="font-medium text-text-primary">{log.employeeName}</span>
      <span className="text-text-muted">
        {toDisplayDayjs(log.date).format("MMM D")}
      </span>
      <span className="text-text-muted ml-auto">
        by {log.changedByName} ·{" "}
        {toDisplayDayjs(log.createdAt).format("MMM D HH:mm")}
      </span>
      {log.reason && (
        <span
          className="italic text-text-muted truncate max-w-32"
          title={log.reason}
        >
          "{log.reason}"
        </span>
      )}
    </div>
  );
}
