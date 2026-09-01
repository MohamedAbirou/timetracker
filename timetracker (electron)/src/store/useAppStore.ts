import type {
  CheckinResult,
  CheckoutResult,
  LoginResult,
  OrgMembership,
  PauseEvent,
  PauseResult,
  ResumeResult,
  SelectOrgResult,
  User,
} from "@shared/types";
import { create } from "zustand";

interface AppStore {
  // Auth
  user: User | null;
  isLoading: boolean;
  error: string | null;
  /** Set when user has multiple orgs and must pick one before continuing */
  orgsRequired: boolean;
  organizations: OrgMembership[];
  currentOrgId: string | null;

  // Attendance
  checkInTime: string | null;
  checkOutTime: string | null;
  isPaused: boolean;
  pauseEvents: PauseEvent[];
  totalPausedSeconds: number;

  // Status
  ipWarning: boolean;
  screenshotPermission: boolean;
  syncPending: number;

  // Actions
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  refreshScreenshotPermission: () => Promise<boolean>;
  login: (email: string, password: string) => Promise<LoginResult>;
  selectOrg: (orgId: string) => Promise<SelectOrgResult>;
  logout: () => Promise<void>;
  checkin: () => Promise<CheckinResult>;
  checkout: () => Promise<CheckoutResult>;
  pause: () => Promise<PauseResult>;
  resume: () => Promise<ResumeResult>;
  refreshStatus: () => Promise<void>;
  loadInitialState: () => Promise<void>;
  updateFromBroadcast: (data: {
    user: User | null;
    checkInTime: string | null;
    checkOutTime: string | null;
    isPaused: boolean;
    pauseEvents: PauseEvent[];
    totalPausedSeconds: number;
    ipWarning: boolean;
    screenshotPermission: boolean;
    syncPending: number;
  }) => void;
}

export const useAppStore = create<AppStore>((set, get) => ({
  // Initial state
  user: null,
  isLoading: true,
  error: null,
  orgsRequired: false,
  organizations: [],
  currentOrgId: null,
  checkInTime: null,
  checkOutTime: null,
  isPaused: false,
  pauseEvents: [],
  totalPausedSeconds: 0,
  ipWarning: false,
  screenshotPermission: false,
  syncPending: 0,

  setLoading: (loading) => set({ isLoading: loading }),
  setError: (error) => set({ error }),

  refreshScreenshotPermission: async () => {
    try {
      const result = await window.api.getScreenshotPermission();
      console.log(
        `[Store] refreshScreenshotPermission() — canCapture: ${result.canCapture}${result.reason ? `, reason: ${result.reason}` : ""}`,
      );
      set({ screenshotPermission: result.canCapture });
      return result.canCapture;
    } catch (err) {
      console.error("[Store] refreshScreenshotPermission() — EXCEPTION:", err);
      return false;
    }
  },

  login: async (email, password) => {
    console.log(`[Store] login() — email: ${email}`);
    set({ isLoading: true, error: null });
    try {
      const res = await window.api.login(email, password);
      console.log(
        "[Store] login() — response:",
        JSON.stringify({
          ok: res.ok,
          user: res.user?.fullName,
          orgsRequired: res.orgsRequired,
          orgsCount: res.organizations?.length,
          checkInTime: res.checkInTime,
          message: res.message,
        }),
      );
      if (res.ok && res.orgsRequired && res.organizations) {
        // Multi-org: user must pick one
        set({
          user: res.user ?? null,
          organizations: res.organizations,
          orgsRequired: true,
          error: null,
        });
        console.log("[Store] login() — orgs required, showing org picker");
      } else if (res.ok && res.user) {
        set({
          user: res.user,
          orgsRequired: false,
          organizations: [],
          currentOrgId: null,
          checkInTime: res.checkInTime ?? null,
          checkOutTime: res.checkOutTime ?? null,
          isPaused: res.isPaused ?? false,
          pauseEvents: res.pauseEvents ?? [],
          totalPausedSeconds: res.totalPausedSeconds ?? 0,
          ipWarning: res.ipWarning ?? false,
          error: null,
        });
        console.log("[Store] login() — store updated with user data");
      } else {
        console.error("[Store] login() — FAILED:", res.message);
        set({ error: res.message || "Login failed" });
      }
      return res;
    } catch (err) {
      console.error("[Store] login() — EXCEPTION:", err);
      set({ error: "An error occurred during login" });
      return { ok: false, message: "An error occurred during login" };
    } finally {
      set({ isLoading: false });
    }
  },

  selectOrg: async (orgId) => {
    console.log(`[Store] selectOrg() — orgId: ${orgId}`);
    set({ isLoading: true, error: null });
    try {
      const res = await window.api.selectOrg(orgId);
      if (res.ok) {
        set({
          orgsRequired: false,
          organizations: [],
          currentOrgId: orgId,
          checkInTime: res.checkInTime ?? null,
          checkOutTime: res.checkOutTime ?? null,
          isPaused: res.isPaused ?? false,
          pauseEvents: res.pauseEvents ?? [],
          totalPausedSeconds: res.totalPausedSeconds ?? 0,
          ipWarning: res.ipWarning ?? false,
          error: null,
        });
        console.log(`[Store] selectOrg() — org selected: ${orgId}`);
      } else {
        set({ error: res.message || "Failed to select organization" });
      }
      return res;
    } catch (err) {
      console.error("[Store] selectOrg() — EXCEPTION:", err);
      set({ error: "An error occurred" });
      return { ok: false, message: "An error occurred" };
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    console.log("[Store] logout() — starting");
    try {
      await window.api.logout();
      console.log("[Store] logout() — IPC call complete");
    } catch (err) {
      console.error("[Store] logout() — error:", err);
    } finally {
      set({
        user: null,
        orgsRequired: false,
        organizations: [],
        currentOrgId: null,
        checkInTime: null,
        checkOutTime: null,
        isPaused: false,
        pauseEvents: [],
        totalPausedSeconds: 0,
        ipWarning: false,
        screenshotPermission: false,
        error: null,
      });
      console.log("[Store] logout() — store cleared");
    }
  },

  checkin: async () => {
    console.log("[Store] checkin() — starting");
    // Client-side guard
    const currentState = get();
    if (!currentState.screenshotPermission) {
      console.warn("[Store] checkin() — BLOCKED: no screenshot permission");
      set({ error: "Required access is needed to start the timer." });
      return {
        ok: false,
        message: "Required access is needed to start the timer.",
      };
    }

    set({ isLoading: true });
    try {
      console.log("[Store] checkin() — calling window.api.checkin()");
      const res = await window.api.checkin();
      console.log(
        "[Store] checkin() — response:",
        JSON.stringify({
          ok: res.ok,
          checkInTime: res.checkInTime,
          message: res.message,
        }),
      );
      if (res.ok) {
        set({
          checkInTime: res.checkInTime ?? null,
          checkOutTime: null,
          isPaused: false,
          pauseEvents: [],
          totalPausedSeconds: 0,
        });
        console.log(
          "[Store] checkin() — store updated, checkInTime:",
          res.checkInTime,
        );
      } else {
        console.error("[Store] checkin() — FAILED:", res.message);
        set({ error: res.message || "Check-in failed" });
      }
      return res;
    } finally {
      set({ isLoading: false });
    }
  },

  checkout: async () => {
    console.log("[Store] checkout() — starting");
    set({ isLoading: true });
    try {
      const res = await window.api.checkout();
      console.log(
        "[Store] checkout() — response:",
        JSON.stringify({
          ok: res.ok,
          checkOutTime: res.checkOutTime,
          totalPausedSeconds: res.totalPausedSeconds,
          message: res.message,
        }),
      );
      if (res.ok) {
        set({
          checkOutTime: res.checkOutTime ?? new Date().toISOString(),
          isPaused: false,
          totalPausedSeconds:
            res.totalPausedSeconds ?? get().totalPausedSeconds,
        });
        console.log("[Store] checkout() — store updated");
      } else {
        console.error("[Store] checkout() — FAILED:", res.message);
        set({ error: res.message || "Check-out failed" });
      }
      return res;
    } finally {
      set({ isLoading: false });
    }
  },

  pause: async () => {
    console.log("[Store] pause() — starting");
    try {
      const res = await window.api.pause();
      console.log(
        "[Store] pause() — response:",
        JSON.stringify({ ok: res.ok, message: res.message }),
      );
      if (!res.ok) {
        console.error("[Store] pause() — FAILED:", res.message);
        set({ error: res.message || "Pause failed" });
      }
      return res;
    } catch (err) {
      console.error("[Store] pause() — EXCEPTION:", err);
      return { ok: false, message: "Pause failed" };
    }
  },

  resume: async () => {
    console.log("[Store] resume() — starting");
    try {
      const res = await window.api.resume();
      console.log(
        "[Store] resume() — response:",
        JSON.stringify({ ok: res.ok, message: res.message }),
      );
      if (!res.ok) {
        console.error("[Store] resume() — FAILED:", res.message);
        set({ error: res.message || "Resume failed" });
      }
      return res;
    } catch (err) {
      console.error("[Store] resume() — EXCEPTION:", err);
      return { ok: false, message: "Resume failed" };
    }
  },

  refreshStatus: async () => {
    console.log("[Store] refreshStatus() — fetching");
    try {
      const res = await window.api.fetchStatus();
      if (res.ok && res.data) {
        console.log(
          "[Store] refreshStatus() — got:",
          JSON.stringify({
            checkInTime: res.data.checkInTime,
            checkOutTime: res.data.checkOutTime,
            isPaused: res.data.isPaused,
            pauseEventsCount: res.data.pauseEvents?.length,
            totalPausedSeconds: res.data.totalPausedSeconds,
          }),
        );
        set({
          checkInTime: res.data.checkInTime,
          checkOutTime: res.data.checkOutTime,
          isPaused: res.data.isPaused,
          pauseEvents: res.data.pauseEvents,
          totalPausedSeconds: res.data.totalPausedSeconds,
        });
      } else {
        console.warn(
          "[Store] refreshStatus() — no data or failed:",
          res.message,
        );
      }
    } catch (err) {
      console.error("[Store] refreshStatus() — EXCEPTION:", err);
    }
  },

  loadInitialState: async () => {
    console.log("[Store] loadInitialState() — starting");
    try {
      // Fetch fresh status from server
      await get().refreshStatus();
      // Then get full app state
      console.log("[Store] loadInitialState() — fetching full app state");
      const state = await window.api.getState();
      console.log(
        "[Store] loadInitialState() — got state:",
        JSON.stringify({
          user: state.user?.fullName || null,
          checkInTime: state.checkInTime,
          checkOutTime: state.checkOutTime,
          isPaused: state.isPaused,
          screenshotPermission: state.screenshotPermission,
          syncPending: state.syncPending,
        }),
      );
      set({
        user: state.user,
        checkInTime: state.checkInTime,
        checkOutTime: state.checkOutTime,
        isPaused: state.isPaused,
        pauseEvents: state.pauseEvents,
        totalPausedSeconds: state.totalPausedSeconds,
        ipWarning: state.ipWarning,
        screenshotPermission: state.screenshotPermission,
        syncPending: state.syncPending,
        isLoading: false,
      });
      await get().refreshScreenshotPermission();
      console.log("[Store] loadInitialState() — store fully loaded");
    } catch (err) {
      console.error("[Store] loadInitialState() — EXCEPTION:", err);
      set({ isLoading: false });
    }
  },

  updateFromBroadcast: (data) => {
    console.log(
      "[Store] updateFromBroadcast() — received:",
      JSON.stringify({
        user: data.user?.fullName || null,
        checkInTime: data.checkInTime,
        checkOutTime: data.checkOutTime,
        isPaused: data.isPaused,
        pauseEventsCount: data.pauseEvents?.length,
        totalPausedSeconds: data.totalPausedSeconds,
        screenshotPermission: data.screenshotPermission,
        syncPending: data.syncPending,
      }),
    );
    set({
      user: data.user,
      checkInTime: data.checkInTime,
      checkOutTime: data.checkOutTime,
      isPaused: data.isPaused,
      pauseEvents: data.pauseEvents,
      totalPausedSeconds: data.totalPausedSeconds,
      ipWarning: data.ipWarning,
      screenshotPermission: data.screenshotPermission,
      syncPending: data.syncPending,
    });
  },
}));
