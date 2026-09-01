import type { PlanItem, SubscriptionInfo } from "@/types";
import client from "./client";

export async function listPlansApi() {
  const { data } = await client.get<{ plans: PlanItem[] }>("/billing/plans");
  return data.plans;
}

export async function getSubscriptionApi() {
  const { data } = await client.get<{ subscription: SubscriptionInfo | null }>(
    "/billing/subscription",
  );
  return data.subscription;
}

export async function createCheckoutApi(planId: string, seatCount?: number) {
  const { data } = await client.post<{ url: string }>("/billing/checkout", {
    planId,
    seatCount,
  });
  return data;
}

export async function createPortalApi() {
  const { data } = await client.post<{ url: string }>("/billing/portal");
  return data;
}

export async function finalizeCheckoutApi(sessionId: string) {
  const { data } = await client.post<{ message: string; orgId: string }>(
    "/billing/checkout/complete",
    { sessionId },
  );
  return data;
}

export async function finalizeOnboardingCheckoutApi(sessionId: string) {
  const { data } = await client.post<{ message: string }>(
    "/billing/checkout/onboarding-complete",
    { sessionId },
  );
  return data;
}
