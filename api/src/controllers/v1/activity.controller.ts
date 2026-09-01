import { NextFunction, Request, Response } from "express";
import {
  getTeamActivity as _getTeamActivity,
  getUserActivity as _getUserActivity,
} from "../dashboard.controller";

/**
 * Middleware: inject a virtual super-admin user context when an API key is
 * used without X-CRM-EMPLOYEE-ID. This lets the existing role-aware dashboard
 * controllers be called by external consumers who always have admin access.
 */
export function injectApiKeyAdminUser(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user && req.apiKey) {
    req.user = {
      id: -1,
      email: "api-key@internal",
      fullName: "API Key",
      jobTitle: null,
      accessLevel: "super-admin",
      platformRole: "PLATFORM_ADMIN",
    };
  }
  next();
}

/**
 * GET /client/v1/activity/team?date=YYYY-MM-DD
 * Returns team activity summary for the org (no role-based filtering —
 * API keys have full org visibility).
 */
export const getTeamActivity = _getTeamActivity;

/**
 * GET /client/v1/activity/user/:crmEmployeeId?date=YYYY-MM-DD
 * Returns individual user activity data, looked up by CRM employee ID.
 */
export async function getUserActivity(
  req: Request,
  res: Response,
): Promise<void> {
  const orgId = req.apiKey!.orgId;
  const crmEmployeeId = parseInt(req.params.crmEmployeeId as string, 10);

  const localUser = await import("../../lib/prisma").then((m) =>
    m.default.localUser.findFirst({
      where: {
        crmEmployeeId,
        memberships: { some: { orgId, isActive: true } },
      },
      select: { id: true },
    }),
  );

  if (!localUser) {
    res
      .status(404)
      .json({ message: "Employee not found in this organization" });
    return;
  }

  // Re-use the existing getUserActivity by rewriting the userId param
  req.params.userId = String(localUser.id);
  return _getUserActivity(req, res);
}
