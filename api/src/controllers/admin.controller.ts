import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  crmManagedOrgWhere,
  isCrmManagedOrg,
} from "../lib/platformAdminAccess";

// ── helpers ────────────────────────────────────────────────────────────────────

/**
 * Return org IDs where the given user has an active membership in a CRM-managed org.
 * Used to scope CRM_MEMBER queries.
 */
async function getCrmMemberOrgIds(userId: number): Promise<string[]> {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      isActive: true,
      org: { crmCompanyId: { not: null } },
    },
    select: { orgId: true },
  });
  return memberships.map((m) => m.orgId);
}

/**
 * GET /api/admin/stats
 * Platform-wide statistics for the admin overview dashboard.
 */
export async function getStats(_req: Request, res: Response): Promise<void> {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalOrgs,
      activeSubscriptions,
      trialingSubscriptions,
      newOrgsLast30Days,
      activeSubsWithPlan,
    ] = await Promise.all([
      prisma.organization.count(),
      prisma.subscription.count({ where: { status: "ACTIVE" } }),
      prisma.subscription.count({ where: { status: "TRIALING" } }),
      prisma.organization.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      prisma.subscription.findMany({
        where: { status: "ACTIVE" },
        select: {
          seatCount: true,
          plan: { select: { pricePerSeatCents: true } },
        },
      }),
    ]);

    const mrr = activeSubsWithPlan.reduce((sum, sub) => {
      return sum + (sub.plan.pricePerSeatCents / 100) * sub.seatCount;
    }, 0);

    res.json({
      totalOrgs,
      activeSubscriptions,
      trialingSubscriptions,
      mrr: Math.round(mrr * 100) / 100,
      newOrgsLast30Days,
    });
  } catch (error) {
    console.error("Admin getStats error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * GET /api/admin/organizations
 * Paginated list of organizations.
 * - PLATFORM_ADMIN: all orgs (CRM + subscriber), with orgType field.
 *   Supports ?crmOnly=true to filter CRM-managed orgs only.
 * - CRM_MEMBER: only CRM orgs the user has active membership in.
 */
export async function listOrganizations(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const isSuperAdmin = req.user!.platformRole === "PLATFORM_ADMIN";
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit as string) || 20),
    );
    const skip = (page - 1) * limit;
    const status = req.query.status as string | undefined;
    const search = req.query.search as string | undefined;
    const crmOnly = req.query.crmOnly === "true";

    let baseWhere: Prisma.OrganizationWhereInput;

    if (isSuperAdmin) {
      // PLATFORM_ADMIN: all orgs, optionally filtered to CRM only
      const filters: Prisma.OrganizationWhereInput[] = [];
      if (crmOnly) filters.push(crmManagedOrgWhere());
      if (search)
        filters.push({ name: { contains: search, mode: "insensitive" } });
      if (status)
        filters.push({ subscription: { is: { status: status as any } } });
      baseWhere =
        filters.length === 0
          ? {}
          : filters.length === 1
            ? filters[0]
            : { AND: filters };
    } else {
      // CRM_MEMBER: scoped to their own CRM orgs
      const memberOrgIds = await getCrmMemberOrgIds(req.user!.id);
      const filters: Prisma.OrganizationWhereInput[] = [
        { id: { in: memberOrgIds } },
        crmManagedOrgWhere(),
      ];
      if (search)
        filters.push({ name: { contains: search, mode: "insensitive" } });
      baseWhere = { AND: filters };
    }

    const [orgs, total] = await Promise.all([
      prisma.organization.findMany({
        where: baseWhere,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { memberships: { where: { isActive: true } } } },
          subscription: {
            include: { plan: { select: { name: true, slug: true } } },
          },
        },
      }),
      prisma.organization.count({ where: baseWhere }),
    ]);

    res.json({
      organizations: orgs.map((org) => ({
        id: org.id,
        name: org.name,
        logoUrl: org.logoUrl,
        crmCompanyId: org.crmCompanyId,
        orgType: org.crmCompanyId != null ? "crm" : "subscriber",
        timezone: org.timezone,
        createdAt: org.createdAt,
        memberCount: org._count.memberships,
        subscription: org.subscription
          ? {
              status: org.subscription.status,
              planName: org.subscription.plan.name,
              planSlug: org.subscription.plan.slug,
              seatCount: org.subscription.seatCount,
              cancelAtPeriodEnd: org.subscription.cancelAtPeriodEnd,
              currentPeriodEnd: org.subscription.currentPeriodEnd,
            }
          : null,
      })),
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Admin listOrganizations error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * GET /api/admin/organizations/:orgId
 * Detailed view of a single organization.
 * - PLATFORM_ADMIN + CRM org: full detail (members + stats)
 * - PLATFORM_ADMIN + subscriber org: limited view (counts + subscription only)
 * - CRM_MEMBER: can only access orgs they belong to; always full detail (it's always CRM)
 */
export async function getOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.params.orgId as string;
    const isSuperAdmin = req.user!.platformRole === "PLATFORM_ADMIN";

    if (!isSuperAdmin) {
      // CRM_MEMBER: verify they have membership in this org
      const membership = await prisma.membership.findFirst({
        where: {
          userId: req.user!.id,
          orgId,
          isActive: true,
          org: { crmCompanyId: { not: null } },
        },
        select: { id: true },
      });
      if (!membership) {
        res.status(403).json({ error: "Access denied to this organization" });
        return;
      }
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        subscription: { include: { plan: true } },
        _count: { select: { memberships: { where: { isActive: true } } } },
      },
    });

    if (!org) {
      res.status(404).json({ error: "Organization not found" });
      return;
    }

    const isCrmOrg = org.crmCompanyId != null;

    // PLATFORM_ADMIN viewing a subscriber org → limited counts-only view
    if (isSuperAdmin && !isCrmOrg) {
      res.json({
        id: org.id,
        name: org.name,
        logoUrl: org.logoUrl,
        orgType: "subscriber" as const,
        timezone: org.timezone,
        createdAt: org.createdAt,
        memberCount: org._count.memberships,
        subscription: org.subscription
          ? {
              status: org.subscription.status,
              planName: org.subscription.plan.name,
              planSlug: org.subscription.plan.slug,
              seatCount: org.subscription.seatCount,
              cancelAtPeriodEnd: org.subscription.cancelAtPeriodEnd,
              currentPeriodEnd: org.subscription.currentPeriodEnd,
            }
          : null,
      });
      return;
    }

    // Full detail view (CRM org — accessible to both PLATFORM_ADMIN and CRM_MEMBER)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const orgFull = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        subscription: { include: { plan: true } },
        memberships: {
          where: { isActive: true },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                avatarUrl: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!orgFull) {
      res.status(404).json({ error: "Organization not found" });
      return;
    }

    const [activityCount, screenshotCount, lastActivity, activeDeviceCount] =
      await Promise.all([
        prisma.timeTrackerActivity.count({
          where: { orgId, timestamp: { gte: thirtyDaysAgo } },
        }),
        prisma.timeTrackerScreenshot.count({
          where: { orgId, timestamp: { gte: thirtyDaysAgo } },
        }),
        prisma.timeTrackerActivity.findFirst({
          where: { orgId },
          orderBy: { timestamp: "desc" },
          select: { timestamp: true },
        }),
        prisma.device.count({
          where: { orgId, lastSeen: { gte: thirtyDaysAgo } },
        }),
      ]);

    res.json({
      id: orgFull.id,
      name: orgFull.name,
      logoUrl: orgFull.logoUrl,
      orgType: "crm" as const,
      timezone: orgFull.timezone,
      onboardingData: orgFull.onboardingData,
      createdAt: orgFull.createdAt,
      subscription: orgFull.subscription
        ? {
            status: orgFull.subscription.status,
            seatCount: orgFull.subscription.seatCount,
            cancelAtPeriodEnd: orgFull.subscription.cancelAtPeriodEnd,
            currentPeriodStart: orgFull.subscription.currentPeriodStart,
            currentPeriodEnd: orgFull.subscription.currentPeriodEnd,
            stripeSubscriptionId: orgFull.subscription.stripeSubscriptionId,
            plan: {
              id: orgFull.subscription.plan.id,
              name: orgFull.subscription.plan.name,
              slug: orgFull.subscription.plan.slug,
              pricePerSeatCents: orgFull.subscription.plan.pricePerSeatCents,
              maxSeats: orgFull.subscription.plan.maxSeats,
              features: orgFull.subscription.plan.features,
            },
          }
        : null,
      members: orgFull.memberships.map((m) => ({
        id: m.id,
        userId: m.userId,
        fullName: m.user.fullName,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        jobTitle: m.jobTitle,
        joinedAt: m.createdAt,
      })),
      stats: {
        activitiesLast30Days: activityCount,
        screenshotsLast30Days: screenshotCount,
        lastActivityAt: lastActivity?.timestamp ?? null,
        activeDevicesLast30Days: activeDeviceCount,
      },
    });
  } catch (error) {
    console.error("Admin getOrganization error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * GET /api/admin/subscriptions
 * All subscriptions with org and plan info, filterable by status.
 */
export async function listSubscriptions(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit as string) || 20),
    );
    const skip = (page - 1) * limit;
    const status = req.query.status as string | undefined;

    const where: any = status ? { status } : {};

    const [subscriptions, total] = await Promise.all([
      prisma.subscription.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          org: { select: { id: true, name: true } },
          plan: { select: { name: true, slug: true, pricePerSeatCents: true } },
        },
      }),
      prisma.subscription.count({ where }),
    ]);

    // Get used seats per org
    const orgIds = subscriptions.map((s) => s.orgId);
    const memberCounts = await prisma.membership.groupBy({
      by: ["orgId"],
      where: { orgId: { in: orgIds }, isActive: true },
      _count: { userId: true },
    });
    const memberCountMap = new Map(
      memberCounts.map((m) => [m.orgId, m._count.userId]),
    );

    res.json({
      subscriptions: subscriptions.map((sub) => ({
        id: sub.id,
        orgId: sub.orgId,
        orgName: sub.org.name,
        planName: sub.plan.name,
        planSlug: sub.plan.slug,
        status: sub.status,
        seatCount: sub.seatCount,
        usedSeats: memberCountMap.get(sub.orgId) ?? 0,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        stripeSubscriptionId: sub.stripeSubscriptionId,
        createdAt: sub.createdAt,
      })),
      total,
      page,
      limit,
    });
  } catch (error) {
    console.error("Admin listSubscriptions error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * GET /api/admin/plans
 * All plans ordered by price, with subscriber count.
 */
export async function listPlans(_req: Request, res: Response): Promise<void> {
  try {
    const plans = await prisma.plan.findMany({
      orderBy: { pricePerSeatCents: "asc" },
      include: {
        _count: {
          select: {
            subscriptions: {
              where: { status: { in: ["ACTIVE", "TRIALING"] } },
            },
          },
        },
      },
    });

    res.json({
      plans: plans.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        stripePriceId: p.stripePriceId,
        maxSeats: p.maxSeats,
        pricePerSeatCents: p.pricePerSeatCents,
        features: p.features,
        isActive: p.isActive,
        trialDays: p.trialDays,
        createdAt: p.createdAt,
        activeSubscriberCount: p._count.subscriptions,
      })),
    });
  } catch (error) {
    console.error("Admin listPlans error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

const updatePlanSchema = z.object({
  name: z.string().min(1).optional(),
  features: z.record(z.any()).optional(),
  maxSeats: z.number().int().positive().optional(),
  trialDays: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  // These fields are explicitly blocked
  stripePriceId: z
    .never({
      errorMap: () => ({
        message:
          "stripePriceId cannot be modified here. Update it in the Stripe Dashboard.",
      }),
    })
    .optional(),
  slug: z
    .never({
      errorMap: () => ({
        message: "slug cannot be modified.",
      }),
    })
    .optional(),
});

/**
 * PATCH /api/admin/plans/:planId
 * Update a plan. stripePriceId and slug are forbidden.
 */
export async function updatePlan(req: Request, res: Response): Promise<void> {
  try {
    const planId = req.params.planId as string;

    // Block forbidden fields before schema validation
    if ("stripePriceId" in req.body) {
      res.status(400).json({
        error:
          "stripePriceId cannot be modified here. Update it in the Stripe Dashboard.",
      });
      return;
    }
    if ("slug" in req.body) {
      res.status(400).json({ error: "slug cannot be modified." });
      return;
    }

    const parsed = updatePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      res.status(404).json({ error: "Plan not found" });
      return;
    }

    // If reducing maxSeats, validate it won't break existing subscriptions
    if (
      parsed.data.maxSeats !== undefined &&
      parsed.data.maxSeats < plan.maxSeats
    ) {
      const maxActiveSeats = await prisma.subscription.aggregate({
        where: { planId, status: { in: ["ACTIVE", "TRIALING"] } },
        _max: { seatCount: true },
      });
      const currentMax = maxActiveSeats._max?.seatCount ?? 0;
      if (parsed.data.maxSeats < currentMax) {
        res.status(400).json({
          error: `Cannot reduce maxSeats below ${currentMax} — an active subscriber is using that many seats.`,
        });
        return;
      }
    }

    const updated = await prisma.plan.update({
      where: { id: planId },
      data: parsed.data as any,
    });

    res.json({ message: "Plan updated", plan: updated });
  } catch (error) {
    console.error("Admin updatePlan error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

const createPlanSchema = z.object({
  name: z.string().min(1, "Plan name is required"),
  slug: z.string().min(1, "Plan slug is required").toLowerCase(),
  maxSeats: z.number().int().positive("maxSeats must be positive"),
  pricePerSeatCents: z.number().int().min(0, "pricePerSeatCents must be >= 0"),
  stripePriceId: z
    .string()
    .min(1, "stripePriceId is required")
    .nullable()
    .optional(),
  features: z.record(z.any()).default({}),
  trialDays: z.number().int().min(0).default(14),
  isActive: z.boolean().default(true),
});

/**
 * POST /api/admin/plans
 * Create a new plan.
 */
export async function createPlan(req: Request, res: Response): Promise<void> {
  try {
    const parsed = createPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    // Check if slug already exists
    const existing = await prisma.plan.findUnique({
      where: { slug: parsed.data.slug },
    });
    if (existing) {
      res.status(409).json({ error: "Plan slug already exists" });
      return;
    }

    const plan = await prisma.plan.create({
      data: {
        name: parsed.data.name,
        slug: parsed.data.slug,
        maxSeats: parsed.data.maxSeats,
        pricePerSeatCents: parsed.data.pricePerSeatCents,
        stripePriceId: parsed.data.stripePriceId,
        features: parsed.data.features,
        trialDays: parsed.data.trialDays,
        isActive: parsed.data.isActive,
      },
    });

    res.status(201).json({ message: "Plan created", plan });
  } catch (error) {
    console.error("Admin createPlan error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * DELETE /api/admin/plans/:planId
 * Archive a plan (soft delete — set isActive to false).
 * Cannot delete a plan that has active subscriptions.
 */
export async function archivePlan(req: Request, res: Response): Promise<void> {
  try {
    const planId = req.params.planId as string;

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      res.status(404).json({ error: "Plan not found" });
      return;
    }

    // Check for active subscriptions
    const activeCount = await prisma.subscription.count({
      where: {
        planId,
        status: { in: ["ACTIVE", "TRIALING"] },
      },
    });

    if (activeCount > 0) {
      res.status(409).json({
        error: `Cannot archive plan with ${activeCount} active subscription(s). Cancel them first.`,
      });
      return;
    }

    const archived = await prisma.plan.update({
      where: { id: planId },
      data: { isActive: false },
    });

    res.json({ message: "Plan archived", plan: archived });
  } catch (error) {
    console.error("Admin archivePlan error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}
