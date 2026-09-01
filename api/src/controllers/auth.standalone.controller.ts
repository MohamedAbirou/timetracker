import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { signJwt } from "../lib/jwt";
import { hashPassword, comparePassword } from "../lib/password";
import { z } from "zod";
import { isCrmManagedOrg } from "../lib/platformAdminAccess";
import {
  isOrgScopedAdmin,
  isPlatformOwner,
  normalizePlatformRoleForSaaS,
} from "../lib/saasRoles";
import {
  clearRefreshCookie,
  createAuthSessionResponse,
  isNativeSessionClient,
  refreshAuthSessionResponse,
  resolveRefreshToken,
  revokeAuthSession,
  updateAuthSessionOrg,
} from "../lib/authSessions";

// ── Validation schemas ───────────────────────────────────────

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  fullName: z.string().min(1, "Full name is required"),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * POST /api/auth/signup
 * Create a new user account (standalone — no CRM).
 */
export async function signup(req: Request, res: Response): Promise<void> {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { email, password, fullName } = parsed.data;

    // Check if email already taken
    const existing = await prisma.localUser.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ message: "Email already registered" });
      return;
    }

    const hash = await hashPassword(password);

    const user = await prisma.localUser.create({
      data: {
        email,
        fullName,
        passwordHash: hash,
        emailVerified: false,
        platformRole: "SUBSCRIBER",
      },
    });

    const auth = await createAuthSessionResponse(req, res, {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        jobTitle: user.jobTitle,
        accessLevel: user.accessLevel,
        avatarUrl: user.avatarUrl,
        platformRole: "SUBSCRIBER",
      },
      memberships: [],
      currentOrgId: null,
    });

    res.status(201).json({
      message: "Account created",
      ...auth,
    });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/login
 * Authenticate with email + password (standalone — no CRM).
 */
export async function login(req: Request, res: Response): Promise<void> {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Email and password are required" });
      return;
    }

    const { email, password } = parsed.data;

    const user = await prisma.localUser.findUnique({ where: { email } });
    if (!user) {
      res.status(401).json({ message: "Invalid credentials" });
      return;
    }

    // CRM-migrated user — account exists but no local password has been set yet
    if (!user.passwordHash) {
      res.status(401).json({
        message:
          "No password set for this account. Use 'Forgot password' to receive a setup link.",
        code: "NO_PASSWORD",
      });
      return;
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ message: "Invalid credentials" });
      return;
    }

    // The platform owner can access the SaaS control plane; legacy CRM roles map
    // to org-admin access for compatibility while the product remains SaaS-first.
    const isPlatformOwnerUser = isPlatformOwner(user.platformRole);
    const isOrgAdminUser = isOrgScopedAdmin(user.platformRole);
    const platformRoleSummary = normalizePlatformRoleForSaaS(user.platformRole);

    const memberships = await prisma.membership.findMany({
      where: {
        userId: user.id,
        isActive: true,
        ...(isPlatformOwnerUser || isOrgAdminUser
          ? { org: { crmCompanyId: { not: null } } }
          : {}),
      },
      include: { org: { select: { id: true, name: true } } },
    });

    // Platform owners should start in platform mode; customers with exactly one org
    // can still get an org-scoped token.
    const defaultOrg = isPlatformOwnerUser
      ? null
      : memberships.length === 1
        ? memberships[0]
        : null;

    const auth = await createAuthSessionResponse(req, res, {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        jobTitle: user.jobTitle,
        accessLevel: user.accessLevel,
        avatarUrl: user.avatarUrl,
        platformRole: user.platformRole as
          | "PLATFORM_ADMIN"
          | "CRM_MEMBER"
          | "SUBSCRIBER",
        // compatibility metadata for SaaS-first product semantics
        roleSummary: platformRoleSummary,
      },
      memberships,
      currentOrgId: defaultOrg?.orgId ?? null,
    });

    res.status(200).json({
      message: "Login successful",
      ...auth,
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/select-org
 * Switch org context — returns a new JWT scoped to the selected org.
 */
export async function selectOrg(req: Request, res: Response): Promise<void> {
  try {
    const { orgId } = req.body;
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    const isCrmAdminUser =
      req.user!.platformRole === "PLATFORM_ADMIN" ||
      req.user!.platformRole === "CRM_MEMBER";
    const refreshToken = resolveRefreshToken(req);

    if (isCrmAdminUser) {
      // Both PLATFORM_ADMIN and CRM_MEMBER can only switch to CRM-managed orgs.
      const org = await prisma.organization.findFirst({
        where: { id: orgId, crmCompanyId: { not: null } },
        select: { id: true, name: true },
      });

      if (!org) {
        res.status(404).json({ message: "Organization not found" });
        return;
      }

      // For CRM_MEMBER, verify they have an active membership in this org.
      // PLATFORM_ADMIN can switch to any CRM org without a membership check.
      let orgRole = "ADMIN";
      if (req.user!.platformRole === "CRM_MEMBER") {
        const membership = await prisma.membership.findFirst({
          where: { userId: req.user!.id, orgId: org.id, isActive: true },
          select: { role: true },
        });
        if (!membership) {
          res
            .status(403)
            .json({ message: "You are not a member of this organization" });
          return;
        }
        orgRole = membership.role;
      }

      const token = signJwt({
        userId: req.user!.id,
        email: req.user!.email,
        orgId: org.id,
        role: orgRole,
        platformRole: req.user!.platformRole,
      });

      await updateAuthSessionOrg(req, org.id);

      res.json({
        message: "Organization selected",
        token,
        ...(isNativeSessionClient(req) && refreshToken ? { refreshToken } : {}),
        organization: {
          id: org.id,
          name: org.name,
          role: orgRole,
        },
      });
      return;
    }

    // Regular subscriber path
    const membership = await prisma.membership.findUnique({
      where: {
        userId_orgId: { userId: req.user!.id, orgId },
      },
      include: { org: { select: { id: true, name: true } } },
    });

    if (!membership || !membership.isActive) {
      res
        .status(403)
        .json({ message: "You are not a member of this organization" });
      return;
    }

    const token = signJwt({
      userId: req.user!.id,
      email: req.user!.email,
      orgId: membership.orgId,
      role: membership.role,
      platformRole: "SUBSCRIBER",
    });

    await updateAuthSessionOrg(req, membership.orgId);

    res.json({
      message: "Organization selected",
      token,
      ...(isNativeSessionClient(req) && refreshToken ? { refreshToken } : {}),
      organization: {
        id: membership.org.id,
        name: membership.org.name,
        role: membership.role,
      },
    });
  } catch (error) {
    console.error("Select org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/deselect-org
 * Clears org context from JWT — PLATFORM_ADMIN only.
 * Returns a fresh token with no orgId (enables "all orgs" view).
 */
export async function deselectOrg(req: Request, res: Response): Promise<void> {
  try {
    if (req.user!.platformRole !== "PLATFORM_ADMIN") {
      res
        .status(403)
        .json({ message: "Only platform admins can deselect org" });
      return;
    }

    const token = signJwt({
      userId: req.user!.id,
      email: req.user!.email,
      platformRole: "PLATFORM_ADMIN",
      // no orgId — clears org context
    });

    await updateAuthSessionOrg(req, null);

    res.json({ message: "Org context cleared", token });
  } catch (error) {
    console.error("Deselect org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/auth/me
 * Return the current authenticated user + their orgs.
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  try {
    const user = await prisma.localUser.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        jobTitle: true,
        avatarUrl: true,
        emailVerified: true,
        platformRole: true,
        createdAt: true,
      },
    });

    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    // For PLATFORM_ADMIN and CRM_MEMBER, restrict to CRM-managed orgs only.
    const isCrmAdmin =
      user.platformRole === "PLATFORM_ADMIN" ||
      user.platformRole === "CRM_MEMBER";

    const memberships = await prisma.membership.findMany({
      where: {
        userId: user.id,
        isActive: true,
        ...(isCrmAdmin ? { org: { crmCompanyId: { not: null } } } : {}),
      },
      include: { org: { select: { id: true, name: true } } },
    });

    // Build currentOrg if JWT has orgId
    const currentMembership = req.orgId
      ? memberships.find((m) => m.orgId === req.orgId)
      : null;

    res.json({
      user,
      currentOrg: currentMembership
        ? {
            id: currentMembership.org.id,
            name: currentMembership.org.name,
            role: currentMembership.role,
          }
        : null,
      memberships: memberships.map((m) => ({
        id: m.id,
        orgId: m.org.id,
        orgName: m.org.name,
        role: m.role,
      })),
    });
  } catch (error) {
    console.error("getMe error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/logout
 * Client-side JWT invalidation (stateless — just acknowledge).
 * In the future we can add a token blocklist if needed.
 */
export async function logout(req: Request, res: Response): Promise<void> {
  await revokeAuthSession(req);
  clearRefreshCookie(req, res);
  res.json({ message: "Logout successful" });
}

/**
 * POST /api/auth/refresh
 * Rotate refresh session and issue a fresh access token.
 */
export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    const auth = await refreshAuthSessionResponse(req, res);

    if (!auth) {
      res.status(401).json({ message: "Invalid or expired session" });
      return;
    }

    res.json({
      message: "Session refreshed",
      ...auth,
    });
  } catch (error) {
    console.error("Refresh session error:", error);
    clearRefreshCookie(req, res);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /api/auth/profile
 * Update the current user's profile.
 */
export async function updateProfile(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const schema = z.object({
      fullName: z.string().min(1).optional(),
      jobTitle: z.string().optional(),
      avatarUrl: z.string().url().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const user = await prisma.localUser.update({
      where: { id: req.user!.id },
      data: parsed.data,
      select: {
        id: true,
        email: true,
        fullName: true,
        jobTitle: true,
        avatarUrl: true,
      },
    });

    res.json({ message: "Profile updated", user });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/change-password
 * Change the current user's password.
 */
export async function changePassword(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, "Password must be at least 8 characters"),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { currentPassword, newPassword } = parsed.data;

    const user = await prisma.localUser.findUnique({
      where: { id: req.user!.id },
    });

    if (!user || !user.passwordHash) {
      res.status(400).json({ message: "Password not set" });
      return;
    }

    const valid = await comparePassword(currentPassword, user.passwordHash);
    if (!valid) {
      res.status(401).json({ message: "Current password is incorrect" });
      return;
    }

    const hash = await hashPassword(newPassword);
    await prisma.localUser.update({
      where: { id: user.id },
      data: { passwordHash: hash },
    });

    res.json({ message: "Password changed successfully" });
  } catch (error) {
    console.error("Change password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
