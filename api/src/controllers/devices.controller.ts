import { Request, Response } from "express";
import prisma from "../lib/prisma";
import {
  ensureTrackedUserAccess,
  getVisibleTrackedUserIds,
} from "../lib/trackedUserAccess";

/**
 * POST /api/devices/register
 * Upsert a device record for the authenticated user.
 */
export async function registerDevice(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { deviceId, hostname, platform } = req.body;

    if (!deviceId) {
      res.status(400).json({ message: "deviceId is required" });
      return;
    }

    const device = await prisma.device.upsert({
      where: { deviceId },
      create: {
        userId,
        orgId: req.orgId || null,
        deviceId,
        hostname: hostname || null,
        platform: platform || null,
      },
      update: {
        userId,
        hostname: hostname || null,
        platform: platform || null,
        lastSeen: new Date(),
      },
    });

    res.json({ ok: true, device });
  } catch (error) {
    console.error("Error registering device:", error);
    res.status(500).json({ message: "Failed to register device" });
  }
}

/**
 * GET /api/devices
 * List all devices for the authenticated user.
 */
export async function getDevices(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;

    const devices = await prisma.device.findMany({
      where: { userId },
      orderBy: { lastSeen: "desc" },
    });

    res.json({ devices });
  } catch (error) {
    console.error("Error fetching devices:", error);
    res.status(500).json({ message: "Failed to fetch devices" });
  }
}

/**
 * GET /api/devices/all
 * List visible devices. Org-scoped users are filtered to employees they can access.
 */
export async function getAllDevices(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const currentUser = req.user!;
    const accessLevels = currentUser.accessLevel?.split(",") || [];
    const isAdmin =
      accessLevels.includes("admin") ||
      accessLevels.includes("super-admin") ||
      accessLevels.includes("hr");

    if (!isAdmin) {
      res.status(403).json({ message: "Admin access required" });
      return;
    }

    const userIdParam = req.query.userId
      ? parseInt(req.query.userId as string)
      : undefined;

    const where: any = {};

    if (req.orgId) {
      if (userIdParam && !isNaN(userIdParam)) {
        if (!(await ensureTrackedUserAccess(req, userIdParam))) {
          res.status(403).json({ message: "Access denied" });
          return;
        }

        where.userId = userIdParam;
      } else {
        const visibleUserIds = await getVisibleTrackedUserIds(req);
        where.userId = visibleUserIds.length > 0 ? { in: visibleUserIds } : -1;
      }
    } else {
      if (!isAdmin) {
        res.status(403).json({ message: "Admin access required" });
        return;
      }

      if (userIdParam && !isNaN(userIdParam)) {
        where.userId = userIdParam;
      }
    }

    const devices = await prisma.device.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            jobTitle: true,
          },
        },
      },
      orderBy: { lastSeen: "desc" },
    });

    res.json({ devices });
  } catch (error) {
    console.error("Error fetching all devices:", error);
    res.status(500).json({ message: "Failed to fetch devices" });
  }
}
