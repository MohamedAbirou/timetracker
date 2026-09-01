import { adminApi } from "@/api/admin.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Building2,
  CreditCard,
  DollarSign,
  TrendingUp,
} from "lucide-react";
import { Navigate, Link } from "react-router-dom";

function StatCard({
  label,
  value,
  icon: Icon,
  sub,
  color = "brand",
}: {
  label: string;
  value: string | number;
  icon: any;
  sub?: string;
  color?: "brand" | "green" | "amber" | "blue";
}) {
  const colors = {
    brand: "bg-brand-primary/10 text-brand-primary",
    green: "bg-signal-success/10 text-signal-success",
    amber: "bg-amber-500/10 text-amber-500",
    blue: "bg-blue-500/10 text-blue-500",
  };

  return (
    <div className="rounded-xl border border-border bg-surface-card p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-text-muted">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-text-primary">
            {value}
          </p>
          {sub && <p className="mt-0.5 text-xs text-text-muted">{sub}</p>}
        </div>
        <div className={`rounded-lg p-2 ${colors[color]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export default function AdminOverviewPage() {
  const { isPlatformAdmin } = useAuthStore();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "stats"],
    queryFn: adminApi.getStats,
    refetchInterval: 30_000,
    enabled: isPlatformAdmin(),
  });

  const { data: orgsData, isLoading: orgsLoading } = useQuery({
    queryKey: ["admin", "orgs", { limit: 10 }],
    queryFn: () => adminApi.listOrganizations({ limit: 10, page: 1 }),
    enabled: isPlatformAdmin(),
  });

  // CRM_MEMBER users should not see the platform overview
  if (!isPlatformAdmin()) return <Navigate to="/admin/dashboard" replace />;

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
      </div>
    );
  }

  const stats = data!;
  const mrr = `$${(stats.mrr / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">
          Platform Overview
        </h1>
        <p className="text-sm text-text-muted">
          Real-time summary of all organizations and subscriptions.
        </p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Organizations"
          value={stats.totalOrgs}
          icon={Building2}
          sub={`+${stats.newOrgsLast30Days} last 30 days`}
          color="brand"
        />
        <StatCard
          label="Active Subscriptions"
          value={stats.activeSubscriptions}
          icon={CreditCard}
          color="green"
        />
        <StatCard
          label="Trialing"
          value={stats.trialingSubscriptions}
          icon={TrendingUp}
          color="amber"
        />
        <StatCard
          label="MRR"
          value={mrr}
          icon={DollarSign}
          sub="Active subscriptions only"
          color="blue"
        />
      </div>

      {/* Recent organizations */}
      <div className="rounded-xl border border-border bg-surface-card">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <h2 className="font-medium text-text-primary">
            Recent Organizations
          </h2>
          <Link
            to="/admin/organizations"
            className="flex items-center gap-1 text-sm text-brand-primary hover:underline"
          >
            View all
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="divide-y divide-border-subtle">
          {orgsLoading ? (
            <div className="flex h-24 items-center justify-center">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
            </div>
          ) : orgsData?.organizations?.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-text-muted">
              No organizations yet.
            </p>
          ) : (
            orgsData?.organizations?.map((org) => (
              <div
                key={org.id}
                className="flex items-center justify-between px-5 py-3"
              >
                <div>
                  <Link
                    to={`/admin/organizations/${org.id}`}
                    className="text-sm font-medium text-text-primary hover:text-brand-primary"
                  >
                    {org.name}
                  </Link>
                  <p className="text-xs text-text-muted">
                    {org.memberCount} member{org.memberCount !== 1 ? "s" : ""} ·{" "}
                    {org.subscription
                      ? (org.subscription.planName ?? org.subscription.status)
                      : "No subscription"}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    org.subscription?.status === "ACTIVE"
                      ? "bg-signal-success/10 text-signal-success"
                      : org.subscription?.status === "TRIALING"
                        ? "bg-amber-500/10 text-amber-500"
                        : "bg-surface-overlay text-text-muted"
                  }`}
                >
                  {org.subscription?.status ?? "NONE"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
