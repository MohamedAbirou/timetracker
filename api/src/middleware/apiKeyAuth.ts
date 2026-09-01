import { NextFunction, Request, Response } from "express";
import prisma from "../lib/prisma";
import { hashApiKey } from "../lib/apiKey";

export interface ApiKeyContext {
  id: string;
  orgId: string;
  scopes: string[];
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      apiKey?: ApiKeyContext;
    }
  }
}

/**
 * API Key auth middleware for /client/v1/ routes.
 * Expects X-API-KEY header with a raw key (azora_...).
 * Hashes the key, looks up in DB, attaches apiKey context to req.
 */
export async function apiKeyAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawKey = req.headers["x-api-key"] as string | undefined;

  if (!rawKey) {
    res
      .status(401)
      .json({ message: "Unauthorized — X-API-KEY header required" });
    return;
  }

  try {
    const keyHash = hashApiKey(rawKey);

    const apiKey = await prisma.apiKey.findFirst({
      where: { keyHash, isActive: true },
    });

    if (!apiKey) {
      res.status(401).json({ message: "Invalid or revoked API key" });
      return;
    }

    // Update lastUsedAt (fire-and-forget)
    prisma.apiKey
      .update({
        where: { id: apiKey.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});

    req.apiKey = {
      id: apiKey.id,
      orgId: apiKey.orgId,
      scopes: apiKey.scopes,
      name: apiKey.name,
    };

    // Also set orgId on req for convenience (controllers can use req.orgId)
    req.orgId = apiKey.orgId;

    // Optionally resolve X-CRM-EMPLOYEE-ID header into req.user so that
    // user-scoped endpoints (clock-in, status, etc.) can be called on behalf
    // of a specific employee when the CRM backend proxies requests.
    const crmEmployeeIdHeader = req.headers["x-crm-employee-id"] as
      | string
      | undefined;
    if (crmEmployeeIdHeader) {
      const crmEmployeeId = parseInt(crmEmployeeIdHeader, 10);
      if (!isNaN(crmEmployeeId)) {
        // Find by crmEmployeeId alone — membership in this org is not required
        // yet (we upsert it below so future lookups also work).
        const employee = await prisma.localUser.findFirst({
          where: { crmEmployeeId },
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            accessLevel: true,
            platformRole: true,
          },
        });
        if (employee) {
          // Ensure the user has an active membership in this org (auto-provision).
          await prisma.membership.upsert({
            where: {
              userId_orgId: { userId: employee.id, orgId: apiKey.orgId },
            },
            create: {
              userId: employee.id,
              orgId: apiKey.orgId,
              role: "MEMBER",
              isActive: true,
            },
            update: { isActive: true },
          });

          req.user = {
            id: employee.id,
            email: employee.email,
            fullName: employee.fullName,
            jobTitle: employee.jobTitle,
            accessLevel: employee.accessLevel,
            platformRole: employee.platformRole as
              | "PLATFORM_ADMIN"
              | "CRM_MEMBER"
              | "SUBSCRIBER",
          };
        }
      }
    }

    next();
  } catch (err) {
    console.error("API key auth error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * Factory: create middleware that checks for a specific scope.
 * Must be used AFTER apiKeyAuth.
 *
 * Usage: requireScope("users:read")
 */
export function requireScope(scope: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.apiKey) {
      res.status(401).json({ message: "API key context not available" });
      return;
    }

    const { scopes } = req.apiKey;

    // Check for exact scope, all:read (for read scopes), or all:write (for write scopes)
    const isRead = scope.endsWith(":read");
    const isWrite = scope.endsWith(":write");

    const hasScope =
      scopes.includes(scope) ||
      (isRead && scopes.includes("all:read")) ||
      (isWrite && scopes.includes("all:write")) ||
      (scopes.includes("all:read") && scopes.includes("all:write"));

    if (!hasScope) {
      res.status(403).json({
        message: `Insufficient scope. Required: ${scope}`,
        required_scope: scope,
        available_scopes: scopes,
      });
      return;
    }

    next();
  };
}
