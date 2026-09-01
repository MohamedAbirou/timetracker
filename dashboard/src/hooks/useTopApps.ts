import { getTopApps } from "@/api/dashboard.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useTopApps(params?: { userId?: number; limit?: number }) {
  const { startDate, endDate } = useDateStore();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["top-apps", { startDate, endDate, ...params, currentOrgId }],
    queryFn: () =>
      getTopApps({
        startDate,
        endDate,
        limit: params?.limit ?? 10,
        userId: params?.userId,
      }),
    enabled: !!startDate && !!endDate,
    staleTime: 60000,
  });
}
