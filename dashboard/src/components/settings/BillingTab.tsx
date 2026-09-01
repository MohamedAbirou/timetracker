import { createPortalApi } from "@/api/billing.api";
import type { PlanItem } from "@/types";
import { useOrgBillingStatus } from "@/hooks/useOrgDashboard";
import {
  useAvailablePlans,
  useUpgradeSubscriptionPlan,
  useUpdateSeatCount,
  useCancelSubscription,
} from "@/hooks/useOrgBilling";
import { useAuthStore } from "@/store/useAuthStore";
import { getApiErrorMessage } from "@/utils/apiError";
import { cn } from "@/utils/cn";
import { Check, CreditCard, ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function BillingTab() {
  const { isOwnerOrAdmin } = useAuthStore();

  // Fetch billing status and available plans
  const billingStatus = useOrgBillingStatus();
  const plansQuery = useAvailablePlans();

  // Subscription management mutations
  const upgradePlan = useUpgradeSubscriptionPlan();
  const updateSeats = useUpdateSeatCount();
  const cancelSub = useCancelSubscription();

  const [seatCounts, setSeatCounts] = useState<Record<string, string>>({});
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [managingBilling, setManagingBilling] = useState(false);

  // Initialize seat counts from subscription and available plans
  const subscription = billingStatus.data;
  const plans = plansQuery.data ?? [];
  const loading = billingStatus.isLoading || plansQuery.isLoading;

  const handleUpgradePlan = async (plan: PlanItem) => {
    setActivePlanId(plan.id);
    try {
      const seatCount =
        plan.pricePerSeatCents > 0
          ? Number.parseInt(seatCounts[plan.id] ?? "1", 10)
          : undefined;

      await upgradePlan.mutateAsync({ newPlanId: plan.id, seatCount });
    } finally {
      setActivePlanId(null);
    }
  };

  const handleUpdateSeats = async (newCount: number) => {
    try {
      await updateSeats.mutateAsync(newCount);
    } catch {
      // Error already handled in mutation
    }
  };

  const handleCancelSubscription = async () => {
    if (
      !confirm(
        "Are you sure you want to cancel? Your organization will have access until the end of the current billing period.",
      )
    ) {
      return;
    }
    try {
      await cancelSub.mutateAsync();
    } catch {
      // Error already handled in mutation
    }
  };

  async function handleManage() {
    try {
      setManagingBilling(true);
      const { url } = await createPortalApi();
      window.location.href = url;
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Failed to open the billing portal."),
      );
    } finally {
      setManagingBilling(false);
    }
  }

  const isOwner = isOwnerOrAdmin();

  if (loading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-lg bg-surface-hover"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Current subscription */}
      {subscription && (
        <div className="rounded-lg border border-border bg-surface-card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-medium text-text-secondary">
                Current Plan
              </h3>
              <p className="mt-1 text-lg font-bold text-text-primary capitalize">
                {subscription.plan?.name || "Unknown"}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {subscription.seatCount} licensed seat(s) ·{" "}
                <span
                  className={cn(
                    "font-medium",
                    subscription.status === "ACTIVE"
                      ? "text-signal-success"
                      : subscription.status === "TRIALING"
                        ? "text-signal-info"
                        : "text-signal-warning",
                  )}
                >
                  {subscription.status}
                </span>
                {subscription.cancelAtPeriodEnd && (
                  <span className="ml-1 text-signal-warning">
                    · Cancels{" "}
                    {new Date(
                      subscription.currentPeriodEnd,
                    ).toLocaleDateString()}
                  </span>
                )}
              </p>
              <p className="mt-2 text-sm text-text-muted">
                {subscription.status === "TRIALING" && (
                  <>
                    Trial period until{" "}
                    {new Date(
                      subscription.currentPeriodEnd,
                    ).toLocaleDateString()}
                  </>
                )}
                {subscription.status === "ACTIVE" && (
                  <>
                    Next billing date:{" "}
                    {new Date(
                      subscription.currentPeriodEnd,
                    ).toLocaleDateString()}
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {!subscription.cancelAtPeriodEnd && (
                <button
                  onClick={handleCancelSubscription}
                  disabled={cancelSub.isPending}
                  className="flex items-center gap-1.5 rounded-lg border border-signal-error px-3 py-1.5 text-xs font-medium text-signal-error hover:bg-signal-error/10 disabled:opacity-60"
                >
                  {cancelSub.isPending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {cancelSub.isPending ? "Canceling..." : "Cancel plan"}
                </button>
              )}
              {subscription.status === "ACTIVE" && (
                <button
                  onClick={handleManage}
                  disabled={managingBilling}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover disabled:opacity-60"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {managingBilling ? "Opening..." : "Manage billing"}
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Seat management for active subscriptions */}
          {subscription.status === "ACTIVE" &&
            subscription.plan?.maxSeats &&
            isOwner && (
              <div className="mt-6 border-t border-border pt-6">
                <div className="space-y-3">
                  <label className="block">
                    <span className="text-xs font-medium text-text-secondary">
                      Licensed seats
                    </span>
                    <p className="mt-1 text-xs text-text-muted">
                      Increase seats to add more team members. Decreases must
                      account for all active members.
                    </p>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={subscription.plan.maxSeats}
                      value={subscription.seatCount}
                      onChange={(e) => {
                        const newCount = Number.parseInt(e.target.value, 10);
                        if (!isNaN(newCount)) {
                          setSeatCounts((prev) => ({
                            ...prev,
                            _current: String(newCount),
                          }));
                        }
                      }}
                      className="flex-1 rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
                    />
                    <button
                      onClick={() => {
                        const newCount = Number.parseInt(
                          seatCounts["_current"] ??
                            String(subscription.seatCount),
                          10,
                        );
                        if (
                          !isNaN(newCount) &&
                          newCount !== subscription.seatCount
                        ) {
                          handleUpdateSeats(newCount);
                        }
                      }}
                      disabled={
                        updateSeats.isPending ||
                        Number.parseInt(seatCounts["_current"] ?? "", 10) ===
                          subscription.seatCount
                      }
                      className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
                    >
                      {updateSeats.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Update"
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
        </div>
      )}

      {/* Plans - Upgrade/Downgrade */}
      {isOwner && (
        <div>
          <h3 className="mb-4 text-sm font-medium text-text-secondary">
            Change Plan
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent = subscription?.planId === plan.id;
              const isUpgradeNeeded =
                plan.pricePerSeatCents >
                  (subscription?.plan?.pricePerSeatCents ?? 0) && !isCurrent;
              const isDowngradeAllowed =
                plan.pricePerSeatCents <
                  (subscription?.plan?.pricePerSeatCents ?? Infinity) &&
                !isCurrent;

              const priceDisplay =
                plan.pricePerSeatCents === 0
                  ? "Free"
                  : `$${(plan.pricePerSeatCents / 100).toFixed(2)}/seat/mo`;

              return (
                <div
                  key={plan.id}
                  className={cn(
                    "rounded-lg border p-6 transition-all",
                    isCurrent
                      ? "border-brand-primary bg-brand-primary/5"
                      : "border-border bg-surface-card hover:border-brand-primary/30",
                  )}
                >
                  <h4 className="text-lg font-bold text-text-primary">
                    {plan.name}
                  </h4>
                  <p className="mt-1 text-2xl font-bold text-brand-primary">
                    {priceDisplay}
                  </p>
                  <p className="mt-1 text-xs text-text-muted">
                    Up to {plan.maxSeats} seats
                  </p>

                  {plan.features &&
                    (plan.features as { list?: string[] }).list && (
                      <ul className="mt-4 space-y-2">
                        {(plan.features as { list: string[] }).list.map(
                          (feature, i) => (
                            <li
                              key={i}
                              className="flex items-center gap-2 text-xs text-text-secondary"
                            >
                              <Check className="h-3.5 w-3.5 text-signal-success" />
                              {feature}
                            </li>
                          ),
                        )}
                      </ul>
                    )}

                  {!isCurrent && plan.pricePerSeatCents > 0 && (
                    <div className="mt-4 space-y-1.5">
                      <label className="block text-xs font-medium text-text-secondary">
                        Seats to purchase
                      </label>
                      <input
                        type="number"
                        min={Math.max(subscription?.seatCount ?? 1, 1)}
                        max={plan.maxSeats}
                        value={
                          seatCounts[plan.id] ?? subscription?.seatCount ?? 1
                        }
                        onChange={(e) =>
                          setSeatCounts((prev) => ({
                            ...prev,
                            [plan.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
                      />
                    </div>
                  )}

                  <button
                    onClick={() => handleUpgradePlan(plan)}
                    disabled={
                      isCurrent ||
                      activePlanId === plan.id ||
                      upgradePlan.isPending
                    }
                    className={cn(
                      "mt-4 w-full rounded-lg py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                      isCurrent
                        ? "border border-brand-primary text-brand-primary hover:bg-brand-primary/10"
                        : "bg-brand-primary text-white hover:bg-brand-hover",
                    )}
                  >
                    {isCurrent ? (
                      "Current plan"
                    ) : activePlanId === plan.id || upgradePlan.isPending ? (
                      <span className="flex items-center justify-center gap-1">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Processing...
                      </span>
                    ) : isUpgradeNeeded ? (
                      "Upgrade plan"
                    ) : isDowngradeAllowed ? (
                      "Downgrade plan"
                    ) : (
                      "Switch plan"
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
