import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { findActiveSessionByRefreshToken } from "../lib/authSessions";
import prisma from "../lib/prisma";
import { verifyJwt, verifyJwtAllowExpired, JwtPayload } from "../lib/jwt";
import { isCrmManagedOrg } from "../lib/platformAdminAccess";

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  jobTitle: string | null;
  accessLevel: string | null;
  platformRole: "PLATFORM_ADMIN" | "CRM_MEMBER" | "SUBSCRIBER";
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      orgId?: string;
      orgRole?: string;
      jwtPayload?: JwtPayload;
    }
  }
}

const LEGACY_DESKTOP_GRACE_ROUTE_KEYS = new Set([
  "POST /api/activities",
  "POST /api/activities/batch",
  "POST /api/time-tracker",
  "POST /api/time-tracker/batch",
  "POST /api/screenshots",
  "POST /api/devices/register",
  "POST /api/attendance/checkin",
  "POST /api/attendance/checkout",
  "POST /api/attendance/pause",
  "POST /api/attendance/resume",
  "POST /api/attendance/clock-in",
  "POST /api/attendance/clock-out",
  "POST /api/attendance/break-start",
  "POST /api/attendance/break-end",
  "GET /api/attendance/status",
]);

function getRequestRouteKey(req: Request): string {
  const rawPath = `${req.baseUrl}${req.path}`;
  const normalizedPath =
    rawPath.length > 1 && rawPath.endsWith("/")
      ? rawPath.slice(0, -1)
      : rawPath;

  return `${req.method.toUpperCase()} ${normalizedPath}`;
}

function isLegacyDesktopUserAgent(req: Request): boolean {
  const userAgent = (req.get("user-agent") || "").toLowerCase();

  return (
    userAgent.includes("azoratimetracker/") ||
    (userAgent.includes("electron/") && userAgent.includes("windows nt"))
  );
}

function canApplyLegacyDesktopTokenGrace(req: Request, err: unknown): boolean {
  if (!env.LEGACY_DESKTOP_TOKEN_GRACE_ENABLED) {
    return false;
  }

  if (!isLegacyDesktopUserAgent(req)) {
    return false;
  }

  if (!(err instanceof Error) || err.name !== "TokenExpiredError") {
    return false;
  }

  return LEGACY_DESKTOP_GRACE_ROUTE_KEYS.has(getRequestRouteKey(req));
}

function canApplyLegacyDesktopRefreshSessionFallback(
  req: Request,
  err: unknown,
): boolean {
  if (!env.LEGACY_DESKTOP_TOKEN_GRACE_ENABLED) {
    return false;
  }

  if (!isLegacyDesktopUserAgent(req)) {
    return false;
  }

  if (!(err instanceof Error) || err.name !== "JsonWebTokenError") {
    return false;
  }

  return LEGACY_DESKTOP_GRACE_ROUTE_KEYS.has(getRequestRouteKey(req));
}

async function resolveLegacyDesktopOpaqueToken(token: string) {
  const session = await findActiveSessionByRefreshToken(token);

  if (session) {
    return {
      source: "refresh-session" as const,
      payload: {
        userId: session.userId,
        email: "",
        orgId: session.currentOrgId ?? undefined,
      } satisfies JwtPayload,
    };
  }

  const localToken = await prisma.localToken.findUnique({
    where: { token },
    select: {
      id: true,
      userId: true,
      orgId: true,
    },
  });

  if (!localToken) {
    return null;
  }

  prisma.localToken
    .update({
      where: { id: localToken.id },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});

  return {
    source: "local-token" as const,
    payload: {
      userId: localToken.userId,
      email: "",
      orgId: localToken.orgId ?? undefined,
    } satisfies JwtPayload,
  };
}

function isLegacyDesktopTokenWithinGrace(payload: JwtPayload): boolean {
  if (typeof payload.exp !== "number") {
    return false;
  }

  const expiresAtMs = payload.exp * 1000;
  const maxAgeMs =
    env.LEGACY_DESKTOP_TOKEN_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

  return Date.now() - expiresAtMs <= maxAgeMs;
}

/**
 * JWT Auth middleware (standalone — no CRM dependency).
 *
 * 1. Extract JWT from Authorization: Bearer <token>
 * 2. Verify JWT signature + expiry
 * 3. Look up user in DB, attach to req
 * 4. If JWT contains orgId, verify membership and attach org context
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : undefined;

  if (!token) {
    res.status(401).json({ message: "Unauthorized — no token provided" });
    return;
  }

  try {
    let payload: JwtPayload | null = null;
    let usedLegacyDesktopGrace = false;
    let usedLegacyRefreshSessionFallback = false;
    let usedLegacyLocalTokenFallback = false;

    try {
      payload = verifyJwt(token);
    } catch (err) {
      if (canApplyLegacyDesktopTokenGrace(req, err)) {
        payload = verifyJwtAllowExpired(token);

        if (!isLegacyDesktopTokenWithinGrace(payload)) {
          res.status(401).json({
            message: "Legacy desktop token grace expired",
          });
          return;
        }

        usedLegacyDesktopGrace = true;
      } else if (canApplyLegacyDesktopRefreshSessionFallback(req, err)) {
        const legacyOpaqueToken = await resolveLegacyDesktopOpaqueToken(token);

        if (legacyOpaqueToken) {
          payload = legacyOpaqueToken.payload;
          usedLegacyRefreshSessionFallback =
            legacyOpaqueToken.source === "refresh-session";
          usedLegacyLocalTokenFallback =
            legacyOpaqueToken.source === "local-token";
        } else {
          console.warn(
            "[Auth] Legacy desktop opaque-token fallback found no active session or local token",
            {
              route: getRequestRouteKey(req),
              tokenLength: token.length,
              looksJwtLike: token.includes("."),
              userAgent: req.get("user-agent") || null,
            },
          );
        }
      }

      if (!payload) {
        if (
          err instanceof Error &&
          (err.name === "TokenExpiredError" || err.name === "JsonWebTokenError")
        ) {
          console.warn("[Auth] JWT verification rejected request", {
            route: getRequestRouteKey(req),
            errorName: err.name,
            errorMessage: err.message,
            legacyGraceEnabled: env.LEGACY_DESKTOP_TOKEN_GRACE_ENABLED,
            legacyDesktopUserAgent: isLegacyDesktopUserAgent(req),
            hasOriginHeader: Boolean(req.headers.origin),
            secFetchSite: req.headers["sec-fetch-site"] || null,
            userAgent: req.get("user-agent") || null,
          });
        }

        throw err;
      }
    }

    if (usedLegacyDesktopGrace) {
      console.warn(
        `[Auth] Legacy desktop token grace applied for ${getRequestRouteKey(req)} userId=${payload.userId}`,
      );
    }

    if (usedLegacyRefreshSessionFallback) {
      console.warn(
        `[Auth] Legacy desktop refresh-session fallback applied for ${getRequestRouteKey(req)} userId=${payload.userId}`,
      );
    }

    if (usedLegacyLocalTokenFallback) {
      console.warn(
        `[Auth] Legacy desktop local-token fallback applied for ${getRequestRouteKey(req)} userId=${payload.userId}`,
      );
    }

    const user = await prisma.localUser.findUnique({
      where: { id: payload.userId },
    });

    if (!user) {
      res.status(401).json({ message: "Unauthorized — user not found" });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      jobTitle: user.jobTitle,
      accessLevel: user.accessLevel,
      platformRole: user.platformRole as
        | "PLATFORM_ADMIN"
        | "CRM_MEMBER"
        | "SUBSCRIBER",
    };
    payload.email = user.email;
    payload.platformRole = req.user.platformRole;
    req.jwtPayload = payload;

    const isPlatformAdmin = user.platformRole === "PLATFORM_ADMIN";

    // If JWT has orgId, verify org context
    if (payload.orgId) {
      if (isPlatformAdmin) {
        if (!(await isCrmManagedOrg(payload.orgId))) {
          res.status(400).json({ message: "Organization no longer exists" });
          return;
        }
        req.orgId = payload.orgId;
        req.orgRole = "ADMIN"; // platform admins act as ADMIN in any org
      } else {
        const membership = await prisma.membership.findUnique({
          where: {
            userId_orgId: { userId: user.id, orgId: payload.orgId },
          },
        });

        if (!membership || !membership.isActive) {
          res.status(403).json({
            message: "You are no longer a member of this organization",
          });
          return;
        }

        req.orgId = payload.orgId;
        req.orgRole = membership.role;
      }
    }

    // Also accept X-Organization-Id header to switch org context
    const headerOrgId = req.headers["x-organization-id"] as string | undefined;
    if (headerOrgId && headerOrgId !== req.orgId) {
      if (isPlatformAdmin) {
        if (!(await isCrmManagedOrg(headerOrgId))) {
          res.status(404).json({ message: "Organization not found" });
          return;
        }
        req.orgId = headerOrgId;
        req.orgRole = "ADMIN";
      } else {
        const membership = await prisma.membership.findUnique({
          where: {
            userId_orgId: { userId: user.id, orgId: headerOrgId },
          },
        });

        if (!membership || !membership.isActive) {
          res
            .status(403)
            .json({ message: "You are not a member of this organization" });
          return;
        }

        req.orgId = headerOrgId;
        req.orgRole = membership.role;
      }
    }

    next();
  } catch (err: any) {
    if (err.name === "TokenExpiredError") {
      res.status(401).json({ message: "Token expired" });
      return;
    }
    if (err.name === "JsonWebTokenError") {
      res.status(401).json({ message: "Invalid token" });
      return;
    }
    console.error("Auth middleware error:", err);
    res.status(401).json({ message: "Unauthorized" });
  }
}

/**
 * Middleware that requires an org context (orgId must be set).
 * Use after authMiddleware.
 */
export function requireOrg(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.orgId) {
    res.status(400).json({
      message:
        "Organization context required. Include orgId in JWT or X-Organization-Id header.",
    });
    return;
  }

  // If the route has an :orgId param, ensure it matches the JWT/header org
  const paramOrgId = req.params.orgId;
  if (paramOrgId && paramOrgId !== req.orgId) {
    res.status(403).json({
      message:
        "Organization context mismatch. Switch to the correct organization first.",
    });
    return;
  }

  next();
}
