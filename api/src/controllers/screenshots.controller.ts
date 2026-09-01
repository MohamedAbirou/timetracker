import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Request, Response } from "express";
import { extractS3Key, getPresignedViewUrl, uploadToS3 } from "../lib/aws";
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

/**
 * POST /api/screenshots
 * Upload screenshot (multipart) to S3, store URL in DB.
 */
export async function uploadScreenshot(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { timestamp, displayId, deviceId, platform } = req.body;

    if (!req.file) {
      res.status(400).json({ message: "No screenshot file provided" });
      return;
    }

    if (!timestamp) {
      res.status(400).json({ message: "timestamp is required" });
      return;
    }

    // Upload to S3
    const folder = `timetracker/screenshots/user_${userId}`;
    const { key, url: screenshotUrl } = await uploadToS3(
      req.file.buffer,
      req.file.originalname,
      folder,
      req.file.mimetype,
    );

    // Generate presigned URL for immediate view
    const viewUrl = await getPresignedViewUrl(key, 3600 * 24);

    // Store in DB
    const screenshot = await prisma.timeTrackerScreenshot.create({
      data: {
        userId,
        orgId: req.orgId || null,
        timestamp: dayjs(timestamp).toDate(),
        screenshotUrl,
        displayId: displayId || null,
        deviceId: deviceId || null,
        platform: platform || null,
      },
    });

    res.json({
      ok: true,
      id: screenshot.id,
      url: screenshotUrl,
      viewUrl,
      key,
    });
  } catch (error) {
    console.error("Error uploading screenshot:", error);
    res.status(500).json({ message: "Failed to upload screenshot" });
  }
}

/**
 * GET /api/screenshots
 * Query screenshots with pagination and filters.
 * Admin/super-admin/hr: returns all visible employees' screenshots when no userId specified.
 * Regular users: own screenshots only.
 */
export async function getScreenshots(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const currentUser = req.user!;
    const {
      startDate,
      endDate,
      userId: queryUserId,
      limit: limitStr,
      offset: offsetStr,
    } = req.query;

    const limit = Math.min(parseInt(limitStr as string) || 50, 200);
    const offset = parseInt(offsetStr as string) || 0;

    const where: any = {};

    if (queryUserId) {
      const targetUserId = parseInt(queryUserId as string);

      if (req.orgId) {
        if (!(await ensureTrackedUserAccess(req, targetUserId))) {
          res.status(403).json({ message: "Access denied" });
          return;
        }
      } else if (currentUser.platformRole === "PLATFORM_ADMIN") {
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

      where.userId = targetUserId;
    } else {
      if (req.orgId) {
        const visibleUserIds = await getVisibleTrackedUserIds(req);
        where.userId = visibleUserIds.length > 0 ? { in: visibleUserIds } : -1;
      } else if (currentUser.platformRole === "PLATFORM_ADMIN") {
        const crmUserIds = await getCrmManagedUserIds({
          excludePlatformAdmins: true,
          excludeUserId: currentUser.id,
        });
        where.userId = crmUserIds.length > 0 ? { in: crmUserIds } : -1;
      } else {
        // Determine visibility based on role
        const currentLevels = currentUser.accessLevel?.split(",") || [];
        const isSuperAdmin = currentLevels.includes("super-admin");
        const isAdmin = currentLevels.includes("admin");
        const isHr = currentLevels.includes("hr");

        if (isSuperAdmin || isAdmin || isHr) {
          // Fetch all users visible to this role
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
          const ids = visible.map((u) => u.id);
          where.userId = ids.length > 0 ? { in: ids } : currentUser.id;
        } else {
          // Regular employee: own screenshots only
          where.userId = currentUser.id;
        }
      }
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

    const [screenshots, total] = await Promise.all([
      prisma.timeTrackerScreenshot.findMany({
        where,
        orderBy: { timestamp: "desc" },
        take: limit,
        skip: offset,
        include: {
          user: {
            select: { id: true, fullName: true },
          },
        },
      }),
      prisma.timeTrackerScreenshot.count({ where }),
    ]);

    // Generate presigned URLs for each screenshot
    const screenshotsWithUrls = await Promise.all(
      screenshots.map(async (ss) => {
        try {
          const presignedUrl = await getPresignedViewUrl(
            ss.screenshotUrl,
            3600,
          );
          return { ...ss, screenshotUrl: presignedUrl };
        } catch {
          return ss;
        }
      }),
    );

    res.json({
      screenshots: screenshotsWithUrls,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    });
  } catch (error) {
    console.error("Error fetching screenshots:", error);
    res.status(500).json({ message: "Failed to fetch screenshots" });
  }
}
