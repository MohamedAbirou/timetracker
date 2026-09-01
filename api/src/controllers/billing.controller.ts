import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { getStripe } from "../lib/stripe";
import { sendPasswordSetEmail } from "../lib/email";
import { env } from "../config/env";
import { getFeatureFlags } from "../middleware/planGuard";
import {
  countUsedSeats,
  hasStripeManagedSubscription,
  validateSeatCountForPaidPlan,
} from "../lib/seatAccounting";
import { z } from "zod";

const finalizeCheckoutSchema = z.object({
  sessionId: z.string().min(1, "sessionId is required"),
});

const RECENT_PASSWORD_TOKEN_WINDOW_MS = 10 * 60 * 1000;

async function sendOnboardingPasswordEmailIfNeeded({
  userId,
  email,
  orgName,
}: {
  userId: number;
  email: string;
  orgName: string;
}): Promise<void> {
  const existingRecentToken = await prisma.passwordSetToken.findFirst({
    where: {
      userId,
      usedAt: null,
      expiresAt: { gt: new Date() },
      createdAt: {
        gte: new Date(Date.now() - RECENT_PASSWORD_TOKEN_WINDOW_MS),
      },
    },
    select: { token: true },
    orderBy: { createdAt: "desc" },
  });

  if (existingRecentToken) {
    return;
  }

  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const pst = await prisma.passwordSetToken.create({
    data: { userId, expiresAt },
  });

  const setPasswordUrl = `${env.APP_URL}/set-password/${pst.token}`;
  await sendPasswordSetEmail(email, orgName, setPasswordUrl);
}

function mapStripeSubscriptionStatus(
  status: string | undefined,
): "ACTIVE" | "PAST_DUE" | "CANCELED" | "INCOMPLETE" {
  switch (status) {
    case "active":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
      return "PAST_DUE";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    case "incomplete":
      return "INCOMPLETE";
    default:
      return "INCOMPLETE";
  }
}

async function reconcileCheckoutSession({
  sessionId,
  sendOnboardingEmail,
}: {
  sessionId: string;
  sendOnboardingEmail: boolean;
}): Promise<{ orgId: string; planId: string }> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  const orgId = session.metadata?.orgId;
  const planId = session.metadata?.planId;
  const flow = session.metadata?.flow as string | undefined;
  const userId = session.metadata?.userId
    ? parseInt(session.metadata.userId, 10)
    : undefined;
  const fallbackSeatCount = parseInt(session.metadata?.seatCount || "1", 10);

  if (!orgId || !planId) {
    throw new Error("Checkout session is missing org or plan metadata");
  }

  const stripeSubscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  if (!stripeSubscriptionId) {
    throw new Error("Checkout session is missing a subscription id");
  }

  const stripeSubscription = (await getStripe().subscriptions.retrieve(
    stripeSubscriptionId,
  )) as any;

  const currentPeriodStart = stripeSubscription.current_period_start
    ? new Date(stripeSubscription.current_period_start * 1000)
    : new Date();
  const currentPeriodEnd = stripeSubscription.current_period_end
    ? new Date(stripeSubscription.current_period_end * 1000)
    : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const seatCount =
    stripeSubscription.items?.data?.[0]?.quantity ?? fallbackSeatCount;
  const stripeCustomerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;

  await prisma.$transaction(async (tx) => {
    await tx.subscription.upsert({
      where: { orgId },
      create: {
        orgId,
        planId,
        stripeSubscriptionId,
        status: mapStripeSubscriptionStatus(stripeSubscription.status),
        currentPeriodStart,
        currentPeriodEnd,
        seatCount,
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end || false,
      },
      update: {
        planId,
        stripeSubscriptionId,
        status: mapStripeSubscriptionStatus(stripeSubscription.status),
        currentPeriodStart,
        currentPeriodEnd,
        seatCount,
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end || false,
      },
    });

    if (stripeCustomerId) {
      await tx.organization.update({
        where: { id: orgId },
        data: { stripeCustomerId },
      });
    }
  });

  if (
    sendOnboardingEmail &&
    flow === "onboarding" &&
    userId &&
    !isNaN(userId)
  ) {
    const user = await prisma.localUser.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true },
    });

    if (user && org) {
      await sendOnboardingPasswordEmailIfNeeded({
        userId,
        email: user.email,
        orgName: org.name,
      });
    }
  }

  return { orgId, planId };
}

/**
 * POST /api/billing/checkout
 * Create a Stripe Checkout session for the organization.
 */
export async function createCheckout(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.orgId!;
    const requestedSeatCount =
      typeof req.body?.seatCount === "number"
        ? req.body.seatCount
        : typeof req.body?.seatCount === "string"
          ? Number.parseInt(req.body.seatCount, 10)
          : undefined;
    const { planId } = req.body;

    if (!planId) {
      res.status(400).json({ message: "planId is required" });
      return;
    }

    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      res.status(404).json({ message: "Plan not found" });
      return;
    }

    if (plan.pricePerSeatCents === 0) {
      res.status(400).json({
        message:
          "Starter does not use Stripe checkout. Choose a paid plan to continue.",
      });
      return;
    }

    // Check for existing active subscription
    const existing = await prisma.subscription.findUnique({
      where: { orgId },
    });
    if (hasStripeManagedSubscription(existing)) {
      res.status(400).json({
        message:
          "Organization already has an active subscription. Use the billing portal to manage it.",
      });
      return;
    }

    const usedSeats = await countUsedSeats(orgId, prisma);
    const seatValidation = validateSeatCountForPaidPlan({
      plan,
      requestedSeatCount,
      usedSeats,
    });
    if ("message" in seatValidation) {
      res
        .status(seatValidation.status)
        .json({ message: seatValidation.message });
      return;
    }
    const seatCount = seatValidation.seatCount;

    // Get or create Stripe customer
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }

    let customerId = org.stripeCustomerId;
    if (!customerId) {
      const customer = await getStripe().customers.create({
        name: org.name,
        metadata: { orgId: org.id },
      });
      customerId = customer.id;
      await prisma.organization.update({
        where: { id: orgId },
        data: { stripeCustomerId: customerId },
      });
    }

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [
        {
          price: plan.stripePriceId!,
          quantity: seatCount,
        },
      ],
      subscription_data: {
        metadata: { orgId, planId: plan.id, flow: "upgrade" },
      },
      success_url: `${env.APP_URL}/settings?tab=billing&success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_URL}/settings?tab=billing&canceled=true`,
      metadata: {
        orgId,
        planId: plan.id,
        seatCount: String(seatCount),
        flow: "upgrade",
      },
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error("Create checkout error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/billing/subscription
 * Get the current organization's subscription status.
 */
export async function getSubscription(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.orgId!;

    const subscription = await prisma.subscription.findUnique({
      where: { orgId },
      include: {
        plan: {
          select: {
            name: true,
            slug: true,
            maxSeats: true,
            pricePerSeatCents: true,
            features: true,
          },
        },
      },
    });

    if (!subscription) {
      res.json({ subscription: null, message: "No active subscription" });
      return;
    }

    const [memberCount, featureFlags] = await Promise.all([
      countUsedSeats(orgId, prisma),
      getFeatureFlags(orgId),
    ]);

    res.json({
      subscription: {
        id: subscription.id,
        planId: subscription.planId,
        status: subscription.status,
        plan: subscription.plan,
        seatCount: subscription.seatCount,
        usedSeats: memberCount,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        featureFlags,
      },
    });
  } catch (error) {
    console.error("Get subscription error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/billing/portal
 * Create a Stripe Customer Portal session for managing billing.
 */
export async function createPortal(req: Request, res: Response): Promise<void> {
  try {
    const orgId = req.orgId!;

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        subscription: {
          include: {
            plan: { select: { name: true, pricePerSeatCents: true } },
          },
        },
      },
    });
    if (org?.subscription && org.subscription.plan.pricePerSeatCents === 0) {
      res.status(400).json({
        message:
          "Starter organizations upgrade from the plan picker. Billing portal is only available for paid plans.",
      });
      return;
    }

    if (!org?.stripeCustomerId) {
      res
        .status(400)
        .json({ message: "No billing account found for this organization" });
      return;
    }

    const session = await getStripe().billingPortal.sessions.create({
      customer: org.stripeCustomerId,
      return_url: `${env.APP_URL}/settings?tab=billing`,
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error("Create portal error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * GET /api/billing/plans
 * List available plans.
 */
export async function listPlans(_req: Request, res: Response): Promise<void> {
  try {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { pricePerSeatCents: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        maxSeats: true,
        pricePerSeatCents: true,
        features: true,
        trialDays: true,
      },
    });

    res.json({ plans });
  } catch (error) {
    console.error("List plans error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}

/**
 * POST /api/billing/checkout/complete
 * Reconcile a Stripe checkout session after redirect.
 */
export async function completeCheckoutSession(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const parsed = finalizeCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { sessionId } = parsed.data;
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    const orgId = session.metadata?.orgId;

    if (!orgId) {
      res
        .status(400)
        .json({ message: "Checkout session is missing organization metadata" });
      return;
    }

    const membership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: req.user!.id, orgId } },
      select: { role: true, isActive: true },
    });

    if (!membership?.isActive) {
      res.status(403).json({
        message: "You do not have access to finalize this checkout session",
      });
      return;
    }

    await reconcileCheckoutSession({ sessionId, sendOnboardingEmail: false });

    res.json({ message: "Checkout finalized", orgId });
  } catch (error) {
    console.error("Finalize checkout error:", error);
    res.status(500).json({ message: "Failed to finalize checkout session" });
  }
}

/**
 * POST /api/billing/checkout/onboarding-complete
 * Public reconciliation for paid onboarding after Stripe redirects back.
 */
export async function completeOnboardingCheckoutSession(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const parsed = finalizeCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ message: "Validation error", errors: parsed.error.flatten() });
      return;
    }

    const { sessionId } = parsed.data;
    const session = await getStripe().checkout.sessions.retrieve(sessionId);

    if (session.metadata?.flow !== "onboarding") {
      res.status(400).json({
        message: "This checkout session is not an onboarding session",
      });
      return;
    }

    await reconcileCheckoutSession({ sessionId, sendOnboardingEmail: true });

    res.json({ message: "Onboarding checkout finalized" });
  } catch (error) {
    console.error("Finalize onboarding checkout error:", error);
    res.status(500).json({
      message: "Failed to finalize onboarding checkout",
    });
  }
}

/**
 * POST /api/billing/webhook
 * Handle Stripe webhook events. No JWT auth — uses Stripe signature verification.
 */
export async function handleWebhook(
  req: Request,
  res: Response,
): Promise<void> {
  const sig = req.headers["stripe-signature"] as string;

  if (!sig) {
    res.status(400).json({ message: "Missing stripe-signature header" });
    return;
  }

  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      sig,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err: any) {
    console.error("Webhook signature verification failed:", err.message);
    res.status(400).json({ message: "Invalid signature" });
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as any;
        await reconcileCheckoutSession({
          sessionId: session.id,
          sendOnboardingEmail: true,
        });

        break;
      }

      case "invoice.paid":
      case "invoice.payment_succeeded": {
        const invoice = event.data.object as any;
        const subId = invoice.subscription as string;

        await prisma.subscription.updateMany({
          where: { stripeSubscriptionId: subId },
          data: {
            status: "ACTIVE",
            currentPeriodStart: new Date(invoice.period_start * 1000),
            currentPeriodEnd: new Date(invoice.period_end * 1000),
          },
        });
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as any;
        const subId = invoice.subscription as string;

        await prisma.subscription.updateMany({
          where: { stripeSubscriptionId: subId },
          data: { status: "PAST_DUE" },
        });
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as any;
        const subId = sub.id as string;

        const statusMap: Record<string, string> = {
          active: "ACTIVE",
          past_due: "PAST_DUE",
          canceled: "CANCELED",
          trialing: "TRIALING",
          incomplete: "INCOMPLETE",
        };

        await prisma.subscription.updateMany({
          where: { stripeSubscriptionId: subId },
          data: {
            status: (statusMap[sub.status] || "ACTIVE") as any,
            seatCount: sub.items?.data?.[0]?.quantity || undefined,
            cancelAtPeriodEnd: sub.cancel_at_period_end || false,
            currentPeriodStart: new Date(sub.current_period_start * 1000),
            currentPeriodEnd: new Date(sub.current_period_end * 1000),
          },
        });
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as any;
        await prisma.subscription.updateMany({
          where: { stripeSubscriptionId: sub.id },
          data: { status: "CANCELED" },
        });
        break;
      }

      default:
        // Unhandled event type — log but don't error
        console.log(`Unhandled Stripe event: ${event.type}`);
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Webhook handler error:", error);
    res.status(500).json({ message: "Webhook processing error" });
  }
}
