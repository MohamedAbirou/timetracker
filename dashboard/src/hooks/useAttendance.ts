import { getAttendanceHistory } from "@/api/attendance.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useAttendance(params?: { userId?: number }) {
  const { startDate, endDate } = useDateStore();
  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: [
      "attendance",
      { startDate, endDate, userId: params?.userId, currentOrgId },
    ],
    queryFn: () =>
      getAttendanceHistory({ startDate, endDate, userId: params?.userId }),
    enabled: !!startDate && !!endDate,
    staleTime: 30000,
  });
}
