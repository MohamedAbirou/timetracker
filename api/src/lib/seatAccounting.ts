import {
  OrgRole,
  type Plan,
  type PrismaClient,
  type Subscription,
} from "@prisma/client";
import prisma from "./prisma";

type PrismaLike =
  | PrismaClient
  | Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export const SEAT_CONSUMING_ROLES: OrgRole[] = ["MEMBER", "MANAGER"];

export function isSeatConsumingRole(role: OrgRole | null | undefined): boolean {
  return !!role && SEAT_CONSUMING_ROLES.includes(role);
}

export async function countUsedSeats(
  orgId: string,
  db: PrismaLike = prisma,
): Promise<number> {
  return db.membership.count({
    where: {
      orgId,
      isActive: true,
      role: { in: SEAT_CONSUMING_ROLES },
    },
  });
}

export function validateSeatCountForPaidPlan({
  plan,
  requestedSeatCount,
  usedSeats,
}: {
  plan: Pick<Plan, "name" | "maxSeats">;
  requestedSeatCount: number | undefined;
  usedSeats: number;
}): { seatCount: number } | { message: string; status: number } {
  if (usedSeats > plan.maxSeats) {
    return {
      status: 409,
      message: `${plan.name} supports up to ${plan.maxSeats} seats, but this organization already has ${usedSeats} seat-consuming users. Upgrade to a larger plan or reduce seats first.`,
    };
  }

  if (!requestedSeatCount || !Number.isInteger(requestedSeatCount)) {
    return {
      status: 400,
      message: "Please choose how many paid seats you need.",
    };
  }

  const minimumSeatCount = Math.max(1, usedSeats);

  if (requestedSeatCount < minimumSeatCount) {
    return {
      status: 400,
      message: `This organization already has ${usedSeats} seat-consuming users, so you need at least ${minimumSeatCount} paid seats.`,
    };
  }

  if (requestedSeatCount > plan.maxSeats) {
    return {
      status: 400,
      message: `${plan.name} supports up to ${plan.maxSeats} seats.`,
    };
  }

  return { seatCount: requestedSeatCount };
}

export function hasStripeManagedSubscription(
  subscription: Pick<Subscription, "status" | "stripeSubscriptionId"> | null,
): boolean {
  return !!(
    subscription?.stripeSubscriptionId &&
    ["ACTIVE", "TRIALING"].includes(subscription.status)
  );
}
