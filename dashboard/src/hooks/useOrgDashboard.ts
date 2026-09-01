import {
  getOrgSettingsApi,
  updateOrgSettingsApi,
  listOrgMembersApi,
  getOrgBillingStatusApi,
  type OrgSettings,
  type BillingStatus,
} from "@/api/orgDashboard.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/**
 * Fetch organization settings
 * Requires: current org context + OWNER or ADMIN role
 */
export function useOrgSettings() {
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["org-settings", currentOrgId],
    queryFn: () => getOrgSettingsApi(currentOrgId!),
    enabled: !!currentOrgId,
    staleTime: 60000,
  });
}

/**
 * Update organization settings (name, timezone, logo)
 * Requires: OWNER role
 */
export function useUpdateOrgSettings() {
  const queryClient = useQueryClient();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useMutation({
    mutationFn: (
      updates: Partial<Pick<OrgSettings, "name" | "timezone" | "logoUrl">>,
    ) => updateOrgSettingsApi(currentOrgId!, updates),
    onSuccess: (updated) => {
      queryClient.setQueryData(["org-settings", currentOrgId], updated);
      toast.success("Organization settings updated");
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || "Failed to update settings");
    },
  });
}

/**
 * Fetch list of organization members
 * Requires: OWNER or ADMIN role
 */
export function useOrgMembers() {
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["org-members", currentOrgId],
    queryFn: () => listOrgMembersApi(currentOrgId!),
    enabled: !!currentOrgId,
    staleTime: 30000,
  });
}

/**
 * Fetch organization billing and subscription status
 * Requires: OWNER or ADMIN role
 */
export function useOrgBillingStatus() {
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["org-billing-status", currentOrgId],
    queryFn: () => getOrgBillingStatusApi(currentOrgId!),
    enabled: !!currentOrgId,
    staleTime: 60000,
    refetchInterval: 300000, // Refresh every 5 minutes
  });
}
