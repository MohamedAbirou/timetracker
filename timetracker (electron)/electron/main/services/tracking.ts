import { desktopCapturer, powerMonitor, screen } from "electron";
import { promises as fs } from "fs";
import { join } from "path";
import sharp from "sharp";
import getActiveWindow from "../../utils/active-window";
import {
  formatDateLocal,
  formatTimeLocal,
  sanitizeId,
} from "../../utils/formatters";
import { writeLog } from "../../utils/logger";
import { getScreenshotsDir } from "../../utils/paths";
import {
  checkScreenshotPermission,
  handleScreenshotError,
} from "./permissions";
import * as stateService from "./state";
import { hideWidget, showWidget } from "..";

// ─── Configuration ───────────────────────────────────────────

const IDLE_THRESHOLD_SEC = 300; // 5 minutes — professional standard
const TIME_BLOCK_MS = 10 * 60 * 1000; // 10-minute blocks
const BLOCK_CHECK_MS = 15_000; // Check for new block every 15s
const ACTIVITY_POLL_MS = 2000;
const IDLE_POLL_MS = 2000;
const ACTIVITY_ACTIVE_THRESHOLD_SEC = 3; // If idle < 3s, user is "active"
const SCREENSHOT_MAX_WIDTH = 1280;
const SCREENSHOT_MAX_HEIGHT = 720;
const SCREENSHOT_JPEG_QUALITY = 70;
type ScreenSource = Awaited<
  ReturnType<typeof desktopCapturer.getSources>
>[number];

// ─── State ───────────────────────────────────────────────────

let tracking = false;
let paused = false;
let idle = false;
let blockCheckTimer: ReturnType<typeof setInterval> | null = null;
let idleTimer: ReturnType<typeof setInterval> | null = null;
let activityTimer: ReturnType<typeof setInterval> | null = null;
let lastActiveWindow: string | null = null;
let activityPollInFlight = false;
let screenshotInFlight = false;
let broadcastFn: (() => void) | null = null;

// Time-block state
let currentBlockStart = 0;
let blockScreenshotTimer: ReturnType<typeof setTimeout> | null = null;

// Activity level sampling per block
let blockActivitySamples = 0;
let blockActiveSamples = 0;

// ─── Screenshot Capture ──────────────────────────────────────

async function saveScreenshot(
  buffer: Buffer,
  displayId: string,
  timestamp: string,
): Promise<void> {
  if (!buffer) return;
  try {
    const date = new Date(timestamp);
    const dateFolder = formatDateLocal(date);
    const timePart = formatTimeLocal(date);
    const fileName = `${timePart}-display${sanitizeId(displayId)}.jpg`;
    const targetDir = join(getScreenshotsDir(), dateFolder);
    const filePath = join(targetDir, fileName);

    const optimized = await sharp(buffer)
      .resize({
        width: SCREENSHOT_MAX_WIDTH,
        height: SCREENSHOT_MAX_HEIGHT,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: SCREENSHOT_JPEG_QUALITY })
      .toBuffer();

    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(filePath, optimized);
    console.log(
      `[Tracking] Screenshot saved: ${filePath} (${Math.round(optimized.length / 1024)}KB)`,
    );
  } catch (error) {
    console.error(`[Tracking] Screenshot save FAILED:`, error);
    await writeLog({
      type: "error",
      detail: { message: "Screenshot save failed", error: String(error) },
    });
  }
}

function findSourceForDisplay(
  sources: ScreenSource[],
  displayId: string,
  index: number,
): ScreenSource | undefined {
  return (
    sources.find((source) => source.display_id === displayId) ??
    sources.find((source) => source.id.endsWith(displayId)) ??
    sources[index]
  );
}

async function captureScreens(): Promise<void> {
  if (screenshotInFlight || !tracking || paused || idle) {
    console.log(
      `[Tracking] captureScreens() skipped — inFlight=${screenshotInFlight}, tracking=${tracking}, paused=${paused}, idle=${idle}`,
    );
    return;
  }

  screenshotInFlight = true;
  console.log("[Tracking] Capturing screenshots...");

  try {
    const permissionBefore = stateService.getState().screenshotPermission;
    const permission = await checkScreenshotPermission();
    const permissionAfter = stateService.getState().screenshotPermission;
    if (permissionBefore !== permissionAfter && broadcastFn) {
      broadcastFn();
    }

    if (!permission.canCapture) {
      console.warn(
        `[Tracking] Screenshot skipped: ${permission.reason ?? "screen capture permission missing"}`,
      );
      return;
    }

    const timestamp = new Date().toISOString();
    const displays = screen.getAllDisplays();
    const maxDisplayWidth = Math.max(
      SCREENSHOT_MAX_WIDTH,
      ...displays.map((display) => display.size.width),
    );
    const maxDisplayHeight = Math.max(
      SCREENSHOT_MAX_HEIGHT,
      ...displays.map((display) => display.size.height),
    );
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      fetchWindowIcons: false,
      thumbnailSize: {
        width: maxDisplayWidth,
        height: maxDisplayHeight,
      },
    });
    console.log(
      `[Tracking] Found ${displays.length} display(s), ${sources.length} capture source(s)`,
    );
    if (sources.length === 0) {
      throw new Error(
        "Screen capture unavailable: no capture sources returned (permission may be missing)",
      );
    }

    for (const [index, display] of displays.entries()) {
      try {
        const displayId = String(display.id);
        const source = findSourceForDisplay(sources, displayId, index);
        if (!source) {
          const sourceIds = sources
            .map((s) => `${s.id} (display_id=${s.display_id ?? "n/a"})`)
            .join(", ");
          throw new Error(
            `Screen capture source not found for display ${displayId}. Available sources: ${sourceIds || "none"}`,
          );
        }
        if (source.thumbnail.isEmpty()) {
          throw new Error(
            `Screen capture permission error: empty thumbnail for display ${displayId}`,
          );
        }
        await saveScreenshot(source.thumbnail.toPNG(), displayId, timestamp);
      } catch (displayError) {
        if (
          displayError instanceof Error &&
          handleScreenshotError(displayError)
        ) {
          console.error(
            `[Tracking] Screenshot PERMISSION ERROR for display ${display.id}:`,
            displayError.message,
          );
          if (broadcastFn) broadcastFn();
          return;
        }
        console.error(
          `[Tracking] Screenshot FAILED for display ${display.id}:`,
          displayError,
        );
        await writeLog({
          type: "error",
          detail: {
            message: `Screenshot failed for display ${display.id}`,
            error: String(displayError),
          },
        });
      }
    }
  } catch (error) {
    if (error instanceof Error && handleScreenshotError(error)) {
      console.error(
        "[Tracking] Screenshot PERMISSION ERROR (global):",
        error.message,
      );
      if (broadcastFn) broadcastFn();
      return;
    }
    console.error("[Tracking] Screenshot capture FAILED:", error);
    await writeLog({
      type: "error",
      detail: { message: "Screenshot capture failed", error: String(error) },
    });
  } finally {
    screenshotInFlight = false;
  }
}

// ─── Time Block Management ──────────────────────────────────

function flushBlockSummary(): void {
  if (currentBlockStart > 0 && blockActivitySamples > 0) {
    const activityPercent = Math.round(
      (blockActiveSamples / blockActivitySamples) * 100,
    );
    console.log(
      `[Tracking] Block summary: ${activityPercent}% active (${blockActiveSamples}/${blockActivitySamples} samples), block started ${new Date(currentBlockStart).toISOString()}`,
    );
    writeLog({
      type: "block_summary",
      detail: {
        blockStart: new Date(currentBlockStart).toISOString(),
        blockEnd: new Date().toISOString(),
        activityPercent,
        totalSamples: blockActivitySamples,
        activeSamples: blockActiveSamples,
      },
    }).catch(() => {});
  }
}

function cancelBlockScreenshot(): void {
  if (blockScreenshotTimer) {
    clearTimeout(blockScreenshotTimer);
    blockScreenshotTimer = null;
  }
}

function startNewBlock(): void {
  // Flush previous block summary
  flushBlockSummary();

  // Reset for new block
  currentBlockStart = Date.now();
  blockActivitySamples = 0;
  blockActiveSamples = 0;
  cancelBlockScreenshot();

  if (!tracking || paused || idle) {
    console.log(
      `[Tracking] New block started but not scheduling screenshot (tracking=${tracking}, paused=${paused}, idle=${idle})`,
    );
    return;
  }

  // Schedule one random screenshot within this 10-minute block
  // Leave a 30s buffer at the end so the screenshot completes before the block ends
  const maxOffset = TIME_BLOCK_MS - 30_000;
  const randomOffsetMs = Math.floor(Math.random() * maxOffset);

  console.log(
    `[Tracking] New 10-min block started. Screenshot scheduled in ${Math.round(randomOffsetMs / 1000)}s`,
  );

  blockScreenshotTimer = setTimeout(() => {
    if (tracking && !paused && !idle) {
      console.log("[Tracking] Block screenshot timer fired — capturing now");
      captureScreens().catch(() => {});
    } else {
      console.log(
        `[Tracking] Block screenshot timer fired but skipped (tracking=${tracking}, paused=${paused}, idle=${idle})`,
      );
    }
  }, randomOffsetMs);
}

// ─── Start / Stop / Pause / Resume ──────────────────────────

export function startTracking(broadcast: () => void): void {
  if (tracking) {
    console.log("[Tracking] startTracking() — already tracking, ignoring");
    return;
  }

  tracking = true;
  paused = false;
  idle = false;
  lastActiveWindow = null;
  broadcastFn = broadcast;

  console.log("[Tracking] ====== TRACKING STARTED ======");
  console.log(
    `[Tracking] Config: idleThreshold=${IDLE_THRESHOLD_SEC}s, blockDuration=${TIME_BLOCK_MS / 1000}s, activityPoll=${ACTIVITY_POLL_MS}ms, idlePoll=${IDLE_POLL_MS}ms`,
  );

  writeLog({ type: "session_start" }).catch(() => {});

  // Take an immediate screenshot when tracking starts (login/session restore).
  captureScreens().catch((error) => {
    console.error("[Tracking] Initial screenshot FAILED:", error);
  });

  // Idle detection + activity level sampling
  idleTimer = setInterval(() => {
    if (!tracking) return;
    const idleSeconds = powerMonitor.getSystemIdleTime();

    // Activity level sampling (runs even during idle to track it)
    if (!paused) {
      blockActivitySamples++;
      if (idleSeconds < ACTIVITY_ACTIVE_THRESHOLD_SEC) {
        blockActiveSamples++;
      }
    }

    // Idle detection
    if (!idle && idleSeconds >= IDLE_THRESHOLD_SEC) {
      idle = true;
      console.log(
        `[Tracking] User went IDLE (idle for ${idleSeconds}s, threshold: ${IDLE_THRESHOLD_SEC}s)`,
      );
      writeLog({ type: "idle_start", detail: { idleSeconds } }).catch(() => {});
      // Cancel pending block screenshot — we are idle
      cancelBlockScreenshot();
      hideWidget();
    } else if (idle && idleSeconds < IDLE_THRESHOLD_SEC) {
      idle = false;
      console.log(
        `[Tracking] User RETURNED from idle (idle for ${idleSeconds}s)`,
      );
      writeLog({ type: "idle_end", detail: { idleSeconds } }).catch(() => {});
      // Start a fresh block on return from extended idle
      if (!paused) startNewBlock();
      showWidget();
    }
  }, IDLE_POLL_MS);

  // Activity polling (active window tracking)
  activityTimer = setInterval(async () => {
    if (!tracking || paused || activityPollInFlight) return;
    activityPollInFlight = true;
    try {
      const win = await getActiveWindow();
      if (!win) return;
      const key = `${win.owner?.name}|${win.title}`;
      if (key !== lastActiveWindow) {
        lastActiveWindow = key;
        // Attach running activity % from current block samples
        const activityPercent =
          blockActivitySamples > 0
            ? Math.round((blockActiveSamples / blockActivitySamples) * 100)
            : null;
        // Detect input type from system idle time.
        // getSystemIdleTime() returns seconds since last keyboard OR mouse input.
        // < 3s means user just provided input (window switch = keyboard or mouse).
        const idleSecs = powerMonitor.getSystemIdleTime();
        const input = idle
          ? "none"
          : idleSecs < ACTIVITY_ACTIVE_THRESHOLD_SEC
            ? "both"
            : "mouse";
        console.log(
          `[Tracking] Active window changed: ${win.owner?.name} — "${win.title?.slice(0, 60)}" (activity: ${activityPercent ?? "?"}%, input: ${input})`,
        );
        await writeLog({
          type: "activity",
          detail: {
            app: win.owner?.name || null,
            windowTitle: win.title || null,
            input,
            activityPercent,
          },
        });
      }
    } finally {
      activityPollInFlight = false;
    }
  }, ACTIVITY_POLL_MS);

  // Start the first time block (with random screenshot)
  startNewBlock();
  showWidget();

  // Check every 15s if we've crossed into a new block
  blockCheckTimer = setInterval(() => {
    if (!tracking) return;
    const elapsed = Date.now() - currentBlockStart;
    if (elapsed >= TIME_BLOCK_MS) {
      console.log(
        `[Tracking] Block time elapsed (${Math.round(elapsed / 1000)}s), starting new block`,
      );
      startNewBlock();
    }
  }, BLOCK_CHECK_MS);

  broadcast();
}

export function stopTracking(): void {
  if (!tracking) {
    console.log("[Tracking] stopTracking() — not tracking, ignoring");
    return;
  }

  console.log("[Tracking] ====== TRACKING STOPPED ======");

  // Flush the final block summary before stopping
  flushBlockSummary();
  hideWidget();

  tracking = false;
  paused = false;

  cancelBlockScreenshot();
  if (blockCheckTimer) {
    clearInterval(blockCheckTimer);
    blockCheckTimer = null;
  }
  if (idleTimer) {
    clearInterval(idleTimer);
    idleTimer = null;
  }
  if (activityTimer) {
    clearInterval(activityTimer);
    activityTimer = null;
  }

  currentBlockStart = 0;
  blockActivitySamples = 0;
  blockActiveSamples = 0;
  lastActiveWindow = null;
  activityPollInFlight = false;
  screenshotInFlight = false;

  writeLog({ type: "session_stop" }).catch(() => {});
  if (broadcastFn) broadcastFn();
}

export function pauseTracking(): void {
  if (!tracking || paused) {
    console.log(
      `[Tracking] pauseTracking() — skipped (tracking=${tracking}, paused=${paused})`,
    );
    return;
  }
  paused = true;
  console.log("[Tracking] ====== TRACKING PAUSED ======");
  // Cancel pending screenshot — paused users should not be captured
  cancelBlockScreenshot();
  writeLog({ type: "tracking_paused" }).catch(() => {});
}

export function resumeTracking(): void {
  if (!tracking || !paused) {
    console.log(
      `[Tracking] resumeTracking() — skipped (tracking=${tracking}, paused=${paused})`,
    );
    return;
  }
  paused = false;
  console.log("[Tracking] ====== TRACKING RESUMED ======");
  writeLog({ type: "tracking_resumed" }).catch(() => {});
  // Start a new block with a fresh random screenshot schedule
  startNewBlock();
}

export function isTracking(): boolean {
  return tracking;
}

export function isPaused(): boolean {
  return paused;
}
