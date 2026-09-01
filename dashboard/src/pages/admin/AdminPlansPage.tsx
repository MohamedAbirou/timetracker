import { adminApi, type AdminPlan } from "@/api/admin.api";
import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, X } from "lucide-react";
import { useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";

// ── Edit modal ────────────────────────────────────────────────

interface EditPlanModalProps {
  plan: AdminPlan;
  onClose: () => void;
}

function EditPlanModal({ plan, onClose }: EditPlanModalProps) {
  const qc = useQueryClient();

  const [name, setName] = useState(plan.name);
  const [description, setDescription] = useState(plan.description ?? "");
  const [pricePerSeatCents, setPricePerSeatCents] = useState(
    String(plan.pricePerSeatCents),
  );
  const [maxSeats, setMaxSeats] = useState(
    plan.maxSeats != null ? String(plan.maxSeats) : "",
  );
  const [featuresText, setFeaturesText] = useState(
    plan.features.list.join("\n"),
  );
  const [isActive, setIsActive] = useState(plan.isActive);

  const mutation = useMutation({
    mutationFn: (body: any) => adminApi.updatePlan(plan.id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "plans"] });
      toast.success("Plan updated");
      onClose();
    },
    onError: (e: any) => {
      toast.error(e.response?.data?.message ?? "Failed to update plan");
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const features = featuresText
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);

    mutation.mutate({
      name,
      description: description || null,
      pricePerSeatCents: Number(pricePerSeatCents),
      maxSeats: maxSeats ? Number(maxSeats) : null,
      features,
      isActive,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <h2 className="font-semibold text-text-primary">Edit Plan</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Description
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Price / seat (cents)
              </label>
              <input
                type="number"
                min={0}
                value={pricePerSeatCents}
                onChange={(e) => setPricePerSeatCents(e.target.value)}
                required
                className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Max seats (blank = unlimited)
              </label>
              <input
                type="number"
                min={1}
                value={maxSeats}
                onChange={(e) => setMaxSeats(e.target.value)}
                placeholder="Unlimited"
                className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Features (one per line)
            </label>
            <textarea
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              rows={4}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded accent-brand-primary"
            />
            <span className="text-sm text-text-secondary">
              Active (visible to subscribers)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {mutation.isPending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────

export default function AdminPlansPage() {
  const { isPlatformAdmin } = useAuthStore();
  const [editingPlan, setEditingPlan] = useState<AdminPlan | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "plans"],
    queryFn: adminApi.listPlans,
    enabled: isPlatformAdmin(),
  });

  if (!isPlatformAdmin()) return <Navigate to="/admin/dashboard" replace />;

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
      </div>
    );
  }

  const plans = data?.plans ?? [];

  console.log("PLANS: ", plans);

  return (
    <div className="space-y-5">
      {editingPlan && (
        <EditPlanModal
          plan={editingPlan}
          onClose={() => setEditingPlan(null)}
        />
      )}

      <div>
        <h1 className="text-xl font-semibold text-text-primary">Plans</h1>
        <p className="text-sm text-text-muted">
          Manage available subscription plans.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className={cn(
              "relative rounded-xl border bg-surface-card p-5",
              plan.isActive
                ? "border-border"
                : "border-dashed border-border opacity-60",
            )}
          >
            <button
              onClick={() => setEditingPlan(plan)}
              className="absolute right-4 top-4 rounded-md p-1.5 text-text-muted hover:bg-surface-hover"
              title="Edit plan"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>

            <div className="mb-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-text-primary">{plan.name}</h3>
                {!plan.isActive && (
                  <span className="rounded bg-surface-overlay px-1.5 py-0.5 text-[10px] font-medium uppercase text-text-muted">
                    Inactive
                  </span>
                )}
              </div>
              {plan.description && (
                <p className="mt-0.5 text-xs text-text-muted">
                  {plan.description}
                </p>
              )}
            </div>

            <div className="mb-4">
              <span className="text-2xl font-bold text-text-primary">
                ${(plan.pricePerSeatCents / 100).toFixed(2)}
              </span>
              <span className="text-sm text-text-muted"> / seat / mo</span>
            </div>

            <div className="mb-4 space-y-1.5">
              {plan.features.list.map((f) => (
                <div
                  key={f}
                  className="flex items-center gap-2 text-sm text-text-secondary"
                >
                  <Check className="h-3.5 w-3.5 flex-shrink-0 text-signal-success" />
                  {f}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-border-subtle pt-3 text-xs text-text-muted">
              <span>Max seats: {plan.maxSeats ?? "Unlimited"}</span>
              <span>{plan.activeSubscriptions} active</span>
            </div>
          </div>
        ))}

        {plans.length === 0 && (
          <div className="col-span-full py-20 text-center text-sm text-text-muted">
            No plans configured. Add plans directly in the database or via the
            API.
          </div>
        )}
      </div>
    </div>
  );
}
