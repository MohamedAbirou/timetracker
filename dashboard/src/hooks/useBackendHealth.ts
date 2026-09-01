import { getBackendHealth } from "@/api/devices.api";
import { useQuery } from "@tanstack/react-query";

export function useBackendHealth() {
  return useQuery({
    queryKey: ["backend-health"],
    queryFn: getBackendHealth,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });
}
