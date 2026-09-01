import type {
  DashboardOverview,
  DashboardTopAppsResponse,
  HeatmapDataPoint,
  UserStats,
} from "@/types";
import client from "./client";

export async function getDashboardOverview(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<DashboardOverview> {
  const queryParams: Record<string, string | number> = {};
  if (params?.startDate) queryParams.startDate = params.startDate;
  if (params?.endDate) queryParams.endDate = params.endDate;
  const { data } = await client.get<DashboardOverview>("/dashboard/overview", {
    params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
  });
  return data;
}

export async function getActivityHeatmap(params: {
  userId?: number;
  startDate: string;
  endDate: string;
}): Promise<HeatmapDataPoint[]> {
  const { data } = await client.get<HeatmapDataPoint[]>(
    "/dashboard/activity-heatmap",
    { params },
  );
  return data;
}

export async function getTopApps(params: {
  userId?: number;
  startDate: string;
  endDate: string;
  limit?: number;
}): Promise<DashboardTopAppsResponse> {
  const { data } = await client.get<DashboardTopAppsResponse>(
    "/dashboard/top-apps",
    {
      params,
    },
  );
  return data;
}

export async function getUserStats(params: {
  userId: number;
  startDate: string;
  endDate: string;
}): Promise<UserStats> {
  const { data } = await client.get<UserStats>("/dashboard/user-stats", {
    params,
  });
  return data;
}

export async function getDashboardUsers(): Promise<
  Array<{
    id: number;
    email: string;
    fullName: string;
    jobTitle: string | null;
  }>
> {
  const { data } = await client.get<{ users: any[] }>("/dashboard/users");
  return data.users;
}

export async function exportReportsXLSX(params: {
  startDate: string;
  endDate: string;
}): Promise<Blob> {
  const { data } = await client.get("/dashboard/export-reports", {
    params: { startDate: params.startDate, endDate: params.endDate },
    responseType: "blob",
  });
  return data;
}
