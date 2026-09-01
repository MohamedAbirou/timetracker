import { adminApi } from "@/api/admin.api";
import { selectOrgApi } from "@/api/auth.api";
import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Monitor, Users, Zap } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between py-3 text-sm">
      <span className="text-text-muted">{label}</span>
      <span className="text-right font-medium text-text-primary">{value}</span>
    </div>
  );
}

export default function AdminOrgDetailPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const navigate = useNavigate();
  const { setOrg } = useAuthStore();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "org", orgId],
    queryFn: () => adminApi.getOrganization(orgId!),
    enabled: !!orgId,
  });

  // async function viewAsAdmin() {
  //   try {
  //     const res = await selectOrgApi(orgId!);
  //     setOrg(orgId!, res.organization.role ?? "ADMIN", res.token);
  //     navigate("/admin/dashboard");
  //   } catch {
  //     // no-op
  //   }
  // }

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center gap-3 py-20">
        <p className="text-text-muted">Organization not found.</p>
        <Link
          to="/admin/organizations"
          className="text-sm text-brand-primary hover:underline"
        >
          Back to list
        </Link>
      </div>
    );
  }

  const org = data;
  const { members, subscription, stats } = data;

  // Subscriber org: show limited view (no member table, no activity stats)
  if (org.orgType === "subscriber") {
    return (
      <div className="space-y-6">
        <div>
          <button
            onClick={() => navigate(-1)}
            className="mb-2 flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-text-primary">
              {org.name}
            </h1>
            <span className="rounded-full bg-surface-overlay px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              Subscriber
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface-card px-5">
            <h2 className="border-b border-border-subtle py-4 text-sm font-semibold text-text-primary">
              Organization
            </h2>
            <div className="divide-y divide-border-subtle">
              <InfoRow
                label="Members"
                value={`${org.memberCount ?? 0} active`}
              />
              <InfoRow
                label="Created"
                value={new Date(org.createdAt).toLocaleDateString()}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface-card px-5">
            <h2 className="border-b border-border-subtle py-4 text-sm font-semibold text-text-primary">
              Subscription
            </h2>
            {subscription ? (
              <div className="divide-y divide-border-subtle">
                <InfoRow
                  label="Status"
                  value={
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        subscription.status === "ACTIVE"
                          ? "bg-signal-success/10 text-signal-success"
                          : subscription.status === "TRIALING"
                            ? "bg-amber-500/10 text-amber-500"
                            : "bg-signal-error/10 text-signal-error",
                      )}
                    >
                      {subscription.status}
                    </span>
                  }
                />
                <InfoRow label="Plan" value={subscription.planName ?? "—"} />
                <InfoRow
                  label="Seats"
                  value={`${subscription.seatCount} purchased`}
                />
                <InfoRow
                  label="Period end"
                  value={
                    subscription.currentPeriodEnd
                      ? new Date(
                          subscription.currentPeriodEnd,
                        ).toLocaleDateString()
                      : "—"
                  }
                />
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-text-muted">
                No active subscription.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <button
            onClick={() => navigate(-1)}
            className="mb-2 flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <h1 className="text-xl font-semibold text-text-primary">
            {org.name}
          </h1>
        </div>
        {/* <button
          onClick={viewAsAdmin}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
        >
          <ExternalLink className="h-4 w-4" />
          View as Admin
        </button> */}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: org info + subscription */}
        <div className="lg:col-span-2 space-y-5">
          {/* Details */}
          <div className="rounded-xl border border-border bg-surface-card px-5">
            <h2 className="border-b border-border-subtle py-4 text-sm font-semibold text-text-primary">
              Organization Details
            </h2>
            <div className="divide-y divide-border-subtle">
              <InfoRow label="Name" value={org.name} />
              <InfoRow label="Timezone" value={org.timezone ?? "—"} />
              <InfoRow
                label="Created"
                value={new Date(org.createdAt).toLocaleDateString()}
              />
            </div>
          </div>

          {/* Subscription */}
          <div className="rounded-xl border border-border bg-surface-card px-5">
            <h2 className="border-b border-border-subtle py-4 text-sm font-semibold text-text-primary">
              Subscription
            </h2>
            {subscription ? (
              <div className="divide-y divide-border-subtle">
                <InfoRow
                  label="Status"
                  value={
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        subscription.status === "ACTIVE"
                          ? "bg-signal-success/10 text-signal-success"
                          : subscription.status === "TRIALING"
                            ? "bg-amber-500/10 text-amber-500"
                            : "bg-signal-error/10 text-signal-error",
                      )}
                    >
                      {subscription.status}
                    </span>
                  }
                />
                <InfoRow label="Plan" value={subscription.plan?.name ?? "—"} />
                <InfoRow
                  label="Seats"
                  value={`${subscription.seatCount} purchased`}
                />
                <InfoRow
                  label="Period end"
                  value={
                    subscription.currentPeriodEnd
                      ? new Date(
                          subscription.currentPeriodEnd,
                        ).toLocaleDateString()
                      : "—"
                  }
                />
                {subscription.cancelAtPeriodEnd && (
                  <InfoRow
                    label="Cancels at period end"
                    value={<span className="text-signal-error">Yes</span>}
                  />
                )}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-text-muted">
                No active subscription.
              </p>
            )}
          </div>
        </div>

        {/* Right: stats + members */}
        <div className="space-y-5">
          {/* Activity stats */}
          <div className="rounded-xl border border-border bg-surface-card p-5">
            <h2 className="mb-4 text-sm font-semibold text-text-primary">
              Activity (30 days)
            </h2>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-brand-primary/10 p-2">
                  <Zap className="h-4 w-4 text-brand-primary" />
                </div>
                <div>
                  <p className="text-xs text-text-muted">Activity events</p>
                  <p className="font-semibold text-text-primary">
                    {stats?.activitiesLast30Days?.toLocaleString() ?? 0}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-blue-500/10 p-2">
                  <Monitor className="h-4 w-4 text-blue-500" />
                </div>
                <div>
                  <p className="text-xs text-text-muted">Screenshots</p>
                  <p className="font-semibold text-text-primary">
                    {stats?.screenshotsLast30Days?.toLocaleString() ?? 0}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-signal-success/10 p-2">
                  <Users className="h-4 w-4 text-signal-success" />
                </div>
                <div>
                  <p className="text-xs text-text-muted">Active devices</p>
                  <p className="font-semibold text-text-primary">
                    {stats?.activeDevicesLast30Days ?? 0}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Members */}
          <div className="rounded-xl border border-border bg-surface-card">
            <div className="border-b border-border-subtle px-4 py-3">
              <h2 className="text-sm font-semibold text-text-primary">
                Members ({members?.length ?? 0})
              </h2>
            </div>
            <ul className="divide-y divide-border-subtle">
              {members?.slice(0, 8).map((m: any) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-brand-primary/10 text-xs font-semibold text-brand-primary">
                    {m.fullName?.charAt(0)?.toUpperCase() ?? "?"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {m.fullName}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      {m.email}
                    </p>
                  </div>
                  <span className="text-xs text-text-muted">{m.role}</span>
                </li>
              ))}
              {members?.length > 8 && (
                <li className="px-4 py-2 text-center text-xs text-text-muted">
                  +{members.length - 8} more
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
