import {
  upgradeSubscriptionPlanApi,
  updateSeatCountApi,
  cancelSubscriptionApi,
  listPlansForUpgradeApi,
  type SubscriptionUpgrade,
} from "@/api/orgBilling.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/**
 * Upgrade or downgrade subscription plan
 * Handles Stripe proration automatically
 * Requires: OWNER role
 */
export function useUpgradeSubscriptionPlan() {
  const queryClient = useQueryClient();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useMutation({
    mutationFn: (params: { newPlanId: string; seatCount?: number }) =>
      upgradeSubscriptionPlanApi(
        currentOrgId!,
        params.newPlanId,
        params.seatCount,
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["org-billing-status", currentOrgId], updated);
      toast.success("Subscription plan updated");
    },
    onError: (error: any) => {
      toast.error(
        error.response?.data?.message ||
          "Failed to upgrade subscription. Check seat count and plan compatibility.",
      );
    },
  });
}

/**
 * Adjust licensed seat count
 * Validates against plan maxSeats and active member count
 * Requires: OWNER role
 */
export function useUpdateSeatCount() {
  const queryClient = useQueryClient();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useMutation({
    mutationFn: (seatCount: number) =>
      updateSeatCountApi(currentOrgId!, seatCount),
    onSuccess: (updated) => {
      queryClient.setQueryData(["org-billing-status", currentOrgId], updated);
      toast.success("Seat count updated");
    },
    onError: (error: any) => {
      toast.error(
        error.response?.data?.message ||
          "Failed to update seat count. Ensure count is at least equal to active members.",
      );
    },
  });
}

/**
 * Cancel subscription at end of billing period
 * Allows graceful cancellation with data retention
 * Requires: OWNER role
 */
export function useCancelSubscription() {
  const queryClient = useQueryClient();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useMutation({
    mutationFn: () => cancelSubscriptionApi(currentOrgId!),
    onSuccess: (updated) => {
      queryClient.setQueryData(["org-billing-status", currentOrgId], updated);
      toast.success(
        "Subscription will be cancelled at the end of your billing period",
      );
    },
    onError: (error: any) => {
      toast.error(
        error.response?.data?.message || "Failed to cancel subscription",
      );
    },
  });
}

/**
 * Fetch list of available plans for upgrade/downgrade
 */
export function useAvailablePlans() {
  return useQuery({
    queryKey: ["available-plans"],
    queryFn: listPlansForUpgradeApi,
    staleTime: 300000, // Refresh every 5 minutes
  });
}
