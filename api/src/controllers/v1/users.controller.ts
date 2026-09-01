import { Request, Response } from "express";
import prisma from "../../lib/prisma";
import { countUsedSeats, isSeatConsumingRole } from "../../lib/seatAccounting";

type InternalOrgRole = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
type PublicOrgRole = "ADMIN" | "MANAGER" | "MEMBER";

function firstDefined<T>(...values: Array<T | undefined>): T | undefined {
  return values.find((value) => value !== undefined);
}

function normalizeDateRange(query: Record<string, string>) {
  return {
    from: firstDefined(query.from, query.startDate),
    to: firstDefined(query.to, query.endDate),
    limit: query.limit,
    offset: query.offset,
  };
}

function mapRoleToPublic(role: InternalOrgRole): PublicOrgRole {
  if (role === "OWNER" || role === "ADMIN") return "ADMIN";
  if (role === "MANAGER") return "MANAGER";
  return "MEMBER";
}

function mapRequestedRole(
  role: string | null | undefined,
): InternalOrgRole | undefined {
  if (!role) return undefined;

  switch (role.toUpperCase()) {
    case "ADMIN":
      return "ADMIN";
    case "OWNER":
      return "OWNER";
    case "MANAGER":
      return "MANAGER";
    case "MEMBER":
      return "MEMBER";
    default:
      return undefined;
  }
}

function mapRoleToAccessLevel(
  role: InternalOrgRole | undefined,
): string | undefined {
  if (role === "OWNER") return "super-admin";
  if (role === "ADMIN") return "admin";
  if (role === "MANAGER") return "manager";
  if (role === "MEMBER") return "none";
  return undefined;
}

/**
 * Determine the PlatformRole that should be assigned based on the CRM access level string.
 * access_level is a comma-separated list of CRM role names (e.g. "admin,manager").
 */
function resolvePlatformRole(
  accessLevel: string | null | undefined,
): "PLATFORM_ADMIN" | "CRM_MEMBER" | "SUBSCRIBER" {
  console.log("ACCESS LEVEL: ", accessLevel);
  if (!accessLevel) return "SUBSCRIBER";
  const roles = accessLevel
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  if (roles.includes("super-admin")) return "PLATFORM_ADMIN";
  if (
    roles.some((r) => ["admin", "hr", "manager", "team-leader"].includes(r))
  ) {
    return "CRM_MEMBER";
  }
  return "SUBSCRIBER";
}

function serializeUser(member: {
  role: InternalOrgRole;
  isActive?: boolean;
  jobTitle?: string | null;
  user: {
    id: number;
    crmEmployeeId: number | null;
    fullName: string;
    email: string;
    jobTitle: string | null;
    avatarUrl?: string | null;
  };
}) {
  const jobTitle = member.user.jobTitle || member.jobTitle || null;
  const publicRole = mapRoleToPublic(member.role);

  return {
    id: member.user.id,
    crmEmployeeId: member.user.crmEmployeeId,
    crm_employee_id: member.user.crmEmployeeId,
    email: member.user.email,
    fullName: member.user.fullName,
    full_name: member.user.fullName,
    jobTitle,
    job_title: jobTitle,
    avatarUrl: member.user.avatarUrl ?? null,
    avatar_url: member.user.avatarUrl ?? null,
    role: publicRole,
    systemRole: member.role,
    isActive: member.isActive ?? true,
  };
}

async function resolveRequestedOrgId(req: Request): Promise<string> {
  const query = req.query as Record<string, string | undefined>;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const crmCompanyIdRaw = firstDefined(
    query.crm_company_id,
    query.crmCompanyId,
    typeof body.crm_company_id === "number"
      ? String(body.crm_company_id)
      : undefined,
    typeof body.crmCompanyId === "number"
      ? String(body.crmCompanyId)
      : undefined,
  );

  if (!crmCompanyIdRaw) {
    return req.apiKey!.orgId;
  }

  const crmCompanyId = Number(crmCompanyIdRaw);
  if (!Number.isFinite(crmCompanyId)) {
    const error = new Error("crm_company_id/crmCompanyId must be numeric");
    (error as Error & { status?: number }).status = 400;
    throw error;
  }

  const org = await prisma.organization.findUnique({
    where: { crmCompanyId },
    select: { id: true },
  });

  if (!org) {
    const error = new Error("Organization not found for crm_company_id");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }

  return org.id;
}

async function resolveRequestedUserId(
  req: Request,
  orgId: string,
): Promise<number | null> {
  const query = req.query as Record<string, string | undefined>;
  const crmEmployeeIdRaw = firstDefined(
    query.crm_employee_id,
    query.crmEmployeeId,
  );

  if (crmEmployeeIdRaw) {
    const crmEmployeeId = Number(crmEmployeeIdRaw);
    if (!Number.isFinite(crmEmployeeId)) {
      return null;
    }

    const user = await prisma.localUser.findFirst({
      where: {
        crmEmployeeId,
        memberships: { some: { orgId, isActive: true } },
      },
      select: { id: true },
    });

    return user?.id ?? null;
  }

  const userId = parseInt(req.params.id as string, 10);
  return Number.isNaN(userId) ? null : userId;
}

/**
 * GET /client/v1/users
 * List all users in the organization (scoped by API key's org).
 */
export async function listUsers(req: Request, res: Response): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);

    const memberships = await prisma.membership.findMany({
      where: { orgId, isActive: true },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            avatarUrl: true,
            crmEmployeeId: true,
          },
        },
      },
    });

    res.json({
      users: memberships.map((membership) => serializeUser(membership)),
    });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    console.error("v1 listUsers error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /client/v1/users/:id
 * Get a single user's details.
 */
export async function getUser(req: Request, res: Response): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);
    const userId = await resolveRequestedUserId(req, orgId);

    if (!userId) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            avatarUrl: true,
            crmEmployeeId: true,
          },
        },
      },
    });

    if (!membership || !membership.isActive) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    res.json({ user: serializeUser(membership) });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    console.error("v1 getUser error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /client/v1/users/:id/activity
 * Get a user's activity logs (paginated, date-filtered).
 */
export async function getUserActivity(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);
    const userId = await resolveRequestedUserId(req, orgId);

    if (!userId) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    // Verify user is in org
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
    });
    if (!membership) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const {
      from,
      to,
      limit = "100",
      offset = "0",
    } = normalizeDateRange(req.query as Record<string, string>);

    const where: any = { userId, orgId };
    if (from || to) {
      where.timestamp = {};
      if (from) where.timestamp.gte = new Date(from);
      if (to) where.timestamp.lte = new Date(to);
    }

    const activities = await prisma.timeTrackerActivity.findMany({
      where,
      take: Math.min(parseInt(limit, 10), 500),
      skip: parseInt(offset, 10),
      orderBy: { timestamp: "desc" },
      select: {
        id: true,
        timestamp: true,
        app: true,
        windowTitle: true,
        input: true,
        activityPercent: true,
        deviceId: true,
        platform: true,
      },
    });

    res.json({
      activities: activities.map((activity) => ({
        id: activity.id,
        timestamp: activity.timestamp.toISOString(),
        app: activity.app,
        application: activity.app,
        title: activity.windowTitle,
        windowTitle: activity.windowTitle,
        window_title: activity.windowTitle,
        duration: null,
        productivityScore: activity.activityPercent,
        productivity_score: activity.activityPercent,
        inputType: activity.input,
        input_type: activity.input,
        device: activity.deviceId
          ? { id: activity.deviceId, platform: activity.platform }
          : null,
      })),
    });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    console.error("v1 getUserActivity error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /client/v1/users/:id/screenshots
 * Get a user's screenshots (paginated, date-filtered).
 */
export async function getUserScreenshots(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);
    const userId = await resolveRequestedUserId(req, orgId);

    if (!userId) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    // Verify user is in org
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
    });
    if (!membership) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const {
      from,
      to,
      limit = "50",
      offset = "0",
    } = normalizeDateRange(req.query as Record<string, string>);

    const where: any = { userId, orgId };
    if (from || to) {
      where.timestamp = {};
      if (from) where.timestamp.gte = new Date(from);
      if (to) where.timestamp.lte = new Date(to);
    }

    const screenshots = await prisma.timeTrackerScreenshot.findMany({
      where,
      take: Math.min(parseInt(limit, 10), 200),
      skip: parseInt(offset, 10),
      orderBy: { timestamp: "desc" },
      select: {
        id: true,
        timestamp: true,
        screenshotUrl: true,
        displayId: true,
        deviceId: true,
        platform: true,
      },
    });

    res.json({
      screenshots: screenshots.map((screenshot) => ({
        id: screenshot.id,
        url: screenshot.screenshotUrl,
        timestamp: screenshot.timestamp.toISOString(),
        createdAt: screenshot.timestamp.toISOString(),
        display: screenshot.displayId,
        activityLevel: null,
        device: screenshot.deviceId
          ? { id: screenshot.deviceId, platform: screenshot.platform }
          : null,
      })),
    });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    console.error("v1 getUserScreenshots error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

// Maps CRM access_level string → OrgRole for dashboard membership.
// CRM stores comma-separated values, e.g. "super-admin,finance"
// Values: super-admin, admin, manager, team-leader, hr, finance, sales, agent, none
function mapAccessLevel(
  accessLevel: string | null | undefined,
): InternalOrgRole {
  if (!accessLevel) return "MEMBER";
  const roles = accessLevel
    .toLowerCase()
    .split(",")
    .map((r) => r.trim());
  if (roles.some((r) => r === "super-admin")) return "OWNER";
  if (roles.some((r) => r === "admin")) return "ADMIN";
  if (roles.some((r) => r === "manager" || r === "team-leader"))
    return "MANAGER";
  return "MEMBER";
}

/**
 * POST /client/v1/users
 * Create (or upsert) a tracked employee in this org.
 * Body: { email, full_name, job_title?, crm_employee_id?, crm_company_id?, crm_company_name?,
 *         access_level?, password_hash?, password? }
 *
 * When crm_company_id is provided the org is resolved (or auto-created) from
 * Organization.crmCompanyId — the API key's own orgId is used only as auth,
 * not for routing. This lets one master API key sync all CRM companies.
 *
 * - If a LocalUser already exists their membership is upserted into the resolved org.
 *   A null passwordHash is patched when password_hash is supplied.
 * - Role is derived from access_level; defaults to MEMBER.
 * - Seat / subscription checks are skipped for CRM-sourced upserts
 *   (crm_company_id present) — the CRM is the source of truth for headcount.
 */
export async function createUser(req: Request, res: Response): Promise<void> {
  try {
    const {
      email,
      full_name,
      fullName,
      job_title,
      jobTitle,
      crm_employee_id,
      crmEmployeeId,
      crm_company_id,
      crmCompanyId,
      crm_company_name,
      crmCompanyName,
      access_level,
      accessLevel,
      role,
      password_hash,
      passwordHash,
      password,
    } = req.body as {
      email?: string;
      full_name?: string;
      fullName?: string;
      job_title?: string;
      jobTitle?: string;
      crm_employee_id?: number;
      crmEmployeeId?: number;
      crm_company_id?: number; // when present, overrides API-key orgId for routing
      crmCompanyId?: number;
      crm_company_name?: string; // used to auto-create the org if it doesn't exist yet
      crmCompanyName?: string;
      access_level?: string;
      accessLevel?: string;
      role?: string;
      password_hash?: string; // pre-hashed bcrypt — stored directly, never re-hashed
      passwordHash?: string;
      password?: string; // plaintext — will be hashed with bcrypt cost 12
    };

    const normalizedFullName = firstDefined(full_name, fullName)?.trim();
    const normalizedJobTitle = firstDefined(job_title, jobTitle)?.trim();
    const normalizedCrmEmployeeId = firstDefined(
      crm_employee_id,
      crmEmployeeId,
    );
    const normalizedCrmCompanyId = firstDefined(crm_company_id, crmCompanyId);
    const normalizedCrmCompanyName = firstDefined(
      crm_company_name,
      crmCompanyName,
    )?.trim();
    const requestedRole = mapRequestedRole(role);
    const normalizedAccessLevel = firstDefined(
      access_level,
      accessLevel,
      mapRoleToAccessLevel(requestedRole),
    );
    const normalizedPasswordHash = firstDefined(password_hash, passwordHash);

    if (!email || !normalizedFullName) {
      res.status(400).json({
        message: "email and full_name/fullName are required",
      });
      return;
    }

    const emailLower = email.toLowerCase().trim();

    // ── Resolve target org ────────────────────────────────────────────────────
    // If crm_company_id is supplied, find-or-create the org by crmCompanyId.
    // Otherwise fall back to the API key's own org (manual dashboard usage).
    let orgId: string;
    if (normalizedCrmCompanyId) {
      const org = await prisma.organization.upsert({
        where: { crmCompanyId: Number(normalizedCrmCompanyId) },
        create: {
          name: normalizedCrmCompanyName ?? `Company ${normalizedCrmCompanyId}`,
          crmCompanyId: Number(normalizedCrmCompanyId),
        },
        update: normalizedCrmCompanyName
          ? { name: normalizedCrmCompanyName }
          : {},
      });
      orgId = org.id;
    } else {
      orgId = req.apiKey!.orgId;
    }

    const mappedRole = requestedRole ?? mapAccessLevel(normalizedAccessLevel);

    // Seat check only applies when NOT a CRM-sourced call
    if (!normalizedCrmCompanyId) {
      const existingUser = await prisma.localUser.findUnique({
        where: { email: emailLower },
        select: { id: true },
      });
      const existingMembership = existingUser
        ? await prisma.membership.findUnique({
            where: { userId_orgId: { userId: existingUser.id, orgId } },
            select: { isActive: true, role: true },
          })
        : null;
      const nextRole = existingMembership?.role ?? mappedRole;
      const isNewSeat =
        !existingMembership?.isActive && isSeatConsumingRole(nextRole);
      if (isNewSeat) {
        const subscription = await prisma.subscription.findUnique({
          where: { orgId },
          include: { plan: true },
        });
        if (
          !subscription ||
          !["ACTIVE", "TRIALING"].includes(subscription.status)
        ) {
          res.status(402).json({
            message: "Subscription inactive. Please update your billing.",
          });
          return;
        }
        const memberCount = await countUsedSeats(orgId, prisma);
        if (memberCount >= subscription.seatCount) {
          res.status(402).json({
            message: `Seat limit reached (${subscription.seatCount}). Upgrade your plan to add more members.`,
            currentSeats: memberCount,
            maxSeats: subscription.seatCount,
          });
          return;
        }
      }
    }

    // Upsert LocalUser — check by email first, then by crmEmployeeId
    let user = await prisma.localUser.findUnique({
      where: { email: emailLower },
    });

    // If not found by email, check by crmEmployeeId (may have been created via proxy auto-upsert)
    if (!user && normalizedCrmEmployeeId) {
      user = await prisma.localUser.findFirst({
        where: { crmEmployeeId: Number(normalizedCrmEmployeeId) },
      });
    }

    if (!user) {
      let passwordHash: string;
      if (normalizedPasswordHash) {
        // Pre-hashed bcrypt from CRM — store directly
        passwordHash = normalizedPasswordHash;
      } else if (password) {
        const bcrypt = await import("bcryptjs");
        passwordHash = await bcrypt.hash(password, 12);
      } else {
        // No password provided — set null so the user is prompted to set one
        passwordHash = null as any;
      }

      user = await prisma.localUser.create({
        data: {
          email: emailLower,
          fullName: normalizedFullName,
          jobTitle: normalizedJobTitle,
          crmEmployeeId: normalizedCrmEmployeeId
            ? Number(normalizedCrmEmployeeId)
            : undefined,
          accessLevel: normalizedAccessLevel ?? null,
          passwordHash: passwordHash || null,
          platformRole: resolvePlatformRole(normalizedAccessLevel) as any,
          emailVerified: false,
        },
      });
    } else {
      const hashChanged =
        normalizedPasswordHash && user.passwordHash !== normalizedPasswordHash;
      const accessLevelChanged =
        (normalizedAccessLevel ?? null) !== (user.accessLevel ?? null);
      const fullNameChanged = normalizedFullName !== user.fullName;
      const jobTitleChanged =
        (normalizedJobTitle ?? null) !== (user.jobTitle ?? null);
      const crmEmployeeChanged =
        normalizedCrmEmployeeId !== undefined &&
        Number(normalizedCrmEmployeeId) !== (user.crmEmployeeId ?? undefined);
      const platformRoleChanged =
        normalizedAccessLevel !== undefined &&
        user.platformRole !==
          (resolvePlatformRole(normalizedAccessLevel) as any);
      if (
        hashChanged ||
        accessLevelChanged ||
        fullNameChanged ||
        jobTitleChanged ||
        crmEmployeeChanged ||
        platformRoleChanged
      ) {
        await prisma.localUser.update({
          where: { id: user.id },
          data: {
            fullName: normalizedFullName,
            jobTitle: normalizedJobTitle ?? null,
            ...(normalizedPasswordHash
              ? { passwordHash: normalizedPasswordHash }
              : {}),
            ...(normalizedAccessLevel !== undefined
              ? {
                  accessLevel: normalizedAccessLevel ?? null,
                  platformRole: resolvePlatformRole(
                    normalizedAccessLevel,
                  ) as any,
                }
              : {}),
            ...(normalizedCrmEmployeeId !== undefined
              ? { crmEmployeeId: Number(normalizedCrmEmployeeId) }
              : {}),
          },
        });
        user = {
          ...user,
          fullName: normalizedFullName,
          jobTitle: normalizedJobTitle ?? null,
          passwordHash: normalizedPasswordHash ?? user.passwordHash,
          accessLevel: normalizedAccessLevel ?? user.accessLevel,
          crmEmployeeId:
            normalizedCrmEmployeeId !== undefined
              ? Number(normalizedCrmEmployeeId)
              : user.crmEmployeeId,
        };
      }
    }

    // Upsert membership — role derived from CRM access_level
    const membership = await prisma.membership.upsert({
      where: { userId_orgId: { userId: user.id, orgId } },
      create: {
        userId: user.id,
        orgId,
        role: mappedRole,
        jobTitle: normalizedJobTitle,
        isActive: true,
      },
      update: {
        isActive: true,
        jobTitle: normalizedJobTitle ?? undefined,
        // Only promote/demote role when access_level is explicitly provided
        ...(normalizedAccessLevel !== undefined || requestedRole !== undefined
          ? { role: mappedRole }
          : {}),
      },
    });

    res.status(201).json({
      user: serializeUser({
        ...membership,
        user: {
          id: user.id,
          crmEmployeeId: user.crmEmployeeId,
          fullName: user.fullName,
          email: user.email,
          jobTitle: user.jobTitle,
          avatarUrl: user.avatarUrl,
        },
      }),
    });
  } catch (error: any) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    if (error?.code === "P2002") {
      res.status(409).json({
        message: "Conflict: crm_employee_id already assigned to another user",
      });
      return;
    }
    console.error("v1 createUser error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /client/v1/users/:id
 * Update a tracked employee's profile within this org.
 * Body: { full_name?, job_title?, crm_employee_id? }
 */
export async function updateUser(req: Request, res: Response): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);
    const userId = await resolveRequestedUserId(req, orgId);

    if (!userId) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
      include: { user: true },
    });

    if (!membership || !membership.isActive) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const {
      full_name,
      fullName,
      job_title,
      jobTitle,
      crm_employee_id,
      crmEmployeeId,
      role,
      access_level,
      accessLevel,
    } = req.body as {
      full_name?: string;
      fullName?: string;
      job_title?: string;
      jobTitle?: string;
      crm_employee_id?: number;
      crmEmployeeId?: number;
      role?: string;
      access_level?: string;
      accessLevel?: string;
    };

    const normalizedFullName = firstDefined(full_name, fullName)?.trim();
    const normalizedJobTitle = firstDefined(job_title, jobTitle)?.trim();
    const normalizedCrmEmployeeId = firstDefined(
      crm_employee_id,
      crmEmployeeId,
    );
    const requestedRole = mapRequestedRole(role);
    const normalizedAccessLevel = firstDefined(
      access_level,
      accessLevel,
      mapRoleToAccessLevel(requestedRole),
    );

    const updatedUser = await prisma.localUser.update({
      where: { id: userId },
      data: {
        fullName: normalizedFullName ?? undefined,
        jobTitle: normalizedJobTitle ?? undefined,
        crmEmployeeId:
          normalizedCrmEmployeeId !== undefined
            ? Number(normalizedCrmEmployeeId)
            : undefined,
        ...(normalizedAccessLevel !== undefined
          ? {
              accessLevel: normalizedAccessLevel ?? null,
              platformRole: resolvePlatformRole(normalizedAccessLevel) as any,
            }
          : {}),
      },
    });

    if (normalizedJobTitle !== undefined || requestedRole !== undefined) {
      await prisma.membership.update({
        where: { userId_orgId: { userId, orgId } },
        data: {
          ...(normalizedJobTitle !== undefined
            ? { jobTitle: normalizedJobTitle }
            : {}),
          ...(requestedRole ? { role: requestedRole } : {}),
        },
      });
    }

    const refreshedMembership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            avatarUrl: true,
            crmEmployeeId: true,
          },
        },
      },
    });

    if (!refreshedMembership) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    res.json({ user: serializeUser(refreshedMembership) });
  } catch (error: any) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    if (error?.code === "P2002") {
      res.status(409).json({
        message: "Conflict: crm_employee_id already assigned to another user",
      });
      return;
    }
    console.error("v1 updateUser error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /client/v1/users/:id
 * Deactivate (soft-delete) an employee from this org.
 * Sets membership.isActive = false. LocalUser record is preserved.
 */
export async function deleteUser(req: Request, res: Response): Promise<void> {
  try {
    const orgId = await resolveRequestedOrgId(req);
    const userId = await resolveRequestedUserId(req, orgId);

    if (!userId) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId, orgId } },
    });

    if (!membership || !membership.isActive) {
      res.status(404).json({ message: "User not found in this organization" });
      return;
    }

    await prisma.membership.update({
      where: { userId_orgId: { userId, orgId } },
      data: { isActive: false },
    });

    res.json({
      status: "success",
      message: "User deleted successfully",
      user: {
        id: userId,
        isActive: false,
      },
    });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status) {
      res.status(status).json({ message: (error as Error).message });
      return;
    }
    console.error("v1 deleteUser error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PUT /client/v1/team-assignments
 * Sync team-leader → member assignments for an org.
 * Body: {
 *   team_leader_crm_id: number,   — CRM employee ID of the team leader
 *   member_crm_ids: number[],     — CRM employee IDs of team members
 *   crm_company_id: number        — CRM company to scope the org
 * }
 * Replaces all existing assignments for this team leader in this org.
 */
export async function syncTeamAssignments(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { team_leader_crm_id, member_crm_ids, crm_company_id } = req.body as {
      team_leader_crm_id?: number;
      member_crm_ids?: number[];
      crm_company_id?: number;
    };

    if (!team_leader_crm_id || !crm_company_id) {
      res.status(400).json({
        message: "team_leader_crm_id and crm_company_id are required",
      });
      return;
    }

    if (!Array.isArray(member_crm_ids)) {
      res.status(400).json({ message: "member_crm_ids must be an array" });
      return;
    }

    // Resolve org
    const org = await prisma.organization.findUnique({
      where: { crmCompanyId: Number(crm_company_id) },
      select: { id: true },
    });
    if (!org) {
      res
        .status(404)
        .json({ message: "Organization not found for this crm_company_id" });
      return;
    }
    const orgId = org.id;

    // Resolve team leader LocalUser
    const leader = await prisma.localUser.findFirst({
      where: { crmEmployeeId: Number(team_leader_crm_id) },
      select: { id: true },
    });
    if (!leader) {
      res
        .status(404)
        .json({ message: "Team leader not found (not synced to tracker yet)" });
      return;
    }

    // Resolve member LocalUsers (only those that exist)
    const memberUsers =
      member_crm_ids.length > 0
        ? await prisma.localUser.findMany({
            where: { crmEmployeeId: { in: member_crm_ids.map(Number) } },
            select: { id: true },
          })
        : [];

    // Replace assignments: delete existing, insert new (in a transaction)
    await prisma.$transaction([
      prisma.teamAssignment.deleteMany({
        where: { teamLeaderId: leader.id, orgId },
      }),
      ...(memberUsers.length > 0
        ? [
            prisma.teamAssignment.createMany({
              data: memberUsers.map((m) => ({
                teamLeaderId: leader.id,
                memberId: m.id,
                orgId,
              })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);

    res.json({
      status: "success",
      teamLeaderId: leader.id,
      memberCount: memberUsers.length,
      orgId,
    });
  } catch (error) {
    console.error("v1 syncTeamAssignments error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
