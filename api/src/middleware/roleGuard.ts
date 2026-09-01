import { NextFunction, Request, Response } from "express";
import { OrgRole } from "@prisma/client";

/**
 * Factory: create middleware that allows only specific org roles.
 * Must be used AFTER authMiddleware (which sets req.orgRole).
 *
 * Usage: roleGuard("OWNER", "ADMIN")
 */
export function roleGuard(...allowedRoles: OrgRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.orgRole) {
      res.status(403).json({ message: "Organization role not available" });
      return;
    }

    if (!allowedRoles.includes(req.orgRole as OrgRole)) {
      res.status(403).json({
        message: `Access denied. Required role(s): ${allowedRoles.join(", ")}`,
      });
      return;
    }

    next();
  };
}
