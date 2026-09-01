import { getUserStats } from "@/api/dashboard.api";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useUserStats(userId: number | null) {
  const { startDate, endDate } = useDateStore();

  return useQuery({
    queryKey: ["user-stats", userId, startDate, endDate],
    queryFn: () => getUserStats({ userId: userId!, startDate, endDate }),
    enabled: !!userId && !!startDate && !!endDate,
    staleTime: 60000,
  });
}
