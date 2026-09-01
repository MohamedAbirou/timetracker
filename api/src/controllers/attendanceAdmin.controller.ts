import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { ensureTrackedUserAccess } from "../lib/trackedUserAccess";

dayjs.extend(utc);
dayjs.extend(timezone);

const UAE_TZ = "Asia/Dubai";

function toUaeDayjs(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

// ── Helper: resolve access level ──
function getAccessLevels(user: { accessLevel: string | null }): string[] {
  return user.accessLevel?.split(",").map((s) => s.trim()) || [];
}

function isPrivileged(levels: string[]): boolean {
  return (
    levels.includes("super-admin") ||
    levels.includes("admin") ||
    levels.includes("hr")
  );
}

// ── Helper: Build sessions from AttendanceLogs ──
interface PauseBlock {
  pausedAt: string;
  resumedAt: string | null;
  durationSeconds: number;
}

function buildPauseData(logs: Array<{ type: string; timestamp: Date }>): {
  pauseEvents: PauseBlock[];
  totalPausedSeconds: number;
  isPaused: boolean;
} {
  const pauseEvents: PauseBlock[] = [];
  let totalPausedSeconds = 0;
  let pauseStart: Date | null = null;
  let isPaused = false;

  for (const log of logs) {
    if (log.type === "break_start") {
      pauseStart = log.timestamp;
    } else if (log.type === "break_end" && pauseStart) {
      const duration = Math.max(
        dayjs(log.timestamp).diff(dayjs(pauseStart), "second"),
        0,
      );
      pauseEvents.push({
        pausedAt: pauseStart.toISOString(),
        resumedAt: log.timestamp.toISOString(),
        durationSeconds: duration,
      });
      totalPausedSeconds += duration;
      pauseStart = null;
    } else if (log.type === "clock_out" && pauseStart) {
      const duration = Math.max(
        dayjs(log.timestamp).diff(dayjs(pauseStart), "second"),
        0,
      );
      pauseEvents.push({
        pausedAt: pauseStart.toISOString(),
        resumedAt: log.timestamp.toISOString(),
        durationSeconds: duration,
      });
      totalPausedSeconds += duration;
      pauseStart = null;
    }
  }

  // Open pause
  if (pauseStart) {
    isPaused = true;
    const duration = Math.max(
      dayjs().utc().diff(dayjs(pauseStart), "second"),
      0,
    );
    pauseEvents.push({
      pausedAt: pauseStart.toISOString(),
      resumedAt: null,
      durationSeconds: duration,
    });
    totalPausedSeconds += duration;
  }

  return { pauseEvents, totalPausedSeconds, isPaused };
}

/**
 * GET /api/attendance/employee/:userId
 * Returns attendance records for a user over a date range.
 * Shape matches the CRM backend's getAttendanceRange response.
 */
export async function getEmployeeAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const targetUserId = parseInt(req.params.userId as string);
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      res.status(400).json({ message: "startDate and endDate are required" });
      return;
    }

    // Permission check
    const levels = getAccessLevels(req.user!);
    if (!req.orgId && !isPrivileged(levels) && req.user!.id !== targetUserId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    // Resolve local user ID from crmEmployeeId
    const localUser = await prisma.localUser.findUnique({
      where: { crmEmployeeId: targetUserId },
      select: { id: true },
    });

    // If not found by crmEmployeeId, try direct ID lookup
    const userId = localUser?.id ?? targetUserId;

    if (!(await ensureTrackedUserAccess(req, userId))) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const dayStart = toUaeDayjs(startDate as string)
      .startOf("day")
      .utc()
      .toDate();
    const dayEnd = toUaeDayjs(endDate as string)
      .endOf("day")
      .utc()
      .toDate();

    const logs = await prisma.attendanceLog.findMany({
      where: {
        userId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "asc" },
    });

    // Group by UAE date
    const grouped: Record<
      string,
      Array<{
        type: string;
        timestamp: Date;
        ip: string | null;
        location: string | null;
      }>
    > = {};

    for (const log of logs) {
      const dateKey = toUaeDayjs(log.timestamp).format("YYYY-MM-DD");
      if (!grouped[dateKey]) grouped[dateKey] = [];
      grouped[dateKey].push(log);
    }

    const data = Object.entries(grouped).map(([date, dayLogs]) => {
      const clockIn = dayLogs.find((l) => l.type === "clock_in");
      const clockOut = [...dayLogs]
        .reverse()
        .find((l) => l.type === "clock_out");

      const { pauseEvents, totalPausedSeconds, isPaused } =
        buildPauseData(dayLogs);

      return {
        date,
        checkinUtc: clockIn?.timestamp.toISOString() || null,
        checkoutUtc: clockOut?.timestamp.toISOString() || null,
        checkinLocal: clockIn
          ? toUaeDayjs(clockIn.timestamp).format("YYYY-MM-DDTHH:mm:ssZ")
          : null,
        checkoutLocal: clockOut
          ? toUaeDayjs(clockOut.timestamp).format("YYYY-MM-DDTHH:mm:ssZ")
          : null,
        checkInIp: clockIn?.ip || null,
        checkOutIp: clockOut?.ip || null,
        checkInLocation: clockIn?.location || null,
        checkOutLocation: clockOut?.location || null,
        isPaused,
        pauseEvents,
        totalPausedSeconds,
      };
    });

    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("Error fetching employee attendance:", error);
    res.status(500).json({ message: "Failed to fetch employee attendance" });
  }
}

/**
 * PUT /api/attendance/:employeeId/:date
 * Admin edit/create attendance record (super-admin only).
 * Creates or replaces clock-in/clock-out logs for the specified date.
 */
export async function updateAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const targetEmployeeId = parseInt(req.params.employeeId as string);
    const date = req.params.date as string; // YYYY-MM-DD
    const { checkInTime, checkOutTime, reason } = req.body;

    // Super-admin only
    const levels = getAccessLevels(req.user!);
    if (!levels.includes("super-admin")) {
      res
        .status(403)
        .json({ message: "Only super-admins can edit attendance" });
      return;
    }

    if (!checkInTime) {
      res.status(400).json({ message: "checkInTime is required" });
      return;
    }

    // Resolve local user
    const localUser = await prisma.localUser.findUnique({
      where: { crmEmployeeId: targetEmployeeId },
      select: { id: true },
    });
    const userId = localUser?.id ?? targetEmployeeId;

    if (!(await ensureTrackedUserAccess(req, userId))) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const dayStart = toUaeDayjs(date).startOf("day").utc().toDate();
    const dayEnd = toUaeDayjs(date).endOf("day").utc().toDate();

    // Get existing logs for the day (for audit trail)
    const existingLogs = await prisma.attendanceLog.findMany({
      where: {
        userId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "asc" },
    });

    const oldClockIn = existingLogs.find(
      (l: (typeof existingLogs)[0]) => l.type === "clock_in",
    );
    const oldClockOut = [...existingLogs]
      .reverse()
      .find((l: (typeof existingLogs)[0]) => l.type === "clock_out");

    // Determine change type for audit
    let changeType = "create";
    if (existingLogs.length > 0) {
      const ciChanged =
        !oldClockIn ||
        oldClockIn.timestamp.toISOString() !==
          new Date(checkInTime).toISOString();
      const coChanged = checkOutTime
        ? !oldClockOut ||
          oldClockOut.timestamp.toISOString() !==
            new Date(checkOutTime).toISOString()
        : false;

      if (ciChanged && coChanged) changeType = "update_both";
      else if (ciChanged) changeType = "update_check_in";
      else if (coChanged) changeType = "update_check_out";
      else changeType = "update_both"; // fallback
    }

    // Delete existing attendance logs for this day, then create new ones
    await prisma.attendanceLog.deleteMany({
      where: {
        userId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
    });

    // Create new clock-in log
    const clockInLog = await prisma.attendanceLog.create({
      data: {
        userId,
        orgId: req.orgId || null,
        type: "clock_in",
        timestamp: new Date(checkInTime),
        note: reason || null,
        ip: null,
        location: null,
      },
    });

    let clockOutLog = null;
    if (checkOutTime) {
      clockOutLog = await prisma.attendanceLog.create({
        data: {
          userId,
          orgId: req.orgId || null,
          type: "clock_out",
          timestamp: new Date(checkOutTime),
          note: reason || null,
          ip: null,
          location: null,
        },
      });
    }

    // Write audit log
    await prisma.attendanceAuditLog.create({
      data: {
        targetUserId: userId,
        changedByUserId: req.user!.id,
        date,
        changeType,
        oldCheckInTime: oldClockIn?.timestamp || null,
        newCheckInTime: new Date(checkInTime),
        oldCheckOutTime: oldClockOut?.timestamp || null,
        newCheckOutTime: checkOutTime ? new Date(checkOutTime) : null,
        reason: reason || null,
      },
    });

    // Rebuild the response (mimic CRM backend shape)
    const totalWorkedSeconds = clockOutLog
      ? Math.max(
          dayjs(clockOutLog.timestamp).diff(
            dayjs(clockInLog.timestamp),
            "second",
          ),
          0,
        )
      : 0;

    res.json({
      success: true,
      message:
        existingLogs.length > 0
          ? "Attendance record updated successfully"
          : "Attendance record created successfully",
      data: {
        id: clockInLog.id,
        employeeId: userId,
        date,
        totalWorkedSeconds,
        totalPausedSeconds: 0,
        isCurrentlyPaused: false,
        isLegacy: false,
        checkInTime: clockInLog.timestamp,
        checkOutTime: clockOutLog?.timestamp || null,
        checkInIp: null,
        checkOutIp: null,
        checkInLocation: null,
        checkOutLocation: null,
        pauseEvents: null,
        isPaused: false,
        userAgent: null,
        createdAt: clockInLog.createdAt,
        updatedAt: clockInLog.createdAt,
      },
    });
  } catch (error) {
    console.error("Error updating attendance:", error);
    res.status(500).json({ message: "Failed to update attendance" });
  }
}

/**
 * GET /api/attendance/logs/:employeeId?
 * Returns attendance audit logs (change history).
 */
export async function getAttendanceLogs(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const requestedEmployeeId = req.params.employeeId
      ? parseInt(req.params.employeeId as string)
      : null;

    const { startDate, endDate } = req.query;

    // Permission check
    const levels = getAccessLevels(req.user!);
    if (
      !req.orgId &&
      !isPrivileged(levels) &&
      requestedEmployeeId &&
      req.user!.id !== requestedEmployeeId
    ) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    // Resolve local user if crmEmployeeId provided
    let targetUserId: number | null = null;
    if (requestedEmployeeId) {
      const localUser = await prisma.localUser.findUnique({
        where: { crmEmployeeId: requestedEmployeeId },
        select: { id: true },
      });
      targetUserId = localUser?.id ?? requestedEmployeeId;

      if (!(await ensureTrackedUserAccess(req, targetUserId))) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
    }

    // Build query filters
    const where: any = {};
    if (targetUserId) {
      where.targetUserId = targetUserId;
    }
    if (startDate && endDate) {
      where.date = {
        gte: startDate as string,
        lte: endDate as string,
      };
    }

    const auditLogs = await prisma.attendanceAuditLog.findMany({
      where,
      include: {
        targetUser: {
          select: { id: true, crmEmployeeId: true, fullName: true },
        },
        changedByUser: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const data = auditLogs.map((log: (typeof auditLogs)[number]) => ({
      id: log.id,
      attendanceId: null, // not applicable in new schema
      employeeId: log.targetUser.crmEmployeeId,
      employeeName: log.targetUser.fullName,
      changedBy: log.changedByUserId,
      changedByName: log.changedByUser.fullName,
      date: log.date,
      changeType: log.changeType,
      oldCheckInTime: log.oldCheckInTime?.toISOString() || null,
      newCheckInTime: log.newCheckInTime?.toISOString() || null,
      oldCheckOutTime: log.oldCheckOutTime?.toISOString() || null,
      newCheckOutTime: log.newCheckOutTime?.toISOString() || null,
      reason: log.reason,
      createdAt: log.createdAt,
    }));

    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("Error fetching attendance logs:", error);
    res.status(500).json({ message: "Failed to fetch attendance logs" });
  }
}
