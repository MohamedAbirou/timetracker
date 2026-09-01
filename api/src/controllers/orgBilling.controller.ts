/**
 * Organization Subscription Lifecycle Controller
 *
 * Handles org owner operations for managing subscriptions:
 * - view current subscription status
 * - upgrade or downgrade plan
 * - manage seat count
 * - handle cancellation
 */

import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { getStripe } from "../lib/stripe";
import { z } from "zod";

const upgradePlanSchema = z.object({
  newPlanId: z.string().min(1, "newPlanId is required"),
  seatCount: z.number().int().positive().optional(),
});

/**
 * POST /api/org-billing/:orgId/upgrade-plan
 * Upgrade or downgrade org subscription to a different plan.
 * Org owner only.
 */
export async function upgradeSubscriptionPlan(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId =
      typeof req.params.orgId === "string"
        ? req.params.orgId
        : req.params.orgId?.[0];
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    const parsed = upgradePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    // Verify org ownership
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive || membership.role !== "OWNER") {
      res
        .status(403)
        .json({ message: "Only org owner can upgrade subscription" });
      return;
    }

    // Get current subscription
    const currentSubscription = await prisma.subscription.findUnique({
      where: { orgId },
      include: { plan: true },
    });

    if (!currentSubscription) {
      res.status(404).json({ message: "No active subscription found" });
      return;
    }

    // Get new plan
    const newPlan = await prisma.plan.findUnique({
      where: { id: parsed.data.newPlanId },
    });

    if (!newPlan || !newPlan.isActive) {
      res.status(404).json({ message: "Target plan not found or inactive" });
      return;
    }

    // Cannot upgrade/downgrade to the same plan
    if (newPlan.id === currentSubscription.planId) {
      res.status(400).json({ message: "Already subscribed to this plan" });
      return;
    }

    // If moving from free to paid or changing paid plan, require Stripe
    const currentPriceCents = currentSubscription.plan.pricePerSeatCents;
    const newPriceCents = newPlan.pricePerSeatCents;
    const movingToFree = newPriceCents === 0;
    const movingFromFree = currentPriceCents === 0;

    if (!movingToFree && !currentSubscription.stripeSubscriptionId) {
      res.status(400).json({
        message:
          "Cannot upgrade to paid plan without a Stripe subscription. Use /checkout endpoint.",
      });
      return;
    }

    // Validate seat count
    const activeMemberCount = await prisma.membership.count({
      where: { orgId, isActive: true },
    });

    const requestedSeats =
      parsed.data.seatCount || currentSubscription.seatCount;
    if (requestedSeats < activeMemberCount) {
      res.status(400).json({
        message: `Cannot reduce seats below ${activeMemberCount} active members`,
      });
      return;
    }

    if (requestedSeats > newPlan.maxSeats) {
      res.status(400).json({
        message: `Plan ${newPlan.name} supports max ${newPlan.maxSeats} seats`,
      });
      return;
    }

    // Handle upgrade/downgrade via Stripe
    if (!movingToFree && currentSubscription.stripeSubscriptionId) {
      const stripeSubscription = await getStripe().subscriptions.retrieve(
        currentSubscription.stripeSubscriptionId,
      );

      // Update subscription in Stripe
      await getStripe().subscriptions.update(
        currentSubscription.stripeSubscriptionId,
        {
          items: [
            {
              id: stripeSubscription.items.data[0]!.id,
              price: newPlan.stripePriceId!,
              quantity: requestedSeats,
            },
          ],
          proration_behavior: "create_prorations",
        },
      );
    }

    // Update DB subscription
    const updated = await prisma.subscription.update({
      where: { orgId },
      data: {
        planId: newPlan.id,
        seatCount: requestedSeats,
      },
      include: { plan: true },
    });

    res.json({
      message: "Subscription updated",
      subscription: {
        orgId: updated.orgId,
        planName: updated.plan.name,
        planSlug: updated.plan.slug,
        status: updated.status,
        seatCount: updated.seatCount,
        maxSeats: updated.plan.maxSeats,
        currentPeriodEnd: updated.currentPeriodEnd,
      },
    });
  } catch (error) {
    console.error("Upgrade subscription error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/org-billing/:orgId/manage-seats
 * Update seat count for current subscription.
 * Org owner only.
 */
export async function updateSeatCount(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId =
      typeof req.params.orgId === "string"
        ? req.params.orgId
        : req.params.orgId?.[0];
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    const { seatCount } = req.body;
    if (typeof seatCount !== "number" || seatCount < 1) {
      res.status(400).json({ message: "seatCount must be a positive number" });
      return;
    }

    // Verify org ownership
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive || membership.role !== "OWNER") {
      res.status(403).json({ message: "Only org owner can manage seats" });
      return;
    }

    const subscription = await prisma.subscription.findUnique({
      where: { orgId },
      include: { plan: true },
    });

    if (!subscription) {
      res.status(404).json({ message: "No active subscription found" });
      return;
    }

    // Validate seat count
    if (seatCount > subscription.plan.maxSeats) {
      res.status(400).json({
        message: `Plan ${subscription.plan.name} supports max ${subscription.plan.maxSeats} seats`,
      });
      return;
    }

    const activeMemberCount = await prisma.membership.count({
      where: { orgId, isActive: true },
    });

    if (seatCount < activeMemberCount) {
      res.status(400).json({
        message: `Cannot reduce seats below ${activeMemberCount} active members`,
      });
      return;
    }

    // Update Stripe if needed
    if (
      subscription.stripeSubscriptionId &&
      subscription.plan.pricePerSeatCents > 0
    ) {
      const stripeSubscription = await getStripe().subscriptions.retrieve(
        subscription.stripeSubscriptionId,
      );

      await getStripe().subscriptions.update(
        subscription.stripeSubscriptionId,
        {
          items: [
            {
              id: stripeSubscription.items.data[0]!.id,
              quantity: seatCount,
            },
          ],
          proration_behavior: "create_prorations",
        },
      );
    }

    const updated = await prisma.subscription.update({
      where: { orgId },
      data: { seatCount },
      include: { plan: true },
    });

    res.json({
      message: "Seat count updated",
      subscription: {
        orgId: updated.orgId,
        planName: updated.plan.name,
        seatCount: updated.seatCount,
        maxSeats: updated.plan.maxSeats,
      },
    });
  } catch (error) {
    console.error("Update seat count error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/org-billing/:orgId/cancel-subscription
 * Cancel subscription at end of billing period.
 * Org owner only.
 */
export async function cancelSubscription(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId =
      typeof req.params.orgId === "string"
        ? req.params.orgId
        : req.params.orgId?.[0];
    if (!orgId) {
      res.status(400).json({ message: "orgId is required" });
      return;
    }

    // Verify org ownership
    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
    });

    if (!membership || !membership.isActive || membership.role !== "OWNER") {
      res
        .status(403)
        .json({ message: "Only org owner can cancel subscription" });
      return;
    }

    const subscription = await prisma.subscription.findUnique({
      where: { orgId },
    });

    if (!subscription) {
      res.status(404).json({ message: "No active subscription found" });
      return;
    }

    // Update Stripe if needed
    if (subscription.stripeSubscriptionId) {
      await getStripe().subscriptions.update(
        subscription.stripeSubscriptionId,
        { cancel_at_period_end: true },
      );
    }

    const updated = await prisma.subscription.update({
      where: { orgId },
      data: { cancelAtPeriodEnd: true },
    });

    res.json({
      message: "Subscription marked for cancellation at period end",
      cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
      currentPeriodEnd: updated.currentPeriodEnd,
    });
  } catch (error) {
    console.error("Cancel subscription error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
