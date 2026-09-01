import client from "./client";

// ── Stats ────────────────────────────────────────────────────

export interface AdminStats {
  totalOrgs: number;
  activeSubscriptions: number;
  trialingSubscriptions: number;
  mrr: number;
  newOrgsLast30Days: number;
}

// ── Organization list item ────────────────────────────────────

export interface AdminOrgListItem {
  id: string;
  name: string;
  crmCompanyId?: number | null;
  orgType: "crm" | "subscriber";
  createdAt: string;
  memberCount: number;
  timezone: string;
  subscription: {
    status: string;
    planName: string | null;
    planSlug: string | null;
    seatCount: number;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
  } | null;
}

// ── Subscription list item ────────────────────────────────────

export interface AdminSubscriptionItem {
  id: string;
  orgId: string;
  orgName: string;
  status: string;
  planName: string | null;
  planSlug: string | null;
  seatCount: number;
  usedSeats: number;
  pricePerSeatCents: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
}

// ── Plan ─────────────────────────────────────────────────────

export interface AdminPlan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  pricePerSeatCents: number;
  maxSeats: number | null;
  features: {
    list: string[];
  };
  isActive: boolean;
  activeSubscriptions: number;
  createdAt: string;
}

// ── API ──────────────────────────────────────────────────────

async function getStats(): Promise<AdminStats> {
  const { data } = await client.get("/admin/stats");
  return data;
}

async function listOrganizations(params?: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}): Promise<{
  organizations: AdminOrgListItem[];
  total: number;
  page: number;
  pages: number;
}> {
  const { data } = await client.get("/admin/organizations", { params });
  return data;
}

async function getOrganization(orgId: string): Promise<any> {
  const { data } = await client.get(`/admin/organizations/${orgId}`);
  return data;
}

async function listSubscriptions(params?: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<{
  subscriptions: AdminSubscriptionItem[];
  total: number;
  page: number;
  pages: number;
}> {
  const { data } = await client.get("/admin/subscriptions", { params });
  return data;
}

async function listPlans(): Promise<{ plans: AdminPlan[] }> {
  const { data } = await client.get("/admin/plans");
  return data;
}

async function updatePlan(
  planId: string,
  body: Partial<
    Pick<
      AdminPlan,
      | "name"
      | "description"
      | "pricePerSeatCents"
      | "maxSeats"
      | "features"
      | "isActive"
    >
  >,
): Promise<{ plan: AdminPlan }> {
  const { data } = await client.patch(`/admin/plans/${planId}`, body);
  return data;
}

export const adminApi = {
  getStats,
  listOrganizations,
  getOrganization,
  listSubscriptions,
  listPlans,
  updatePlan,
};
