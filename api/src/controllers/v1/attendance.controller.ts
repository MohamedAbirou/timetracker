import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { NextFunction, Request, Response } from "express";
import prisma from "../../lib/prisma";
import {
  clockIn as _clockIn,
  clockOut as _clockOut,
  breakStart as _breakStart,
  breakEnd as _breakEnd,
  getAttendanceStatus as _getAttendanceStatus,
  getAttendanceHistory as _getAttendanceHistory,
} from "../attendance.controller";

dayjs.extend(utc);
dayjs.extend(timezone);
const UAE_TZ = "Asia/Dubai";

function toUae(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

function normalizeRangeParams(query: Record<string, string>) {
  return {
    from: query.from || query.startDate,
    to: query.to || query.endDate,
    limit: query.limit,
    offset: query.offset,
  };
}

/**
 * Middleware guard: ensures X-CRM-EMPLOYEE-ID resolved req.user.
 * Used before user-scoped attendance write endpoints in v1.
 */
export function requireCrmEmployee(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(400).json({
      message:
        "X-CRM-EMPLOYEE-ID header is required for this endpoint. Pass the CRM employee ID to act on behalf of that user.",
    });
    return;
  }
  next();
}

// ── User-scoped attendance actions (proxy to existing controllers) ────────────
// These require X-CRM-EMPLOYEE-ID to be resolved into req.user by apiKeyAuth.

export const clockIn = _clockIn;
export const clockOut = _clockOut;
export const breakStart = _breakStart;
export const breakEnd = _breakEnd;
export const getAttendanceStatus = _getAttendanceStatus;
export const getAttendanceHistory = _getAttendanceHistory;

/**
 * GET /client/v1/attendance-logs
 * Query attendance logs (org-scoped by API key).
 *
 * Query params: user_id, type, from, to, limit, offset
 */
export async function getAttendanceLogs(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const { user_id, type } = req.query as Record<string, string>;
    const {
      from,
      to,
      limit = "100",
      offset = "0",
    } = normalizeRangeParams(req.query as Record<string, string>);

    const where: any = { orgId };

    if (user_id) {
      where.userId = parseInt(user_id, 10);
    }
    if (type) {
      where.type = type;
    }
    if (from || to) {
      where.timestamp = {};
      if (from) where.timestamp.gte = new Date(from);
      if (to) where.timestamp.lte = new Date(to);
    }

    const logs = await prisma.attendanceLog.findMany({
      where,
      take: Math.min(parseInt(limit, 10), 500),
      skip: parseInt(offset, 10),
      orderBy: { timestamp: "desc" },
      include: {
        user: { select: { fullName: true, email: true } },
      },
    });

    res.json({
      logs: logs.map((log) => ({
        id: log.id,
        userId: log.userId,
        user_id: log.userId,
        fullName: log.user.fullName,
        user_name: log.user.fullName,
        type: log.type.toUpperCase(),
        action: log.type,
        timestamp: log.timestamp.toISOString(),
        location: log.location,
        metadata: {
          ip: log.ip,
          location: log.location,
          note: log.note,
        },
      })),
    });
  } catch (error) {
    console.error("v1 getAttendanceLogs error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

// ── Admin attendance endpoints (org-scoped, no per-user privilege check) ──────

/**
 * GET /client/v1/attendance/employee/:crmEmployeeId
 * Admin: fetch attendance history for a CRM employee (by crmEmployeeId).
 * Query: startDate, endDate (YYYY-MM-DD)
 */
export async function getEmployeeAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const crmEmployeeId = parseInt(req.params.crmEmployeeId as string, 10);
    const { startDate, endDate } = req.query as Record<string, string>;

    if (!startDate || !endDate) {
      res.status(400).json({ message: "startDate and endDate are required" });
      return;
    }

    const localUser = await prisma.localUser.findFirst({
      where: {
        crmEmployeeId,
        memberships: { some: { orgId, isActive: true } },
      },
      select: { id: true },
    });

    if (!localUser) {
      res
        .status(404)
        .json({ message: "Employee not found in this organization" });
      return;
    }

    const dayStart = toUae(startDate).startOf("day").utc().toDate();
    const dayEnd = toUae(endDate).endOf("day").utc().toDate();

    const logs = await prisma.attendanceLog.findMany({
      where: {
        userId: localUser.id,
        orgId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "asc" },
    });

    // Group by UAE date
    const grouped: Record<string, typeof logs> = {};
    for (const log of logs) {
      const dateKey = toUae(log.timestamp).format("YYYY-MM-DD");
      if (!grouped[dateKey]) grouped[dateKey] = [];
      grouped[dateKey].push(log);
    }

    const data = Object.entries(grouped).map(([date, dayLogs]) => {
      const clockInLog = dayLogs.find((l) => l.type === "clock_in");
      const clockOutLog = [...dayLogs]
        .reverse()
        .find((l) => l.type === "clock_out");

      let pauseEvents: {
        pausedAt: string;
        resumedAt: string | null;
        durationSeconds: number;
      }[] = [];
      let totalPausedSeconds = 0;
      let isPaused = false;
      let pauseStart: Date | null = null;

      for (const log of dayLogs) {
        if (log.type === "break_start") {
          pauseStart = log.timestamp;
        } else if (log.type === "break_end" && pauseStart) {
          const dur = Math.max(
            dayjs(log.timestamp).diff(dayjs(pauseStart), "second"),
            0,
          );
          pauseEvents.push({
            pausedAt: pauseStart.toISOString(),
            resumedAt: log.timestamp.toISOString(),
            durationSeconds: dur,
          });
          totalPausedSeconds += dur;
          pauseStart = null;
        }
      }
      if (pauseStart) {
        isPaused = true;
        const dur = Math.max(
          dayjs().utc().diff(dayjs(pauseStart), "second"),
          0,
        );
        pauseEvents.push({
          pausedAt: pauseStart.toISOString(),
          resumedAt: null,
          durationSeconds: dur,
        });
        totalPausedSeconds += dur;
      }

      return {
        date,
        checkinUtc: clockInLog?.timestamp.toISOString() || null,
        checkoutUtc: clockOutLog?.timestamp.toISOString() || null,
        checkInIp: clockInLog?.ip || null,
        checkOutIp: clockOutLog?.ip || null,
        checkInLocation: clockInLog?.location || null,
        checkOutLocation: clockOutLog?.location || null,
        isPaused,
        pauseEvents,
        totalPausedSeconds,
      };
    });

    res.json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("v1 getEmployeeAttendance error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PUT /client/v1/attendance/employee/:crmEmployeeId/:date
 * Admin: edit attendance for a specific employee + date.
 * Body: { checkInTime?, checkOutTime?, note?, reason }
 */
export async function updateAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const crmEmployeeId = parseInt(req.params.crmEmployeeId as string, 10);
    const date = req.params.date as string;
    const { checkInTime, checkOutTime, note, reason } = req.body;

    const localUser = await prisma.localUser.findFirst({
      where: {
        crmEmployeeId,
        memberships: { some: { orgId, isActive: true } },
      },
      select: { id: true },
    });

    if (!localUser) {
      res
        .status(404)
        .json({ message: "Employee not found in this organization" });
      return;
    }

    const dayStart = toUae(date).startOf("day").utc().toDate();
    const dayEnd = toUae(date).endOf("day").utc().toDate();

    // Remove existing clock_in / clock_out for that day
    await prisma.attendanceLog.deleteMany({
      where: {
        userId: localUser.id,
        orgId,
        type: { in: ["clock_in", "clock_out"] },
        timestamp: { gte: dayStart, lte: dayEnd },
      },
    });

    const created: string[] = [];

    if (checkInTime) {
      await prisma.attendanceLog.create({
        data: {
          userId: localUser.id,
          orgId,
          type: "clock_in",
          timestamp: new Date(checkInTime),
          note: note || null,
        },
      });
      created.push("clock_in");
    }

    if (checkOutTime) {
      await prisma.attendanceLog.create({
        data: {
          userId: localUser.id,
          orgId,
          type: "clock_out",
          timestamp: new Date(checkOutTime),
          note: note || null,
        },
      });
      created.push("clock_out");
    }

    // Write audit log
    await prisma.attendanceAuditLog.create({
      data: {
        targetUserId: localUser.id,
        changedByUserId: localUser.id, // API key source — use target as placeholder
        date,
        changeType: "manual_edit",
        newCheckInTime: checkInTime ? new Date(checkInTime) : null,
        newCheckOutTime: checkOutTime ? new Date(checkOutTime) : null,
        reason: reason || "Edited via API key",
      },
    });

    res.json({ ok: true, updated: created });
  } catch (error) {
    console.error("v1 updateAttendance error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /client/v1/attendance/audit-logs/:crmEmployeeId
 * Admin: fetch attendance audit logs for an employee.
 */
export async function getAuditLogs(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const crmEmployeeId = parseInt(req.params.crmEmployeeId as string, 10);

    const localUser = await prisma.localUser.findFirst({
      where: {
        crmEmployeeId,
        memberships: { some: { orgId, isActive: true } },
      },
      select: { id: true },
    });

    if (!localUser) {
      res
        .status(404)
        .json({ message: "Employee not found in this organization" });
      return;
    }

    const auditLogs = await prisma.attendanceAuditLog.findMany({
      where: { targetUserId: localUser.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        changedByUser: { select: { fullName: true, email: true } },
      },
    });

    res.json(
      auditLogs.map((a) => ({
        id: a.id,
        date: a.date,
        changeType: a.changeType,
        oldCheckIn: a.oldCheckInTime,
        newCheckIn: a.newCheckInTime,
        oldCheckOut: a.oldCheckOutTime,
        newCheckOut: a.newCheckOutTime,
        reason: a.reason,
        changedBy: a.changedByUser?.fullName || "API",
        createdAt: a.createdAt,
      })),
    );
  } catch (error) {
    console.error("v1 getAuditLogs error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
