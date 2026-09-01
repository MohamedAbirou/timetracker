import { Request, Response } from "express";
import prisma from "../../lib/prisma";

/**
 * GET /client/v1/devices
 * List devices for the org.
 * Optional query param: crm_employee_id — filter to a specific employee's devices.
 */
export async function getDevices(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.apiKey!.orgId;
    const { crm_employee_id, crmEmployeeId } = req.query as Record<
      string,
      string
    >;
    const crmEmployeeIdParam = crm_employee_id || crmEmployeeId;

    let userIdFilter: number | undefined;

    if (crmEmployeeIdParam) {
      const crmEmployeeIdValue = parseInt(crmEmployeeIdParam, 10);
      if (!isNaN(crmEmployeeIdValue)) {
        const localUser = await prisma.localUser.findFirst({
          where: {
            crmEmployeeId: crmEmployeeIdValue,
            memberships: { some: { orgId, isActive: true } },
          },
          select: { id: true },
        });
        if (localUser) {
          userIdFilter = localUser.id;
        }
      }
    }

    const where: any = { orgId };
    if (userIdFilter !== undefined) {
      where.userId = userIdFilter;
    } else {
      // Scope to org members
      const memberships = await prisma.membership.findMany({
        where: { orgId, isActive: true },
        select: { userId: true },
      });
      where.userId = { in: memberships.map((m) => m.userId) };
    }

    const devices = await prisma.device.findMany({
      where,
      orderBy: { lastSeen: "desc" },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            crmEmployeeId: true,
          },
        },
      },
    });

    res.json({
      devices: devices.map((d) => ({
        id: d.id,
        name: d.hostname || d.deviceId,
        deviceId: d.deviceId,
        hostname: d.hostname,
        os: d.platform,
        platform: d.platform,
        version: null,
        firstSeen: d.firstSeen,
        lastSeen: d.lastSeen,
        user: {
          id: d.user.id,
          crmEmployeeId: d.user.crmEmployeeId,
          fullName: d.user.fullName,
          email: d.user.email,
          crm_employee_id: d.user.crmEmployeeId,
        },
      })),
    });
  } catch (error) {
    console.error("v1 getDevices error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
