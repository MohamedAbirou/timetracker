import type { Organization, Member } from "@/types";
import client from "./client";

export interface OrgSettings {
  id: string;
  name: string;
  timezone: string;
  logoUrl?: string;
  createdAt: string;
}

export interface BillingStatus {
  id: string;
  orgId: string;
  planId: string;
  plan: {
    name: string;
    slug: string;
    maxSeats: number;
    pricePerSeatCents: number;
    stripePriceId?: string;
    trialDays: number;
    features?: Record<string, unknown>;
  };
  seatCount: number;
  status: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELED";
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd?: boolean;
  monthlyRecurringRevenue: number;
  createdAt: string;
}

/**
 * Get organization settings (name, timezone, logo, creation date)
 * Requires: membership + OWNER or ADMIN role
 */
export async function getOrgSettingsApi(orgId: string) {
  const { data } = await client.get<{ settings: OrgSettings }>(
    `/org-dashboard/${orgId}/settings`,
  );
  return data.settings;
}

/**
 * Update organization settings (name, timezone, logo)
 * Requires: membership + OWNER role
 */
export async function updateOrgSettingsApi(
  orgId: string,
  updates: Partial<Pick<OrgSettings, "name" | "timezone" | "logoUrl">>,
) {
  const { data } = await client.patch<{ settings: OrgSettings }>(
    `/org-dashboard/${orgId}/settings`,
    updates,
  );
  return data.settings;
}

/**
 * List all members in the organization
 * Requires: membership + OWNER or ADMIN role
 */
export async function listOrgMembersApi(orgId: string) {
  const { data } = await client.get<{ members: Member[] }>(
    `/org-dashboard/${orgId}/members`,
  );
  return data.members;
}

/**
 * Get organization billing and subscription status
 * Requires: membership + OWNER or ADMIN role
 */
export async function getOrgBillingStatusApi(orgId: string) {
  const { data } = await client.get<{ billing: BillingStatus }>(
    `/org-dashboard/${orgId}/billing`,
  );
  return data.billing;
}
