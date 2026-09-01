import { getUserActivity } from "@/api/activities.api";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useUserActivity(employeeId: number | null) {
  const { startDate } = useDateStore();

  return useQuery({
    queryKey: ["user-activity", employeeId, startDate],
    queryFn: () => getUserActivity(employeeId!, startDate),
    enabled: !!employeeId && !!startDate,
    staleTime: 30000,
  });
}
