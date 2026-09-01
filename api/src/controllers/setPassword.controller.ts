import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { hashPassword } from "../lib/password";
import { createAuthSessionResponse } from "../lib/authSessions";

// ── Password strength ─────────────────────────────────────────────────────────

const PASSWORD_RULES = {
  minLength: 8,
  uppercase: /[A-Z]/,
  number: /[0-9]/,
  special: /[!@#$%^&*(),.?":{}|<>]/,
};

function validatePasswordStrength(password: string): string | null {
  if (password.length < PASSWORD_RULES.minLength) {
    return `Password must be at least ${PASSWORD_RULES.minLength} characters`;
  }
  if (!PASSWORD_RULES.uppercase.test(password)) {
    return "Password must contain at least one uppercase letter";
  }
  if (!PASSWORD_RULES.number.test(password)) {
    return "Password must contain at least one number";
  }
  if (!PASSWORD_RULES.special.test(password)) {
    return "Password must contain at least one special character (!@#$%^&* etc.)";
  }
  return null;
}

// ── Controllers ───────────────────────────────────────────────────────────────

/**
 * GET /api/auth/set-password/:token
 * Public — validates the token and returns user info for display.
 */
export async function validateSetPasswordToken(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const token = req.params.token as string;

    if (!token) {
      res.status(400).json({ valid: false, reason: "Token is required" });
      return;
    }

    const record = (await prisma.passwordSetToken.findUnique({
      where: { token },
      include: {
        user: {
          select: {
            email: true,
            memberships: {
              where: { isActive: true },
              include: { org: { select: { name: true } } },
              take: 1,
            },
          },
        },
      },
    })) as any;

    if (!record) {
      res.json({ valid: false, reason: "Invalid or expired link" });
      return;
    }

    if (record.usedAt) {
      res.json({
        valid: false,
        reason: "This link has already been used. Please log in.",
      });
      return;
    }

    if (record.expiresAt < new Date()) {
      res.json({
        valid: false,
        reason:
          "This link has expired. Please contact support to resend your setup email.",
      });
      return;
    }

    const orgName = record.user.memberships[0]?.org?.name ?? null;

    res.json({
      valid: true,
      email: record.user.email,
      fullName: record.user.fullName ?? null,
      orgName,
    });
  } catch (error) {
    console.error("Validate set-password token error:", error);
    res.status(500).json({ valid: false, reason: "Internal server error" });
  }
}

/**
 * POST /api/auth/set-password/:token
 * Public — sets the user's password, marks email as verified, issues a JWT.
 *
 * Body: { password }
 * Returns: { token, user, organization }
 */
export async function setPassword(req: Request, res: Response): Promise<void> {
  try {
    const token = req.params.token as string;
    const { password } = req.body;

    if (!token) {
      res.status(400).json({ message: "Token is required" });
      return;
    }

    if (!password) {
      res.status(400).json({ message: "Password is required" });
      return;
    }

    // ── Password strength ───────────────────────────────────────────────────
    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      res.status(422).json({ message: strengthError });
      return;
    }

    // ── Validate token ──────────────────────────────────────────────────────
    const record = (await prisma.passwordSetToken.findUnique({
      where: { token },
      include: {
        user: {
          include: {
            memberships: {
              where: { isActive: true },
              include: {
                org: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    })) as any;

    if (!record) {
      res.status(400).json({ message: "Invalid or expired link" });
      return;
    }

    if (record.usedAt) {
      res
        .status(400)
        .json({ message: "This link has already been used. Please log in." });
      return;
    }

    if (record.expiresAt < new Date()) {
      res.status(400).json({
        message:
          "This link has expired. Please contact support to resend your setup email.",
      });
      return;
    }

    const { user } = record;
    const membership = user.memberships[0] ?? null;

    // ── Set password + verify email + consume token ─────────────────────────
    const passwordHash = await hashPassword(password);

    await prisma.$transaction([
      prisma.localUser.update({
        where: { id: user.id },
        data: { passwordHash, emailVerified: true },
      }),
      prisma.passwordSetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    const auth = await createAuthSessionResponse(req, res, {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        jobTitle: user.jobTitle,
        accessLevel: user.accessLevel,
        avatarUrl: user.avatarUrl,
        platformRole: user.platformRole,
      },
      memberships: user.memberships.map((item: any) => ({
        id: item.id,
        orgId: item.orgId,
        role: item.role,
        isActive: item.isActive,
        org: item.org,
      })),
      currentOrgId: membership?.orgId ?? null,
    });

    res.json({
      ...auth,
      // null if user has no org yet (they'll be redirected to /onboarding)
      organization: membership
        ? {
            id: membership.org.id,
            name: membership.org.name,
            orgId: membership.orgId,
            role: membership.role,
          }
        : null,
    });
  } catch (error) {
    console.error("Set password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
