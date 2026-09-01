import { finalizeCheckoutApi, listPlansApi } from "@/api/billing.api";
import { selectOrgApi } from "@/api/auth.api";
import { createOrganizationApi } from "@/api/organizations.api";
import { useAuthStore } from "@/store/useAuthStore";
import type { PlanItem } from "@/types";
import { getApiErrorMessage } from "@/utils/apiError";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CreditCard,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

function formatPrice(cents: number): string {
  return cents === 0 ? "Free forever" : `$${(cents / 100).toFixed(2)}/seat/mo`;
}

export default function CreateOrgPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentOrgRole, setOrg, setOrganizations, organizations } =
    useAuthStore();

  const [orgName, setOrgName] = useState("");
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [seatCount, setSeatCount] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  useEffect(() => {
    if (currentOrgRole === "MANAGER") {
      toast.error(
        "Managers can only access tracking pages and personal settings.",
      );
      navigate("/dashboard", { replace: true });
    }
  }, [currentOrgRole, navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadPlans() {
      setPlansLoading(true);
      try {
        const availablePlans = await listPlansApi();
        if (cancelled) return;
        setPlans(availablePlans);
        setSelectedPlanId((current) => current || availablePlans[0]?.id || "");
      } catch (err) {
        if (cancelled) return;
        toast.error(getApiErrorMessage(err, "Failed to load plans."));
      } finally {
        if (!cancelled) setPlansLoading(false);
      }
    }

    loadPlans();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    const orgId = searchParams.get("orgId");
    const sessionId = searchParams.get("session_id");

    if (checkout === "cancelled") {
      toast.info("Checkout canceled. You can retry whenever you're ready.");
      navigate("/create-org", { replace: true });
      return;
    }

    if (checkout !== "success" || !orgId) return;

    const resolvedOrgId = orgId;

    let cancelled = false;

    async function finalizeCheckout() {
      setSubmitting(true);
      try {
        if (sessionId) {
          await finalizeCheckoutApi(sessionId);
          if (cancelled) return;
        }

        const { token, organization } = await selectOrgApi(resolvedOrgId);
        if (cancelled) return;

        const nextOrganizations = organizations.some(
          (item) => item.orgId === resolvedOrgId,
        )
          ? organizations
          : [
              ...organizations,
              {
                id: resolvedOrgId,
                orgId: resolvedOrgId,
                orgName: organization.name,
                role: organization.role,
              },
            ];

        setOrganizations(nextOrganizations);
        setOrg(resolvedOrgId, organization.role, token);
        toast.success(`"${organization.name}" is ready.`);
        navigate("/dashboard", { replace: true });
      } catch (err) {
        if (cancelled) return;
        toast.error(
          getApiErrorMessage(
            err,
            "Payment succeeded, but we couldn't switch you to the new organization automatically.",
          ),
        );
        navigate("/select-org", { replace: true });
      } finally {
        if (!cancelled) setSubmitting(false);
      }
    }

    finalizeCheckout();
    return () => {
      cancelled = true;
    };
  }, [navigate, organizations, searchParams, setOrg, setOrganizations]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan || orgName.trim().length < 2) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        name: orgName.trim(),
        planId: selectedPlan.id,
        ...(selectedPlan.pricePerSeatCents > 0
          ? { seatCount: Number.parseInt(seatCount, 10) }
          : {}),
      };

      const response = await createOrganizationApi(payload);
      if (response.status === "created") {
        const { organization, token } = response;
        const nextOrganizations = organizations.some(
          (item) => item.orgId === organization.id,
        )
          ? organizations
          : [
              ...organizations,
              {
                id: organization.id,
                orgId: organization.id,
                orgName: organization.name,
                role: "OWNER",
              },
            ];
        setOrganizations(nextOrganizations);
        setOrg(organization.id, "OWNER", token);
        toast.success(`"${organization.name}" created.`);
        navigate("/dashboard", { replace: true });
        return;
      }

      window.location.href = response.checkoutUrl;
    } catch (err) {
      const message = getApiErrorMessage(err, "Failed to create organization.");
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  const seatCountValue = Number.parseInt(seatCount, 10);
  const canSubmit =
    orgName.trim().length >= 2 &&
    !!selectedPlan &&
    (selectedPlan.pricePerSeatCents === 0 ||
      (Number.isInteger(seatCountValue) && seatCountValue > 0));

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-base p-8">
      <div className="w-full max-w-3xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-primary/10">
            <Building2 className="h-8 w-8 text-brand-primary" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary">
            New organization
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Create a separate workspace with its own plan and seat budget.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Organization name
            </label>
            <div className="relative">
              <Building2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Acme Corp"
                required
                autoFocus
                className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
              />
            </div>
            <p className="text-xs text-text-muted">
              Every organization has its own plan, billing, and seat allocation.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-text-secondary">
              <CreditCard className="h-4 w-4" />
              Choose a plan
            </div>

            {plansLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="h-28 animate-pulse rounded-xl bg-surface-hover"
                  />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-3">
                {plans.map((plan) => {
                  const isSelected = selectedPlanId === plan.id;
                  const isPaid = plan.pricePerSeatCents > 0;

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlanId(plan.id)}
                      className={`rounded-xl border p-4 text-left transition-all ${
                        isSelected
                          ? "border-brand-primary bg-brand-primary/5 shadow-[0_0_0_2px_rgba(99,102,241,0.2)]"
                          : "border-border bg-surface-card hover:border-border-hover hover:bg-surface-hover"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-semibold text-text-primary">
                              {plan.name}
                            </span>
                            {plan.slug === "starter" && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                Free
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-medium text-brand-primary">
                            {formatPrice(plan.pricePerSeatCents)}
                          </p>
                          <p className="mt-1 text-xs text-text-muted">
                            Up to {plan.maxSeats} seats
                          </p>
                        </div>
                        <div
                          className={`mt-1 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                            isSelected
                              ? "border-brand-primary bg-brand-primary"
                              : "border-border"
                          }`}
                        >
                          {isSelected && (
                            <Check className="h-3 w-3 text-white" />
                          )}
                        </div>
                      </div>

                      <ul className="mt-3 space-y-1">
                        {(plan.features?.list ?? [])
                          .slice(0, 4)
                          .map((feature) => (
                            <li
                              key={feature}
                              className="flex items-center gap-1.5 text-xs text-text-muted"
                            >
                              <Check className="h-3 w-3 flex-shrink-0 text-signal-success" />
                              {feature}
                            </li>
                          ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedPlan && selectedPlan.pricePerSeatCents > 0 && (
            <div className="rounded-xl border border-border bg-surface-card p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <Users className="h-4 w-4" />
                Paid seats
              </div>
              <p className="mt-1 text-xs text-text-muted">
                Choose how many paid seats this organization needs right now.
              </p>
              <div className="mt-3 max-w-xs">
                <input
                  type="number"
                  min={1}
                  max={selectedPlan.maxSeats}
                  value={seatCount}
                  onChange={(e) => setSeatCount(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface-overlay px-4 py-2.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
                <p className="mt-1 text-xs text-text-muted">
                  Maximum for {selectedPlan.name}: {selectedPlan.maxSeats}{" "}
                  seats.
                </p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit || submitting || plansLoading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <>
                {selectedPlan?.pricePerSeatCents === 0
                  ? "Create organization"
                  : "Continue to checkout"}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border py-2.5 text-sm font-medium text-text-secondary hover:bg-surface-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Cancel
          </button>
        </form>
      </div>
    </div>
  );
}
