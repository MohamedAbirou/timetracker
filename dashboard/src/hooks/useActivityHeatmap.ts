import { getActivityHeatmap } from "@/api/dashboard.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useActivityHeatmap(params?: { userId?: number }) {
  const { startDate, endDate } = useDateStore();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: [
      "activity-heatmap",
      { startDate, endDate, userId: params?.userId, currentOrgId },
    ],
    queryFn: () =>
      getActivityHeatmap({
        startDate,
        endDate,
        userId: params?.userId,
      }),
    enabled: !!startDate && !!endDate,
    staleTime: 60000,
  });
}
