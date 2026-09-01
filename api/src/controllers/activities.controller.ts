import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Request, Response } from "express";
import prisma from "../lib/prisma";

dayjs.extend(utc);
dayjs.extend(timezone);

const UAE_TZ = "Asia/Dubai";

function toUaeDayjs(input: string | Date) {
  return dayjs(input).tz(UAE_TZ);
}

/**
 * POST /api/activities
 * Log a single activity with idempotency key check.
 */
export async function logActivity(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const {
      timestamp,
      app,
      windowTitle,
      input,
      activityPercent,
      deviceId,
      platform,
      idempotencyKey,
    } = req.body;

    if (!timestamp) {
      res.status(400).json({ message: "timestamp is required" });
      return;
    }

    // Idempotency check
    if (idempotencyKey) {
      const existing = await prisma.timeTrackerActivity.findUnique({
        where: {
          userId_idempotencyKey: {
            userId,
            idempotencyKey,
          },
        },
        select: { id: true },
      });

      if (existing) {
        res.json({ ok: true, deduplicated: true });
        return;
      }
    }

    await prisma.timeTrackerActivity.create({
      data: {
        userId,
        orgId: req.orgId || null,
        timestamp: dayjs(timestamp).toDate(),
        app: app || null,
        windowTitle: windowTitle || null,
        input: input || null,
        activityPercent: activityPercent ?? null,
        deviceId: deviceId || null,
        platform: platform || null,
        idempotencyKey: idempotencyKey || null,
      },
    });

    res.json({ ok: true });
  } catch (error) {
    console.error("Error logging activity:", error);
    res.status(500).json({ message: "Failed to log activity" });
  }
}

/**
 * POST /api/activities/batch
 * Log a batch of activities with deduplication.
 */
export async function logActivityBatch(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { entries } = req.body;

    if (!Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ message: "entries array is required" });
      return;
    }

    // Collect idempotency keys and check for existing ones
    const keys = entries
      .map((e: { idempotencyKey?: string }) => e.idempotencyKey)
      .filter(Boolean) as string[];

    const existingKeys = new Set<string>();
    if (keys.length > 0) {
      const existing = await prisma.timeTrackerActivity.findMany({
        where: {
          userId,
          idempotencyKey: { in: keys },
        },
        select: { idempotencyKey: true },
      });

      for (const row of existing) {
        if (row.idempotencyKey) existingKeys.add(row.idempotencyKey);
      }
    }

    // Filter out duplicates
    const values = entries
      .filter(
        (e: { idempotencyKey?: string }) =>
          !e.idempotencyKey || !existingKeys.has(e.idempotencyKey),
      )
      .map(
        (e: {
          timestamp: string;
          app?: string;
          windowTitle?: string;
          input?: string;
          activityPercent?: number;
          deviceId?: string;
          platform?: string;
          idempotencyKey?: string;
        }) => ({
          userId,
          orgId: req.orgId || null,
          timestamp: dayjs(e.timestamp).toDate(),
          app: e.app || null,
          windowTitle: e.windowTitle || null,
          input: (e.input as any) || null,
          activityPercent: e.activityPercent ?? null,
          deviceId: e.deviceId || null,
          platform: e.platform || null,
          idempotencyKey: e.idempotencyKey || null,
        }),
      );

    if (values.length > 0) {
      await prisma.timeTrackerActivity.createMany({
        data: values,
        skipDuplicates: true,
      });
    }

    res.json({
      ok: true,
      inserted: values.length,
      skipped: entries.length - values.length,
    });
  } catch (error) {
    console.error("Error logging activity batch:", error);
    res.status(500).json({ message: "Failed to log activity batch" });
  }
}

/**
 * GET /api/activities
 * Query activities with pagination and filters.
 */
export async function getActivities(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const {
      startDate,
      endDate,
      userId: queryUserId,
      app,
      limit: limitStr,
      offset: offsetStr,
    } = req.query;

    const limit = Math.min(parseInt(limitStr as string) || 100, 1000);
    const offset = parseInt(offsetStr as string) || 0;

    // Build filter conditions
    const where: any = {};

    // Admin can query other users; regular users see only their own
    if (queryUserId) {
      where.userId = parseInt(queryUserId as string);
    } else {
      where.userId = userId;
    }

    if (startDate) {
      const dayStart = toUaeDayjs(startDate as string)
        .startOf("day")
        .utc()
        .toDate();
      where.timestamp = { ...where.timestamp, gte: dayStart };
    }

    if (endDate) {
      const dayEnd = toUaeDayjs(endDate as string)
        .endOf("day")
        .utc()
        .toDate();
      where.timestamp = { ...where.timestamp, lte: dayEnd };
    }

    if (app) {
      where.app = { contains: app as string };
    }

    const [activities, total] = await Promise.all([
      prisma.timeTrackerActivity.findMany({
        where,
        orderBy: { timestamp: "asc" },
        take: limit,
        skip: offset,
      }),
      prisma.timeTrackerActivity.count({ where }),
    ]);

    res.json({
      activities,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    });
  } catch (error) {
    console.error("Error fetching activities:", error);
    res.status(500).json({ message: "Failed to fetch activities" });
  }
}

/**
 * GET /api/activities/summary
 * Per-hour activity percent grouped by day for heatmap charts.
 */
export async function getActivitySummary(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { startDate, endDate, userId: queryUserId } = req.query;

    const targetUserId = queryUserId ? parseInt(queryUserId as string) : userId;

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

    const activities = await prisma.timeTrackerActivity.findMany({
      where: {
        userId: targetUserId,
        timestamp: { gte: dayStart, lte: dayEnd },
        activityPercent: { not: null },
      },
      select: {
        timestamp: true,
        activityPercent: true,
      },
      orderBy: { timestamp: "asc" },
    });

    // Group by date and hour
    const heatmapData: Record<
      string,
      Record<number, { sum: number; count: number }>
    > = {};

    for (const act of activities) {
      const uaeTs = toUaeDayjs(act.timestamp);
      const dateKey = uaeTs.format("YYYY-MM-DD");
      const hour = uaeTs.hour();

      if (!heatmapData[dateKey]) heatmapData[dateKey] = {};
      if (!heatmapData[dateKey][hour])
        heatmapData[dateKey][hour] = { sum: 0, count: 0 };

      heatmapData[dateKey][hour].sum += act.activityPercent!;
      heatmapData[dateKey][hour].count++;
    }

    const result: Array<{
      date: string;
      hour: number;
      activityPercent: number;
    }> = [];

    for (const [date, hours] of Object.entries(heatmapData)) {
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
    console.error("Error fetching activity summary:", error);
    res.status(500).json({ message: "Failed to fetch activity summary" });
  }
}
