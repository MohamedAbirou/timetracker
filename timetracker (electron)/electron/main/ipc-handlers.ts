import type { AppState, OrgMembership } from "@shared/types";
import { BrowserWindow, app, ipcMain } from "electron";
import * as apiService from "./services/api";
import * as permissions from "./services/permissions";
import * as sessionService from "./services/session";
import * as stateService from "./services/state";
import * as syncService from "./services/sync";
import * as trackingService from "./services/tracking";

export function registerHandlers(
  mainWindow: BrowserWindow,
  onTrayUpdate?: () => void,
): {
  broadcastStatus: () => void;
  broadcastIpWarning: () => void;
  startSyncTimer: () => void;
} {
  console.log("[IPC] Registering all IPC handlers");

  // ─── Broadcast helpers ─────────────────────────────────────

  function broadcastStatus(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
      console.warn("[IPC] broadcastStatus() — window destroyed, skipping");
      return;
    }

    const state = stateService.getState();

    const appState: AppState = {
      user: sessionService.getCurrentUser(),
      checkInTime: state.checkInTime,
      checkOutTime: state.checkOutTime,
      isPaused: state.isPaused,
      pauseEvents: state.pauseEvents,
      totalPausedSeconds: state.totalPausedSeconds,
      ipWarning: state.hasIpWarning,
      screenshotPermission: state.screenshotPermission,
      syncPending: state.syncPending,
    };

    console.log(
      "[IPC] broadcastStatus() ->",
      JSON.stringify({
        user: appState.user?.fullName || null,
        checkInTime: appState.checkInTime,
        checkOutTime: appState.checkOutTime,
        isPaused: appState.isPaused,
        pauseEventsCount: appState.pauseEvents?.length,
        totalPausedSeconds: appState.totalPausedSeconds,
        ipWarning: appState.ipWarning,
        screenshotPermission: appState.screenshotPermission,
        syncPending: appState.syncPending,
      }),
    );

    mainWindow.webContents.send("status:update", appState);

    if (onTrayUpdate) onTrayUpdate();
  }

  function broadcastIpWarning(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const warning = stateService.getState().hasIpWarning;

    console.log(`[IPC] broadcastIpWarning() -> warning: ${warning}`);

    mainWindow.webContents.send("ip:warning", { warning });
  }

  function broadcastSyncStatus(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const pending = stateService.getState().syncPending;

    console.log(`[IPC] broadcastSyncStatus() -> pending: ${pending}`);

    mainWindow.webContents.send("sync:status", { pending });
  }

  function broadcastAuthError(message: string): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    console.log(`[IPC] broadcastAuthError() -> ${message}`);
    mainWindow.webContents.send("auth:error", { message });
  }

  function startSyncTimer(): void {
    console.log("[IPC] startSyncTimer() called");
    syncService.startSyncTimer(broadcastSyncStatus);
  }

  function stopSyncTimer(): void {
    console.log("[IPC] stopSyncTimer() called");
    syncService.stopSyncTimer();
    syncService.startSyncTimer(broadcastSyncStatus);
  }

  let sessionInvalidationInFlight = false;

  apiService.setUnauthorizedHandler(async ({ endpoint, method, message }) => {
    if (sessionInvalidationInFlight) {
      console.warn(
        `[IPC] Unauthorized handler already running, skipping duplicate for ${method} ${endpoint}`,
      );
      return;
    }

    sessionInvalidationInFlight = true;

    const authMessage =
      message === "Token expired"
        ? "Your session expired. Please sign in again."
        : "Your session is no longer valid. Please sign in again.";

    console.warn(
      `[IPC] Unauthorized API response for ${method} ${endpoint}: ${message}`,
    );

    try {
      syncService.stopSyncTimer();
      if (trackingService.isTracking()) {
        trackingService.stopTracking();
      }

      await sessionService.clearSession();
      stateService.resetState();
      broadcastStatus();
      broadcastAuthError(authMessage);

      if (!mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    } catch (err) {
      console.error("[IPC] Unauthorized session reset FAILED:", err);
    } finally {
      sessionInvalidationInFlight = false;
    }
  });

  // ─── Auth handlers ─────────────────────────────────────────

  ipcMain.handle(
    "auth:login",
    async (
      _event,
      { email, password }: { email: string; password: string },
    ) => {
      console.log(`[IPC] auth:login — email: ${email}`);
      const res = await apiService.apiCall("/auth/login", "POST", {
        email,
        password,
      });

      if (res.ok && res.data) {
        const data = res.data as {
          user: Parameters<typeof sessionService.setCurrentUser>[0];
          token?: string;
          refreshToken?: string;
          organizations: OrgMembership[];
        };

        const organizations: OrgMembership[] = data.organizations ?? [];

        // 0 orgs — user has no organization
        if (organizations.length === 0) {
          console.warn("[IPC] auth:login — user has no organizations");
          return {
            ok: false,
            message: "No organization found. Contact your admin.",
          };
        }

        console.log(
          "[IPC] auth:login — SUCCESS, user:",
          (data.user as any)?.fullName || "unknown",
          `| orgs: ${organizations.length}`,
        );
        sessionService.setCurrentUser(data.user);

        if (data.token) {
          console.log(
            `[IPC] auth:login — token from response body (${data.token.length} chars)`,
          );
          sessionService.setAuthToken(data.token);
          sessionService.setRefreshToken(data.refreshToken ?? null);
        } else {
          console.log(
            "[IPC] auth:login — no token in body, extracting from cookies...",
          );
          const cookieToken = await sessionService.getCookieToken(
            apiService.API_BASE,
          );
          console.log(
            `[IPC] auth:login — cookie token: ${cookieToken ? `found (${cookieToken.length} chars)` : "NOT FOUND"}`,
          );
          sessionService.setAuthToken(cookieToken);
          sessionService.setRefreshToken(null);
        }

        // Multiple orgs — renderer must pick one before we proceed
        if (organizations.length > 1) {
          console.log(
            `[IPC] auth:login — ${organizations.length} orgs, returning org picker`,
          );
          await sessionService.saveSession();
          return {
            ok: true,
            orgsRequired: true,
            user: sessionService.getCurrentUser(),
            organizations,
          };
        }

        // Exactly 1 org — token is already scoped, persist orgId and continue
        sessionService.setOrgId(organizations[0].orgId);
        sessionService.setOrgRole(organizations[0].role);
        await sessionService.saveSession();
        console.log("[IPC] auth:login — session saved to disk");

        await apiService.fetchAllowedIps();
        await apiService.fetchAttendanceStatus();
        startSyncTimer();

        // Check screenshot permissions
        const permResult = await permissions.checkScreenshotPermission();
        console.log("[IPC] auth:login — screenshot permission:", permResult);

        // Start tracking
        console.log("[IPC] auth:login — starting tracking");
        trackingService.startTracking(broadcastStatus);

        console.log(
          "[TRACKING] Continuous mode active: screenshots & logs sent while logged in — independent of check-in/pause/checkout",
        );

        const state = stateService.getState();
        const result = {
          ok: true,
          user: sessionService.getCurrentUser(),
          ipWarning: state.hasIpWarning,
          checkInTime: state.checkInTime,
          checkOutTime: state.checkOutTime,
          isPaused: state.isPaused,
          pauseEvents: state.pauseEvents,
          totalPausedSeconds: state.totalPausedSeconds,
        };
        console.log(
          "[IPC] auth:login — returning to renderer:",
          JSON.stringify({
            ok: result.ok,
            userName: result.user?.fullName,
            checkInTime: result.checkInTime,
            checkOutTime: result.checkOutTime,
            isPaused: result.isPaused,
          }),
        );
        return result;
      }

      console.error(
        "[IPC] auth:login — FAILED:",
        res.message,
        "status:",
        res.status,
      );
      return res;
    },
  );

  ipcMain.handle("auth:logout", async () => {
    console.log("[IPC] auth:logout — starting logout flow");
    try {
      await apiService.apiCall("/auth/logout", "POST", {
        refreshToken: sessionService.getRefreshToken(),
      });

      if (trackingService.isTracking()) {
        // console.log("[IPC] auth:logout — auto-checkout (tracking was active)");
        // await apiService.apiCall("/attendance/checkout", "POST");
        trackingService.stopTracking();
      } else {
        console.log(
          "[IPC] auth:logout — no tracking active, skipping checkout",
        );
      }
    } catch (err) {
      console.error("[IPC] auth:logout — error during logout:", err);
    } finally {
      syncService.stopSyncTimer();
      await sessionService.clearSession();
      stateService.resetState();
      console.log("[IPC] auth:logout — session cleared, state reset");
    }
    return { ok: true };
  });

  ipcMain.handle(
    "auth:select-org",
    async (_event, { orgId }: { orgId: string }) => {
      console.log(`[IPC] auth:select-org — orgId: ${orgId}`);
      const res = await apiService.apiCall("/auth/select-org", "POST", {
        orgId,
        refreshToken: sessionService.getRefreshToken(),
      });

      if (res.ok && res.data) {
        const data = res.data as {
          token: string;
          organization: {
            id: string;
            name: string;
            slug: string;
            role: string;
          };
        };

        sessionService.setAuthToken(data.token);
        sessionService.setOrgId(data.organization.id);
        sessionService.setOrgRole(data.organization.role);
        await sessionService.saveSession();
        console.log(
          `[IPC] auth:select-org — org set: ${data.organization.name} (${data.organization.role})`,
        );

        await apiService.fetchAllowedIps();
        await apiService.fetchAttendanceStatus();
        startSyncTimer();

        const permResult = await permissions.checkScreenshotPermission();
        console.log(
          "[IPC] auth:select-org — screenshot permission:",
          permResult,
        );

        trackingService.startTracking(broadcastStatus);

        const state = stateService.getState();
        return {
          ok: true,
          checkInTime: state.checkInTime,
          checkOutTime: state.checkOutTime,
          isPaused: state.isPaused,
          pauseEvents: state.pauseEvents,
          totalPausedSeconds: state.totalPausedSeconds,
          ipWarning: state.hasIpWarning,
        };
      }

      console.error("[IPC] auth:select-org — FAILED:", res.message);
      return {
        ok: false,
        message: res.message ?? "Failed to select organization",
      };
    },
  );

  // ─── App state handler ─────────────────────────────────────

  ipcMain.handle("app:state", () => {
    const state = stateService.getState();
    const appState = {
      user: sessionService.getCurrentUser(),
      checkInTime: state.checkInTime,
      checkOutTime: state.checkOutTime,
      isPaused: state.isPaused,
      pauseEvents: state.pauseEvents,
      totalPausedSeconds: state.totalPausedSeconds,
      ipWarning: state.hasIpWarning,
      screenshotPermission: state.screenshotPermission,
      syncPending: state.syncPending,
    } satisfies AppState;
    console.log(
      "[IPC] app:state — returning:",
      JSON.stringify({
        user: appState.user?.fullName || null,
        checkInTime: appState.checkInTime,
        checkOutTime: appState.checkOutTime,
        isPaused: appState.isPaused,
        screenshotPermission: appState.screenshotPermission,
      }),
    );
    return appState;
  });

  // ─── Attendance handlers ───────────────────────────────────

  ipcMain.handle("attendance:checkin", async () => {
    console.log("[IPC] attendance:checkin — request received");
    const state = stateService.getState();

    // Block if no screenshot permission
    if (!state.screenshotPermission) {
      console.warn(
        "[IPC] attendance:checkin — REJECTED: screenshot permission missing",
      );
      return {
        ok: false,
        message:
          "Required access is needed to start the timer. Please grant access in your system settings.",
        code: "PERMISSION_REQUIRED_SCREENSHOT",
      };
    }

    if (state.checkOutTime) {
      console.warn(
        "[IPC] attendance:checkin — REJECTED: already checked out today (checkOutTime:",
        state.checkOutTime,
        ")",
      );
      return { ok: false, message: "You have already checked out for today." };
    }

    console.log(
      "[IPC] attendance:checkin — calling backend POST /attendance/checkin",
    );
    const res = await apiService.apiCall("/attendance/checkin", "POST");
    if (res.ok && res.data) {
      const data = res.data as { checkInTime: string; isPaused: boolean };
      console.log(
        "[IPC] attendance:checkin — SUCCESS! checkInTime:",
        data.checkInTime,
      );
      stateService.setState({
        checkInTime: data.checkInTime,
        checkOutTime: null,
        isPaused: false,
        pauseEvents: [],
        totalPausedSeconds: 0,
      });
      apiService.invalidateCache("attendanceStatus");
      // trackingService.startTracking(broadcastStatus); (commented out - tracking already starts on user's login)
      return {
        ok: true,
        checkedIn: true,
        checkInTime: data.checkInTime,
        isPaused: false,
      };
    }
    console.error(
      "[IPC] attendance:checkin — FAILED:",
      res.message,
      "status:",
      res.status,
    );
    return res;
  });

  ipcMain.handle("attendance:checkout", async () => {
    console.log("[IPC] attendance:checkout — request received");

    const currentState = stateService.getState();
    const wasPaused = currentState.isPaused;

    const res = await apiService.apiCall("/attendance/checkout", "POST");

    if (res.ok && res.data) {
      const data = res.data as {
        checkOutTime?: string;
        totalPausedSeconds?: number;
        wasAutoResumed?: boolean;
      };

      const checkOutTime = data.checkOutTime || new Date().toISOString();

      console.log(
        "[IPC] attendance:checkout — SUCCESS! checkOutTime:",
        checkOutTime,
        "totalPausedSeconds:",
        data.totalPausedSeconds,
      );

      let updatedPauseEvents = [...currentState.pauseEvents];
      let updatedTotalPaused =
        data.totalPausedSeconds || currentState.totalPausedSeconds;

      if (wasPaused && updatedPauseEvents.length > 0) {
        const lastEvent = updatedPauseEvents[updatedPauseEvents.length - 1];
        if (!lastEvent.resumedAt) {
          const now = checkOutTime;
          const pauseStart = new Date(lastEvent.pausedAt).getTime();
          const pauseEnd = new Date(now).getTime();
          const extraSeconds = Math.floor((pauseEnd - pauseStart) / 1000);

          lastEvent.resumedAt = now;
          lastEvent.durationSeconds =
            (lastEvent.durationSeconds || 0) + extraSeconds;

          updatedTotalPaused += extraSeconds;

          console.log(
            `[IPC] Auto-closed open pause event on checkout. Added ${extraSeconds}s`,
          );
        }
      }

      stateService.setState({
        checkOutTime,
        isPaused: false,
        pauseEvents: updatedPauseEvents,
        totalPausedSeconds: updatedTotalPaused,
      });

      apiService.invalidateCache("attendanceStatus");

      // Stop tracking on checkout
      // trackingService.stopTracking();

      return {
        ok: true,
        checkedOut: true,
        checkOutTime,
        totalPausedSeconds: updatedTotalPaused,
        wasAutoResumed: data.wasAutoResumed,
      };
    }

    console.error(
      "[IPC] attendance:checkout — FAILED:",
      res.message,
      "status:",
      res.status,
    );
    return res;
  });

  ipcMain.handle("attendance:pause", async () => {
    console.log("[IPC] attendance:pause — request received");

    const res = await apiService.apiCall("/attendance/pause", "POST");

    if (res.ok && res.data) {
      const data = res.data as { pausedAt: string; totalPauseEvents: number };

      console.log(
        "[IPC] attendance:pause — SUCCESS! pausedAt:",
        data.pausedAt,
        "totalPauseEvents:",
        data.totalPauseEvents,
      );

      // Update local state
      const currentEvents = [...stateService.getState().pauseEvents];

      currentEvents.push({ pausedAt: data.pausedAt, resumedAt: null });

      stateService.setState({
        isPaused: true,
        pauseEvents: currentEvents,
      });

      apiService.invalidateCache("attendanceStatus");

      // Pause background tracking (screenshots + activity stop)
      // trackingService.pauseTracking();

      broadcastStatus();

      return {
        ok: true,
        paused: true,
        pausedAt: data.pausedAt,
        totalPauseEvents: data.totalPauseEvents,
      };
    }
    console.error(
      "[IPC] attendance:pause — FAILED:",
      res.message,
      "status:",
      res.status,
    );
    return res;
  });

  ipcMain.handle("attendance:resume", async () => {
    console.log("[IPC] attendance:resume — request received");

    const res = await apiService.apiCall("/attendance/resume", "POST");

    if (res.ok && res.data) {
      const data = res.data as {
        resumedAt: string;
        totalPausedSeconds: number;
        totalPauseEvents: number;
        lastPauseDuration: number;
      };

      console.log(
        "[IPC] attendance:resume — SUCCESS! resumedAt:",
        data.resumedAt,
        "totalPausedSeconds:",
        data.totalPausedSeconds,
        "lastPauseDuration:",
        data.lastPauseDuration,
      );

      // Update the last pause event with resumedAt
      const currentEvents = [...stateService.getState().pauseEvents];

      if (currentEvents.length > 0) {
        const lastIdx = currentEvents.length - 1;
        currentEvents[lastIdx] = {
          ...currentEvents[lastIdx],
          resumedAt: data.resumedAt,
          durationSeconds: data.lastPauseDuration,
        };
      }

      stateService.setState({
        isPaused: false,
        pauseEvents: currentEvents,
        totalPausedSeconds: data.totalPausedSeconds,
      });

      apiService.invalidateCache("attendanceStatus");
      // trackingService.resumeTracking(); (commented out - tracking never stops only on user's logout)

      broadcastStatus();

      return {
        ok: true,
        resumed: true,
        resumedAt: data.resumedAt,
        totalPausedSeconds: data.totalPausedSeconds,
        totalPauseEvents: data.totalPauseEvents,
        lastPauseDuration: data.lastPauseDuration,
      };
      await apiService.apiCall("/auth/logout", "POST", {
        refreshToken: sessionService.getRefreshToken(),
      });
    }
    console.error(
      "[IPC] attendance:resume — FAILED:",
      res.message,
      "status:",
      res.status,
    );
    return res;
  });

  ipcMain.handle("attendance:fetch-status", async () => {
    console.log("[IPC] attendance:fetch-status — fetching today's attendance");

    const res = await apiService.fetchAttendanceStatus();

    if (res.ok) {
      console.log("[IPC] attendance:fetch-status — SUCCESS, broadcasting");
      broadcastStatus();
    } else {
      console.error("[IPC] attendance:fetch-status — FAILED:", res.message);
    }

    return res;
  });

  ipcMain.handle(
    "attendance:fetch-date",
    async (_event, { date }: { date: string }) => {
      console.log(`[IPC] attendance:fetch-date — date: ${date}`);
      return apiService.apiCall(`/attendance/status?date=${date}`);
    },
  );

  ipcMain.handle(
    "attendance:fetch-week",
    async (
      _event,
      { startDate, endDate }: { startDate: string; endDate: string },
    ) => {
      const user = sessionService.getCurrentUser();

      if (!user) {
        console.warn("[IPC] attendance:fetch-week — NOT AUTHENTICATED");
        return { ok: false, message: "Not authenticated" };
      }

      console.log(
        `[IPC] attendance:fetch-week — user ${user.id}, range: ${startDate} to ${endDate}`,
      );

      const res = await apiService.apiCall(
        `/attendance/employee/${user.id}?startDate=${startDate}&endDate=${endDate}`,
      );

      if (res.ok && res.data) {
        const raw = res.data as { data?: unknown[] };

        console.log(
          `[IPC] attendance:fetch-week — got ${raw.data?.length || 0} days`,
        );

        return { ok: true, data: raw.data || [] };
      }

      return res;
    },
  );

  // ─── Settings handlers ─────────────────────────────────────

  ipcMain.handle("app:get-autostart", () => {
    const autostart = app.getLoginItemSettings().openAtLogin;
    console.log(`[IPC] app:get-autostart — ${autostart}`);
    return autostart;
  });

  ipcMain.handle("app:set-autostart", (_event, enabled: boolean) => {
    console.log(`[IPC] app:set-autostart — setting to ${enabled}`);
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: app.getPath("exe"),
    });
    return true;
  });

  // ─── Screenshot permission handlers ────────────────────────

  ipcMain.handle("app:screenshot-permission", async () => {
    console.log("[IPC] app:screenshot-permission — checking");

    const result = await permissions.checkScreenshotPermission();

    console.log("[IPC] app:screenshot-permission — result:", result);

    return result;
  });

  ipcMain.handle("app:open-screenshot-settings", () => {
    console.log("[IPC] app:open-screenshot-settings — opening system settings");
    permissions.openScreenshotSettings();
  });

  console.log("[IPC] All handlers registered successfully");
  return { broadcastStatus, broadcastIpWarning, startSyncTimer };
}
