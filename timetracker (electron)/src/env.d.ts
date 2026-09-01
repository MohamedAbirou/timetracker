/// <reference types="vite/client" />

import type { ElectronAPI } from "@electron-toolkit/preload";

interface ExposedApi {
  // Auth
  login(
    email: string,
    password: string,
  ): Promise<import("@shared/types").LoginResult>;
  logout(): Promise<{ ok: boolean }>;

  // Attendance
  checkin(): Promise<import("@shared/types").CheckinResult>;
  checkout(): Promise<import("@shared/types").CheckoutResult>;
  pause(): Promise<import("@shared/types").PauseResult>;
  resume(): Promise<import("@shared/types").ResumeResult>;
  fetchStatus(): Promise<
    import("@shared/types").ApiResponse<
      import("@shared/types").AttendanceStatus
    >
  >;
  fetchDateStatus(
    date: string,
  ): Promise<
    import("@shared/types").ApiResponse<
      import("@shared/types").AttendanceStatus
    >
  >;
  fetchWeekHistory(
    startDate: string,
    endDate: string,
  ): Promise<
    import("@shared/types").ApiResponse<import("@shared/types").HistoryRecord[]>
  >;

  // App state
  getState(): Promise<import("@shared/types").AppState>;
  getAutostart(): Promise<boolean>;
  setAutostart(enabled: boolean): Promise<boolean>;

  // Screenshot permission
  getScreenshotPermission(): Promise<{ canCapture: boolean; reason?: string }>;
  openScreenshotSettings(): Promise<void>;

  // Event listeners (return unsubscribe function)
  onStatusUpdate(
    callback: (event: unknown, data: import("@shared/types").AppState) => void,
  ): () => void;
  onIpWarning(
    callback: (event: unknown, data: { warning: boolean }) => void,
  ): () => void;
  onSyncStatus(
    callback: (event: unknown, data: { pending: number }) => void,
  ): () => void;
  onAuthError(
    callback: (event: unknown, data: { message: string }) => void,
  ): () => void;
  onScreenshotPermission(
    callback: (
      event: unknown,
      data: { canCapture: boolean; reason?: string },
    ) => void,
  ): () => void;
}

declare global {
  interface Window {
    electron: ElectronAPI;
    api: ExposedApi;
  }
}
