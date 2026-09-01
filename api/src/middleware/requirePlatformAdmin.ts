import { NextFunction, Request, Response } from "express";

/**
 * Restricts access to full platform admins (PLATFORM_ADMIN) only.
 * Used on routes that should NOT be accessible to CRM_MEMBER (admins/hr/managers/team-leaders).
 * Must be used after authMiddleware.
 */
export function requirePlatformAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user || req.user.platformRole !== "PLATFORM_ADMIN") {
    res.status(403).json({ error: "Platform admin access required" });
    return;
  }
  next();
}

/**
 * Restricts access to any CRM-elevated user: PLATFORM_ADMIN or CRM_MEMBER.
 * - PLATFORM_ADMIN: CRM super-admins — see everything
 * - CRM_MEMBER: CRM admins/hr/managers/team-leaders — scoped to own org(s)
 * Must be used after authMiddleware.
 */
export function requireAdminAccess(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const role = req.user?.platformRole;
  if (!role || (role !== "PLATFORM_ADMIN" && role !== "CRM_MEMBER")) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}
