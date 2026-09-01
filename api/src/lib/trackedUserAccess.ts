import { Request } from "express";
import prisma from "./prisma";
import {
  canPlatformAdminAccessUser,
  getCrmManagedUserIds,
  isUserVisibleInOrg,
} from "./platformAdminAccess";

type VisibilityMode = "all" | "team" | "self";

function getAccessLevels(accessLevel: string | null | undefined): string[] {
  return (accessLevel ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function getUserVisibilityMode(req: Request): VisibilityMode {
  const orgRole = req.orgRole ?? "";
  const accessLevels = getAccessLevels(req.user?.accessLevel);
  const hasElevatedCrmAccess = accessLevels.some((level) =>
    ["super-admin", "admin", "hr", "manager"].includes(level),
  );

  // CRM team leaders are synced into MANAGER memberships for org access,
  // so accessLevel must win when they are team-leader only.
  if (accessLevels.includes("team-leader") && !hasElevatedCrmAccess) {
    return "team";
  }

  if (["OWNER", "ADMIN", "MANAGER"].includes(orgRole)) {
    return "all";
  }

  if (hasElevatedCrmAccess) {
    return "all";
  }

  return "self";
}

export async function ensureTrackedUserAccess(
  req: Request,
  targetUserId: number,
): Promise<boolean> {
  if (req.user?.platformRole === "PLATFORM_ADMIN") {
    if (req.orgId) {
      return isUserVisibleInOrg(targetUserId, req.orgId, {
        excludePlatformAdmins: true,
        excludeUserId: req.user.id,
      });
    }

    return canPlatformAdminAccessUser(targetUserId, {
      excludePlatformAdmins: true,
      excludeUserId: req.user.id,
    });
  }

  if (req.orgId) {
    if (
      !(await isUserVisibleInOrg(targetUserId, req.orgId, { memberOnly: true }))
    ) {
      return false;
    }

    const visibilityMode = getUserVisibilityMode(req);
    if (visibilityMode === "all") {
      return true;
    }

    if (req.user?.id === targetUserId) {
      return true;
    }

    if (visibilityMode === "self") {
      return false;
    }

    const assignment = await prisma.teamAssignment.findFirst({
      where: {
        teamLeaderId: req.user!.id,
        memberId: targetUserId,
        orgId: req.orgId,
      },
      select: { memberId: true },
    });

    return Boolean(assignment);
  }

  return req.user?.id === targetUserId;
}

export async function getVisibleTrackedUserIds(
  req: Request,
  orgIdOverride?: string,
): Promise<number[]> {
  const orgId = orgIdOverride ?? req.orgId;

  if (req.user?.platformRole === "PLATFORM_ADMIN") {
    if (orgId) {
      const memberships = await prisma.membership.findMany({
        where: {
          orgId,
          isActive: true,
          user: {
            is: {
              platformRole: { not: "PLATFORM_ADMIN" },
              id: { not: req.user.id },
            },
          },
        },
        select: { userId: true },
      });

      return memberships.map((membership) => membership.userId);
    }

    return getCrmManagedUserIds({
      excludePlatformAdmins: true,
      excludeUserId: req.user.id,
    });
  }

  if (orgId) {
    const memberships = await prisma.membership.findMany({
      where: {
        orgId,
        isActive: true,
        role: "MEMBER",
      },
      select: { userId: true },
    });

    const userIds = memberships.map((membership) => membership.userId);
    const visibilityMode = getUserVisibilityMode(req);

    if (visibilityMode === "all") {
      return userIds;
    }

    if (visibilityMode === "self") {
      return userIds.filter((userId) => userId === req.user?.id);
    }

    const assignments = await prisma.teamAssignment.findMany({
      where: {
        teamLeaderId: req.user!.id,
        orgId,
      },
      select: { memberId: true },
    });

    const visibleUserIds = new Set<number>([
      req.user!.id,
      ...assignments.map((assignment) => assignment.memberId),
    ]);

    return userIds.filter((userId) => visibleUserIds.has(userId));
  }

  return req.user ? [req.user.id] : [];
}
