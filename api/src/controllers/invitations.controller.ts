import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { hashPassword } from "../lib/password";
import { createAuthSessionResponse } from "../lib/authSessions";
import { sendInvitationEmail } from "../lib/email";
import { env } from "../config/env";
import { z } from "zod";
import { countUsedSeats, isSeatConsumingRole } from "../lib/seatAccounting";

// ── Validation schemas ───────────────────────────────────────

const createInvitationSchema = z.object({
  email: z.string().email(),
  // MEMBER is the tracked employee role — they use the electron app but do not log into the dashboard.
  role: z.enum(["ADMIN", "MANAGER", "MEMBER"]).default("ADMIN"),
});

const acceptInvitationSchema = z.object({
  fullName: z.string().min(1).optional(),
  password: z.string().min(8).optional(),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * POST /api/organizations/:orgId/invitations
 * Invite a user by email. Creates an invitation token and sends an email.
 */
export async function createInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const parsed = createInvitationSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { email, role } = parsed.data;

    // Check if user is already an active member
    const existingUser = await prisma.localUser.findUnique({
      where: { email },
    });
    if (existingUser) {
      const existingMembership = await prisma.membership.findUnique({
        where: {
          userId_orgId: { userId: existingUser.id, orgId },
        },
      });
      if (existingMembership && existingMembership.isActive) {
        res.status(409).json({
          message: "This person is already a member of this organization",
        });
        return;
      }
    }

    // Check for existing pending invitation
    const existingInvite = await prisma.invitation.findFirst({
      where: { orgId, email, status: "PENDING" },
    });
    if (existingInvite) {
      res.status(409).json({
        message:
          "An invitation already exists for this email. Revoke it first to resend.",
      });
      return;
    }

    // Load org and inviter info for the email
    const [org, inviter] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: orgId },
        select: { name: true },
      }),
      prisma.localUser.findUnique({
        where: { id: req.user!.id },
        select: { fullName: true },
      }),
    ]);

    if (!org) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }

    // ── Seat limit check ─────────────────────────────────────────────────────
    if (isSeatConsumingRole(role)) {
      const subscription = await prisma.subscription.findUnique({
        where: { orgId },
        select: {
          status: true,
          seatCount: true,
          plan: { select: { name: true } },
        },
      });

      if (
        !subscription ||
        !["ACTIVE", "TRIALING"].includes(subscription.status)
      ) {
        res.status(402).json({
          message:
            "Subscription inactive. Please update your billing before adding seat-consuming users.",
        });
        return;
      }

      const activeMemberCount = await countUsedSeats(orgId, prisma);
      if (activeMemberCount >= subscription.seatCount) {
        res.status(403).json({
          message: `Your ${subscription.plan.name} plan allows up to ${subscription.seatCount} seat-consuming users. Upgrade your plan to invite more people.`,
          seatLimitReached: true,
        });
        return;
      }
    }

    const invitation = await prisma.invitation.create({
      data: {
        orgId,
        email,
        role: role as any,
        invitedByUserId: req.user!.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    const acceptUrl = `${env.APP_URL}/auth/invitations/accept/${invitation.token}`;

    // Send email (never throws — failure logged internally)
    const { sent: emailSent } = await sendInvitationEmail(
      email,
      org.name,
      inviter?.fullName ?? "A team admin",
      acceptUrl,
    );

    res.status(201).json({
      message: "Invitation sent",
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      },
      invitationUrl: acceptUrl,
      emailSent,
    });
  } catch (error) {
    console.error("Create invitation error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/organizations/:orgId/invitations
 * List pending invitations.
 */
export async function listInvitations(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const invitations = await prisma.invitation.findMany({
      where: { orgId },
      include: {
        invitedBy: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      invitations: invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        status: i.status,
        invitedBy: i.invitedBy.fullName,
        expiresAt: i.expiresAt,
        createdAt: i.createdAt,
      })),
    });
  } catch (error) {
    console.error("List invitations error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /api/organizations/:orgId/invitations/:invitationId
 * Revoke a pending invitation.
 */
export async function revokeInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const invitationId = req.params.invitationId as string;

    const invitation = await prisma.invitation.findFirst({
      where: { id: invitationId, orgId, status: "PENDING" },
    });

    if (!invitation) {
      res
        .status(404)
        .json({ message: "Invitation not found or already processed" });
      return;
    }

    await prisma.invitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED" },
    });

    res.json({ message: "Invitation revoked" });
  } catch (error) {
    console.error("Revoke invitation error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/auth/invitations/:token
 * Public endpoint — returns invitation details before accepting.
 */
export async function getInvitationDetails(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const token = req.params.token as string;

    const invitation = await prisma.invitation.findUnique({
      where: { token },
      include: {
        org: { select: { name: true } },
        invitedBy: { select: { fullName: true } },
      },
    });

    if (!invitation) {
      res.status(404).json({ message: "Invalid invitation token" });
      return;
    }

    const isExpired =
      invitation.status === "PENDING" && invitation.expiresAt < new Date();

    if (isExpired) {
      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: "EXPIRED" },
      });
    }

    const effectiveStatus = isExpired ? "EXPIRED" : invitation.status;

    res.json({
      valid: effectiveStatus === "PENDING",
      status: effectiveStatus,
      reason:
        effectiveStatus !== "PENDING"
          ? effectiveStatus.toLowerCase()
          : undefined,
      orgName: invitation.org.name,
      inviterName: invitation.invitedBy.fullName,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    });
  } catch (error) {
    console.error("Get invitation details error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/auth/invitations/accept/:token
 * Accept an invitation. Public endpoint — no auth required.
 * - Existing user → adds Membership, logs them in
 * - New user → requires fullName + password to create account
 */
export async function acceptInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const token = req.params.token as string;

    const parsed = acceptInvitationSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const invitation = await prisma.invitation.findUnique({
      where: { token },
      include: {
        org: { select: { id: true, name: true } },
      },
    });

    if (!invitation) {
      res.status(404).json({ message: "Invalid invitation token" });
      return;
    }

    // Handle non-PENDING statuses with specific errors
    if (invitation.status === "ACCEPTED") {
      res
        .status(409)
        .json({ message: "This invitation has already been used." });
      return;
    }
    if (invitation.status === "REVOKED") {
      res.status(409).json({ message: "This invitation was revoked." });
      return;
    }
    if (invitation.status === "EXPIRED") {
      res.status(410).json({
        message:
          "This invitation has expired. Ask the org admin to send a new one.",
      });
      return;
    }

    // Check expiry for PENDING invitations
    if (invitation.expiresAt < new Date()) {
      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: "EXPIRED" },
      });
      res.status(410).json({
        message:
          "This invitation has expired. Ask the org admin to send a new one.",
      });
      return;
    }

    // Check if user exists
    let user = await prisma.localUser.findUnique({
      where: { email: invitation.email },
    });

    if (!user) {
      // New user — fullName + password required
      if (!parsed.data.fullName || !parsed.data.password) {
        res.status(400).json({
          message: "fullName and password are required to create your account",
          needsRegistration: true,
          email: invitation.email,
          orgName: invitation.org.name,
          role: invitation.role,
        });
        return;
      }

      const hash = await hashPassword(parsed.data.password);
      user = await prisma.localUser.create({
        data: {
          email: invitation.email,
          fullName: parsed.data.fullName,
          passwordHash: hash,
          emailVerified: true, // verified via invitation link
          platformRole: "SUBSCRIBER",
        },
      });
    }

    // Create membership + mark invitation accepted atomically
    await prisma.$transaction(async (tx) => {
      await tx.membership.create({
        data: {
          userId: user!.id,
          orgId: invitation.orgId,
          role: invitation.role,
        },
      });

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED" },
      });
    });

    const memberships = await prisma.membership.findMany({
      where: { userId: user.id, isActive: true },
      include: { org: { select: { id: true, name: true } } },
    });

    const auth = await createAuthSessionResponse(req, res, {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        jobTitle: user.jobTitle,
        accessLevel: user.accessLevel,
        avatarUrl: user.avatarUrl,
        platformRole: user.platformRole as "PLATFORM_ADMIN" | "SUBSCRIBER",
      },
      memberships,
      currentOrgId: invitation.orgId,
    });

    res.json({
      message: "Invitation accepted",
      ...auth,
      organization: {
        id: invitation.org.id,
        name: invitation.org.name,
        role: invitation.role,
      },
    });
  } catch (error: any) {
    // Unique constraint — user is already a member (race condition)
    if (error.code === "P2002") {
      res.status(409).json({
        message: "This person is already a member of this organization",
      });
      return;
    }
    console.error("Accept invitation error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
