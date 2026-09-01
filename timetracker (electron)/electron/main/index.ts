import {
  app,
  BrowserWindow,
  Menu,
  nativeImage,
  shell,
  Tray,
  screen,
} from "electron";
import path, { join } from "path";
import { writeLog } from "../utils/logger";
import { registerHandlers } from "./ipc-handlers";
import * as apiService from "./services/api";
import * as permissions from "./services/permissions";
import * as sessionService from "./services/session";
import * as trackingService from "./services/tracking";
import { checkForUpdates, initAutoUpdater } from "./services/updater";

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let trayNotificationShown = false;

console.log("[Main] ====================================================");
console.log("[Main] Azora TimeTracker starting...");
console.log(`[Main] Platform: ${process.platform}, Arch: ${process.arch}`);
console.log(
  `[Main] Electron: ${process.versions.electron}, Node: ${process.versions.node}`,
);
console.log(
  `[Main] Packaged: ${app.isPackaged}, userData: ${app.getPath("userData")}`,
);
console.log("[Main] ====================================================");

// ─── Window Creation ─────────────────────────────────────────

function createWindow(): void {
  console.log("[Main] Creating main window...");
  mainWindow = new BrowserWindow({
    width: 480,
    height: 700,
    minWidth: 480,
    minHeight: 700,
    resizable: false,
    title: "Azora TimeTracker",
    icon: join(__dirname, "../../resources/azora.png"),
    show: false,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    console.log("[Main] Window ready-to-show — displaying");
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Load renderer
  if (!app.isPackaged && process.env["ELECTRON_RENDERER_URL"]) {
    const url = process.env["ELECTRON_RENDERER_URL"];
    console.log(`[Main] Loading renderer from dev server: ${url}`);
    mainWindow.loadURL(url);
  } else {
    const filePath = join(__dirname, "../renderer/index.html");
    console.log(`[Main] Loading renderer from file: ${filePath}`);
    mainWindow.loadFile(filePath);
  }

  // Minimize to tray instead of closing
  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
      console.log("[Main] Window hidden to tray (not quitting)");
      if (!trayNotificationShown && tray) {
        tray.displayBalloon({
          iconType: "info",
          title: "Azora TimeTracker",
          content:
            "App minimized to tray. Tracking continues in the background.",
        });
        trayNotificationShown = true;
      }
    }
  });

  mainWindow.on("closed", () => {
    console.log("[Main] Window closed");
    mainWindow = null;
  });

  // App menu — platform-aware
  const isMac = process.platform === "darwin";
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "Azora TimeTracker",
      submenu: [
        ...(isMac
          ? [
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
            ]
          : [{ role: "minimize" as const }, { type: "separator" as const }]),
        {
          label: "Quit",
          accelerator: "CmdOrCtrl+Q",
          click: (): void => {
            quitApp();
          },
        },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  console.log("[Main] Window created successfully");
}

function createTaskWidget(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.show();
    return;
  }

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  widgetWindow = new BrowserWindow({
    width: 300,
    height: 76,
    x: width - 300 - 20,
    y: height - 76 - 20,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: true,
    show: false, // start hidden, we show when needed
    webPreferences: {
      nodeIntegration: true, // for simplicity (you can switch to contextBridge later)
      contextIsolation: false,
      preload: path.join(__dirname, "../preload/index.js"), // fix path if needed
    },
  });

  // Load widget UI
  if (!app.isPackaged && process.env["ELECTRON_RENDERER_URL"]) {
    widgetWindow.loadURL(`${process.env["ELECTRON_RENDERER_URL"]}/widget.html`);
  } else {
    widgetWindow.loadFile(path.join(__dirname, "../renderer/widget.html"));
  }

  // Make it draggable (add a header div in widget.html with -webkit-app-region: drag)
  widgetWindow.on("moved", () => {
    if (widgetWindow) {
      // You can save position with electron-store here
    }
  });

  console.log("[Main] Task Widget created");
}

// ─── System Tray ─────────────────────────────────────────────

function createTray(): void {
  console.log("[Main] Creating system tray...");
  const iconPath = join(__dirname, "../../resources/azora.png");
  const icon = nativeImage
    .createFromPath(iconPath)
    .resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("Azora TimeTracker");

  updateTrayMenu();

  tray.on("double-click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
  console.log("[Main] System tray created");
}

function updateTrayMenu(): void {
  if (!tray) return;
  const isActive = trackingService.isTracking();
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show Window",
      click: (): void => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: "separator" },
    { label: isActive ? "Tracking Active" : "Not Tracking", enabled: false },
    { type: "separator" },
    {
      label: "Quit",
      click: (): void => {
        quitApp();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

// Add these functions
export function showWidget(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.show();
    widgetWindow.focus(); // optional
  }
}

export function hideWidget(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.hide();
  }
}

// ─── Quit Logic ──────────────────────────────────────────────

async function quitApp(): Promise<void> {
  console.log("[Main] quitApp() called");
  isQuitting = true;
  console.log("[Main] Quitting app...");
  app.quit();
}

// ─── App Lifecycle ───────────────────────────────────────────

app.whenReady().then(async () => {
  console.log("[Main] app.whenReady() — starting initialization");
  createWindow();
  createTaskWidget();
  createTray();

  if (!mainWindow) return;

  // Auto-update (only in packaged builds)
  if (app.isPackaged) {
    console.log("[Main] Initializing auto-updater (packaged build)");
    initAutoUpdater(mainWindow);
    checkForUpdates();
    // Check for updates every 4 hours
    setInterval(checkForUpdates, 4 * 60 * 60 * 1000);
  } else {
    console.log("[Main] Skipping auto-updater (dev build)");
  }

  const handlers = registerHandlers(mainWindow, updateTrayMenu);

  // Load existing session
  console.log("[Main] Loading existing session...");
  const hasSession = await sessionService.loadSession(apiService.API_BASE);
  console.log(`[Main] Session loaded: ${hasSession}`);

  if (hasSession) {
    console.log("[Main] Valid session found — restoring state...");
    if (sessionService.getRefreshToken()) {
      console.log("[Main] Refresh token found — attempting session refresh...");
      await apiService.refreshAuthSession();
    }
    console.log("[Main] Step 1/5: Fetching allowed IPs...");
    await apiService.fetchAllowedIps();
    console.log("[Main] Step 2/5: Fetching attendance status...");
    await apiService.fetchAttendanceStatus();

    if (
      sessionService.getAuthToken() &&
      sessionService.getCurrentUser() &&
      sessionService.getOrgId()
    ) {
      console.log("[Main] Step 3/5: Checking screenshot permission...");
      await permissions.checkScreenshotPermission();
      console.log("[Main] Step 4/5: Broadcasting status to renderer...");
      handlers.broadcastStatus();
      handlers.broadcastIpWarning();
      console.log("[Main] Step 5/5: Starting sync timer and tracking...");
      handlers.startSyncTimer();
      trackingService.startTracking(handlers.broadcastStatus);
      console.log("[Main] Session restore complete — all systems active");
    } else {
      console.warn(
        "[Main] Session invalidated during restore — skipping auto-start",
      );
    }
  } else {
    console.log("[Main] No valid session — waiting for user to log in");
  }

  app.on("activate", () => {
    console.log("[Main] app activate event");
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }

    if (widgetWindow) {
      widgetWindow.show();
      widgetWindow.focus();
    } else {
      createTaskWidget();
    }
  });
});

app.on("window-all-closed", () => {
  console.log(`[Main] window-all-closed event (isQuitting: ${isQuitting})`);
  // Don't quit on window close — tray keeps the app alive
  if (process.platform !== "darwin" && isQuitting) {
    app.quit();
  }
});

app.on("before-quit", () => {
  console.log("[Main] before-quit event");
  isQuitting = true;
  if (trackingService.isTracking()) {
    console.log("[Main] Writing session_stop_quit log");
    writeLog({ type: "session_stop_quit" }).catch(() => {});
  }
});
