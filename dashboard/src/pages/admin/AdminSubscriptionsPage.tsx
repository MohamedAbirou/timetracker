import { adminApi, type AdminSubscriptionItem } from "@/api/admin.api";
import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";

const STATUS_OPTIONS = ["ALL", "ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"];

export default function AdminSubscriptionsPage() {
  const { isPlatformAdmin } = useAuthStore();
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    enabled: isPlatformAdmin(),
    queryKey: ["admin", "subscriptions", { status, page }],
    queryFn: () =>
      adminApi.listSubscriptions({
        page,
        limit: 20,
        status: status === "ALL" ? undefined : status,
      }),
    placeholderData: keepPreviousData,
  });

  if (!isPlatformAdmin()) return <Navigate to="/admin/dashboard" replace />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">
          Subscriptions
        </h1>
        <p className="text-sm text-text-muted">
          All subscriptions across the platform.
        </p>
      </div>

      {/* Status filter */}
      <div className="flex gap-1 rounded-lg border border-border bg-surface-overlay p-1 w-fit">
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-all",
              status === s
                ? "bg-brand-primary text-white shadow-sm"
                : "text-text-muted hover:text-text-primary",
            )}
          >
            {s === "ALL"
              ? "All"
              : s.charAt(0) + s.slice(1).toLowerCase().replace("_", " ")}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-surface-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border-subtle">
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Organization
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Plan
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Status
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Seats
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                MRR
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Period End
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center">
                  <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
                </td>
              </tr>
            ) : !data?.subscriptions?.length ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-text-muted">
                  No subscriptions found.
                </td>
              </tr>
            ) : (
              data.subscriptions?.map((sub: AdminSubscriptionItem) => {
                const mrr = sub.pricePerSeatCents
                  ? `$${((sub.pricePerSeatCents * sub.seatCount) / 100).toFixed(2)}`
                  : "—";

                return (
                  <tr key={sub.id} className="hover:bg-surface-hover">
                    <td className="px-5 py-3">
                      <Link
                        to={`/admin/organizations/${sub.orgId}`}
                        className="font-medium text-text-primary hover:text-brand-primary"
                      >
                        {sub.orgName}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-text-secondary">
                      {sub.planName ?? "—"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          sub.status === "ACTIVE"
                            ? "bg-signal-success/10 text-signal-success"
                            : sub.status === "TRIALING"
                              ? "bg-amber-500/10 text-amber-500"
                              : sub.status === "PAST_DUE"
                                ? "bg-signal-error/10 text-signal-error"
                                : "bg-surface-overlay text-text-muted",
                        )}
                      >
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-text-secondary">
                      {sub.usedSeats}/{sub.seatCount}
                    </td>
                    <td className="px-5 py-3 text-text-secondary">{mrr}</td>
                    <td className="px-5 py-3 text-text-secondary">
                      {sub.currentPeriodEnd
                        ? new Date(sub.currentPeriodEnd).toLocaleDateString()
                        : "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {data && data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-border-subtle px-5 py-3">
            <p className="text-xs text-text-muted">
              Page {data.page} of {data.pages} · {data.total} total
            </p>
            <div className="flex gap-2">
              <button
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page === data.pages}
                onClick={() => setPage(page + 1)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
