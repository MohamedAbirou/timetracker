import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Request, Response } from "express";
import { extractS3Key, getPresignedViewUrl } from "../lib/aws";
import prisma from "../lib/prisma";
import { getCrmManagedUserIds } from "../lib/platformAdminAccess";
import {
  ensureTrackedUserAccess,
  getUserVisibilityMode,
} from "../lib/trackedUserAccess";
import {
  CATEGORY_COLORS,
  classifyApp,
  resolveDisplayName,
  type AppCategory,
} from "../utils/appCategories";

dayjs.extend(utc);
dayjs.extend(timezone);

const UAE_TZ = "Asia/Dubai";

function toUaeDayjs(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

// ── Session builder (mirrors CRM backend) ──

interface PauseBlock {
  start: string;
  end: string | null;
  durationSeconds: number;
}

interface Session {
  checkIn: string;
  checkOut: string | null;
  workedSeconds: number;
  pausedSeconds: number;
  pauses: PauseBlock[];
}

function buildSessionsFromLogs(
  logs: Array<{ type: string; timestamp: Date }>,
): Session[] {
  const sessions: Session[] = [];
  const now = dayjs().utc();
  let currentSession: Session | null = null;
  let pauseStart: dayjs.Dayjs | null = null;

  for (const log of logs) {
    const ts = dayjs(log.timestamp);
    const isoStr = ts.toISOString();

    switch (log.type) {
      case "clock_in":
        currentSession = {
          checkIn: isoStr,
          checkOut: null,
          workedSeconds: 0,
          pausedSeconds: 0,
          pauses: [],
        };
        pauseStart = null;
        break;

      case "break_start":
        if (currentSession) pauseStart = ts;
        break;

      case "break_end":
        if (currentSession && pauseStart) {
          const duration = Math.max(ts.diff(pauseStart, "second"), 0);
          currentSession.pauses.push({
            start: pauseStart.toISOString(),
            end: isoStr,
            durationSeconds: duration,
          });
          currentSession.pausedSeconds += duration;
          pauseStart = null;
        }
        break;

      case "clock_out":
        if (currentSession) {
          if (pauseStart) {
            const duration = Math.max(ts.diff(pauseStart, "second"), 0);
            currentSession.pauses.push({
              start: pauseStart.toISOString(),
              end: isoStr,
              durationSeconds: duration,
            });
            currentSession.pausedSeconds += duration;
            pauseStart = null;
          }
          currentSession.checkOut = isoStr;
          const gross = ts.diff(dayjs(currentSession.checkIn), "second");
          currentSession.workedSeconds = Math.max(
            gross - currentSession.pausedSeconds,
            0,
          );
          sessions.push(currentSession);
          currentSession = null;
        }
        break;
    }
  }

  // Handle open session
  if (currentSession) {
    if (pauseStart) {
      const duration = Math.max(now.diff(pauseStart, "second"), 0);
      currentSession.pauses.push({
        start: pauseStart.toISOString(),
        end: null,
        durationSeconds: duration,
      });
      currentSession.pausedSeconds += duration;
    }
    const gross = now.diff(dayjs(currentSession.checkIn), "second");
    currentSession.workedSeconds = Math.max(
      gross - currentSession.pausedSeconds,
      0,
    );
    sessions.push(currentSession);
  }

  return sessions;
}

// ── Dashboard endpoints ──

/**
 * Helper: get user IDs belonging to a company (legacy) or organization.
 * Returns undefined if neither companyId nor orgId is set (meaning "all").
 */
async function getUserIdsForCompany(
  companyId: string | undefined,
  orgId?: string | undefined,
  currentUser?: Request["user"],
  options?: { memberOnly?: boolean },
): Promise<number[] | undefined> {
  // Prefer org-based resolution
  if (orgId) {
    const memberships = await prisma.membership.findMany({
      where: {
        orgId,
        isActive: true,
        ...(currentUser?.platformRole === "PLATFORM_ADMIN"
          ? {
              user: {
                is: {
                  platformRole: { not: "PLATFORM_ADMIN" },
                  id: { not: currentUser.id },
                },
              },
            }
          : options?.memberOnly
            ? { role: "MEMBER" }
            : {}),
      },
      select: { userId: true },
    });
    return memberships.map((m) => m.userId);
  }

  if (!companyId) {
    if (currentUser?.platformRole === "PLATFORM_ADMIN") {
      return getCrmManagedUserIds({
        excludePlatformAdmins: true,
        excludeUserId: currentUser.id,
      });
    }

    if (currentUser?.platformRole === "CRM_MEMBER") {
      return getCrmManagedUserIds({ memberOnly: options?.memberOnly });
    }
    return undefined;
  }
  const cid = parseInt(companyId);
  if (isNaN(cid)) return undefined;

  const userCompanies = await prisma.userCompany.findMany({
    where: { companyId: cid },
    select: { userId: true },
  });
  const userIds = userCompanies.map((uc) => uc.userId);

  if (currentUser?.platformRole !== "PLATFORM_ADMIN") {
    return userIds;
  }

  const visibleUsers = await prisma.localUser.findMany({
    where: {
      id: { in: userIds },
      platformRole: { not: "PLATFORM_ADMIN" },
      NOT: { id: currentUser.id },
    },
    select: { id: true },
  });

  return visibleUsers.map((user) => user.id);
}

/**
 * GET /api/dashboard/overview
 * Company-wide KPI overview for the selected date range.
 * Query params:
 *   startDate  - YYYY-MM-DD (UAE). Defaults to today.
 *   endDate    - YYYY-MM-DD (UAE). Defaults to startDate.
 *   companyId  - optional numeric company filter.
 *
 * Response:
 *   totalUsers          – visible employee count (access-level filtered)
 *   todayClockedIn      – distinct users who clocked in during the range
 *   activeNowCount      – users with activity in the last 5 minutes (always live)
 *   avgActivityPercent  – average activity % across the range
 *   totalWorkedSeconds  – total worked seconds across the range
 *   totalScreenshotsToday – screenshot count for the range
 *   totalPauseSeconds   – total pause seconds across the range
 */
export async function getDashboardOverview(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    // ── 1. Resolve date range ──────────────────────────────────────────────
    const todayStr = toUaeDayjs(new Date()).format("YYYY-MM-DD");
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    const startDateStr =
      typeof req.query.startDate === "string" &&
      datePattern.test(req.query.startDate)
        ? req.query.startDate
        : todayStr;

    const endDateStr =
      typeof req.query.endDate === "string" &&
      datePattern.test(req.query.endDate)
        ? req.query.endDate
        : startDateStr;

    const rangeStart = toUaeDayjs(startDateStr).startOf("day").utc().toDate();
    const rangeEnd = toUaeDayjs(endDateStr).endOf("day").utc().toDate();

    // ── 2. Role-based user visibility ──────────────────────────────────────
    const currentUser = req.user!;

    const companyUserIds = await getUserIdsForCompany(
      req.query.companyId as string | undefined,
      req.orgId,
      currentUser,
      { memberOnly: true },
    );

    const allUsers = await prisma.localUser.findMany({
      where:
        companyUserIds !== undefined
          ? { id: { in: companyUserIds } }
          : undefined,
      select: { id: true, accessLevel: true },
    });

    const visibilityMode = getUserVisibilityMode(req);

    let visibleUsers = allUsers;
    if (visibilityMode === "self") {
      visibleUsers = allUsers.filter((u) => u.id === currentUser.id);
    } else if (visibilityMode === "team") {
      const assignments = await prisma.teamAssignment.findMany({
        where: { teamLeaderId: currentUser.id, orgId: req.orgId },
        select: { memberId: true },
      });
      const teamMemberIds = new Set([
        currentUser.id,
        ...assignments.map((a) => a.memberId),
      ]);
      visibleUsers = allUsers.filter((u) => teamMemberIds.has(u.id));
    }

    const userIds = visibleUsers.map((u) => u.id);

    if (userIds.length === 0) {
      res.json({
        totalUsers: 0,
        todayClockedIn: 0,
        activeNowCount: 0,
        avgActivityPercent: 0,
        totalWorkedSeconds: 0,
        totalScreenshotsToday: 0,
        totalPauseSeconds: 0,
      });
      return;
    }

    const userFilter = { in: userIds };

    // ── 3. "Active Now": users with activity in the last 5 minutes (live) ──
    const fiveMinutesAgo = dayjs().utc().subtract(5, "minute").toDate();

    // ── 4. Parallel queries for the date range ─────────────────────────────
    const [
      clockedInLogs,
      activityStats,
      activeNowUsers,
      totalScreenshotsToday,
    ] = await Promise.all([
      prisma.attendanceLog.findMany({
        where: {
          type: "clock_in",
          timestamp: { gte: rangeStart, lte: rangeEnd },
          userId: userFilter,
        },
        select: { userId: true },
        distinct: ["userId"],
      }),

      prisma.timeTrackerActivity.aggregate({
        where: {
          timestamp: { gte: rangeStart, lte: rangeEnd },
          activityPercent: { not: null },
          userId: userFilter,
        },
        _avg: { activityPercent: true },
      }),

      prisma.timeTrackerActivity.findMany({
        where: {
          timestamp: { gte: fiveMinutesAgo },
          userId: userFilter,
        },
        select: { userId: true },
        distinct: ["userId"],
      }),

      prisma.timeTrackerScreenshot.count({
        where: {
          timestamp: { gte: rangeStart, lte: rangeEnd },
          userId: userFilter,
        },
      }),
    ]);

    // ── 5. Worked & pause seconds from attendance logs ─────────────────────
    const attendanceLogs = await prisma.attendanceLog.findMany({
      where: {
        timestamp: { gte: rangeStart, lte: rangeEnd },
        userId: userFilter,
      },
      orderBy: { timestamp: "asc" },
    });

    const userLogs = new Map<number, typeof attendanceLogs>();
    for (const log of attendanceLogs) {
      if (!userLogs.has(log.userId)) userLogs.set(log.userId, []);
      userLogs.get(log.userId)!.push(log);
    }

    let totalWorkedSeconds = 0;
    let totalPauseSeconds = 0;
    // Also derive which users are currently clocked in (open session, no clock_out as last log)
    // This ensures biometric-only users (no Electron activity) still count as "active now"
    const currentlyInSet = new Set<number>();
    for (const [, logs] of userLogs) {
      const sessions = buildSessionsFromLogs(logs);
      for (const session of sessions) {
        totalWorkedSeconds += session.workedSeconds;
        totalPauseSeconds += session.pausedSeconds;
      }
      // Open session = last log is NOT clock_out
      if (logs.length > 0) {
        const lastType = logs[logs.length - 1].type;
        if (lastType !== "clock_out") {
          currentlyInSet.add(logs[logs.length - 1].userId);
        }
      }
    }

    // Merge: software-active users (last 5 min activity) + biometric/attendance-clocked-in users
    const activeNowSet = new Set<number>([
      ...activeNowUsers.map((u) => u.userId),
      ...currentlyInSet,
    ]);

    res.json({
      totalUsers: userIds.length,
      todayClockedIn: clockedInLogs.length,
      activeNowCount: activeNowSet.size,
      avgActivityPercent: Math.round(activityStats._avg.activityPercent || 0),
      totalWorkedSeconds,
      totalScreenshotsToday,
      totalPauseSeconds,
    });
  } catch (error) {
    console.error("Error fetching dashboard overview:", error);
    res.status(500).json({ message: "Failed to fetch dashboard overview" });
  }
}

/**
 * GET /api/dashboard/activity-heatmap
 * Hourly activity percent for heatmap rendering.
 */
export async function getActivityHeatmap(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { userId, startDate, endDate, companyId } = req.query;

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

    const companyUserIds = await getUserIdsForCompany(
      companyId as string | undefined,
      req.orgId,
      req.user,
      { memberOnly: true },
    );

    const where: any = {
      timestamp: { gte: dayStart, lte: dayEnd },
      activityPercent: { not: null },
    };

    if (userId) {
      const targetUserId = parseInt(userId as string);
      if (!(await ensureTrackedUserAccess(req, targetUserId))) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
      where.userId = targetUserId;
    } else if (companyUserIds !== undefined) {
      where.userId = { in: companyUserIds };
    }

    const activities = await prisma.timeTrackerActivity.findMany({
      where,
      select: { timestamp: true, activityPercent: true },
      orderBy: { timestamp: "asc" },
    });

    const heatmap: Record<
      string,
      Record<number, { sum: number; count: number }>
    > = {};

    for (const act of activities) {
      const uaeTs = toUaeDayjs(act.timestamp);
      const dateKey = uaeTs.format("YYYY-MM-DD");
      const hour = uaeTs.hour();

      if (!heatmap[dateKey]) heatmap[dateKey] = {};
      if (!heatmap[dateKey][hour])
        heatmap[dateKey][hour] = { sum: 0, count: 0 };

      heatmap[dateKey][hour].sum += act.activityPercent!;
      heatmap[dateKey][hour].count++;
    }

    const result: Array<{
      date: string;
      hour: number;
      activityPercent: number;
    }> = [];

    for (const [date, hours] of Object.entries(heatmap)) {
      for (const [hour, data] of Object.entries(hours)) {
        result.push({
          date,
          hour: parseInt(hour),
          activityPercent: Math.round(data.sum / data.count),
        });
      }
    }

    res.json(result);
  } catch (error) {
    console.error("Error fetching activity heatmap:", error);
    res.status(500).json({ message: "Failed to fetch activity heatmap" });
  }
}

/**
 * GET /api/dashboard/top-apps
 */
export async function getTopApps(req: Request, res: Response): Promise<void> {
  try {
    const {
      userId,
      startDate,
      endDate,
      limit: limitStr,
      companyId,
    } = req.query;
    const limit = parseInt(limitStr as string) || 10;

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

    const companyUserIds = await getUserIdsForCompany(
      companyId as string | undefined,
      req.orgId,
      req.user,
      { memberOnly: true },
    );

    const where: any = {
      timestamp: { gte: dayStart, lte: dayEnd },
      app: { not: null },
    };

    if (userId) {
      const targetUserId = parseInt(userId as string);
      if (!(await ensureTrackedUserAccess(req, targetUserId))) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
      where.userId = targetUserId;
    } else if (companyUserIds !== undefined) {
      where.userId = { in: companyUserIds };
    }

    const activities = await prisma.timeTrackerActivity.findMany({
      where,
      select: {
        timestamp: true,
        app: true,
        windowTitle: true,
        activityPercent: true,
      },
      orderBy: { timestamp: "asc" },
    });

    // Pre-compute timestamps once (avoid repeated new Date() per activity)
    const timestamps = activities.map((a) => new Date(a.timestamp).getTime());

    const MAX_GAP_MS = 5 * 60 * 1000;
    const appMinutes = new Map<string, number>();
    const appCategoryMap = new Map<string, AppCategory>();
    const hourlyMinutes = new Float64Array(24); // minutes per hour
    const hourlyPercentSum = new Float64Array(24);
    const hourlyPercentCount = new Uint32Array(24);
    let totalTrackedMinutes = 0;
    let totalIdleMinutes = 0;

    // Pre-resolve displayName + category for every activity (used in response too)
    const resolved = activities.map((a) => {
      const title = a.windowTitle as string | null;
      if (a.app === "System") {
        return { displayName: "System", category: "Other" as AppCategory };
      }
      const dn = resolveDisplayName(a.app, title);
      return { displayName: dn, category: classifyApp(a.app, title, dn) };
    });

    // Build separate index list for non-System activities (for duration calc)
    const appIndices: number[] = [];
    for (let i = 0; i < activities.length; i++) {
      if (activities[i].app !== "System") appIndices.push(i);
    }

    // Compute durations for app activities only
    const appDurations = new Float64Array(appIndices.length);
    for (let j = 0; j < appIndices.length; j++) {
      if (j < appIndices.length - 1) {
        const gap = timestamps[appIndices[j + 1]] - timestamps[appIndices[j]];
        appDurations[j] = Math.min(gap, MAX_GAP_MS) / 60_000;
      } else {
        appDurations[j] = 1;
      }
      totalTrackedMinutes += appDurations[j];

      // Accumulate per-app minutes and category
      const idx = appIndices[j];
      const { displayName, category } = resolved[idx];
      appMinutes.set(
        displayName,
        (appMinutes.get(displayName) || 0) + appDurations[j],
      );
      if (!appCategoryMap.has(displayName)) {
        appCategoryMap.set(displayName, category);
      }

      // Bucket into hourly bins (single pass, no repeated toUaeDayjs)
      const hour = toUaeDayjs(activities[idx].timestamp).hour();
      hourlyMinutes[hour] += appDurations[j];
    }

    // Idle time from System/Idle rows (uses full activity timestamps)
    for (let i = 0; i < activities.length; i++) {
      if (
        activities[i].app === "System" &&
        activities[i].windowTitle === "Idle"
      ) {
        if (i < activities.length - 1) {
          totalIdleMinutes +=
            Math.min(timestamps[i + 1] - timestamps[i], MAX_GAP_MS) / 60_000;
        } else {
          totalIdleMinutes += 1;
        }
      }
      // Bucket activityPercent into hourly bins (block_summary rows)
      if (activities[i].activityPercent != null) {
        const hour = toUaeDayjs(activities[i].timestamp).hour();
        hourlyPercentSum[hour] += activities[i].activityPercent!;
        hourlyPercentCount[hour]++;
      }
    }

    const topApps = [...appMinutes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([app, minutes]) => ({
        app,
        totalMinutes: Math.round(minutes),
        percentage:
          totalTrackedMinutes > 0
            ? Math.round((minutes / totalTrackedMinutes) * 100)
            : 0,
        category: appCategoryMap.get(app) || "Other",
      }));

    // Build category breakdown (iterates appMinutes map, not activities array)
    const categoryMinutes = new Map<AppCategory, number>();
    const categoryAppsSet = new Map<AppCategory, Set<string>>();
    for (const [displayName, minutes] of appMinutes) {
      const cat = appCategoryMap.get(displayName) || "Other";
      categoryMinutes.set(cat, (categoryMinutes.get(cat) || 0) + minutes);
      if (!categoryAppsSet.has(cat)) categoryAppsSet.set(cat, new Set());
      categoryAppsSet.get(cat)!.add(displayName);
    }

    const categoryBreakdown = [...categoryMinutes.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, minutes]) => ({
        category,
        minutes: Math.round(minutes),
        percent:
          totalTrackedMinutes > 0
            ? Math.round((minutes / totalTrackedMinutes) * 100)
            : 0,
        color: CATEGORY_COLORS[category],
        apps: [...(categoryAppsSet.get(category) || [])],
      }));

    res.json({ topApps, categoryBreakdown });
  } catch (error) {
    console.error("Error fetching top apps:", error);
    res.status(500).json({ message: "Failed to fetch top apps" });
  }
}

/**
 * GET /api/dashboard/timeline
 */
export async function getTimeline(req: Request, res: Response): Promise<void> {
  try {
    const { userId, date } = req.query;

    if (!userId || !date) {
      res.status(400).json({ message: "userId and date are required" });
      return;
    }

    const dayStart = toUaeDayjs(date as string)
      .startOf("day")
      .utc()
      .toDate();
    const dayEnd = toUaeDayjs(date as string)
      .endOf("day")
      .utc()
      .toDate();

    const targetUserId = parseInt(userId as string);
    if (!(await ensureTrackedUserAccess(req, targetUserId))) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const activities = await prisma.timeTrackerActivity.findMany({
      where: {
        userId: targetUserId,
        timestamp: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { timestamp: "asc" },
    });

    const result = activities.map((a) => {
      const displayName = resolveDisplayName(a.app, a.windowTitle);
      const category = classifyApp(a.app, a.windowTitle, displayName);
      return {
        id: a.id,
        timestamp: a.timestamp,
        app: a.app,
        windowTitle: a.windowTitle,
        activityPercent: a.activityPercent,
        input: a.input,
        displayName,
        category,
      };
    });

    res.json(result);
  } catch (error) {
    console.error("Error fetching timeline:", error);
    res.status(500).json({ message: "Failed to fetch timeline" });
  }
}

/**
 * GET /api/dashboard/user-stats
 */
export async function getUserStats(req: Request, res: Response): Promise<void> {
  try {
    const { userId, startDate, endDate } = req.query;

    if (!userId || !startDate || !endDate) {
      res
        .status(400)
        .json({ message: "userId, startDate, and endDate are required" });
      return;
    }

    const targetUserId = parseInt(userId as string);
    if (!(await ensureTrackedUserAccess(req, targetUserId))) {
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

    const [activities, attendanceLogs] = await Promise.all([
      prisma.timeTrackerActivity.findMany({
        where: {
          userId: targetUserId,
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        select: {
          timestamp: true,
          app: true,
          windowTitle: true,
          activityPercent: true,
        },
        orderBy: { timestamp: "asc" },
      }),
      prisma.attendanceLog.findMany({
        where: {
          userId: targetUserId,
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { timestamp: "asc" },
      }),
    ]);

    // Calculate total hours from attendance logs
    const sessions = buildSessionsFromLogs(attendanceLogs);
    const totalWorkedSeconds = sessions.reduce(
      (s, sess) => s + sess.workedSeconds,
      0,
    );

    // Calculate days
    const start = toUaeDayjs(startDate as string);
    const end = toUaeDayjs(endDate as string);
    const totalDays = end.diff(start, "day") + 1;

    // Find active days (days with activities)
    const activeDaySet = new Set<string>();
    for (const act of activities) {
      activeDaySet.add(toUaeDayjs(act.timestamp).format("YYYY-MM-DD"));
    }

    // Top app
    const appMinutes = new Map<string, number>();
    const MAX_GAP_MS = 5 * 60 * 1000;
    for (let i = 0; i < activities.length; i++) {
      if (activities[i].app === "System") continue;
      const displayName = resolveDisplayName(
        activities[i].app,
        activities[i].windowTitle,
      );
      let duration = 1;
      if (i < activities.length - 1) {
        const gap =
          new Date(activities[i + 1].timestamp).getTime() -
          new Date(activities[i].timestamp).getTime();
        duration = Math.min(gap, MAX_GAP_MS) / 60_000;
      }
      appMinutes.set(
        displayName,
        (appMinutes.get(displayName) || 0) + duration,
      );
    }

    const topApp =
      [...appMinutes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    // Avg activity percent
    let percentSum = 0;
    let percentCount = 0;
    for (const act of activities) {
      if (act.activityPercent != null) {
        percentSum += act.activityPercent;
        percentCount++;
      }
    }

    res.json({
      totalHours: Number((totalWorkedSeconds / 3600).toFixed(1)),
      avgDailyHours: Number(
        (totalWorkedSeconds / 3600 / Math.max(activeDaySet.size, 1)).toFixed(1),
      ),
      avgActivityPercent:
        percentCount > 0 ? Math.round(percentSum / percentCount) : 0,
      topApp,
      activeDays: activeDaySet.size,
      totalDays,
    });
  } catch (error) {
    console.error("Error fetching user stats:", error);
    res.status(500).json({ message: "Failed to fetch user stats" });
  }
}

/**
 * GET /api/dashboard/users
 * List all LocalUsers (for filter dropdowns), optionally filtered by company.
 */
export async function getDashboardUsers(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const currentUser = req.user!;

    const companyUserIds = await getUserIdsForCompany(
      req.query.companyId as string | undefined,
      req.orgId,
      currentUser,
      { memberOnly: true },
    );

    const allUsers = await prisma.localUser.findMany({
      where:
        companyUserIds !== undefined
          ? { id: { in: companyUserIds } }
          : undefined,
      select: {
        id: true,
        crmEmployeeId: true,
        email: true,
        fullName: true,
        jobTitle: true,
        accessLevel: true,
      },
      orderBy: { fullName: "asc" },
    });

    const visibilityMode = getUserVisibilityMode(req);

    let users = allUsers;
    if (visibilityMode === "self") {
      users = allUsers.filter((u) => u.id === currentUser.id);
    } else if (visibilityMode === "team") {
      const assignments = await prisma.teamAssignment.findMany({
        where: { teamLeaderId: currentUser.id, orgId: req.orgId },
        select: { memberId: true },
      });
      const teamMemberIds = new Set([
        currentUser.id,
        ...assignments.map((a) => a.memberId),
      ]);
      users = allUsers.filter((u) => teamMemberIds.has(u.id));
    }

    res.json({ users });
  } catch (error) {
    console.error("Error fetching dashboard users:", error);
    res.status(500).json({ message: "Failed to fetch users" });
  }
}

/**
 * GET /api/activity/team?date=YYYY-MM-DD
 * Mirrors the CRM backend's getTeamActivity response shape.
 */
export async function getTeamActivity(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const date = req.query.date as string;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res
        .status(400)
        .json({ message: "date query parameter required (YYYY-MM-DD)" });
      return;
    }

    const dayStart = toUaeDayjs(date).startOf("day").utc().toDate();
    const dayEnd = toUaeDayjs(date).endOf("day").utc().toDate();

    // Get all local users, optionally filtered by company
    const currentUser = req.user!;

    const companyUserIds = await getUserIdsForCompany(
      req.query.companyId as string | undefined,
      req.orgId,
      currentUser,
      { memberOnly: true },
    );

    const allUsers = await prisma.localUser.findMany({
      where:
        companyUserIds !== undefined
          ? { id: { in: companyUserIds } }
          : undefined,
      select: {
        id: true,
        crmEmployeeId: true,
        fullName: true,
        jobTitle: true,
        accessLevel: true,
      },
      orderBy: { fullName: "asc" },
    });

    const visibilityMode = getUserVisibilityMode(req);

    let visibleUsers = allUsers;
    if (visibilityMode === "self") {
      visibleUsers = allUsers.filter((u) => u.id === currentUser.id);
    } else if (visibilityMode === "team") {
      const assignments = await prisma.teamAssignment.findMany({
        where: { teamLeaderId: currentUser.id, orgId: req.orgId },
        select: { memberId: true },
      });
      const teamMemberIds = new Set([
        currentUser.id,
        ...assignments.map((a) => a.memberId),
      ]);
      visibleUsers = allUsers.filter((u) => teamMemberIds.has(u.id));
    }

    const userIds = visibleUsers.map((u) => u.id);

    // Fetch attendance logs for the day
    const attendanceLogs =
      userIds.length > 0
        ? await prisma.attendanceLog.findMany({
            where: {
              userId: { in: userIds },
              timestamp: { gte: dayStart, lte: dayEnd },
            },
            orderBy: { timestamp: "asc" },
          })
        : [];

    // Group attendance by user
    const userAttendance = new Map<number, typeof attendanceLogs>();
    for (const log of attendanceLogs) {
      if (!userAttendance.has(log.userId)) userAttendance.set(log.userId, []);
      userAttendance.get(log.userId)!.push(log);
    }

    // Fetch activity stats
    const activityStats =
      userIds.length > 0
        ? await prisma.timeTrackerActivity.groupBy({
            by: ["userId"],
            where: {
              userId: { in: userIds },
              timestamp: { gte: dayStart, lte: dayEnd },
            },
            _count: { id: true },
            _avg: { activityPercent: true },
          })
        : [];

    const activityMap = new Map<
      number,
      { count: number; avgPercent: number }
    >();
    for (const stat of activityStats) {
      activityMap.set(stat.userId, {
        count: stat._count.id,
        avgPercent: Math.round(stat._avg.activityPercent || 0),
      });
    }

    const employees = visibleUsers.map((user) => {
      const logs = userAttendance.get(user.id) || [];
      const stats = activityMap.get(user.id);

      const sessions = buildSessionsFromLogs(logs);
      const totalWorkedSeconds = sessions.reduce(
        (s, sess) => s + sess.workedSeconds,
        0,
      );
      const totalPausedSeconds = sessions.reduce(
        (s, sess) => s + sess.pausedSeconds,
        0,
      );

      const hasClockIn = logs.some((l) => l.type === "clock_in");
      const hasClockOut = logs.some((l) => l.type === "clock_out");
      const lastLog = logs[logs.length - 1];

      return {
        id: user.id,
        fullName: user.fullName,
        jobTitle: user.jobTitle || "",
        photo: null as string | null,
        totalWorkedSeconds,
        totalPausedSeconds,
        avgActivityPercent: stats?.avgPercent || 0,
        isCheckedIn: hasClockIn && !hasClockOut,
        isCurrentlyPaused: lastLog?.type === "break_start",
        eventCount: stats?.count || 0,
      };
    });

    res.json({ date, employees });
  } catch (error) {
    console.error("Error fetching team activity:", error);
    res.status(500).json({ message: "Failed to fetch team activity" });
  }
}

/**
 * GET /api/activity/user/:userId?date=YYYY-MM-DD
 * Mirrors the CRM backend's getUserActivity response shape.
 */
export async function getUserActivity(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const targetUserId = parseInt(req.params.userId as string);
    const date = req.query.date as string;

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ message: "Invalid user ID" });
      return;
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res
        .status(400)
        .json({ message: "date query parameter required (YYYY-MM-DD)" });
      return;
    }

    if (!(await ensureTrackedUserAccess(req, targetUserId))) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const dayStart = toUaeDayjs(date).startOf("day").utc().toDate();
    const dayEnd = toUaeDayjs(date).endOf("day").utc().toDate();

    // Fetch all data in parallel
    const [user, attendanceLogs, activities, screenshots] = await Promise.all([
      prisma.localUser.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          fullName: true,
          jobTitle: true,
          accessLevel: true,
        },
      }),

      prisma.attendanceLog.findMany({
        where: {
          userId: targetUserId,
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { timestamp: "asc" },
      }),

      prisma.timeTrackerActivity.findMany({
        where: {
          userId: targetUserId,
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { timestamp: "asc" },
      }),

      prisma.timeTrackerScreenshot.findMany({
        where: {
          userId: targetUserId,
          timestamp: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { timestamp: "asc" },
      }),
    ]);

    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    // Build sessions from attendance logs
    const sessions = buildSessionsFromLogs(attendanceLogs);

    // Build events
    const events = attendanceLogs.map((log) => ({
      id: log.id,
      action: log.type
        .replace("break_start", "pause")
        .replace("break_end", "resume") as
        | "check_in"
        | "check_out"
        | "pause"
        | "resume",
      timestamp: log.timestamp.toISOString(),
      ip: log.ip,
      location: log.location,
    }));

    // Process activities for summary
    const totalWorkedSeconds = sessions.reduce(
      (s, sess) => s + sess.workedSeconds,
      0,
    );
    const totalPausedSeconds = sessions.reduce(
      (s, sess) => s + sess.pausedSeconds,
      0,
    );

    const timestamps = activities.map((a) => new Date(a.timestamp).getTime());
    const MAX_GAP_MS = 5 * 60 * 1000;

    let activityPercentSum = 0;
    let activityPercentCount = 0;
    for (const a of activities) {
      if (a.activityPercent != null) {
        activityPercentSum += a.activityPercent;
        activityPercentCount++;
      }
    }

    const appMinutes = new Map<string, number>();
    const appCategoryMap = new Map<string, string>();
    const hourlyMinutes = new Float64Array(24);
    const hourlyPercentSum = new Float64Array(24);
    const hourlyPercentCount = new Uint32Array(24);
    let totalTrackedMinutes = 0;
    let totalIdleMinutes = 0;

    const resolved = activities.map((a) => {
      if (a.app === "System")
        return { displayName: "System", category: "Other" as AppCategory };
      const dn = resolveDisplayName(a.app, a.windowTitle);
      return {
        displayName: dn,
        category: classifyApp(a.app, a.windowTitle, dn),
      };
    });

    for (let i = 0; i < activities.length; i++) {
      if (
        activities[i].app === "System" &&
        activities[i].windowTitle === "Idle"
      ) {
        if (i < activities.length - 1) {
          totalIdleMinutes +=
            Math.min(timestamps[i + 1] - timestamps[i], MAX_GAP_MS) / 60_000;
        } else {
          totalIdleMinutes += 1;
        }
        continue;
      }

      if (activities[i].app === "System") continue;

      const { displayName, category } = resolved[i];
      let duration = 1;
      if (i < activities.length - 1) {
        const gap = timestamps[i + 1] - timestamps[i];
        duration = Math.min(gap, MAX_GAP_MS) / 60_000;
      }

      totalTrackedMinutes += duration;
      appMinutes.set(
        displayName,
        (appMinutes.get(displayName) || 0) + duration,
      );
      if (!appCategoryMap.has(displayName))
        appCategoryMap.set(displayName, category);

      const hour = toUaeDayjs(activities[i].timestamp).hour();
      hourlyMinutes[hour] += duration;

      if (activities[i].activityPercent != null) {
        hourlyPercentSum[hour] += activities[i].activityPercent!;
        hourlyPercentCount[hour]++;
      }
    }

    const topApps = [...appMinutes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([app, minutes]) => ({
        app,
        minutes: Math.round(minutes),
        percent:
          totalTrackedMinutes > 0
            ? Math.round((minutes / totalTrackedMinutes) * 100)
            : 0,
        category: appCategoryMap.get(app) || "Other",
      }));

    const categoryMinutes = new Map<string, number>();
    const categoryAppsSet = new Map<string, Set<string>>();
    for (const [displayName, minutes] of appMinutes) {
      const cat = appCategoryMap.get(displayName) || "Other";
      categoryMinutes.set(cat, (categoryMinutes.get(cat) || 0) + minutes);
      if (!categoryAppsSet.has(cat)) categoryAppsSet.set(cat, new Set());
      categoryAppsSet.get(cat)!.add(displayName);
    }

    const categoryBreakdown = [...categoryMinutes.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, minutes]) => ({
        category,
        minutes: Math.round(minutes),
        percent:
          totalTrackedMinutes > 0
            ? Math.round((minutes / totalTrackedMinutes) * 100)
            : 0,
        color:
          CATEGORY_COLORS[category as AppCategory] || CATEGORY_COLORS.Other,
        apps: [...(categoryAppsSet.get(category) || [])],
      }));

    const activityByHour = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      avgPercent:
        hourlyPercentCount[hour] > 0
          ? Math.round(hourlyPercentSum[hour] / hourlyPercentCount[hour])
          : 0,
      minutesTracked: Math.round(hourlyMinutes[hour]),
    }));

    // Build response activities
    const responseActivities = activities
      .filter((a) => a.windowTitle !== "Block Summary")
      .map((a, i) => ({
        id: a.id,
        timestamp: a.timestamp.toISOString(),
        app: a.app,
        windowTitle: a.windowTitle,
        input: a.input,
        activityPercent: a.activityPercent,
        displayName: resolved[i]?.displayName || "Unknown",
        category: resolved[i]?.category || "Other",
      }));

    // Presign screenshot URLs
    const screenshotsWithUrls = await Promise.all(
      screenshots.map(async (ss) => {
        try {
          const presignedUrl = await getPresignedViewUrl(
            ss.screenshotUrl,
            3600,
          );
          return {
            id: ss.id,
            timestamp: ss.timestamp.toISOString(),
            screenshotUrl: presignedUrl,
            displayId: ss.displayId,
          };
        } catch {
          return {
            id: ss.id,
            timestamp: ss.timestamp.toISOString(),
            screenshotUrl: ss.screenshotUrl,
            displayId: ss.displayId,
          };
        }
      }),
    );

    const lastLog = attendanceLogs[attendanceLogs.length - 1];
    const hasClockIn = attendanceLogs.some((l) => l.type === "clock_in");
    const hasClockOut = attendanceLogs.some((l) => l.type === "clock_out");

    res.json({
      employee: {
        id: user.id,
        fullName: user.fullName,
        jobTitle: user.jobTitle || "",
        photo: null,
        isCheckedIn: hasClockIn && !hasClockOut,
        isCurrentlyPaused: lastLog?.type === "break_start",
      },
      date,
      attendance:
        sessions.length > 0
          ? {
              id: 0,
              totalWorkedSeconds,
              totalPausedSeconds,
              isLegacy: false,
            }
          : null,
      events,
      sessions,
      activities: responseActivities,
      screenshots: screenshotsWithUrls,
      manualEntries: [],
      summary: {
        totalWorkedSeconds,
        totalPausedSeconds,
        totalActiveMinutes: Math.round(totalTrackedMinutes),
        totalIdleMinutes: Math.round(totalIdleMinutes),
        avgActivityPercent:
          activityPercentCount > 0
            ? Math.round(activityPercentSum / activityPercentCount)
            : 0,
        totalScreenshots: screenshots.length,
        totalManualHours: 0,
        topApps,
        activityByHour,
        categoryBreakdown,
      },
    });
  } catch (error) {
    console.error("Error fetching user activity:", error);
    res.status(500).json({ message: "Failed to fetch user activity" });
  }
}
