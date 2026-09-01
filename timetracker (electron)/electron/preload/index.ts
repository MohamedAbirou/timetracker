import { electronAPI } from "@electron-toolkit/preload";
import { contextBridge, ipcRenderer } from "electron";

// Typed API exposed to renderer via window.api
const api = {
  // Auth
  login: (email: string, password: string) =>
    ipcRenderer.invoke("auth:login", { email, password }),
  logout: () => ipcRenderer.invoke("auth:logout"),
  selectOrg: (orgId: string) =>
    ipcRenderer.invoke("auth:select-org", { orgId }),

  // Attendance
  checkin: () => ipcRenderer.invoke("attendance:checkin"),
  checkout: () => ipcRenderer.invoke("attendance:checkout"),
  pause: () => ipcRenderer.invoke("attendance:pause"),
  resume: () => ipcRenderer.invoke("attendance:resume"),
  fetchStatus: () => ipcRenderer.invoke("attendance:fetch-status"),
  fetchDateStatus: (date: string) =>
    ipcRenderer.invoke("attendance:fetch-date", { date }),
  fetchWeekHistory: (startDate: string, endDate: string) =>
    ipcRenderer.invoke("attendance:fetch-week", { startDate, endDate }),

  // App state
  getState: () => ipcRenderer.invoke("app:state"),
  getAutostart: () => ipcRenderer.invoke("app:get-autostart"),
  setAutostart: (enabled: boolean) =>
    ipcRenderer.invoke("app:set-autostart", enabled),

  // Screenshot permission
  getScreenshotPermission: () =>
    ipcRenderer.invoke("app:screenshot-permission"),
  openScreenshotSettings: () =>
    ipcRenderer.invoke("app:open-screenshot-settings"),

  // Event listeners (main → renderer)
  onStatusUpdate: (callback: (_event: unknown, data: unknown) => void) => {
    const sub = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(_event, data);
    ipcRenderer.on("status:update", sub);
    return () => ipcRenderer.removeListener("status:update", sub);
  },
  onIpWarning: (callback: (_event: unknown, data: unknown) => void) => {
    const sub = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(_event, data);
    ipcRenderer.on("ip:warning", sub);
    return () => ipcRenderer.removeListener("ip:warning", sub);
  },
  onSyncStatus: (callback: (_event: unknown, data: unknown) => void) => {
    const sub = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(_event, data);
    ipcRenderer.on("sync:status", sub);
    return () => ipcRenderer.removeListener("sync:status", sub);
  },
  onAuthError: (callback: (_event: unknown, data: unknown) => void) => {
    const sub = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(_event, data);
    ipcRenderer.on("auth:error", sub);
    return () => ipcRenderer.removeListener("auth:error", sub);
  },
  onScreenshotPermission: (
    callback: (_event: unknown, data: unknown) => void,
  ) => {
    const sub = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(_event, data);
    ipcRenderer.on("screenshot:permission", sub);
    return () => ipcRenderer.removeListener("screenshot:permission", sub);
  },
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("electron", electronAPI);
    contextBridge.exposeInMainWorld("api", api);
  } catch (error) {
    console.error("Failed to expose APIs:", error);
  }
} else {
  // @ts-expect-error Fallback for non-isolated context
  window.electron = electronAPI;
  // @ts-expect-error Fallback for non-isolated context
  window.api = api;
}
