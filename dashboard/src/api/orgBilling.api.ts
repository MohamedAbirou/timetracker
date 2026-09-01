import type { PlanItem } from "@/types";
import client from "./client";

export interface SubscriptionUpgrade {
  id: string;
  orgId: string;
  planId: string;
  plan: {
    name: string;
    slug: string;
    maxSeats: number;
    pricePerSeatCents: number;
  };
  seatCount: number;
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
}

/**
 * Upgrade or downgrade organization subscription plan
 * - Validates new plan exists and is active
 * - Validates seat count against plan maxSeats
 * - Handles Stripe proration automatically
 * - Syncs updated subscription to database
 *
 * Requires: membership + OWNER role
 */
export async function upgradeSubscriptionPlanApi(
  orgId: string,
  newPlanId: string,
  seatCount?: number,
) {
  const { data } = await client.post<{ subscription: SubscriptionUpgrade }>(
    `/org-billing/${orgId}/upgrade-plan`,
    { newPlanId, seatCount },
  );
  return data.subscription;
}

/**
 * Adjust the number of licensed seats in current subscription
 * - Validates seat count against plan maxSeats
 * - Validates against active membership count
 * - Updates Stripe subscription quantity
 * - Handles proration for mid-period changes
 *
 * Requires: membership + OWNER role
 */
export async function updateSeatCountApi(orgId: string, seatCount: number) {
  const { data } = await client.post<{ subscription: SubscriptionUpgrade }>(
    `/org-billing/${orgId}/manage-seats`,
    { seatCount },
  );
  return data.subscription;
}

/**
 * Cancel organization subscription at end of billing period
 * - Sets cancel_at_period_end = true in Stripe
 * - Allows graceful cancellation without losing data
 * - Subscription remains active until period end
 * - Customers can reactivate before period end
 *
 * Requires: membership + OWNER role
 */
export async function cancelSubscriptionApi(orgId: string) {
  const { data } = await client.post<{ subscription: SubscriptionUpgrade }>(
    `/org-billing/${orgId}/cancel-subscription`,
  );
  return data.subscription;
}

/**
 * Get available plans for upgrade/downgrade
 * - Returns only active plans
 * - Includes pricing and features
 * - Sorted by price ascending
 */
export async function listPlansForUpgradeApi() {
  const { data } = await client.get<{ plans: PlanItem[] }>("/billing/plans");
  return data.plans;
}
