/**
 * Organization Owner Dashboard Controller
 *
 * Handles org owner/admin operations:
 * - view and update org settings
 * - manage team members and invitations
 * - manage billing and subscription
 * - view analytics within org scope
 */

import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { z } from "zod";

// Helper to extract orgId from route params safely
export function getOrgIdFromParams(params: Request["params"]): string | null {
  const orgId = params.orgId;
  if (typeof orgId === "string") return orgId;
  if (Array.isArray(orgId) && orgId.length > 0) return orgId[0];
  return null;
}

const updateOrgSettingsSchema = z.object({
  name: z.string().min(1).optional(),
  timezone: z.string().optional(),
  logoUrl: z.string().url().nullable().optional(),
});

/**
 * GET /api/org-dashboard/:orgId/settings
 * Org owner views their org settings.
 * Requires: org membership with OWNER or ADMIN role.
 */
export async function getOrgSettings(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = getOrgIdFromParams(req.params);
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    // Verify membership and role
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive) {
      res.status(403).json({ message: "Not a member of this organization" });
      return;
    }

    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      res
        .status(403)
        .json({ message: "Only org owner/admin can view settings" });
      return;
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: {
        id: true,
        name: true,
        timezone: true,
        logoUrl: true,
        createdAt: true,
      },
    });

    if (!org) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }

    res.json(org);
  } catch (error) {
    console.error("Get org settings error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /api/org-dashboard/:orgId/settings
 * Org owner updates org settings.
 * Requires: org membership with OWNER role.
 */
export async function updateOrgSettings(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = getOrgIdFromParams(req.params);
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    const parsed = updateOrgSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Invalid input", errors: parsed.error.flatten() });
      return;
    }

    // Verify membership and role
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive) {
      res.status(403).json({ message: "Not a member of this organization" });
      return;
    }

    if (membership.role !== "OWNER") {
      res.status(403).json({ message: "Only org owner can update settings" });
      return;
    }

    const org = await prisma.organization.update({
      where: { id: orgId },
      data: parsed.data,
      select: {
        id: true,
        name: true,
        timezone: true,
        logoUrl: true,
      },
    });

    res.json(org);
  } catch (error) {
    console.error("Update org settings error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/org-dashboard/:orgId/members
 * Org owner views team members in their organization.
 * Requires: org membership with OWNER or ADMIN role.
 */
export async function listOrgMembers(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = getOrgIdFromParams(req.params);
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    // Verify membership and role
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive) {
      res.status(403).json({ message: "Not a member of this organization" });
      return;
    }

    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      res
        .status(403)
        .json({ message: "Only org owner/admin can view members" });
      return;
    }

    const members = await prisma.membership.findMany({
      where: { orgId, isActive: true },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    res.json(
      members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        email: m.user.email,
        fullName: m.user.fullName,
        jobTitle: m.user.jobTitle,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        joinedAt: m.createdAt,
      })),
    );
  } catch (error) {
    console.error("List org members error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/org-dashboard/:orgId/billing
 * Org owner views their subscription and billing status.
 * Requires: org membership with OWNER or ADMIN role.
 */
export async function getOrgBillingStatus(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = getOrgIdFromParams(req.params);
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    // Verify membership and role
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive) {
      res.status(403).json({ message: "Not a member of this organization" });
      return;
    }

    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      res
        .status(403)
        .json({ message: "Only org owner/admin can view billing" });
      return;
    }

    const subscription = await prisma.subscription.findUnique({
      where: { orgId },
      include: {
        plan: {
          select: {
            id: true,
            name: true,
            slug: true,
            maxSeats: true,
            pricePerSeatCents: true,
            trialDays: true,
          },
        },
      },
    });

    if (!subscription) {
      res.status(404).json({ message: "No active subscription found" });
      return;
    }

    res.json({
      orgId: subscription.orgId,
      planId: subscription.planId,
      planName: subscription.plan.name,
      planSlug: subscription.plan.slug,
      status: subscription.status,
      seatCount: subscription.seatCount,
      maxSeats: subscription.plan.maxSeats,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: subscription.currentPeriodEnd,
      stripeSubscriptionId: subscription.stripeSubscriptionId,
      pricePerSeatCents: subscription.plan.pricePerSeatCents,
      monthlyRecurringRevenue:
        (subscription.plan.pricePerSeatCents / 100) * subscription.seatCount,
    });
  } catch (error) {
    console.error("Get org billing error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
