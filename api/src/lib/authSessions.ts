import { randomBytes, createHash } from "crypto";
import type { Request, Response } from "express";
import { env } from "../config/env";
import prisma from "./prisma";
import { signJwt } from "./jwt";
import { isCrmManagedOrg } from "./platformAdminAccess";

export type SessionClientType = "web" | "desktop" | "mobile" | "unknown";

export interface SessionMetadata {
  clientType: SessionClientType;
  deviceId: string | null;
  deviceName: string | null;
  userAgent: string | null;
  ipAddress: string | null;
}

export interface AuthUserSessionShape {
  id: number;
  email: string;
  fullName: string;
  jobTitle: string | null;
  accessLevel?: string | null;
  avatarUrl: string | null;
  platformRole: "PLATFORM_ADMIN" | "SUBSCRIBER" | "CRM_MEMBER";
  roleSummary?: string;
}

export interface AuthMembershipShape {
  id: string;
  orgId: string;
  orgName: string;
  role: string;
}

export interface CurrentOrgShape {
  id: string;
  name: string;
  role: string;
}

function inferLegacySessionClientType(
  userAgent: string | null,
): SessionClientType | null {
  const normalizedUserAgent = (userAgent || "").toLowerCase();

  if (
    normalizedUserAgent.includes("azoratimetracker/") ||
    normalizedUserAgent.includes("electron/")
  ) {
    return "desktop";
  }

  return null;
}

interface ActiveMembershipRecord {
  id: string;
  orgId: string;
  role: string;
  isActive: boolean;
  org: {
    id: string;
    name: string;
    crmCompanyId?: number | null;
  };
}

const DURATION_UNITS_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(duration: string): number {
  const trimmed = duration.trim().toLowerCase();
  const match = trimmed.match(/^(\d+)\s*(ms|s|m|h|d|w)$/);

  if (!match) {
    throw new Error(`Unsupported duration format: ${duration}`);
  }

  const value = Number(match[1]);
  const unit = match[2];

  return value * DURATION_UNITS_MS[unit];
}

export function getRefreshSessionExpiry(from = new Date()): Date {
  return new Date(
    from.getTime() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
  );
}

export function generateRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function getSessionMetadata(req: Request): SessionMetadata {
  const userAgent = req.get("user-agent") || null;
  const inferredClientType = inferLegacySessionClientType(userAgent);
  const rawClient = String(
    req.headers["x-session-client"] || inferredClientType || "web",
  ).toLowerCase();
  const clientType: SessionClientType =
    rawClient === "web" || rawClient === "desktop" || rawClient === "mobile"
      ? rawClient
      : "unknown";

  const forwardedFor = req.headers["x-forwarded-for"];
  const ipAddress = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : forwardedFor?.split(",")[0]?.trim() || req.ip || null;

  return {
    clientType,
    deviceId: (req.headers["x-device-id"] as string | undefined) || null,
    deviceName: (req.headers["x-device-name"] as string | undefined) || null,
    userAgent,
    ipAddress,
  };
}

export function isNativeSessionClient(req: Request): boolean {
  const { clientType } = getSessionMetadata(req);
  return clientType === "desktop" || clientType === "mobile";
}

export function resolveRefreshToken(req: Request): string | null {
  const body = req.body as Record<string, unknown> | undefined;
  const bodyToken =
    typeof body?.refreshToken === "string" ? body.refreshToken : null;
  const cookieToken = req.cookies?.[env.JWT_REFRESH_COOKIE_NAME] || null;

  return bodyToken || cookieToken;
}

export function shouldUseSecureCookies(req: Request): boolean {
  if (req.secure) {
    return true;
  }

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (typeof forwardedProto === "string") {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }

  return env.APP_URL.startsWith("https://");
}

export function setRefreshCookie(
  req: Request,
  res: Response,
  refreshToken: string,
): void {
  const secure = shouldUseSecureCookies(req);

  res.cookie(env.JWT_REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/api/auth",
    maxAge: parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
  });
}

export function clearRefreshCookie(req: Request, res: Response): void {
  const secure = shouldUseSecureCookies(req);

  res.clearCookie(env.JWT_REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/api/auth",
  });
}

function serializeMemberships(
  memberships: ActiveMembershipRecord[],
): AuthMembershipShape[] {
  return memberships.map((membership) => ({
    id: membership.id,
    orgId: membership.org.id,
    orgName: membership.org.name,
    role: membership.role,
  }));
}

function filterSessionMemberships(
  user: AuthUserSessionShape,
  memberships: ActiveMembershipRecord[],
): ActiveMembershipRecord[] {
  const isCrmAdmin =
    user.platformRole === "PLATFORM_ADMIN" ||
    user.platformRole === "CRM_MEMBER";

  if (!isCrmAdmin) {
    return memberships;
  }

  return memberships.filter(
    (membership) => membership.org.crmCompanyId != null,
  );
}

function serializeAuthUser(user: AuthUserSessionShape): AuthUserSessionShape {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    jobTitle: user.jobTitle,
    accessLevel: user.accessLevel ?? null,
    avatarUrl: user.avatarUrl,
    platformRole: user.platformRole,
  };
}

async function resolveCurrentOrg(
  user: AuthUserSessionShape,
  memberships: ActiveMembershipRecord[],
  currentOrgId?: string | null,
): Promise<CurrentOrgShape | null> {
  if (currentOrgId) {
    if (user.platformRole === "PLATFORM_ADMIN") {
      const org = await prisma.organization.findFirst({
        where: { id: currentOrgId, crmCompanyId: { not: null } },
        select: { id: true, name: true },
      });

      if (org) {
        return {
          id: org.id,
          name: org.name,
          role: "ADMIN",
        };
      }
    } else {
      const membership = memberships.find(
        (item) => item.orgId === currentOrgId && item.isActive,
      );

      if (membership) {
        return {
          id: membership.org.id,
          name: membership.org.name,
          role: membership.role,
        };
      }
    }
  }

  if (user.platformRole !== "PLATFORM_ADMIN" && memberships.length === 1) {
    return {
      id: memberships[0].org.id,
      name: memberships[0].org.name,
      role: memberships[0].role,
    };
  }

  return null;
}

function buildAccessToken(
  user: AuthUserSessionShape,
  currentOrg: CurrentOrgShape | null,
): string {
  return signJwt({
    userId: user.id,
    email: user.email,
    orgId: currentOrg?.id,
    role: currentOrg?.role,
    platformRole: user.platformRole,
  });
}

function buildSessionResponse(
  req: Request,
  user: AuthUserSessionShape,
  organizations: AuthMembershipShape[],
  currentOrg: CurrentOrgShape | null,
  refreshToken: string | null,
) {
  return {
    token: buildAccessToken(user, currentOrg),
    ...(isNativeSessionClient(req) && refreshToken ? { refreshToken } : {}),
    user: serializeAuthUser(user),
    organizations,
    currentOrg,
  };
}

export async function findActiveSessionByRefreshToken(refreshToken: string) {
  return prisma.authSession.findFirst({
    where: {
      refreshTokenHash: hashRefreshToken(refreshToken),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

export async function revokeAuthSession(req: Request): Promise<void> {
  const refreshToken = resolveRefreshToken(req);
  if (!refreshToken) {
    return;
  }

  const session = await findActiveSessionByRefreshToken(refreshToken);
  if (!session) {
    return;
  }

  await prisma.authSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });
}

export async function updateAuthSessionOrg(
  req: Request,
  orgId: string | null,
): Promise<void> {
  const refreshToken = resolveRefreshToken(req);
  if (!refreshToken) {
    return;
  }

  const session = await findActiveSessionByRefreshToken(refreshToken);
  if (!session) {
    return;
  }

  const metadata = getSessionMetadata(req);

  await prisma.authSession.update({
    where: { id: session.id },
    data: {
      currentOrgId: orgId,
      lastUsedAt: new Date(),
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      deviceId: metadata.deviceId,
      deviceName: metadata.deviceName,
      clientType: metadata.clientType,
    },
  });
}

export async function createAuthSessionResponse(
  req: Request,
  res: Response,
  {
    user,
    memberships,
    currentOrgId,
  }: {
    user: AuthUserSessionShape;
    memberships: ActiveMembershipRecord[];
    currentOrgId?: string | null;
  },
) {
  const currentOrg = await resolveCurrentOrg(user, memberships, currentOrgId);
  const refreshToken = generateRefreshToken();
  const metadata = getSessionMetadata(req);

  await prisma.authSession.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      clientType: metadata.clientType,
      deviceId: metadata.deviceId,
      deviceName: metadata.deviceName,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      currentOrgId: currentOrg?.id ?? null,
      expiresAt: getRefreshSessionExpiry(),
    },
  });

  if (!isNativeSessionClient(req)) {
    setRefreshCookie(req, res, refreshToken);
  }

  return buildSessionResponse(
    req,
    user,
    serializeMemberships(memberships),
    currentOrg,
    refreshToken,
  );
}

export async function refreshAuthSessionResponse(req: Request, res: Response) {
  const refreshToken = resolveRefreshToken(req);

  if (!refreshToken) {
    clearRefreshCookie(req, res);
    return null;
  }

  const session = await findActiveSessionByRefreshToken(refreshToken);
  if (!session) {
    clearRefreshCookie(req, res);
    return null;
  }

  const user = await prisma.localUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      jobTitle: true,
      accessLevel: true,
      avatarUrl: true,
      platformRole: true,
      memberships: {
        where: { isActive: true },
        include: {
          org: { select: { id: true, name: true, crmCompanyId: true } },
        },
      },
    },
  });

  if (!user) {
    await prisma.authSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    clearRefreshCookie(req, res);
    return null;
  }

  const memberships = filterSessionMemberships(
    user,
    user.memberships as ActiveMembershipRecord[],
  );
  const currentOrg = await resolveCurrentOrg(
    user,
    memberships,
    session.currentOrgId,
  );
  const nextRefreshToken = generateRefreshToken();
  const metadata = getSessionMetadata(req);

  await prisma.authSession.update({
    where: { id: session.id },
    data: {
      refreshTokenHash: hashRefreshToken(nextRefreshToken),
      currentOrgId: currentOrg?.id ?? null,
      lastUsedAt: new Date(),
      expiresAt: getRefreshSessionExpiry(),
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      deviceId: metadata.deviceId,
      deviceName: metadata.deviceName,
      clientType: metadata.clientType,
    },
  });

  if (!isNativeSessionClient(req)) {
    setRefreshCookie(req, res, nextRefreshToken);
  }

  return buildSessionResponse(
    req,
    user,
    serializeMemberships(memberships),
    currentOrg,
    nextRefreshToken,
  );
}
