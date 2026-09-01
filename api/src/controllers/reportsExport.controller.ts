import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import ExcelJS from "exceljs";
import { Request, Response } from "express";
import prisma from "../lib/prisma";
import {
    CATEGORY_COLORS,
    classifyApp,
    resolveDisplayName,
} from "../utils/appCategories";

dayjs.extend(utc);
dayjs.extend(timezone);

const UAE_TZ = "Asia/Dubai";

function toUaeDayjs(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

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

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0h 0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// ── Brand palette ──────────────────────────────────────────────────────────
const HEADER_BG = "1E1B4B";
const HEADER_FG = "FFFFFF";
const BRAND_PRIMARY = "4F46E5";
const SUCCESS_FG = "059669";
const WARNING_FG = "D97706";
const DANGER_FG = "DC2626";
const BORDER_COLOR = "CBD5E1";
const MUTED_FG = "64748B";

function applyHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.height = 28;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    if (colNumber > colCount) return;
    cell.font = {
      name: "Calibri",
      size: 11,
      bold: true,
      color: { argb: HEADER_FG },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: HEADER_BG },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.border = { bottom: { style: "thin", color: { argb: BRAND_PRIMARY } } };
  });
}

function applyBodyCell(cell: ExcelJS.Cell, isAlt: boolean) {
  cell.font = { name: "Calibri", size: 10 };
  cell.alignment = { vertical: "middle" };
  if (isAlt) {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "F8FAFC" },
    };
  }
  cell.border = { bottom: { style: "hair", color: { argb: BORDER_COLOR } } };
}

// ── Session builder ─────────────────────────────────────────────────────────
interface Session {
  workedSeconds: number;
  pausedSeconds: number;
}

function buildSessionsFromLogs(
  logs: Array<{ type: string; timestamp: Date }>,
): Session[] {
  const sessions: Session[] = [];
  const now = dayjs().utc();
  let sessionStart: dayjs.Dayjs | null = null;
  let pauseStart: dayjs.Dayjs | null = null;
  let pausedSec = 0;

  for (const log of logs) {
    const ts = dayjs(log.timestamp);
    switch (log.type) {
      case "clock_in":
        sessionStart = ts;
        pauseStart = null;
        pausedSec = 0;
        break;
      case "break_start":
        if (sessionStart) pauseStart = ts;
        break;
      case "break_end":
        if (sessionStart && pauseStart) {
          pausedSec += Math.max(ts.diff(pauseStart, "second"), 0);
          pauseStart = null;
        }
        break;
      case "clock_out":
        if (sessionStart) {
          if (pauseStart) {
            pausedSec += Math.max(ts.diff(pauseStart, "second"), 0);
            pauseStart = null;
          }
          const gross = ts.diff(sessionStart, "second");
          sessions.push({
            workedSeconds: Math.max(gross - pausedSec, 0),
            pausedSeconds: pausedSec,
          });
          sessionStart = null;
          pausedSec = 0;
        }
        break;
    }
  }
  // Open session
  if (sessionStart) {
    if (pauseStart) pausedSec += Math.max(now.diff(pauseStart, "second"), 0);
    const gross = now.diff(sessionStart, "second");
    sessions.push({
      workedSeconds: Math.max(gross - pausedSec, 0),
      pausedSeconds: pausedSec,
    });
  }
  return sessions;
}

/**
 * GET /api/dashboard/export-reports
 * Generates a professionally styled XLSX with the full reports data.
 * Query: startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&companyId? (optional)
 */
export async function exportReportsXLSX(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const levels = getAccessLevels(req.user!);
    if (!isPrivileged(levels)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    if (!startDate || !endDate) {
      res
        .status(400)
        .json({ message: "startDate and endDate required (YYYY-MM-DD)" });
      return;
    }

    const rangeStart = toUaeDayjs(startDate).startOf("day").utc().toDate();
    const rangeEnd = toUaeDayjs(endDate).endOf("day").utc().toDate();
    const periodLabel = `${toUaeDayjs(startDate).format("MMM D")} – ${toUaeDayjs(endDate).format("MMM D, YYYY")}`;

    // ── Gather data ───────────────────────────────────────────────
    const currentUser = req.user!;
    const currentAccessLevels = currentUser.accessLevel?.split(",") || [];
    const isSuperAdmin = currentAccessLevels.includes("super-admin");
    const isAdmin = currentAccessLevels.includes("admin");

    // Resolve company filter
    let companyUserIds: number[] | undefined;
    const companyId = req.query.companyId as string | undefined;
    if (companyId) {
      const cid = parseInt(companyId);
      if (!isNaN(cid)) {
        const ucs = await prisma.userCompany.findMany({
          where: { companyId: cid },
          select: { userId: true },
        });
        companyUserIds = ucs.map((u) => u.userId);
      }
    }

    const allUsers = await prisma.localUser.findMany({
      where: companyUserIds ? { id: { in: companyUserIds } } : undefined,
      select: { id: true, fullName: true, jobTitle: true, accessLevel: true },
      orderBy: { fullName: "asc" },
    });

    // Role-based visibility
    let visibleUsers = allUsers;
    if (isSuperAdmin) {
      visibleUsers = allUsers.filter((u) => {
        if (u.id === currentUser.id) return true;
        const lv = u.accessLevel?.split(",") || [];
        return !lv.includes("super-admin");
      });
    } else if (isAdmin) {
      visibleUsers = allUsers.filter((u) => {
        if (u.id === currentUser.id) return true;
        const lv = u.accessLevel?.split(",") || [];
        return !lv.includes("super-admin") && !lv.includes("admin");
      });
    } else {
      visibleUsers = allUsers.filter((u) => u.id === currentUser.id);
    }

    const userIds = visibleUsers.map((u) => u.id);

    // Parallel queries
    const [attendanceLogs, activityStats, screenshotCounts, topActivities] =
      await Promise.all([
        prisma.attendanceLog.findMany({
          where: {
            userId: { in: userIds },
            timestamp: { gte: rangeStart, lte: rangeEnd },
          },
          orderBy: { timestamp: "asc" },
        }),
        prisma.timeTrackerActivity.groupBy({
          by: ["userId"],
          where: {
            userId: { in: userIds },
            timestamp: { gte: rangeStart, lte: rangeEnd },
          },
          _count: { id: true },
          _avg: { activityPercent: true },
        }),
        prisma.timeTrackerScreenshot.groupBy({
          by: ["userId"],
          where: {
            userId: { in: userIds },
            timestamp: { gte: rangeStart, lte: rangeEnd },
          },
          _count: { id: true },
        }),
        prisma.timeTrackerActivity.findMany({
          where: {
            userId: { in: userIds },
            timestamp: { gte: rangeStart, lte: rangeEnd },
            app: { not: null },
          },
          select: { app: true, windowTitle: true },
        }),
      ]);

    // Build user attendance map
    const userAttendance = new Map<number, typeof attendanceLogs>();
    for (const log of attendanceLogs) {
      if (!userAttendance.has(log.userId)) userAttendance.set(log.userId, []);
      userAttendance.get(log.userId)!.push(log);
    }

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

    const screenshotMap = new Map<number, number>();
    for (const sc of screenshotCounts) {
      screenshotMap.set(sc.userId, sc._count.id);
    }

    // Top apps aggregate
    const appMinutes = new Map<string, number>();
    for (const act of topActivities) {
      const name = resolveDisplayName(act.app || "", act.windowTitle || "");
      appMinutes.set(name, (appMinutes.get(name) || 0) + 1);
    }
    const topApps = [...appMinutes.entries()]
      .map(([app, count]) => ({
        app,
        minutes: Math.round(count / 6),
        category: classifyApp(null, null, app),
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 20);

    // Build employee rows
    const employeeRows = visibleUsers.map((user) => {
      const logs = userAttendance.get(user.id) || [];
      const sessions = buildSessionsFromLogs(logs);
      const totalWorkedSeconds = sessions.reduce(
        (s, sess) => s + sess.workedSeconds,
        0,
      );
      const totalPausedSeconds = sessions.reduce(
        (s, sess) => s + sess.pausedSeconds,
        0,
      );
      const stats = activityMap.get(user.id);
      const totalTime = totalWorkedSeconds + totalPausedSeconds;
      const breakRatio = totalTime > 0 ? totalPausedSeconds / totalTime : 0;
      const avgActivity = stats?.avgPercent || 0;
      const efficiency =
        totalWorkedSeconds > 0
          ? Math.min((avgActivity * totalWorkedSeconds) / (8 * 3600), 100)
          : 0;
      const screenshots = screenshotMap.get(user.id) || 0;

      const hasClockIn = logs.some((l) => l.type === "clock_in");
      const hasClockOut = logs.some((l) => l.type === "clock_out");
      const lastLog = logs[logs.length - 1];
      const status =
        hasClockIn && !hasClockOut
          ? lastLog?.type === "break_start"
            ? "Paused"
            : "Active"
          : hasClockIn
            ? "Offline"
            : "Offline";

      return {
        name: user.fullName,
        jobTitle: user.jobTitle || "—",
        status,
        totalWorkedSeconds,
        totalPausedSeconds,
        avgActivity,
        breakRatio,
        efficiency,
        screenshots,
      };
    });

    // ── Build workbook ──────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    wb.creator = "Azora Time Tracker";
    wb.created = new Date();

    // ═══════════════════════════════════════════════════════════════
    // SHEET 1: Employee Activity Report
    // ═══════════════════════════════════════════════════════════════
    const empWs = wb.addWorksheet("Employee Report", {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    // Title
    empWs.mergeCells("A1:J1");
    const titleCell = empWs.getCell("A1");
    titleCell.value = `Activity Report — ${periodLabel}`;
    titleCell.font = {
      name: "Calibri",
      size: 16,
      bold: true,
      color: { argb: HEADER_BG },
    };
    titleCell.alignment = { horizontal: "left", vertical: "middle" };
    empWs.getRow(1).height = 36;

    empWs.mergeCells("A2:J2");
    const subCell = empWs.getCell("A2");
    subCell.value = `Generated on ${toUaeDayjs(new Date()).format("MMMM D, YYYY [at] HH:mm")} (UAE Time) · ${employeeRows.length} employees`;
    subCell.font = {
      name: "Calibri",
      size: 10,
      italic: true,
      color: { argb: MUTED_FG },
    };
    empWs.getRow(2).height = 20;

    const headers = [
      "#",
      "Employee",
      "Job Title",
      "Status",
      "Active Time",
      "Pause Time",
      "Avg Activity %",
      "Break Ratio %",
      "Efficiency",
      "Screenshots",
    ];
    const headerRow = empWs.addRow(headers);
    applyHeaderRow(headerRow, headers.length);

    empWs.columns = [
      { width: 5 },
      { width: 26 },
      { width: 22 },
      { width: 12 },
      { width: 14 },
      { width: 13 },
      { width: 15 },
      { width: 14 },
      { width: 12 },
      { width: 13 },
    ];

    employeeRows.forEach((emp, idx) => {
      const isAlt = idx % 2 !== 0;
      const row = empWs.addRow([
        idx + 1,
        emp.name,
        emp.jobTitle,
        emp.status,
        fmtDuration(emp.totalWorkedSeconds),
        fmtDuration(emp.totalPausedSeconds),
        `${emp.avgActivity}%`,
        `${Math.round(emp.breakRatio * 100)}%`,
        Math.round(emp.efficiency),
        emp.screenshots,
      ]);

      row.eachCell({ includeEmpty: true }, (cell, cn) => {
        if (cn > headers.length) return;
        applyBodyCell(cell, isAlt);
        if (cn === 1)
          cell.alignment = { vertical: "middle", horizontal: "center" };
        // Status color
        if (cn === 4) {
          const c =
            emp.status === "Active"
              ? SUCCESS_FG
              : emp.status === "Paused"
                ? WARNING_FG
                : MUTED_FG;
          cell.font = { ...cell.font, bold: true, color: { argb: c } };
        }
        // Activity %
        if (cn === 7) {
          const c =
            emp.avgActivity >= 60
              ? SUCCESS_FG
              : emp.avgActivity >= 40
                ? WARNING_FG
                : DANGER_FG;
          cell.font = { ...cell.font, bold: true, color: { argb: c } };
        }
        // Break ratio
        if (cn === 8) {
          const ratio = emp.breakRatio;
          const c =
            ratio < 0.1 ? SUCCESS_FG : ratio < 0.25 ? WARNING_FG : DANGER_FG;
          cell.font = { ...cell.font, color: { argb: c } };
        }
      });
      row.height = 22;
    });

    // Summary row
    if (employeeRows.length > 0) {
      empWs.addRow([]);
      const avgActivity = Math.round(
        employeeRows.reduce((s, e) => s + e.avgActivity, 0) /
          employeeRows.length,
      );
      const totalWorked = employeeRows.reduce(
        (s, e) => s + e.totalWorkedSeconds,
        0,
      );
      const totalScreenshots = employeeRows.reduce(
        (s, e) => s + e.screenshots,
        0,
      );
      const summaryRow = empWs.addRow([
        "",
        `${employeeRows.length} employees`,
        "",
        "",
        fmtDuration(totalWorked),
        "",
        `${avgActivity}% avg`,
        "",
        "",
        totalScreenshots,
      ]);
      summaryRow.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: BRAND_PRIMARY },
      };
    }

    empWs.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: 3 + employeeRows.length, column: headers.length },
    };

    // ═══════════════════════════════════════════════════════════════
    // SHEET 2: Top Applications
    // ═══════════════════════════════════════════════════════════════
    if (topApps.length > 0) {
      const appsWs = wb.addWorksheet("Top Applications", {
        views: [{ state: "frozen", ySplit: 3 }],
      });

      appsWs.mergeCells("A1:D1");
      const appTitle = appsWs.getCell("A1");
      appTitle.value = `Top Applications — ${periodLabel}`;
      appTitle.font = {
        name: "Calibri",
        size: 16,
        bold: true,
        color: { argb: HEADER_BG },
      };
      appTitle.alignment = { horizontal: "left", vertical: "middle" };
      appsWs.getRow(1).height = 36;

      appsWs.mergeCells("A2:D2");
      appsWs.getCell("A2").value =
        `Most used applications across all employees`;
      appsWs.getCell("A2").font = {
        name: "Calibri",
        size: 10,
        italic: true,
        color: { argb: MUTED_FG },
      };

      const appHeaders = ["#", "Application", "Category", "Total Minutes"];
      const appHeaderRow = appsWs.addRow(appHeaders);
      applyHeaderRow(appHeaderRow, appHeaders.length);

      appsWs.columns = [
        { width: 5 },
        { width: 30 },
        { width: 20 },
        { width: 16 },
      ];

      topApps.forEach((app, idx) => {
        const isAlt = idx % 2 !== 0;
        const row = appsWs.addRow([
          idx + 1,
          app.app,
          app.category,
          app.minutes,
        ]);
        row.eachCell({ includeEmpty: true }, (cell, cn) => {
          if (cn > appHeaders.length) return;
          applyBodyCell(cell, isAlt);
          if (cn === 1)
            cell.alignment = { vertical: "middle", horizontal: "center" };
          if (cn === 3) {
            const catColor = (CATEGORY_COLORS as Record<string, string>)[
              app.category
            ];
            if (catColor) {
              // Remove # and convert to ARGB
              const argb = catColor.replace("#", "");
              cell.font = { ...cell.font, bold: true, color: { argb } };
            }
          }
        });
        row.height = 20;
      });
    }

    // Write to buffer
    const buffer = await wb.xlsx.writeBuffer();

    const fileDate = `${startDate}_${endDate}`;
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=activity-report_${fileDate}.xlsx`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.send(Buffer.from(buffer as ArrayBuffer));
  } catch (error) {
    console.error("Error exporting reports XLSX:", error);
    res.status(500).json({ message: "Failed to export report" });
  }
}
