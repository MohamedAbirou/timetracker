import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Request, Response } from "express";
import prisma from "../lib/prisma";
import {
  canPlatformAdminAccessUser,
  getCrmManagedUserIds,
} from "../lib/platformAdminAccess";
import {
  ensureTrackedUserAccess,
  getVisibleTrackedUserIds,
} from "../lib/trackedUserAccess";

dayjs.extend(utc);
dayjs.extend(timezone);

const UAE_TZ = "Asia/Dubai";

function toUaeDayjs(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

function getIp(req: Request): string {
  return (
    (req.headers["x-forwarded-for"] as string)?.split(",")[0] ||
    req.socket.remoteAddress ||
    ""
  );
}

function toAttendanceAction(type: string) {
  return type.toUpperCase();
}

function toAttendanceEntry(log: {
  id: number;
  type: string;
  timestamp: Date;
  location: string | null;
  note: string | null;
}) {
  return {
    id: log.id,
    type: toAttendanceAction(log.type),
    timestamp: log.timestamp,
    location: log.location,
    note: log.note,
  };
}

/**
 * POST /api/attendance/clock-in
 */
export async function clockIn(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const ip = getIp(req);
    const { note, location } = req.body;

    // Check if already clocked in today without a clock-out
    const todayStr = toUaeDayjs(now).format("YYYY-MM-DD");
    const dayStart = toUaeDayjs(todayStr).startOf("day").utc().toDate();
    const dayEnd = toUaeDayjs(todayStr).endOf("day").utc().toDate();

    const lastClockIn = await prisma.attendanceLog.findFirst({
      where: {
        userId,
        type: "clock_in",
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "desc" },
    });

    const lastClockOut = await prisma.attendanceLog.findFirst({
      where: {
        userId,
        type: "clock_out",
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "desc" },
    });

    // If there's a clock-in without a subsequent clock-out, deny
    if (
      lastClockIn &&
      (!lastClockOut || lastClockOut.timestamp < lastClockIn.timestamp)
    ) {
      res.status(400).json({ message: "Already clocked in" });
      return;
    }

    const log = await prisma.attendanceLog.create({
      data: {
        userId,
        orgId: req.orgId || null,
        type: "clock_in",
        timestamp: now,
        note: note || null,
        ip,
        location: location || null,
      },
    });

    res.json({
      ok: true,
      status: "success",
      message: "Employee successfully clocked in.",
      checkInTime: log.timestamp,
      isPaused: false,
      entry: toAttendanceEntry(log),
      log,
    });
  } catch (error) {
    console.error("Error clocking in:", error);
    res.status(500).json({ message: "Failed to clock in" });
  }
}

/**
 * POST /api/attendance/clock-out
 */
export async function clockOut(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const ip = getIp(req);
    const { note, location } = req.body;

    const log = await prisma.attendanceLog.create({
      data: {
        userId,
        orgId: req.orgId || null,
        type: "clock_out",
        timestamp: now,
        note: note || null,
        ip,
        location: location || null,
      },
    });

    res.json({
      ok: true,
      status: "success",
      message: "Employee successfully clocked out.",
      checkOutTime: log.timestamp,
      totalPausedSeconds: 0,
      entry: toAttendanceEntry(log),
      log,
    });
  } catch (error) {
    console.error("Error clocking out:", error);
    res.status(500).json({ message: "Failed to clock out" });
  }
}

/**
 * POST /api/attendance/break-start
 */
export async function breakStart(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const ip = getIp(req);
    const { note } = req.body;

    const log = await prisma.attendanceLog.create({
      data: {
        userId,
        orgId: req.orgId || null,
        type: "break_start",
        timestamp: now,
        note: note || null,
        ip,
      },
    });

    // Count total pause events today
    const todayStr2 = toUaeDayjs(now).format("YYYY-MM-DD");
    const dayStart2 = toUaeDayjs(todayStr2).startOf("day").utc().toDate();
    const dayEnd2 = toUaeDayjs(todayStr2).endOf("day").utc().toDate();
    const totalPauseEvents = await prisma.attendanceLog.count({
      where: {
        userId,
        type: "break_start",
        timestamp: { gte: dayStart2, lte: dayEnd2 },
      },
    });

    res.json({
      ok: true,
      status: "success",
      message: "Break session started.",
      pausedAt: log.timestamp,
      totalPauseEvents,
      entry: toAttendanceEntry(log),
      log,
    });
  } catch (error) {
    console.error("Error starting break:", error);
    res.status(500).json({ message: "Failed to start break" });
  }
}

/**
 * POST /api/attendance/break-end
 */
export async function breakEnd(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const ip = getIp(req);
    const { note } = req.body;

    const log = await prisma.attendanceLog.create({
      data: {
        userId,
        orgId: req.orgId || null,
        type: "break_end",
        timestamp: now,
        note: note || null,
        ip,
      },
    });

    // Calculate pause stats for today
    const todayStr3 = toUaeDayjs(now).format("YYYY-MM-DD");
    const dayStart3 = toUaeDayjs(todayStr3).startOf("day").utc().toDate();
    const dayEnd3 = toUaeDayjs(todayStr3).endOf("day").utc().toDate();
    const todayLogs = await prisma.attendanceLog.findMany({
      where: {
        userId,
        type: { in: ["break_start", "break_end"] },
        timestamp: { gte: dayStart3, lte: dayEnd3 },
      },
      orderBy: { timestamp: "asc" },
    });
    const pauseStarts = todayLogs.filter((l) => l.type === "break_start");
    const pauseEnds = todayLogs.filter((l) => l.type === "break_end");
    const totalPauseEvents3 = pauseStarts.length;
    let totalPausedSeconds = 0;
    let lastPauseDuration = 0;
    for (let i = 0; i < pauseStarts.length; i++) {
      const start = pauseStarts[i].timestamp;
      const end = pauseEnds[i]?.timestamp || now;
      const dur = Math.max(
        Math.floor((end.getTime() - start.getTime()) / 1000),
        0,
      );
      totalPausedSeconds += dur;
      if (i === pauseStarts.length - 1) lastPauseDuration = dur;
    }

    res.json({
      ok: true,
      status: "success",
      message: "Break ended. Resuming active work tracking.",
      resumedAt: log.timestamp,
      totalPausedSeconds,
      totalPauseEvents: totalPauseEvents3,
      lastPauseDuration,
      entry: toAttendanceEntry(log),
      log,
    });
  } catch (error) {
    console.error("Error ending break:", error);
    res.status(500).json({ message: "Failed to end break" });
  }
}

/**
 * GET /api/attendance/status?date=YYYY-MM-DD
 * Returns today's clock-in/out and pause status.
 */
export async function getAttendanceStatus(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const date =
      (req.query.date as string) || toUaeDayjs(new Date()).format("YYYY-MM-DD");

    const dayStart = toUaeDayjs(date).startOf("day").utc().toDate();
    const dayEnd = toUaeDayjs(date).endOf("day").utc().toDate();

    const logs = await prisma.attendanceLog.findMany({
      where: {
        userId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "asc" },
    });

    const hasClockIn = logs.some((l) => l.type === "clock_in");
    const hasClockOut = logs.some((l) => l.type === "clock_out");

    // Check if currently paused
    let isPaused = false;
    let pauseEvents: Array<{
      pausedAt: string;
      resumedAt: string | null;
      durationSeconds: number;
    }> = [];

    let totalPausedSeconds = 0;
    let pauseStart: Date | null = null;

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

    // If pause still open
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

    const clockInLog = logs.find((l) => l.type === "clock_in");
    const clockOutLog = logs.findLast((l) => l.type === "clock_out");
    const lastLog = logs.at(-1) ?? null;
    const activeSessionEnd = clockOutLog?.timestamp ?? new Date();
    const totalActiveSeconds = clockInLog
      ? Math.max(
          dayjs(activeSessionEnd).diff(dayjs(clockInLog.timestamp), "second") -
            totalPausedSeconds,
          0,
        )
      : 0;
    const isClockedIn = hasClockIn && !hasClockOut;

    res.json({
      checkedIn: hasClockIn,
      checkedOut: hasClockOut,
      checkInTime: clockInLog?.timestamp || null,
      checkOutTime: clockOutLog?.timestamp || null,
      isPaused,
      isOnBreak: isPaused,
      isClockedIn,
      pauseEvents,
      totalPausedSeconds,
      totalActiveSeconds,
      lastAction: lastLog ? toAttendanceAction(lastLog.type) : null,
      actionTime: lastLog?.timestamp || null,
    });
  } catch (error) {
    console.error("Error fetching attendance status:", error);
    res.status(500).json({ message: "Failed to get attendance status" });
  }
}

/**
 * GET /api/attendance/history?startDate=&endDate=
 */
export async function getAttendanceHistory(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const currentUser = req.user!;
    const { startDate, endDate, userId: queryUserId } = req.query;

    if (!startDate || !endDate) {
      res.status(400).json({ message: "startDate and endDate are required" });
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

    // ── determine which users to query ────────────────────────────────────
    const reqOrgId = req.orgId;
    const isPlatformAdmin = currentUser.platformRole === "PLATFORM_ADMIN";
    const currentLevels = currentUser.accessLevel?.split(",") || [];
    const isSuperAdmin = currentLevels.includes("super-admin");
    const isAdmin = currentLevels.includes("admin");
    const isHr = currentLevels.includes("hr");

    let targetUserIds: number[];

    if (queryUserId) {
      const targetUserId = parseInt(queryUserId as string);

      if (reqOrgId) {
        if (!(await ensureTrackedUserAccess(req, targetUserId))) {
          res.status(403).json({ message: "Access denied" });
          return;
        }
      } else if (isPlatformAdmin) {
        if (
          !(await canPlatformAdminAccessUser(targetUserId, {
            excludePlatformAdmins: true,
            excludeUserId: currentUser.id,
          }))
        ) {
          res.status(403).json({ message: "Access denied" });
          return;
        }
      }

      targetUserIds = [targetUserId];
    } else if (reqOrgId) {
      targetUserIds = await getVisibleTrackedUserIds(req);
    } else if (isPlatformAdmin) {
      targetUserIds = await getCrmManagedUserIds({
        excludePlatformAdmins: true,
        excludeUserId: currentUser.id,
      });
    } else if (isSuperAdmin || isAdmin || isHr) {
      // Legacy CRM-era admin: fetch all users visible to this role
      const allUsers = await prisma.localUser.findMany({
        select: { id: true, accessLevel: true },
      });
      let visible = allUsers;
      if (isSuperAdmin) {
        visible = allUsers.filter((u) => {
          if (u.id === currentUser.id) return true;
          const lvl = u.accessLevel?.split(",") || [];
          return !lvl.includes("super-admin");
        });
      } else {
        visible = allUsers.filter((u) => {
          if (u.id === currentUser.id) return true;
          const lvl = u.accessLevel?.split(",") || [];
          return !lvl.includes("super-admin") && !lvl.includes("admin");
        });
      }
      targetUserIds = visible.map((u) => u.id);
    } else {
      targetUserIds = [currentUser.id];
    }

    if (targetUserIds.length === 0) {
      res.json({ history: [] });
      return;
    }

    // ── fetch user info + logs ─────────────────────────────────────────────
    const [targetUsers, logs] = await Promise.all([
      prisma.localUser.findMany({
        where: { id: { in: targetUserIds } },
        select: { id: true, fullName: true, jobTitle: true },
      }),
      prisma.attendanceLog.findMany({
        where: {
          userId: { in: targetUserIds },
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { timestamp: "asc" },
      }),
    ]);

    // ── group logs by userId ────────────────────────────────────────────────
    const logsByUser = new Map<number, typeof logs>();
    for (const log of logs) {
      if (!logsByUser.has(log.userId)) logsByUser.set(log.userId, []);
      logsByUser.get(log.userId)!.push(log);
    }

    // ── build per-user history ─────────────────────────────────────────────
    const history: Array<{
      date: string;
      employee: {
        id: number;
        fullName: string;
        jobTitle: string | null;
      } | null;
      clockIn: Date | null;
      clockOut: Date | null;
      totalWorkedSeconds: number;
      totalPausedSeconds: number;
      status: "complete" | "still_in" | "no_data";
      events: Array<{
        id: number;
        type: string;
        timestamp: Date;
        note: string | null;
        ip: string | null;
        location: string | null;
      }>;
    }> = [];

    const userMap = new Map(targetUsers.map((u) => [u.id, u]));

    for (const user of targetUsers) {
      const userLogs = logsByUser.get(user.id) || [];

      if (userLogs.length === 0) {
        // Absent — one no_data entry for the start date
        history.push({
          date: startDate as string,
          employee: user,
          clockIn: null,
          clockOut: null,
          totalWorkedSeconds: 0,
          totalPausedSeconds: 0,
          status: "no_data",
          events: [],
        });
        continue;
      }

      // Group this user's logs by date
      const byDate: Record<string, typeof logs> = {};
      for (const log of userLogs) {
        const dateKey = toUaeDayjs(log.timestamp).format("YYYY-MM-DD");
        if (!byDate[dateKey]) byDate[dateKey] = [];
        byDate[dateKey].push(log);
      }

      for (const [date, dayLogs] of Object.entries(byDate)) {
        const clockIn = dayLogs.find((l) => l.type === "clock_in");
        const clockOut = dayLogs.findLast((l) => l.type === "clock_out");
        const breaks = dayLogs.filter(
          (l) => l.type === "break_start" || l.type === "break_end",
        );

        let totalWorked = 0;
        let totalPaused = 0;

        if (clockIn) {
          const end = clockOut ? dayjs(clockOut.timestamp) : dayjs().utc();
          const gross = end.diff(dayjs(clockIn.timestamp), "second");

          let pauseStart: Date | null = null;
          for (const b of breaks) {
            if (b.type === "break_start") {
              pauseStart = b.timestamp;
            } else if (b.type === "break_end" && pauseStart) {
              totalPaused += Math.max(
                dayjs(b.timestamp).diff(dayjs(pauseStart), "second"),
                0,
              );
              pauseStart = null;
            }
          }
          if (pauseStart) {
            totalPaused += Math.max(
              dayjs().utc().diff(dayjs(pauseStart), "second"),
              0,
            );
          }

          totalWorked = Math.max(gross - totalPaused, 0);
        }

        history.push({
          date,
          employee: user,
          clockIn: clockIn?.timestamp || null,
          clockOut: clockOut?.timestamp || null,
          totalWorkedSeconds: totalWorked,
          totalPausedSeconds: totalPaused,
          status: clockOut ? "complete" : clockIn ? "still_in" : "no_data",
          events: dayLogs.map((l) => ({
            id: l.id,
            type: l.type,
            timestamp: l.timestamp,
            note: l.note,
            ip: l.ip,
            location: l.location,
          })),
        });
      }
    }

    // Sort: on-time employees first, then by name
    history.sort((a, b) => {
      const nameA = a.employee?.fullName || "";
      const nameB = b.employee?.fullName || "";
      if (a.status === "no_data" && b.status !== "no_data") return 1;
      if (b.status === "no_data" && a.status !== "no_data") return -1;
      return nameA.localeCompare(nameB);
    });

    res.json({ history });
  } catch (error) {
    console.error("Error fetching attendance history:", error);
    res.status(500).json({ message: "Failed to fetch attendance history" });
  }
}
