import { NextFunction, Request, Response } from "express";
import prisma from "../lib/prisma";
import { countUsedSeats } from "../lib/seatAccounting";

/**
 * Seat guard middleware — prevents adding members beyond subscription seat limit.
 * Use on invitation creation and member addition endpoints.
 * Must be used AFTER authMiddleware + requireOrg.
 */
export async function seatGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.orgId) {
    res.status(400).json({ message: "Organization context required" });
    return;
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { orgId: req.orgId },
      include: { plan: true },
    });

    // If no subscription, allow (trial/free period — enforce later)
    if (!subscription) {
      next();
      return;
    }

    // If subscription is not active or trialing, block
    if (!["ACTIVE", "TRIALING"].includes(subscription.status)) {
      res.status(402).json({
        message: "Subscription inactive. Please update your billing.",
      });
      return;
    }

    // Count current active members
    const memberCount = await countUsedSeats(req.orgId, prisma);

    if (memberCount >= subscription.seatCount) {
      res.status(402).json({
        message: `Seat limit reached (${subscription.seatCount}). Upgrade your plan to add more members.`,
        currentSeats: memberCount,
        maxSeats: subscription.seatCount,
      });
      return;
    }

    next();
  } catch (err) {
    console.error("Seat guard error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
}
