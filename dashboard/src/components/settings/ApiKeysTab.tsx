import {
  createApiKeyApi,
  listApiKeysApi,
  revokeApiKeyApi,
} from "@/api/organizations.api";
import { useAuthStore } from "@/store/useAuthStore";
import type { ApiKeyItem } from "@/types";
import { cn } from "@/utils/cn";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Key,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

const AVAILABLE_SCOPES = [
  "users:read",
  "users:write",
  "activities:read",
  "screenshots:read",
  "attendance:read",
  "attendance:write",
  "biometrics:read",
  "biometrics:write",
  "events:read",
  "all:read",
  "all:write",
];

export function ApiKeysTab() {
  const { currentOrgId, isOwnerOrAdmin } = useAuthStore();
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  useEffect(() => {
    if (!currentOrgId) {
      setApiKeys([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    listApiKeysApi(currentOrgId)
      .then(setApiKeys)
      .finally(() => setLoading(false));
  }, [currentOrgId]);

  async function handleRevoke(keyId: string) {
    if (!currentOrgId) return;
    await revokeApiKeyApi(currentOrgId, keyId);
    setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-14 animate-pulse rounded-lg bg-surface-hover"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-text-secondary">
          API Keys ({apiKeys.length})
        </h3>
        {isOwnerOrAdmin() && (
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Key
          </button>
        )}
      </div>

      {newKey && (
        <NewKeyBanner value={newKey} onDismiss={() => setNewKey(null)} />
      )}

      <div className="space-y-2">
        {apiKeys.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center">
            <Key className="mx-auto mb-2 h-8 w-8 text-text-muted" />
            <p className="text-sm text-text-muted">
              No API keys yet. Create one to integrate with external systems.
            </p>
          </div>
        ) : (
          apiKeys.map((key) => (
            <div
              key={key.id}
              className="flex items-center justify-between rounded-lg border border-border bg-surface-card px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-text-primary">
                    {key.name}
                  </p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium",
                      key.isActive
                        ? "bg-signal-success/10 text-signal-success"
                        : "bg-signal-error/10 text-signal-error",
                    )}
                  >
                    {key.isActive ? "Active" : "Revoked"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-text-muted">
                  {key.hint} · {key.scopes.join(", ")}
                  {key.lastUsedAt &&
                    ` · Last used ${new Date(key.lastUsedAt).toLocaleDateString()}`}
                </p>
              </div>
              {key.isActive && isOwnerOrAdmin() && (
                <button
                  onClick={() => handleRevoke(key.id)}
                  className="rounded p-1.5 text-text-muted hover:bg-signal-error/10 hover:text-signal-error"
                  title="Revoke key"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {showCreateModal && currentOrgId && (
        <CreateKeyModal
          orgId={currentOrgId}
          onClose={() => setShowCreateModal(false)}
          onCreated={(rawKey, apiKey) => {
            setApiKeys((prev) => [...prev, apiKey]);
            setNewKey(rawKey);
            setShowCreateModal(false);
          }}
        />
      )}

      <ApiInstructionsSection />
    </div>
  );
}

// ── API Instructions ──────────────────────────────────────────────────────────

export const API_BASE_URL =
  (import.meta.env.VITE_TRACKER_API_URL as string | undefined) ||
  "http://localhost:3020/api";

const ENDPOINT_DOCS = [
  {
    method: "GET",
    path: "/client/v1/users",
    scope: "users:read",
    description: "List all employees in your organization",
  },
  {
    method: "POST",
    path: "/client/v1/users",
    scope: "users:write",
    description: "Create or upsert a tracked employee",
  },
  {
    method: "GET",
    path: "/client/v1/users/:id",
    scope: "users:read",
    description: "Fetch one employee profile by tracker user ID",
  },
  {
    method: "PATCH",
    path: "/client/v1/users/:id",
    scope: "users:write",
    description: "Update an employee profile or CRM employee mapping",
  },
  {
    method: "DELETE",
    path: "/client/v1/users/:id",
    scope: "users:write",
    description: "Deactivate an employee inside the selected organization",
  },
  {
    method: "GET",
    path: "/client/v1/users/:id/activity",
    scope: "activities:read",
    description: "Fetch activity records for a specific employee",
  },
  {
    method: "GET",
    path: "/client/v1/users/:id/screenshots",
    scope: "screenshots:read",
    description: "Retrieve screenshots for a specific employee",
  },
  {
    method: "GET",
    path: "/client/v1/attendance-logs",
    scope: "attendance:read",
    description: "Get all attendance records (check-in / check-out times)",
  },
  {
    method: "GET",
    path: "/client/v1/attendance/status",
    scope: "attendance:read",
    description:
      "Read the current attendance status for the CRM employee in the request header",
  },
  {
    method: "GET",
    path: "/client/v1/attendance/history",
    scope: "attendance:read",
    description:
      "Read attendance history for the CRM employee in the request header",
  },
  {
    method: "POST",
    path: "/client/v1/attendance/clock-in",
    scope: "attendance:write",
    description:
      "Create a clock-in event for the CRM employee in the request header",
  },
  {
    method: "POST",
    path: "/client/v1/attendance/clock-out",
    scope: "attendance:write",
    description:
      "Create a clock-out event for the CRM employee in the request header",
  },
  {
    method: "POST",
    path: "/client/v1/attendance/break-start",
    scope: "attendance:write",
    description: "Start a break for the CRM employee in the request header",
  },
  {
    method: "POST",
    path: "/client/v1/attendance/break-end",
    scope: "attendance:write",
    description: "End a break for the CRM employee in the request header",
  },
  {
    method: "GET",
    path: "/client/v1/attendance/employee/:crmEmployeeId",
    scope: "attendance:read",
    description: "Fetch attendance details for one employee by CRM employee ID",
  },
  {
    method: "PUT",
    path: "/client/v1/attendance/employee/:crmEmployeeId/:date",
    scope: "attendance:write",
    description: "Create or edit one employee attendance record for a date",
  },
  {
    method: "GET",
    path: "/client/v1/attendance/audit-logs/:crmEmployeeId",
    scope: "attendance:read",
    description: "Read attendance change history for one employee",
  },
  {
    method: "GET",
    path: "/client/v1/activity/team",
    scope: "activities:read",
    description: "Get team activity summary for a date",
  },
  {
    method: "GET",
    path: "/client/v1/activity/user/:crmEmployeeId",
    scope: "activities:read",
    description:
      "Get full activity breakdown for one employee by CRM employee ID",
  },
  {
    method: "GET",
    path: "/client/v1/devices",
    scope: "users:read",
    description: "List all registered devices in your organization",
  },
  {
    method: "GET",
    path: "/client/v1/users/:id/biometrics",
    scope: "biometrics:read",
    description: "List biometric registrations for an employee",
  },
  {
    method: "POST",
    path: "/client/v1/users/:id/biometrics",
    scope: "biometrics:write",
    description: "Register a biometric reference for an employee",
  },
  {
    method: "DELETE",
    path: "/client/v1/users/:id/biometrics/:bioId",
    scope: "biometrics:write",
    description: "Remove a biometric registration from an employee",
  },
  {
    method: "GET",
    path: "/client/v1/biometric-events",
    scope: "events:read",
    description: "List biometric events (punches from hardware devices)",
  },
  {
    method: "POST",
    path: "/client/v1/biometric-event",
    scope: "attendance:write",
    description: "Submit a biometric event to auto-create attendance log",
  },
];

export function ApiInstructionsSection({
  defaultOpen = false,
  title = "API Usage Instructions",
}: {
  defaultOpen?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(text: string, id: string) {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="rounded-lg border border-border">
      {/* Collapsible header */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-brand-primary" />
          <span className="text-sm font-medium text-text-primary">{title}</span>
        </div>
        {open ? (
          <ChevronDown className="h-4 w-4 text-text-muted" />
        ) : (
          <ChevronRight className="h-4 w-4 text-text-muted" />
        )}
      </button>

      {open && (
        <div className="border-t border-border px-4 pb-5 pt-4 space-y-5">
          {/* Base URL */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Base URL
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay px-3 py-2">
              <code className="flex-1 text-xs font-mono text-text-primary">
                {API_BASE_URL}
              </code>
              <button
                onClick={() => copy(API_BASE_URL, "base-url")}
                className="flex-shrink-0 text-text-muted hover:text-text-primary"
                title="Copy base URL"
              >
                {copied === "base-url" ? (
                  <Check className="h-3.5 w-3.5 text-signal-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Authentication */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Authentication
            </p>
            <p className="mb-2 text-xs text-text-muted">
              Include your API key in the{" "}
              <code className="rounded bg-surface-overlay px-1 py-0.5 font-mono text-text-secondary">
                X-API-KEY
              </code>{" "}
              header on every request:
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay px-3 py-2">
              <code className="flex-1 text-xs font-mono text-text-primary">
                X-API-KEY: azora_...
              </code>
              <button
                onClick={() => copy("X-API-KEY: azora_...", "auth-header")}
                className="flex-shrink-0 text-text-muted hover:text-text-primary"
                title="Copy header"
              >
                {copied === "auth-header" ? (
                  <Check className="h-3.5 w-3.5 text-signal-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Example request */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Example Request
            </p>
            <div className="relative rounded-lg border border-border bg-surface-overlay px-3 py-3">
              <code className="block whitespace-pre text-xs font-mono text-text-primary">
                {`curl ${API_BASE_URL}/client/v1/users \\
  -H "X-API-KEY: azora_<your-key>"`}
              </code>
              <button
                onClick={() =>
                  copy(
                    `curl ${API_BASE_URL}/client/v1/users \\\n  -H "X-API-KEY: azora_<your-key>"`,
                    "curl-example",
                  )
                }
                className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-primary"
                title="Copy example"
              >
                {copied === "curl-example" ? (
                  <Check className="h-3.5 w-3.5 text-signal-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Endpoint reference */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Available Endpoints
            </p>
            <div className="divide-y divide-border rounded-lg border border-border">
              {ENDPOINT_DOCS.map((ep) => (
                <div
                  key={ep.path}
                  className="flex items-start gap-3 px-3 py-2.5"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold",
                      ep.method === "GET"
                        ? "bg-signal-success/10 text-signal-success"
                        : "bg-brand-primary/10 text-brand-primary",
                    )}
                  >
                    {ep.method}
                  </span>
                  <div className="min-w-0 flex-1">
                    <code className="text-xs font-mono text-text-primary">
                      {ep.path}
                    </code>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {ep.description}
                    </p>
                  </div>
                  <span className="mt-0.5 flex-shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-text-muted">
                    {ep.scope}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="rounded-lg bg-surface-hover px-3 py-3 space-y-1.5">
            <p className="text-xs font-medium text-text-secondary">Notes</p>
            <ul className="space-y-1 text-xs text-text-muted list-disc list-inside">
              <li>Responses are JSON. All timestamps are in ISO 8601 (UTC).</li>
              <li>
                User-scoped attendance routes expect the CRM employee ID in the
                <code className="font-mono text-text-secondary">
                  {" "}
                  X-CRM-EMPLOYEE-ID
                </code>
                header.
              </li>
              <li>
                Pagination uses{" "}
                <code className="font-mono text-text-secondary">
                  ?page=1&limit=50
                </code>{" "}
                query parameters.
              </li>
              <li>
                Org context is derived from the API key — no{" "}
                <code className="font-mono text-text-secondary">orgId</code>{" "}
                header needed.
              </li>
              <li>Rate limit: 1 000 requests / minute per key.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

// ── NewKeyBanner ──────────────────────────────────────────────────────────────

function NewKeyBanner({
  value,
  onDismiss,
}: {
  value: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  // Auto-copy on mount
  useEffect(() => {
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
      })
      .catch(() => {
        // Clipboard may not be available — user must copy manually
      });
  }, [value]);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-500" />
        <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
          This key will only be shown once. Save it somewhere safe immediately.
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-card p-2">
        <code className="flex-1 overflow-x-auto text-xs font-mono text-text-primary">
          {value}
        </code>
        <button
          onClick={handleCopy}
          className="flex-shrink-0 rounded p-1.5 text-text-muted hover:bg-surface-hover"
          title="Copy key"
        >
          {copied ? (
            <Check className="h-4 w-4 text-signal-success" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </div>

      {copied && (
        <p className="text-xs text-signal-success flex items-center gap-1">
          <Check className="h-3 w-3" />
          Copied to clipboard
        </p>
      )}

      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="h-4 w-4 rounded accent-brand-primary"
        />
        <span className="text-sm text-text-secondary">
          I have saved this API key and understand it cannot be retrieved again.
        </span>
      </label>

      <button
        onClick={onDismiss}
        disabled={!confirmed}
        className="w-full rounded-lg bg-brand-primary py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40"
      >
        Done — dismiss this notice
      </button>
    </div>
  );
}

function CopyableKey({
  value,
  onDismiss,
}: {
  value: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex items-center gap-2">
      <code className="flex-1 overflow-x-auto rounded bg-surface-overlay px-3 py-2 text-xs font-mono text-text-primary">
        {value}
      </code>
      <button
        onClick={handleCopy}
        className="rounded p-2 text-text-muted hover:text-text-primary"
        title="Copy"
      >
        {copied ? (
          <Check className="h-4 w-4 text-signal-success" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
      </button>
      <button
        onClick={onDismiss}
        className="rounded p-2 text-text-muted hover:text-text-primary"
        title="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function CreateKeyModal({
  orgId,
  onClose,
  onCreated,
}: {
  orgId: string;
  onClose: () => void;
  onCreated: (rawKey: string, apiKey: ApiKeyItem) => void;
}) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["all:read"]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleScope(scope: string) {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (scopes.length === 0) {
      setError("Select at least one scope.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const data = await createApiKeyApi(orgId, { name, scopes });
      onCreated(data.rawKey, data.apiKey);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to create API key.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-text-primary">
            Create API Key
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 text-text-muted hover:text-text-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Key Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CRM Integration"
              className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 px-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Scopes
            </label>
            <div className="grid grid-cols-2 gap-2">
              {AVAILABLE_SCOPES.map((scope) => (
                <label
                  key={scope}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-all",
                    scopes.includes(scope)
                      ? "border-brand-primary bg-brand-primary/5 text-brand-primary"
                      : "border-border text-text-muted hover:border-brand-primary/30",
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={scopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                  />
                  <span className="font-mono">{scope}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-surface-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {loading ? "Creating..." : "Create key"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
