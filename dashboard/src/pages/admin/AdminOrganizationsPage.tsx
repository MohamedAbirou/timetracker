import { adminApi, type AdminOrgListItem } from "@/api/admin.api";
import { cn } from "@/utils/cn";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

const STATUS_OPTIONS = ["ALL", "ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"];

export default function AdminOrganizationsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "orgs", { search, status, page }],
    queryFn: () =>
      adminApi.listOrganizations({
        page,
        limit: 20,
        search: search || undefined,
        status: status === "ALL" ? undefined : status,
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">
          Organizations
        </h1>
        <p className="text-sm text-text-muted">
          CRM-managed organizations available to the platform admin.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name"
            className="w-full rounded-lg border border-border bg-surface-overlay py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
          />
        </div>
        <div className="flex gap-1 rounded-lg border border-border bg-surface-overlay p-1">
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
                Members
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Plan
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Status
              </th>
              <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-muted">
                Renews
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="py-12 text-center">
                  <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
                </td>
              </tr>
            ) : !data?.organizations?.length ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-text-muted">
                  No organizations found.
                </td>
              </tr>
            ) : (
              data.organizations?.map((org: AdminOrgListItem) => (
                <tr key={org.id} className="hover:bg-surface-hover">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/admin/organizations/${org.id}`}
                        className="font-medium text-text-primary hover:text-brand-primary"
                      >
                        {org.name}
                      </Link>
                      {org.orgType === "crm" ? (
                        <span className="rounded-full bg-brand-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-primary">
                          CRM
                        </span>
                      ) : (
                        <span className="rounded-full bg-surface-overlay px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                          Subscriber
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-text-secondary">
                    {org.memberCount}
                  </td>
                  <td className="px-5 py-3 text-text-secondary">
                    {org.subscription?.planName ?? "—"}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        org.subscription?.status === "ACTIVE"
                          ? "bg-signal-success/10 text-signal-success"
                          : org.subscription?.status === "TRIALING"
                            ? "bg-amber-500/10 text-amber-500"
                            : org.subscription?.status === "PAST_DUE"
                              ? "bg-signal-error/10 text-signal-error"
                              : "bg-surface-overlay text-text-muted",
                      )}
                    >
                      {org.subscription?.status ?? "NONE"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-text-secondary">
                    {org.subscription?.currentPeriodEnd
                      ? new Date(
                          org.subscription.currentPeriodEnd,
                        ).toLocaleDateString()
                      : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination */}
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
