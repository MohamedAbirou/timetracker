import { getDashboardOverview } from "@/api/dashboard.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { toDisplayDayjs } from "@/utils/displayTime";
import { useQuery } from "@tanstack/react-query";

/**
 * Fetch the dashboard overview for the previous equivalent period.
 * If current range = 7 days, fetch the 7 days before that.
 */
export function usePreviousPeriodOverview() {
  const { startDate, endDate } = useDateStore();

  const start = toDisplayDayjs(startDate);
  const end = toDisplayDayjs(endDate);
  const daysDiff = end.diff(start, "day") + 1;

  const prevEnd = start.subtract(1, "day").format("YYYY-MM-DD");
  const prevStart = start.subtract(daysDiff, "day").format("YYYY-MM-DD");

  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useQuery({
    queryKey: ["dashboard-overview-prev", prevStart, prevEnd, currentOrgId],
    queryFn: () =>
      getDashboardOverview({
        startDate: prevStart,
        endDate: prevEnd,
      }),
    staleTime: 120_000,
  });
}
