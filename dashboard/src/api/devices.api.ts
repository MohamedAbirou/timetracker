import type { DeviceInfo } from "@/types";
import client from "./client";

export async function getDevices(): Promise<DeviceInfo[]> {
  const { data } = await client.get<{ devices: DeviceInfo[] }>("/devices");
  return data.devices;
}

export async function getAllDevices(
  userId?: number,
): Promise<
  (DeviceInfo & {
    user?: { id: number; fullName: string; jobTitle: string | null };
  })[]
> {
  const params: Record<string, any> = {};
  if (userId) params.userId = userId;
  const { data } = await client.get<{
    devices: (DeviceInfo & {
      user?: { id: number; fullName: string; jobTitle: string | null };
    })[];
  }>("/devices/all", { params });
  return data.devices;
}

export async function getAllowedIps(): Promise<string[]> {
  const { data } = await client.get<{ ips?: string[]; allowedIps?: string[] }>(
    "/attendance/allowed-ips",
  );
  return data.ips || data.allowedIps || [];
}

export async function getBackendHealth(): Promise<{
  status: string;
  uptime?: number;
  timestamp?: string;
}> {
  const { data } = await client.get<{
    status: string;
    uptime?: number;
    timestamp?: string;
  }>("/health");
  return data;
}
