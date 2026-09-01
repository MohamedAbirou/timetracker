import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { signJwt } from "../lib/jwt";
import { updateAuthSessionOrg } from "../lib/authSessions";
import { getStripe } from "../lib/stripe";
import { env } from "../config/env";
import { validateSeatCountForPaidPlan } from "../lib/seatAccounting";
import { getVisibleTrackedUserIds } from "../lib/trackedUserAccess";
import { z } from "zod";

// ── Validation schemas ───────────────────────────────────────

const createOrgSchema = z.object({
  name: z.string().min(1, "Organization name is required"),
  timezone: z.string().default("Asia/Dubai"),
  planId: z.string().min(1, "Please select a plan"),
  seatCount: z.number().int().positive().optional(),
});

const updateOrgSchema = z.object({
  name: z.string().min(1).optional(),
  timezone: z.string().optional(),
  logoUrl: z.string().url().optional().nullable(),
});

// ── Endpoints ────────────────────────────────────────────────

/**
 * POST /api/organizations
 * Create a new organization. The creator becomes OWNER.
 */
export async function createOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const parsed = createOrgSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { name, timezone, planId } = parsed.data;
    const requestedSeatCount = parsed.data.seatCount;
    const normalizedName = name.trim();

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      res.status(404).json({ message: "Selected plan not found" });
      return;
    }

    const existingOrg = await prisma.organization.findFirst({
      where: { name: { equals: normalizedName, mode: "insensitive" } },
      select: {
        id: true,
        name: true,
        timezone: true,
        stripeCustomerId: true,
        subscription: {
          select: {
            status: true,
            planId: true,
            seatCount: true,
          },
        },
        memberships: {
          where: { userId: req.user!.id },
          select: { role: true, isActive: true },
          take: 1,
        },
      },
    });

    const canReusePendingOrg =
      existingOrg?.subscription?.status === "INCOMPLETE" &&
      existingOrg.memberships[0]?.isActive &&
      existingOrg.memberships[0]?.role === "OWNER";

    if (existingOrg && !canReusePendingOrg) {
      res.status(409).json({
        message:
          "An organization with this name already exists. Please choose a different name.",
      });
      return;
    }

    const now = new Date();
    const farFuture = new Date(now);
    farFuture.setFullYear(farFuture.getFullYear() + 100);

    if (plan.pricePerSeatCents === 0) {
      const result = await prisma.$transaction(async (tx) => {
        const org = canReusePendingOrg
          ? await tx.organization.update({
              where: { id: existingOrg!.id },
              data: { name: normalizedName, timezone },
            })
          : await tx.organization.create({
              data: { name: normalizedName, timezone },
            });

        if (!canReusePendingOrg) {
          await tx.membership.create({
            data: {
              userId: req.user!.id,
              orgId: org.id,
              role: "OWNER",
            },
          });
        }

        await tx.subscription.upsert({
          where: { orgId: org.id },
          create: {
            orgId: org.id,
            planId: plan.id,
            stripeSubscriptionId: null,
            status: "ACTIVE",
            currentPeriodStart: now,
            currentPeriodEnd: farFuture,
            seatCount: plan.maxSeats,
          },
          update: {
            planId: plan.id,
            stripeSubscriptionId: null,
            status: "ACTIVE",
            currentPeriodStart: now,
            currentPeriodEnd: farFuture,
            seatCount: plan.maxSeats,
            cancelAtPeriodEnd: false,
          },
        });

        return org;
      });

      const token = signJwt({
        userId: req.user!.id,
        email: req.user!.email,
        orgId: result.id,
        role: "OWNER",
        platformRole: req.user!.platformRole,
      });

      await updateAuthSessionOrg(req, result.id);

      res.status(201).json({
        status: "created",
        message: "Organization created",
        organization: {
          id: result.id,
          name: result.name,
          timezone: result.timezone,
        },
        token,
      });
      return;
    }

    if (!plan.stripePriceId) {
      res.status(500).json({
        message: "Plan configuration error: missing Stripe price ID",
      });
      return;
    }

    const seatValidation = validateSeatCountForPaidPlan({
      plan,
      requestedSeatCount,
      usedSeats: 0,
    });
    if ("message" in seatValidation) {
      res
        .status(seatValidation.status)
        .json({ message: seatValidation.message });
      return;
    }

    const seatCount = seatValidation.seatCount;

    const result = await prisma.$transaction(async (tx) => {
      const org = canReusePendingOrg
        ? await tx.organization.update({
            where: { id: existingOrg!.id },
            data: { name: normalizedName, timezone },
          })
        : await tx.organization.create({
            data: { name: normalizedName, timezone },
          });

      if (!canReusePendingOrg) {
        await tx.membership.create({
          data: {
            userId: req.user!.id,
            orgId: org.id,
            role: "OWNER",
          },
        });
      }

      await tx.subscription.upsert({
        where: { orgId: org.id },
        create: {
          orgId: org.id,
          planId: plan.id,
          stripeSubscriptionId: null,
          status: "INCOMPLETE",
          currentPeriodStart: now,
          currentPeriodEnd: now,
          seatCount,
        },
        update: {
          planId: plan.id,
          stripeSubscriptionId: null,
          status: "INCOMPLETE",
          currentPeriodStart: now,
          currentPeriodEnd: now,
          seatCount,
          cancelAtPeriodEnd: false,
        },
      });

      return org;
    });

    let customerId = existingOrg?.stripeCustomerId ?? null;
    if (!customerId) {
      const stripeCustomer = await getStripe().customers.create({
        email: req.user!.email,
        name: req.user!.fullName,
        metadata: {
          orgId: result.id,
          createdByUserId: String(req.user!.id),
          flow: "org_creation",
        },
      });
      customerId = stripeCustomer.id;
      await prisma.organization.update({
        where: { id: result.id },
        data: { stripeCustomerId: customerId },
      });
    }

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [
        {
          price: plan.stripePriceId,
          quantity: seatCount,
        },
      ],
      subscription_data: {
        metadata: {
          orgId: result.id,
          planId: plan.id,
          flow: "org_creation",
          createdByUserId: String(req.user!.id),
        },
      },
      success_url: `${env.APP_URL}/create-org?checkout=success&orgId=${result.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_URL}/create-org?checkout=cancelled&orgId=${result.id}`,
      metadata: {
        orgId: result.id,
        planId: plan.id,
        seatCount: String(seatCount),
        flow: "org_creation",
        createdByUserId: String(req.user!.id),
      },
    });

    res.status(201).json({
      status: "checkout",
      organization: {
        id: result.id,
        name: result.name,
        timezone: result.timezone,
      },
      checkoutUrl: session.url,
    });
  } catch (error) {
    console.error("Create org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/organizations
 * List organizations the current user belongs to.
 */
export async function listOrganizations(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const memberships = await prisma.membership.findMany({
      where: { userId: req.user!.id, isActive: true },
      include: {
        org: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            timezone: true,
            createdAt: true,
            subscription: {
              select: { status: true },
            },
          },
        },
      },
    });

    res.json({
      organizations: memberships
        .filter((m) => m.org.subscription?.status !== "INCOMPLETE")
        .map((m) => ({
          id: m.id,
          orgId: m.org.id,
          orgName: m.org.name,
          role: m.role,
          logoUrl: m.org.logoUrl,
          timezone: m.org.timezone,
          createdAt: m.org.createdAt,
        })),
    });
  } catch (error) {
    console.error("List orgs error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/organizations/:orgId
 * Get organization details. Requires membership.
 */
export async function getOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const membership = await prisma.membership.findUnique({
      where: {
        userId_orgId: { userId: req.user!.id, orgId },
      },
    });

    if (!membership || !membership.isActive) {
      res.status(403).json({ message: "Not a member of this organization" });
      return;
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        _count: { select: { memberships: { where: { isActive: true } } } },
        subscription: {
          include: {
            plan: { select: { name: true, slug: true, maxSeats: true } },
          },
        },
      },
    });

    if (!org) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }

    const visibleTrackedUserIds = await getVisibleTrackedUserIds(req, orgId);

    res.json({
      organization: {
        id: org.id,
        name: org.name,
        logoUrl: org.logoUrl,
        timezone: org.timezone,
        createdAt: org.createdAt,
        memberCount: visibleTrackedUserIds.length,
        subscription: org.subscription
          ? {
              status: org.subscription.status,
              plan: org.subscription.plan.name,
              seatCount: org.subscription.seatCount,
              currentPeriodEnd: org.subscription.currentPeriodEnd,
            }
          : null,
      },
      role: membership.role,
    });
  } catch (error) {
    console.error("Get org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * PATCH /api/organizations/:orgId
 * Update organization details. OWNER or ADMIN only.
 */
export async function updateOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    const parsed = updateOrgSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const org = await prisma.organization.update({
      where: { id: orgId },
      data: parsed.data,
      select: {
        id: true,
        name: true,
        logoUrl: true,
        timezone: true,
      },
    });

    res.json({ message: "Organization updated", organization: org });
  } catch (error) {
    console.error("Update org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * DELETE /api/organizations/:orgId
 * Delete an organization. OWNER only.
 */
export async function deleteOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;

    // Double-check OWNER role
    const membership = await prisma.membership.findUnique({
      where: {
        userId_orgId: { userId: req.user!.id, orgId },
      },
    });

    if (!membership || membership.role !== "OWNER") {
      res
        .status(403)
        .json({ message: "Only the organization owner can delete it" });
      return;
    }

    await prisma.organization.delete({ where: { id: orgId } });

    res.json({ message: "Organization deleted" });
  } catch (error) {
    console.error("Delete org error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
