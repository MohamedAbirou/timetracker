import type { ApiResponse, AttendanceStatus } from "@shared/types";
import { net } from "electron";
import { hostname } from "os";
import { formatDateLocal } from "../../utils/formatters";
import * as sessionService from "./session";
import * as stateService from "./state";

// API base URL — reads from env or defaults to local backend
// export const API_BASE =
//   process.env.AZORA_API_BASE || "https://bk-fin.azora.biz/api";
export const API_BASE =
  process.env.AZORA_API_BASE || "http://localhost:3020/api";

const isDev = process.argv.includes("--dev") || !process.defaultApp === false;

console.log(`[API] Initialized — base URL: ${API_BASE}, isDev: ${isDev}`);

// ─── Caching ─────────────────────────────────────────────────

interface CacheEntry {
  data: unknown;
  timestamp: number;
  ttl: number;
}

const cache: Record<string, CacheEntry> = {
  allowedIps: { data: null, timestamp: 0, ttl: 5 * 60 * 1000 },
  attendanceStatus: { data: null, timestamp: 0, ttl: 30 * 1000 },
  currentIp: { data: null, timestamp: 0, ttl: 60 * 1000 },
};

const pendingRequests = new Map<string, Promise<ApiResponse>>();

interface UnauthorizedDetails {
  endpoint: string;
  method: string;
  status: number;
  message: string;
}

type UnauthorizedHandler = (
  details: UnauthorizedDetails,
) => void | Promise<void>;

let unauthorizedHandler: UnauthorizedHandler | null = null;
let unauthorizedHandlerInFlight = false;
let refreshPromise: Promise<boolean> | null = null;

export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
): void {
  unauthorizedHandler = handler;
}

function getCacheKey(endpoint: string, params: unknown = {}): string {
  return `${endpoint}:${JSON.stringify(params)}`;
}

function isCacheValid(entry: CacheEntry): boolean {
  return entry.data !== null && Date.now() - entry.timestamp < entry.ttl;
}

function buildBaseHeaders(): Record<string, string> {
  const deviceName = hostname();

  return {
    "X-Session-Client": "desktop",
    "X-Device-Id": deviceName,
    "X-Device-Name": deviceName,
  };
}

interface NativeRefreshResponse {
  token: string;
  refreshToken?: string;
  user: NonNullable<ReturnType<typeof sessionService.getCurrentUser>>;
  currentOrg: { id: string; role: string } | null;
  message?: string;
}

export async function refreshAuthSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const currentRefreshToken = sessionService.getRefreshToken();
      if (!currentRefreshToken) {
        console.warn("[API] refreshAuthSession() — no refresh token available");
        return false;
      }

      try {
        const response = await net.fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          headers: {
            ...buildBaseHeaders(),
            "Content-Type": "application/json",
          },
          credentials: "include" as RequestCredentials,
          body: JSON.stringify({ refreshToken: currentRefreshToken }),
        });

        const data = (await response.json()) as NativeRefreshResponse;

        if (!response.ok) {
          console.warn(
            `[API] refreshAuthSession() FAILED — ${response.status}: ${data.message || "Unknown error"}`,
          );
          return false;
        }

        if (
          !data.token ||
          !data.refreshToken ||
          !data.user ||
          !data.currentOrg
        ) {
          console.warn(
            "[API] refreshAuthSession() — missing token, refresh token, user, or current org",
          );
          return false;
        }

        sessionService.setAuthToken(data.token);
        sessionService.setRefreshToken(data.refreshToken);
        sessionService.setCurrentUser(data.user);
        sessionService.setOrgId(data.currentOrg.id);
        sessionService.setOrgRole(data.currentOrg.role);
        await sessionService.saveSession();

        console.log(
          "[API] refreshAuthSession() — session refreshed successfully",
        );
        return true;
      } catch (err) {
        console.error("[API] refreshAuthSession() EXCEPTION:", err);
        return false;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

async function executeRequest(
  endpoint: string,
  method: string,
  body: unknown,
  isMultipart: boolean,
  allowRefreshRetry = true,
): Promise<ApiResponse> {
  const url = `${API_BASE}${endpoint}`;
  const headers: Record<string, string> = buildBaseHeaders();

  const authToken = sessionService.getAuthToken();
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
    console.log(
      `[API] --> ${method} ${url} (token: ${authToken.slice(0, 12)}...${authToken.slice(-4)})`,
    );
  } else {
    console.warn(
      `[API] --> ${method} ${url} (NO AUTH TOKEN — request will likely fail!)`,
    );
  }

  const orgId = sessionService.getOrgId();
  if (orgId) {
    headers["X-Organization-Id"] = orgId;
  }

  const startTime = Date.now();
  try {
    const options: RequestInit = {
      method,
      headers,
      credentials: "include" as RequestCredentials,
    };

    if (body || method === "POST" || method === "PUT") {
      if (isMultipart) {
        options.body = body as BodyInit;
        console.log(`[API]     body: [multipart FormData]`);
      } else {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body || {});
        const safeBody = endpoint.includes("/auth/login")
          ? {
              email: (body as Record<string, unknown>)?.email,
              password: "***",
            }
          : body;
        console.log(`[API]     body:`, JSON.stringify(safeBody));
      }
    }

    const response = await net.fetch(url, options);
    const elapsed = Date.now() - startTime;
    const data = await response.json();

    if (!response.ok) {
      const message = (data as Record<string, unknown>).message || "API Error";

      console.error(
        `[API] <-- ${method} ${url} — ${response.status} FAILED (${elapsed}ms):`,
        message || JSON.stringify(data).slice(0, 200),
      );

      if (
        response.status === 401 &&
        authToken &&
        allowRefreshRetry &&
        endpoint !== "/auth/login" &&
        endpoint !== "/auth/refresh" &&
        endpoint !== "/auth/logout"
      ) {
        const refreshed = await refreshAuthSession();
        if (refreshed) {
          return executeRequest(endpoint, method, body, isMultipart, false);
        }
      }

      if (
        response.status === 401 &&
        authToken &&
        endpoint !== "/auth/login" &&
        endpoint !== "/auth/refresh" &&
        unauthorizedHandler &&
        !unauthorizedHandlerInFlight
      ) {
        unauthorizedHandlerInFlight = true;
        void Promise.resolve(
          unauthorizedHandler({
            endpoint,
            method,
            status: response.status,
            message: String(message),
          }),
        )
          .catch((handlerErr) => {
            console.error(
              `[API] Unauthorized handler FAILED for ${method} ${endpoint}:`,
              handlerErr,
            );
          })
          .finally(() => {
            unauthorizedHandlerInFlight = false;
          });
      }

      return {
        ok: false,
        status: response.status,
        message: String(message),
      };
    }

    console.log(
      `[API] <-- ${method} ${url} — ${response.status} OK (${elapsed}ms)`,
    );

    return { ok: true, status: response.status, data };
  } catch (err) {
    const elapsed = Date.now() - startTime;
    const message = err instanceof Error ? err.message : "Network error";
    console.error(
      `[API] NETWORK ERROR for ${method} ${url} (${elapsed}ms):`,
      message,
    );
    if (err instanceof Error && err.stack) {
      console.error(
        `[API]     stack:`,
        err.stack.split("\n").slice(0, 3).join(" | "),
      );
    }
    return { ok: false, message: "Network error" };
  }
}

// ─── Core API Call ───────────────────────────────────────────

export async function apiCall(
  endpoint: string,
  method = "GET",
  body: unknown = null,
  isMultipart = false,
): Promise<ApiResponse> {
  const cacheKey = getCacheKey(endpoint, method === "GET" ? body : {});

  // Check cache for GET requests
  if (method === "GET") {
    if (
      endpoint.includes("/attendance/allowed-ips") &&
      isCacheValid(cache.allowedIps)
    ) {
      console.log(
        `[API] CACHE HIT for ${endpoint} (allowedIps, age: ${Date.now() - cache.allowedIps.timestamp}ms / TTL ${cache.allowedIps.ttl}ms)`,
      );
      return { ok: true, data: cache.allowedIps.data };
    }
    if (endpoint.includes("/attendance/status")) {
      const url = new URL(endpoint, "http://dummy"); // dummy base just for parsing
      const requestedDate = url.searchParams.get("date");

      const todayStr = formatDateLocal(new Date());

      // Only use cache when asking for today (normal polling path)
      if (requestedDate === todayStr && isCacheValid(cache.attendanceStatus)) {
        console.log(
          `[API] CACHE HIT for today's attendanceStatus (age: ${Date.now() - cache.attendanceStatus.timestamp}ms)`,
        );
        return { ok: true, data: cache.attendanceStatus.data };
      }

      // Historical requests or no date → always fresh
      console.log(
        `[API] CACHE BYPASS — ${requestedDate ? `date=${requestedDate}` : "no date param"}`,
      );
    }
  }

  // Deduplicate identical in-flight requests
  if (pendingRequests.has(cacheKey)) {
    console.log(
      `[API] DEDUP — reusing in-flight request for ${method} ${endpoint}`,
    );
    return pendingRequests.get(cacheKey)!;
  }

  const requestPromise = (async (): Promise<ApiResponse> => {
    try {
      const result = await executeRequest(endpoint, method, body, isMultipart);

      // Cache successful GET responses
      if (result.ok && method === "GET") {
        if (endpoint.includes("/attendance/allowed-ips")) {
          cache.allowedIps = {
            data: result.data,
            timestamp: Date.now(),
            ttl: cache.allowedIps.ttl,
          };
          console.log(
            `[API]     cached allowedIps for ${cache.allowedIps.ttl}ms`,
          );
        } else if (endpoint.includes("/attendance/status")) {
          const url = new URL(endpoint, "http://dummy");
          const requestedDate = url.searchParams.get("date");
          const todayStr = formatDateLocal(new Date());

          // Only cache when it's today's data
          if (requestedDate === todayStr) {
            cache.attendanceStatus = {
              data: result.data,
              timestamp: Date.now(),
              ttl: cache.attendanceStatus.ttl,
            };
            console.log(
              `[API]     cached attendanceStatus (today) for ${cache.attendanceStatus.ttl}ms`,
            );
          } else {
            console.log(
              `[API]     NOT caching — historical or unspecified date (${requestedDate || "none"})`,
            );
          }
        }
      }

      return result;
    } finally {
      pendingRequests.delete(cacheKey);
    }
  })();

  pendingRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

// ─── IP Checking ─────────────────────────────────────────────

export async function checkIp(): Promise<void> {
  console.log("[IP] Checking public IP...");
  if (isCacheValid(cache.currentIp)) {
    const cached = cache.currentIp.data as {
      currentPublicIp: string;
      hasIpWarning: boolean;
    };
    console.log(
      `[IP] CACHE HIT — IP: ${cached.currentPublicIp}, warning: ${cached.hasIpWarning}`,
    );
    stateService.setState(cached);
    return;
  }

  try {
    const res = await net.fetch("https://api.ipify.org?format=json");
    const data = await res.json();
    const currentPublicIp = (data as { ip: string }).ip;
    const { allowedIps } = stateService.getState();

    console.log(
      `[IP] Public IP: ${currentPublicIp} | Allowed IPs: [${allowedIps.join(", ")}]`,
    );

    const hasIpWarning =
      allowedIps.length > 0 && !allowedIps.includes(currentPublicIp);
    const result = { currentPublicIp, hasIpWarning };

    console.log(
      `[IP] Warning: ${hasIpWarning} (${allowedIps.length} allowed IPs configured)`,
    );

    cache.currentIp = {
      data: result,
      timestamp: Date.now(),
      ttl: cache.currentIp.ttl,
    };
    stateService.setState(result);
  } catch (err) {
    console.error("[IP] Failed to get public IP:", err);
  }
}

// ─── Fetch Helpers ───────────────────────────────────────────

export async function fetchAllowedIps(): Promise<ApiResponse> {
  console.log("[API] fetchAllowedIps() called");
  const res = await apiCall("/attendance/allowed-ips");
  if (res.ok && res.data) {
    const ips = (res.data as { allowedIps: string[] }).allowedIps || [];
    console.log(`[API] fetchAllowedIps: got ${ips.length} IPs:`, ips);
    stateService.setState({ allowedIps: ips });
    await checkIp();
  } else {
    console.warn("[API] fetchAllowedIps: failed —", res.message);
  }
  return res;
}

export async function fetchAttendanceStatus(): Promise<
  ApiResponse<AttendanceStatus>
> {
  const today = formatDateLocal(new Date());
  console.log(`[API] fetchAttendanceStatus() for date: ${today}`);
  const res = await apiCall(`/attendance/status?date=${today}`);
  if (res.ok && res.data) {
    const data = res.data as AttendanceStatus;
    console.log(
      `[API] fetchAttendanceStatus result:`,
      JSON.stringify({
        checkInTime: data.checkInTime,
        checkOutTime: data.checkOutTime,
        isPaused: data.isPaused,
        pauseEventsCount: data.pauseEvents?.length,
        totalPausedSeconds: data.totalPausedSeconds,
      }),
    );
    stateService.setState({
      checkInTime: data.checkInTime || null,
      checkOutTime: data.checkOutTime || null,
      isPaused: data.isPaused || false,
      pauseEvents: data.pauseEvents || [],
      totalPausedSeconds: data.totalPausedSeconds || 0,
      attendanceChecked: true,
    });
  } else {
    console.warn(`[API] fetchAttendanceStatus: failed —`, res.message);
  }
  return res as ApiResponse<AttendanceStatus>;
}

export function invalidateCache(pattern: string): void {
  console.log(`[API] invalidateCache("${pattern}")`);
  if (pattern === "all") {
    for (const key of Object.keys(cache)) {
      cache[key].data = null;
      cache[key].timestamp = 0;
    }
  } else if (cache[pattern]) {
    cache[pattern].data = null;
    cache[pattern].timestamp = 0;
  }
}
