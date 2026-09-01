import type { AttendanceAuditLogEntry, AttendanceHistoryEntry } from "@/types";
import client from "./client";

interface AttendanceStatusResponse {
  checkedIn: boolean;
  checkedOut: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  isPaused: boolean;
  pauseEvents: Array<{
    pausedAt: string;
    resumedAt: string | null;
    durationSeconds: number;
  }>;
  totalPausedSeconds: number;
}

export async function getAttendanceStatus(
  date?: string,
): Promise<AttendanceStatusResponse> {
  const { data } = await client.get<AttendanceStatusResponse>(
    "/attendance/status",
    { params: { date } },
  );
  return data;
}

export async function getAttendanceHistory(params: {
  startDate: string;
  endDate: string;
  userId?: number;
}): Promise<AttendanceHistoryEntry[]> {
  const { data } = await client.get<{ history: AttendanceHistoryEntry[] }>(
    "/attendance/history",
    { params },
  );
  return data.history;
}

export async function getAttendanceAuditLogs(params: {
  employeeId?: number;
  startDate?: string;
  endDate?: string;
}): Promise<AttendanceAuditLogEntry[]> {
  const url = params.employeeId
    ? `/attendance/logs/${params.employeeId}`
    : "/attendance/logs";
  const { data } = await client.get<{
    success: boolean;
    count: number;
    data: AttendanceAuditLogEntry[];
  }>(url, {
    params: {
      startDate: params.startDate,
      endDate: params.endDate,
    },
  });
  return data.data;
}

export async function updateAttendance(params: {
  employeeId: number;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  reason?: string;
}): Promise<void> {
  await client.put(
    `/attendance/${params.employeeId}/${params.date}`,
    {
      checkInTime: params.checkInTime,
      checkOutTime: params.checkOutTime,
      reason: params.reason,
    },
  );
}

export async function exportMonthlyAttendance(month: string): Promise<Blob> {
  const { data } = await client.get("/attendance/export-monthly", {
    params: { month },
    responseType: "blob",
  });
  return data;
}
