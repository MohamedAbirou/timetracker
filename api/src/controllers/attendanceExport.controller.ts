import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import ExcelJS from "exceljs";
import { Request, Response } from "express";
import prisma from "../lib/prisma";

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
const HEADER_BG = "1E1B4B"; // indigo-950
const HEADER_FG = "FFFFFF";
const BRAND_PRIMARY = "4F46E5"; // indigo-600
const SUCCESS_FG = "059669"; // emerald-600
const WARNING_FG = "D97706"; // amber-600
const DANGER_FG = "DC2626"; // red-600
const BORDER_COLOR = "CBD5E1"; // slate-300
const MUTED_FG = "64748B"; // slate-500

function applyHeaderRow(
  ws: ExcelJS.Worksheet,
  row: ExcelJS.Row,
  colCount: number,
) {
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
    cell.border = {
      bottom: { style: "thin", color: { argb: BRAND_PRIMARY } },
    };
  });
}

function applyBodyCell(cell: ExcelJS.Cell, isAlternate: boolean) {
  cell.font = { name: "Calibri", size: 10 };
  cell.alignment = { vertical: "middle" };
  if (isAlternate) {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "F8FAFC" },
    };
  }
  cell.border = {
    bottom: { style: "hair", color: { argb: BORDER_COLOR } },
  };
}

/**
 * GET /api/attendance/export-monthly
 * Generates a professionally styled XLSX with comprehensive attendance data.
 * Query: month=YYYY-MM
 */
export async function exportMonthlyAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const levels = getAccessLevels(req.user!);
    if (!isPrivileged(levels)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const month = req.query.month as string;
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      res
        .status(400)
        .json({ message: "month param required in YYYY-MM format" });
      return;
    }

    const monthStart = dayjs.tz(`${month}-01`, UAE_TZ).startOf("month");
    const monthEnd = monthStart.endOf("month");
    const daysInMonth = monthEnd.date();
    const monthLabel = monthStart.format("MMMM YYYY");

    // Fetch all attendance logs in the range
    const logs = await prisma.attendanceLog.findMany({
      where: {
        timestamp: {
          gte: monthStart.utc().toDate(),
          lte: monthEnd.utc().toDate(),
        },
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            crmEmployeeId: true,
            jobTitle: true,
          },
        },
      },
      orderBy: { timestamp: "asc" },
    });

    // Group by user, then by date
    const byUser: Record<
      number,
      {
        name: string;
        crmId: number | null;
        jobTitle: string;
        dates: Record<string, Array<{ type: string; timestamp: Date }>>;
      }
    > = {};

    for (const log of logs) {
      if (!byUser[log.userId]) {
        byUser[log.userId] = {
          name: log.user.fullName,
          crmId: log.user.crmEmployeeId,
          jobTitle: log.user.jobTitle || "",
          dates: {},
        };
      }
      const dateKey = toUaeDayjs(log.timestamp).format("YYYY-MM-DD");
      if (!byUser[log.userId].dates[dateKey]) {
        byUser[log.userId].dates[dateKey] = [];
      }
      byUser[log.userId].dates[dateKey].push({
        type: log.type,
        timestamp: log.timestamp,
      });
    }

    // ── Build workbook ──────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    wb.creator = "Azora Time Tracker";
    wb.created = new Date();

    // ═══════════════════════════════════════════════════════════════
    // SUMMARY SHEET
    // ═══════════════════════════════════════════════════════════════
    const summaryWs = wb.addWorksheet("Summary", {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    // Title row
    summaryWs.mergeCells("A1:J1");
    const titleCell = summaryWs.getCell("A1");
    titleCell.value = `Attendance Report — ${monthLabel}`;
    titleCell.font = {
      name: "Calibri",
      size: 16,
      bold: true,
      color: { argb: HEADER_BG },
    };
    titleCell.alignment = { horizontal: "left", vertical: "middle" };
    summaryWs.getRow(1).height = 36;

    // Subtitle
    summaryWs.mergeCells("A2:J2");
    const subtitleCell = summaryWs.getCell("A2");
    subtitleCell.value = `Generated on ${toUaeDayjs(new Date()).format("MMMM D, YYYY [at] HH:mm")} (UAE Time) · ${Object.keys(byUser).length} employees`;
    subtitleCell.font = {
      name: "Calibri",
      size: 10,
      italic: true,
      color: { argb: MUTED_FG },
    };
    summaryWs.getRow(2).height = 20;

    // Headers
    const summaryHeaders = [
      "#",
      "Employee",
      "Job Title",
      "Working Days",
      "Absent Days",
      "Total Hours",
      "Avg Hours/Day",
      "Total Break",
      "Avg Check-in",
      "Punctuality",
    ];
    const summaryHeaderRow = summaryWs.addRow(summaryHeaders);
    applyHeaderRow(summaryWs, summaryHeaderRow, summaryHeaders.length);

    // Column widths
    summaryWs.columns = [
      { width: 5 }, // #
      { width: 26 }, // Employee
      { width: 22 }, // Job Title
      { width: 14 }, // Working Days
      { width: 13 }, // Absent Days
      { width: 14 }, // Total Hours
      { width: 15 }, // Avg Hours/Day
      { width: 14 }, // Total Break
      { width: 14 }, // Avg Check-in
      { width: 14 }, // Punctuality
    ];

    let rowNum = 0;
    const LATE_HOUR = 11.5; // 11:30 AM

    for (const [, userData] of Object.entries(byUser)) {
      let totalWorkingDays = 0;
      let totalWorkedSeconds = 0;
      let totalPausedSeconds = 0;
      const checkInHours: number[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = monthStart.date(d).format("YYYY-MM-DD");
        const dayLogs = userData.dates[dateStr];
        if (!dayLogs) continue;

        const clockIn = dayLogs.find((l) => l.type === "clock_in");
        const clockOut = [...dayLogs]
          .reverse()
          .find((l) => l.type === "clock_out");

        if (clockIn) {
          totalWorkingDays++;
          const ciTime = toUaeDayjs(clockIn.timestamp);
          checkInHours.push(ciTime.hour() + ciTime.minute() / 60);

          if (clockOut) {
            totalWorkedSeconds += dayjs(clockOut.timestamp).diff(
              dayjs(clockIn.timestamp),
              "second",
            );
          }
        }

        // Calculate pause time
        let pauseStart: Date | null = null;
        for (const log of dayLogs) {
          if (log.type === "break_start") {
            pauseStart = log.timestamp;
          } else if (log.type === "break_end" && pauseStart) {
            totalPausedSeconds += dayjs(log.timestamp).diff(
              dayjs(pauseStart),
              "second",
            );
            pauseStart = null;
          }
        }
      }

      const netWorkedSeconds = Math.max(
        totalWorkedSeconds - totalPausedSeconds,
        0,
      );
      const avgHoursPerDay =
        totalWorkingDays > 0 ? netWorkedSeconds / totalWorkingDays / 3600 : 0;
      const avgCheckInHour =
        checkInHours.length > 0
          ? checkInHours.reduce((a, b) => a + b, 0) / checkInHours.length
          : null;
      const absentDays = daysInMonth - totalWorkingDays;

      let punctuality = "—";
      let punctualityColor = MUTED_FG;
      if (avgCheckInHour !== null) {
        const diffMin = Math.round((avgCheckInHour - LATE_HOUR) * 60);
        if (diffMin <= 0) {
          punctuality = "On Time";
          punctualityColor = SUCCESS_FG;
        } else if (diffMin < 30) {
          punctuality = `~${diffMin}m late`;
          punctualityColor = WARNING_FG;
        } else {
          punctuality = `~${diffMin}m late`;
          punctualityColor = DANGER_FG;
        }
      }

      rowNum++;
      const isAlt = rowNum % 2 === 0;
      const dataRow = summaryWs.addRow([
        rowNum,
        userData.name,
        userData.jobTitle || "—",
        totalWorkingDays,
        absentDays,
        fmtDuration(netWorkedSeconds),
        `${avgHoursPerDay.toFixed(1)}h`,
        fmtDuration(totalPausedSeconds),
        avgCheckInHour !== null
          ? `${Math.floor(avgCheckInHour).toString().padStart(2, "0")}:${Math.round(
              (avgCheckInHour % 1) * 60,
            )
              .toString()
              .padStart(2, "0")}`
          : "—",
        punctuality,
      ]);

      dataRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber > summaryHeaders.length) return;
        applyBodyCell(cell, isAlt);
        if (colNumber === 1)
          cell.alignment = { vertical: "middle", horizontal: "center" };
        if (colNumber === 4)
          cell.alignment = { vertical: "middle", horizontal: "center" };
        if (colNumber === 5) {
          cell.alignment = { vertical: "middle", horizontal: "center" };
          if (absentDays > 5)
            cell.font = { ...cell.font, color: { argb: DANGER_FG } };
        }
        if (colNumber === 10) {
          cell.font = {
            ...cell.font,
            bold: true,
            color: { argb: punctualityColor },
          };
        }
      });
      dataRow.height = 22;
    }

    // Summary footer
    const totalEmps = Object.keys(byUser).length;
    if (totalEmps > 0) {
      summaryWs.addRow([]);
      const totals = summaryWs.addRow(["", `Total: ${totalEmps} employees`]);
      totals.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: BRAND_PRIMARY },
      };
    }

    // Auto-filter on header row
    summaryWs.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: 3 + rowNum, column: summaryHeaders.length },
    };

    // ═══════════════════════════════════════════════════════════════
    // PER-EMPLOYEE DETAIL SHEETS
    // ═══════════════════════════════════════════════════════════════
    for (const [, userData] of Object.entries(byUser)) {
      const sheetName = userData.name
        .replace(/[\\/*?[\]:]/g, "")
        .substring(0, 31);
      const ws = wb.addWorksheet(sheetName || `Employee_${userData.crmId}`, {
        views: [{ state: "frozen", ySplit: 3 }],
      });

      // Title
      ws.mergeCells("A1:H1");
      const empTitle = ws.getCell("A1");
      empTitle.value = `${userData.name}${userData.jobTitle ? ` — ${userData.jobTitle}` : ""}`;
      empTitle.font = {
        name: "Calibri",
        size: 14,
        bold: true,
        color: { argb: HEADER_BG },
      };
      empTitle.alignment = { horizontal: "left", vertical: "middle" };
      ws.getRow(1).height = 32;

      ws.mergeCells("A2:H2");
      const empSub = ws.getCell("A2");
      empSub.value = `Attendance details for ${monthLabel}`;
      empSub.font = {
        name: "Calibri",
        size: 10,
        italic: true,
        color: { argb: MUTED_FG },
      };

      // Detail headers
      const detailHeaders = [
        "Date",
        "Day",
        "Check In",
        "Check Out",
        "Gross Hours",
        "Break Time",
        "Net Hours",
        "Status",
      ];
      const headerRow = ws.addRow(detailHeaders);
      applyHeaderRow(ws, headerRow, detailHeaders.length);

      ws.columns = [
        { width: 14 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 13 },
        { width: 13 },
        { width: 13 },
        { width: 14 },
      ];

      let empRowNum = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = monthStart.date(d).format("YYYY-MM-DD");
        const dayName = monthStart.date(d).format("ddd");
        const dayLogs = userData.dates[dateStr];
        const isWeekend = [5, 6].includes(monthStart.date(d).day());

        empRowNum++;
        const isAlt = empRowNum % 2 === 0;

        if (!dayLogs) {
          const row = ws.addRow([
            dateStr,
            dayName,
            "—",
            "—",
            "—",
            "—",
            "—",
            isWeekend ? "Weekend" : "Absent",
          ]);
          row.eachCell({ includeEmpty: true }, (cell, cn) => {
            if (cn > detailHeaders.length) return;
            applyBodyCell(cell, isAlt);
            if (cn === 8)
              cell.font = {
                ...cell.font,
                bold: true,
                color: { argb: isWeekend ? MUTED_FG : DANGER_FG },
              };
          });
          row.height = 20;
          continue;
        }

        const clockIn = dayLogs.find((l) => l.type === "clock_in");
        const clockOut = [...dayLogs]
          .reverse()
          .find((l) => l.type === "clock_out");

        const checkInStr = clockIn
          ? toUaeDayjs(clockIn.timestamp).format("HH:mm")
          : "—";
        const checkOutStr = clockOut
          ? toUaeDayjs(clockOut.timestamp).format("HH:mm")
          : "—";

        let grossSeconds = 0;
        if (clockIn && clockOut) {
          grossSeconds = dayjs(clockOut.timestamp).diff(
            dayjs(clockIn.timestamp),
            "second",
          );
        }

        let totalPausedSeconds = 0;
        let pauseStart: Date | null = null;
        for (const log of dayLogs) {
          if (log.type === "break_start") pauseStart = log.timestamp;
          else if (log.type === "break_end" && pauseStart) {
            totalPausedSeconds += dayjs(log.timestamp).diff(
              dayjs(pauseStart),
              "second",
            );
            pauseStart = null;
          }
        }

        const netSeconds = Math.max(grossSeconds - totalPausedSeconds, 0);
        const status = clockOut ? "Complete" : clockIn ? "Still In" : "—";
        let statusColor = MUTED_FG;
        if (status === "Complete") statusColor = SUCCESS_FG;
        else if (status === "Still In") statusColor = WARNING_FG;

        const row = ws.addRow([
          dateStr,
          dayName,
          checkInStr,
          checkOutStr,
          grossSeconds > 0 ? fmtDuration(grossSeconds) : "—",
          totalPausedSeconds > 0 ? fmtDuration(totalPausedSeconds) : "0m",
          netSeconds > 0 ? fmtDuration(netSeconds) : "—",
          status,
        ]);
        row.eachCell({ includeEmpty: true }, (cell, cn) => {
          if (cn > detailHeaders.length) return;
          applyBodyCell(cell, isAlt);
          if (cn === 8)
            cell.font = {
              ...cell.font,
              bold: true,
              color: { argb: statusColor },
            };
        });
        row.height = 20;
      }
    }

    // Write to buffer
    const buffer = await wb.xlsx.writeBuffer();

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=attendance_${month}.xlsx`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.send(Buffer.from(buffer as ArrayBuffer));
  } catch (error) {
    console.error("Error exporting monthly attendance:", error);
    res.status(500).json({ message: "Failed to export attendance" });
  }
}
