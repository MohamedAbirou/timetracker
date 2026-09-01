import { getSubscriptionApi } from "@/api/billing.api";
import { useAuthStore } from "@/store/useAuthStore";
import type { PlanItem } from "@/types";
import { useQuery } from "@tanstack/react-query";

interface UsePlanFeaturesResult {
  hasFeature: (flag: string) => boolean;
  isLoading: boolean;
  plan: PlanItem | undefined;
  featureFlags: Record<string, boolean>;
}

export function usePlanFeatures(): UsePlanFeaturesResult {
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  const { data, isLoading } = useQuery({
    queryKey: ["subscription", currentOrgId],
    queryFn: getSubscriptionApi,
    enabled: !!currentOrgId,
    staleTime: 60_000,
  });

  const plan = data?.plan as PlanItem | undefined;
  // featureFlags is the boolean map returned by the backend (keyed by flag name)
  const featureFlags = (data as any)?.featureFlags as
    | Record<string, boolean>
    | undefined;

  function hasFeature(flag: string): boolean {
    if (isLoading) return true; // fail open while loading
    if (!featureFlags) return false;
    return featureFlags[flag] === true;
  }

  return { hasFeature, isLoading, plan, featureFlags: featureFlags ?? {} };
}
