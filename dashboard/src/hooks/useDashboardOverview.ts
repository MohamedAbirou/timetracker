import { getDashboardOverview } from "@/api/dashboard.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useDashboardOverview() {
  const { startDate, endDate } = useDateStore();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["dashboard-overview", startDate, endDate, currentOrgId],
    queryFn: () => getDashboardOverview({ startDate, endDate }),
    refetchInterval: 60000,
    staleTime: 30000,
  });
}
