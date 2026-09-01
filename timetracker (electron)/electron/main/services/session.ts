import { safeStorage, session } from "electron";
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "fs";
import { getSessionFilePath } from "../../utils/paths";
import type { User } from "@shared/types";

let authToken: string | null = null;
let refreshToken: string | null = null;
let currentUser: User | null = null;
let currentOrgId: string | null = null;
let currentOrgRole: string | null = null;

export function getAuthToken(): string | null {
  return authToken;
}

export function setAuthToken(token: string | null): void {
  console.log(
    `[Session] setAuthToken() — ${token ? `set (${token.length} chars, starts: ${token.slice(0, 12)}...)` : "cleared to null"}`,
  );
  authToken = token;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export function setRefreshToken(token: string | null): void {
  console.log(
    `[Session] setRefreshToken() — ${token ? `set (${token.length} chars, starts: ${token.slice(0, 12)}...)` : "cleared to null"}`,
  );
  refreshToken = token;
}

export function getCurrentUser(): User | null {
  return currentUser;
}

export function setCurrentUser(user: User | null): void {
  console.log(
    `[Session] setCurrentUser() — ${user ? `${user.fullName} (id: ${user.id}, email: ${user.email})` : "cleared to null"}`,
  );
  currentUser = user;
}

export function getOrgId(): string | null {
  return currentOrgId;
}

export function setOrgId(id: string | null): void {
  console.log(`[Session] setOrgId() — ${id ?? "cleared to null"}`);
  currentOrgId = id;
}

export function getOrgRole(): string | null {
  return currentOrgRole;
}

export function setOrgRole(role: string | null): void {
  console.log(`[Session] setOrgRole() — ${role ?? "cleared to null"}`);
  currentOrgRole = role;
}

export async function saveSession(): Promise<void> {
  try {
    const filePath = getSessionFilePath();
    const payload = {
      token: authToken,
      refreshToken,
      user: currentUser,
      orgId: currentOrgId,
      orgRole: currentOrgRole,
    };
    const jsonStr = JSON.stringify(payload);

    const canEncrypt = safeStorage.isEncryptionAvailable();
    console.log(
      `[Session] saveSession() — path: ${filePath}, encrypted: ${canEncrypt}, tokenPresent: ${!!authToken}, refreshTokenPresent: ${!!refreshToken}, user: ${currentUser?.fullName || "none"}, orgId: ${currentOrgId ?? "none"}`,
    );

    // Encrypt token at rest if safeStorage is available
    if (canEncrypt) {
      const encrypted = safeStorage.encryptString(jsonStr);
      writeFileSync(filePath, encrypted);
    } else {
      writeFileSync(filePath, jsonStr, "utf8");
    }
    console.log("[Session] saveSession() — saved successfully");
  } catch (err) {
    console.error("[Session] saveSession() FAILED:", err);
  }
}

export async function loadSession(apiBase: string): Promise<boolean> {
  console.log(`[Session] loadSession() — apiBase: ${apiBase}`);
  try {
    const filePath = getSessionFilePath();
    if (!existsSync(filePath)) {
      console.log(`[Session] loadSession() — no session file at ${filePath}`);
      return false;
    }

    console.log(`[Session] loadSession() — found session file at ${filePath}`);
    let jsonStr: string;
    const raw = readFileSync(filePath);

    // Try decrypting first
    if (safeStorage.isEncryptionAvailable()) {
      try {
        jsonStr = safeStorage.decryptString(raw);
        console.log("[Session] loadSession() — decrypted session file");
      } catch {
        // Fallback: might be an old unencrypted file
        jsonStr = raw.toString("utf8");
        console.log(
          "[Session] loadSession() — decryption failed, using as plaintext",
        );
      }
    } else {
      jsonStr = raw.toString("utf8");
      console.log(
        "[Session] loadSession() — encryption not available, using as plaintext",
      );
    }

    const data = JSON.parse(jsonStr);
    if (data.token) {
      authToken = data.token;
      console.log(
        `[Session] loadSession() — loaded token (${authToken!.length} chars)`,
      );
    } else {
      console.warn("[Session] loadSession() — no token in session file");
    }
    if (data.refreshToken) {
      refreshToken = data.refreshToken;
      console.log(
        `[Session] loadSession() — loaded refresh token (${refreshToken!.length} chars)`,
      );
    } else {
      console.warn(
        "[Session] loadSession() — no refresh token in session file",
      );
    }
    if (data.user) {
      currentUser = data.user;
      console.log(
        `[Session] loadSession() — loaded user: ${currentUser!.fullName} (id: ${currentUser!.id})`,
      );
    } else {
      console.warn("[Session] loadSession() — no user in session file");
    }
    if (data.orgId) {
      currentOrgId = data.orgId;
      console.log(`[Session] loadSession() — loaded orgId: ${currentOrgId}`);
    } else {
      console.warn("[Session] loadSession() — no orgId in session file");
    }
    if (data.orgRole) {
      currentOrgRole = data.orgRole;
    }

    // Also try extracting token from cookies
    if (!authToken) {
      console.log(
        "[Session] loadSession() — no token from file, trying cookies...",
      );
      const cookieToken = await getCookieToken(apiBase);
      if (cookieToken) {
        authToken = cookieToken;
        console.log(
          `[Session] loadSession() — got token from cookies (${cookieToken.length} chars)`,
        );
      } else {
        console.warn("[Session] loadSession() — no token from cookies either");
      }
    }

    const valid = !!(
      (authToken || refreshToken) &&
      currentUser &&
      currentOrgId
    );
    console.log(
      `[Session] loadSession() — result: ${valid ? "VALID session" : "INVALID (missing " + (!(authToken || refreshToken) ? "credentials" : !currentUser ? "user" : "orgId") + ")"}`,
    );
    // If incomplete session (missing orgId), clear to force fresh login
    if (!valid) {
      authToken = null;
      refreshToken = null;
      currentUser = null;
      currentOrgId = null;
      currentOrgRole = null;
    }
    return valid;
  } catch (err) {
    console.error("[Session] loadSession() FAILED:", err);
    return false;
  }
}

export async function getCookieToken(apiBase: string): Promise<string | null> {
  console.log(
    `[Session] getCookieToken() — searching for 'token' cookie (apiBase: ${apiBase})`,
  );
  try {
    const cookies = await session.defaultSession.cookies.get({ name: "token" });
    if (cookies.length > 0) {
      console.log(
        `[Session] getCookieToken() — found generic cookie (${cookies[0].value.length} chars)`,
      );
      return cookies[0].value;
    }
    // Try with origin
    const originCookies = await session.defaultSession.cookies.get({
      url: apiBase,
      name: "token",
    });
    if (originCookies.length > 0) {
      console.log(
        `[Session] getCookieToken() — found origin-scoped cookie (${originCookies[0].value.length} chars)`,
      );
      return originCookies[0].value;
    }
    console.log("[Session] getCookieToken() — no token cookie found");
  } catch (err) {
    console.warn("[Session] getCookieToken() — cookies not available:", err);
  }
  return null;
}

export async function clearSession(): Promise<void> {
  console.log("[Session] clearSession() — clearing all session data");
  authToken = null;
  refreshToken = null;
  currentUser = null;
  currentOrgId = null;
  currentOrgRole = null;

  try {
    const filePath = getSessionFilePath();
    if (existsSync(filePath)) {
      unlinkSync(filePath);
      console.log(
        `[Session] clearSession() — deleted session file: ${filePath}`,
      );
    }
  } catch (err) {
    console.warn("[Session] clearSession() — failed to delete file:", err);
  }

  try {
    await session.defaultSession.clearStorageData();
    const cookies = await session.defaultSession.cookies.get({});
    console.log(
      `[Session] clearSession() — clearing ${cookies.length} cookies`,
    );
    for (const cookie of cookies) {
      const url = `${cookie.secure ? "https" : "http"}://${cookie.domain?.replace(/^\./, "")}${cookie.path}`;
      await session.defaultSession.cookies.remove(url, cookie.name);
    }
    console.log("[Session] clearSession() — all cookies cleared");
  } catch (err) {
    console.warn("[Session] clearSession() — failed to clear cookies:", err);
  }
}
