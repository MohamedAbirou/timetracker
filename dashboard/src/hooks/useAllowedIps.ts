import { getAllowedIps } from "@/api/devices.api";
import { useQuery } from "@tanstack/react-query";

export function useAllowedIps() {
  return useQuery({
    queryKey: ["allowed-ips"],
    queryFn: getAllowedIps,
    staleTime: 300_000,
    retry: 1,
  });
}
