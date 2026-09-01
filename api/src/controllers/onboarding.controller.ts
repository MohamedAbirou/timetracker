import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { getStripe } from "../lib/stripe";
import { sendPasswordSetEmail } from "../lib/email";
import { env } from "../config/env";

// ── Helpers ───────────────────────────────────────────────────────────────────

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ── Controllers ───────────────────────────────────────────────────────────────

/**
 * GET /api/auth/check-org-name?name=...
 * Public — returns { available: boolean }.
 */
export async function checkOrgName(req: Request, res: Response): Promise<void> {
  const { name } = req.query;

  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ message: "name query parameter is required" });
    return;
  }

  const existing = await prisma.organization.findFirst({
    where: { name: { equals: name.trim(), mode: "insensitive" } },
    select: { id: true },
  });

  res.json({ available: !existing });
}

/**
 * POST /api/auth/onboard
 * Public — creates user + org + subscription (free) or Stripe checkout (paid).
 *
 * Body: { fullName, orgName, email, teamSize, planId }
 *
 * Returns:
 *   { status: "verify_email", email }          — free plan
 *   { status: "checkout", checkoutUrl }        — paid plan
 */
export async function onboard(req: Request, res: Response): Promise<void> {
  try {
    const { fullName, orgName, email, teamSize, planId } = req.body;

    // ── Validation ──────────────────────────────────────────────────────────
    if (!fullName?.trim()) {
      res.status(400).json({ message: "Full name is required" });
      return;
    }
    if (!orgName?.trim()) {
      res.status(400).json({ message: "Organization name is required" });
      return;
    }
    if (!email?.trim() || !isValidEmail(email.trim())) {
      res.status(400).json({ message: "A valid email address is required" });
      return;
    }
    if (!teamSize?.trim()) {
      res.status(400).json({ message: "Team size is required" });
      return;
    }
    if (!planId?.trim()) {
      res.status(400).json({ message: "Please select a plan" });
      return;
    }

    const normalEmail = email.trim().toLowerCase();
    const normalName = orgName.trim();

    // ── Duplicate checks ────────────────────────────────────────────────────
    const existingUser = await prisma.localUser.findUnique({
      where: { email: normalEmail },
      select: { id: true },
    });
    if (existingUser) {
      res.status(409).json({
        message: "An account with this email already exists, please log in",
      });
      return;
    }

    const existingOrg = await prisma.organization.findFirst({
      where: { name: { equals: normalName, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingOrg) {
      res.status(409).json({
        message:
          "An organization with this name already exists, please choose a different name",
      });
      return;
    }

    // ── Fetch plan ──────────────────────────────────────────────────────────
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      res.status(404).json({ message: "Selected plan not found" });
      return;
    }

    // ── Create user + org + membership in a transaction ──────────────────────

    const { user, org } = await prisma.$transaction(async (tx) => {
      const user = await tx.localUser.create({
        data: {
          email: normalEmail,
          fullName: fullName.trim(),
          passwordHash: null,
          emailVerified: false,
        },
      });

      const org = await tx.organization.create({
        data: {
          name: normalName,
          onboardingData: { teamSize },
        },
      });

      await tx.membership.create({
        data: {
          userId: user.id,
          orgId: org.id,
          role: "OWNER",
        },
      });

      return { user, org };
    });

    // ── Free plan ────────────────────────────────────────────────────────────
    if (plan.pricePerSeatCents === 0) {
      const now = new Date();
      const farFuture = new Date(now);
      farFuture.setFullYear(farFuture.getFullYear() + 100);

      // Create free subscription
      await prisma.subscription.create({
        data: {
          orgId: org.id,
          planId: plan.id,
          stripeSubscriptionId: null,
          status: "ACTIVE",
          currentPeriodStart: now,
          currentPeriodEnd: farFuture,
          seatCount: plan.maxSeats,
        },
      });

      // Create password-set token (48h expiry)
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const pst = await prisma.passwordSetToken.create({
        data: { userId: user.id, expiresAt },
      });

      const setPasswordUrl = `${env.APP_URL}/set-password/${pst.token}`;
      await sendPasswordSetEmail(normalEmail, org.name, setPasswordUrl);

      res.status(201).json({ status: "verify_email", email: normalEmail });
      return;
    }

    // ── Paid plan — create Stripe checkout ──────────────────────────────────
    if (!plan.stripePriceId) {
      res
        .status(500)
        .json({ message: "Plan configuration error: missing Stripe price ID" });
      return;
    }

    // Get or create Stripe customer
    let customerId: string;
    const stripeCustomer = await getStripe().customers.create({
      email: normalEmail,
      name: fullName.trim(),
      metadata: { orgId: org.id },
    });
    customerId = stripeCustomer.id;

    await prisma.organization.update({
      where: { id: org.id },
      data: { stripeCustomerId: customerId },
    });

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [
        {
          price: plan.stripePriceId,
          quantity: 5,
        },
      ],
      subscription_data: {
        metadata: { orgId: org.id, planId: plan.id },
      },
      success_url: `${env.APP_URL}/onboarding/payment-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_URL}/onboarding?step=1&cancelled=true`,
      metadata: {
        orgId: org.id,
        planId: plan.id,
        userId: String(user.id),
        flow: "onboarding",
      },
    });

    res.status(201).json({
      status: "checkout",
      checkoutUrl: session.url,
    });
  } catch (error) {
    console.error("Onboard error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}
