import { getAttendanceAuditLogs } from "@/api/attendance.api";
import { useDateStore } from "@/store/useDateStore";
import { useQuery } from "@tanstack/react-query";

export function useAuditLogs(employeeId: number | null) {
  const { startDate, endDate } = useDateStore();

  return useQuery({
    queryKey: ["audit-logs", employeeId, startDate, endDate],
    queryFn: () =>
      getAttendanceAuditLogs({
        employeeId: employeeId ?? undefined,
        startDate,
        endDate,
      }),
    enabled: !!employeeId,
    staleTime: 60000,
  });
}
