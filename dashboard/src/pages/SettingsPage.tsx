import { ApiKeysTab } from "@/components/settings/ApiKeysTab";
import { BillingTab } from "@/components/settings/BillingTab";
import { MembersTab } from "@/components/settings/MembersTab";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  updateOrganizationApi,
  deleteOrganizationApi,
} from "@/api/organizations.api";
import { updateProfileApi, changePasswordApi } from "@/api/auth.api";
import { useBackendHealth } from "@/hooks/useBackendHealth";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { useAuthStore } from "@/store/useAuthStore";
import { PRESET_LABELS, useDateStore } from "@/store/useDateStore";
import { useThemeStore, type ThemeMode } from "@/store/useThemeStore";
import { cn } from "@/utils/cn";
import { getBrowserTimezone } from "@/utils/displayTime";
import {
  Activity,
  Building2,
  Check,
  CreditCard,
  Key,
  Monitor,
  Moon,
  Save,
  Server,
  Settings2,
  Shield,
  Sun,
  Trash2,
  User,
  Users,
  Users2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

type SettingsTab =
  | "general"
  | "organization"
  | "members"
  | "api-keys"
  | "billing";

const tabs: { id: SettingsTab; label: string; icon: typeof Users }[] = [
  { id: "general", label: "General", icon: Settings2 },
  { id: "organization", label: "Organization", icon: Building2 },
  { id: "members", label: "Members", icon: Users2 },
  { id: "api-keys", label: "API Keys", icon: Key },
  { id: "billing", label: "Billing", icon: CreditCard },
];

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentOrgRole, isOwnerOrAdmin } = useAuthStore();
  const canManageApiKeys = isOwnerOrAdmin();
  const availableTabs = useMemo(() => {
    const baseTabs =
      currentOrgRole === "MANAGER"
        ? tabs.filter((tab) => tab.id === "general")
        : tabs;

    return canManageApiKeys
      ? baseTabs
      : baseTabs.filter((tab) => tab.id !== "api-keys");
  }, [canManageApiKeys, currentOrgRole]);
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");

  useEffect(() => {
    const requestedTab = searchParams.get("tab") as SettingsTab | null;
    const nextTab = availableTabs.some((tab) => tab.id === requestedTab)
      ? (requestedTab as SettingsTab)
      : "general";

    setActiveTab((current) => (current === nextTab ? current : nextTab));

    if (requestedTab && nextTab !== requestedTab) {
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.set("tab", nextTab);
      setSearchParams(nextSearchParams, { replace: true });
    }
  }, [availableTabs, searchParams, setSearchParams]);

  function handleTabChange(tabId: SettingsTab) {
    setActiveTab(tabId);
    const nextSearchParams = new URLSearchParams(searchParams);
    if (tabId === "general") {
      nextSearchParams.delete("tab");
    } else {
      nextSearchParams.set("tab", tabId);
    }
    setSearchParams(nextSearchParams, { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your organization and preferences"
      />

      {/* Tab navigation */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-card p-1">
        {availableTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-all",
                activeTab === tab.id
                  ? "bg-brand-primary text-white shadow-sm"
                  : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {activeTab === "general" && <GeneralTab />}
      {currentOrgRole !== "MANAGER" && activeTab === "organization" && (
        <OrganizationTab />
      )}
      {currentOrgRole !== "MANAGER" && activeTab === "members" && (
        <MembersTab />
      )}
      {canManageApiKeys && activeTab === "api-keys" && <ApiKeysTab />}
      {currentOrgRole !== "MANAGER" && activeTab === "billing" && (
        <BillingTab />
      )}
    </div>
  );
}

function GeneralTab() {
  const { user, currentOrgRole, setAuth, token } = useAuthStore();
  const { mode, setMode } = useThemeStore();
  const { preset, setPreset } = useDateStore();
  const { data: employees } = useEmployeesOverview();
  const { data: health, isLoading: healthLoading } = useBackendHealth();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [jobTitle, setJobTitle] = useState(user?.jobTitle ?? "");
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const updated = await updateProfileApi({ fullName, jobTitle });
      if (user && token) {
        setAuth(token, {
          ...user,
          fullName: updated.fullName,
          jobTitle: updated.jobTitle,
        });
      }
      toast.success("Profile updated");
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Failed to update profile");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPasswordSaving(true);
    try {
      await changePasswordApi(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password changed");
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Failed to change password");
    } finally {
      setPasswordSaving(false);
    }
  }

  const themes: { value: ThemeMode; icon: typeof Sun; label: string }[] = [
    { value: "light", icon: Sun, label: "Light" },
    { value: "dark", icon: Moon, label: "Dark" },
    { value: "system", icon: Monitor, label: "System" },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Profile card */}
      <form onSubmit={handleProfileSave} className="card p-6 space-y-4">
        <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
          <User className="h-4 w-4" />
          Profile
        </h3>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Full Name
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Job Title
            </label>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Software Engineer"
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Email
            </label>
            <p className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm text-text-muted">
              {user?.email}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-brand-primary" />
            <p className="text-xs text-text-muted capitalize">
              {currentOrgRole?.toLowerCase() ?? "—"}
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={profileSaving}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          {profileSaving ? "Saving…" : "Save changes"}
        </button>
      </form>

      {/* Change password */}
      <form onSubmit={handlePasswordChange} className="card p-6 space-y-4">
        <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
          <Shield className="h-4 w-4" />
          Change Password
        </h3>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Current Password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              New Password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={passwordSaving}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
        >
          <Check className="h-3.5 w-3.5" />
          {passwordSaving ? "Updating…" : "Update password"}
        </button>
      </form>

      {/* System info */}
      <div className="card p-6">
        <h3 className="text-sm font-medium text-text-secondary mb-4 flex items-center gap-2">
          <Users className="h-4 w-4" />
          System Information
        </h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-text-muted">Total Employees</p>
            <p className="text-lg font-bold text-text-primary">
              {employees?.length ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Currently Active</p>
            <p className="text-lg font-bold text-signal-success">
              {employees?.filter((e) => e.isCheckedIn && !e.isCurrentlyPaused)
                .length ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Version</p>
            <p className="text-lg font-bold text-text-primary">2.0.0</p>
          </div>
        </div>
      </div>

      {/* Appearance */}
      <div className="card p-6">
        <h3 className="text-sm font-medium text-text-secondary mb-4">
          Appearance
        </h3>
        <div className="flex gap-3">
          {themes.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.value}
                onClick={() => setMode(t.value)}
                className={cn(
                  "flex flex-1 flex-col items-center gap-2 rounded-lg border p-4 transition-all",
                  mode === t.value
                    ? "border-brand-primary bg-brand-primary/5 text-brand-primary"
                    : "border-border text-text-muted hover:border-brand-primary/30 hover:text-text-primary",
                )}
              >
                <Icon className="h-6 w-6" />
                <span className="text-xs font-medium">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Backend Health */}
      <div className="card p-6">
        <h3 className="text-sm font-medium text-text-secondary mb-4 flex items-center gap-2">
          <Server className="h-4 w-4" />
          Backend Health
        </h3>
        {healthLoading ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="animate-pulse space-y-2">
                <div className="h-3 w-20 rounded bg-surface-hover" />
                <div className="h-5 w-16 rounded bg-surface-hover" />
              </div>
            ))}
          </div>
        ) : health ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-text-muted">Status</p>
              <div className="flex items-center gap-2 mt-1">
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    health.status === "ok"
                      ? "bg-signal-success animate-pulse"
                      : "bg-signal-error",
                  )}
                />
                <p
                  className={cn(
                    "text-sm font-semibold",
                    health.status === "ok"
                      ? "text-signal-success"
                      : "text-signal-error",
                  )}
                >
                  {health.status === "ok" ? "Healthy" : "Unhealthy"}
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs text-text-muted">Uptime</p>
              <p className="text-lg font-bold text-text-primary">
                {health.uptime !== undefined
                  ? formatUptime(health.uptime)
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Last Check</p>
              <p className="text-sm font-medium text-text-primary">
                {health.timestamp
                  ? new Date(health.timestamp).toLocaleTimeString()
                  : "—"}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-signal-error">
            <Activity className="h-4 w-4" />
            Unable to reach backend
          </div>
        )}
      </div>

      {/* Default date range */}
      <div className="card p-6 md:col-span-2">
        <h3 className="text-sm font-medium text-text-secondary mb-4">
          Default Date Range
        </h3>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {(
            [
              "today",
              "yesterday",
              "last7",
              "last30",
              "thisMonth",
              "lastMonth",
            ] as const
          ).map((p) => (
            <button
              key={p}
              onClick={() => setPreset(p)}
              className={cn(
                "rounded-lg border px-3 py-2 text-xs font-medium transition-all",
                preset === p
                  ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                  : "border-border text-text-muted hover:border-brand-primary/30 hover:text-text-primary",
              )}
            >
              {PRESET_LABELS[p]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

// ── Organization tab ─────────────────────────────────────────

function OrganizationTab() {
  const {
    currentOrgId,
    currentOrgRole,
    organizations,
    setOrganizations,
    logout,
  } = useAuthStore();
  const navigate = useNavigate();

  const currentOrg = organizations.find((o) => o.orgId === currentOrgId);
  const browserTimezone = getBrowserTimezone();

  const [name, setName] = useState(currentOrg?.orgName ?? "");
  const timezone = browserTimezone;
  const [saving, setSaving] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);

  const isOwner = currentOrgRole === "OWNER";

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!currentOrgId) return;
    setSaving(true);
    try {
      await updateOrganizationApi(currentOrgId, {
        name,
        timezone,
      });
      setOrganizations(
        organizations.map((o) =>
          o.orgId === currentOrgId ? { ...o, orgName: name } : o,
        ),
      );
      toast.success("Organization updated");
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ?? "Failed to update organization",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!currentOrgId || deleteConfirm !== currentOrg?.orgName) return;
    setDeleting(true);
    try {
      await deleteOrganizationApi(currentOrgId);
      logout();
      navigate("/login", { replace: true });
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ?? "Failed to delete organization",
      );
      setDeleting(false);
    }
  }

  if (!currentOrg) return null;

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="card p-6 space-y-4">
        <h3 className="text-sm font-medium text-text-secondary flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Organization Details
        </h3>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Organization Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={!isOwner}
              className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none disabled:opacity-60"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Browser timezone
            </label>
            <div className="rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary">
              {timezone}
            </div>
            <p className="mt-1 text-[11px] text-text-muted">
              Detected automatically from the current browser.
            </p>
          </div>
        </div>

        {isOwner && (
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save changes"}
          </button>
        )}
      </form>

      {/* Danger zone — OWNER only */}
      {isOwner && (
        <div className="card border-signal-error/30 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-signal-error flex items-center gap-2">
            <Trash2 className="h-4 w-4" />
            Danger Zone
          </h3>
          <p className="text-sm text-text-muted">
            Permanently delete this organization and all its data. This action
            cannot be undone.
          </p>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-text-secondary">
              Type <strong>{currentOrg.orgName}</strong> to confirm
            </label>
            <input
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder={currentOrg.orgName}
              className="w-full rounded-lg border border-signal-error/30 bg-surface-overlay px-3 py-2 text-sm text-text-primary focus:border-signal-error focus:outline-none"
            />
          </div>
          <button
            onClick={handleDelete}
            disabled={deleting || deleteConfirm !== currentOrg.orgName}
            className="flex items-center gap-2 rounded-lg bg-signal-error px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {deleting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Deleting…
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                Delete organization
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
