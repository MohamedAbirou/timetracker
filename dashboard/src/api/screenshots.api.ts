import type { Screenshot } from "@/types";
import client from "./client";

interface ScreenshotsResponse {
  screenshots: (Screenshot & { user?: { id: number; fullName: string } })[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

export async function getScreenshots(params: {
  startDate?: string;
  endDate?: string;
  userId?: number;
  limit?: number;
  offset?: number;
}): Promise<ScreenshotsResponse> {
  const { data } = await client.get<ScreenshotsResponse>("/screenshots", {
    params,
  });
  return data;
}
