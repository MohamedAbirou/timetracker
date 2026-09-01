import { getAllDevices } from "@/api/devices.api";
import { useQuery } from "@tanstack/react-query";

export function useDevices(userId?: number) {
  return useQuery({
    queryKey: ["devices", userId],
    queryFn: () => getAllDevices(userId),
    staleTime: 120_000,
  });
}
