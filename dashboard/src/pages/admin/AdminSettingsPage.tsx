import {
  ApiKeysTab,
  ApiInstructionsSection,
} from "@/components/settings/ApiKeysTab";
import { adminApi } from "@/api/admin.api";
import {
  getOrganizationApi,
  updateOrganizationApi,
} from "@/api/organizations.api";
import { changePasswordApi, updateProfileApi } from "@/api/auth.api";
import { useBackendHealth } from "@/hooks/useBackendHealth";
import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Building2,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Database,
  ExternalLink,
  Globe,
  Key,
  Lock,
  Monitor,
  RefreshCw,
  Save,
  Server,
  Settings2,
  Shield,
  Sliders,
  User,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

// ── Tab type ─────────────────────────────────────────────────

type Tab =
  | "platform"
  | "organization"
  | "tracking"
  | "notifications"
  | "security"
  | "account"
  | "system";

const tabs: { id: Tab; label: string; icon: typeof Settings2 }[] = [
  { id: "platform", label: "Platform", icon: Globe },
  { id: "organization", label: "Organization", icon: Building2 },
  { id: "tracking", label: "Tracking", icon: Monitor },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "security", label: "Security", icon: Shield },
  { id: "account", label: "My Account", icon: User },
  { id: "system", label: "System", icon: Server },
];

// ── Reusable UI pieces ────────────────────────────────────────

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-card p-6">
      <div className="mb-5 border-b border-border-subtle pb-4">
        <h3 className="font-semibold text-text-primary">{title}</h3>
        {description && (
          <p className="mt-0.5 text-sm text-text-muted">{description}</p>
        )}
      </div>
      <div className="space-y-5">{children}</div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 sm:w-56 sm:flex-shrink-0">
        <p className="text-sm font-medium text-text-primary">{label}</p>
        {hint && <p className="text-xs text-text-muted">{hint}</p>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none",
          checked ? "bg-brand-primary" : "bg-surface-overlay border-border",
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-4" : "translate-x-0",
          )}
        />
      </button>
      <span className="text-sm text-text-secondary">{label}</span>
    </label>
  );
}

function NumberInput({
  value,
  onChange,
  min,
  max,
  unit,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(Math.min(max, Math.max(min, Number(e.target.value))))
        }
        className="w-20 rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
      />
      <span className="text-sm text-text-muted">{unit}</span>
    </div>
  );
}

// ── Platform tab ──────────────────────────────────────────────

function PlatformTab() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ["admin", "stats"],
    queryFn: adminApi.getStats,
    staleTime: 30_000,
  });

  const { data: orgsData } = useQuery({
    queryKey: ["admin", "orgs-list"],
    queryFn: () => adminApi.listOrganizations({ limit: 100 }),
    staleTime: 60_000,
  });

  return (
    <div className="space-y-5">
      {/* Stats overview */}
      <Section
        title="Platform Stats"
        description="Live snapshot of your platform usage"
      >
        {isLoading ? (
          <div className="h-20 animate-pulse rounded-lg bg-surface-overlay" />
        ) : stats ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              {
                label: "Organizations",
                value: stats.totalOrgs,
                icon: Building2,
                color: "text-brand-primary",
              },
              {
                label: "Active Subscriptions",
                value: stats.activeSubscriptions,
                icon: Zap,
                color: "text-signal-success",
              },
              {
                label: "Trialing",
                value: stats.trialingSubscriptions,
                icon: Clock,
                color: "text-amber-500",
              },
              {
                label: "Total Employees",
                value:
                  orgsData?.organizations?.reduce(
                    (s: number, o: any) => s + o.memberCount,
                    0,
                  ) ?? "—",
                icon: Users,
                color: "text-blue-500",
              },
              {
                label: "MRR",
                value: `$${(stats.mrr / 100).toLocaleString("en-US", { minimumFractionDigits: 0 })}`,
                icon: Activity,
                color: "text-signal-success",
              },
              {
                label: "New Orgs (30d)",
                value: stats.newOrgsLast30Days,
                icon: RefreshCw,
                color: "text-text-secondary",
              },
            ].map((s) => (
              <div
                key={s.label}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface-overlay p-3"
              >
                <s.icon className={cn("h-5 w-5 flex-shrink-0", s.color)} />
                <div>
                  <p className="text-xs text-text-muted">{s.label}</p>
                  <p className="text-lg font-semibold text-text-primary">
                    {s.value}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      {/* Quick links */}
      <Section title="Quick Links" description="Jump to key management pages">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[
            {
              label: "Manage Organizations",
              to: "/admin/organizations",
              icon: Building2,
            },
            { label: "Subscription Plans", to: "/admin/plans", icon: Zap },
            {
              label: "Active Subscriptions",
              to: "/admin/subscriptions",
              icon: Activity,
            },
            { label: "Live Monitor", to: "/admin/live", icon: Monitor },
          ].map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface-overlay px-4 py-3 text-sm text-text-secondary transition-colors hover:border-border-focus hover:text-text-primary"
            >
              <link.icon className="h-4 w-4 text-text-muted" />
              <span>{link.label}</span>
              <ChevronRight className="ml-auto h-4 w-4 text-text-disabled" />
            </Link>
          ))}
        </div>
      </Section>
    </div>
  );
}

function OrganizationTab() {
  const { currentOrgId, isPlatformAdmin } = useAuthStore();
  const queryClient = useQueryClient();
  const [orgName, setOrgName] = useState("");
  const [saving, setSaving] = useState(false);
  const isAdmin = isPlatformAdmin();

  // PLATFORM_ADMIN fetches the full admin org list to find the selected org.
  // CRM_MEMBER fetches their own org directly via the public endpoint.
  const { data: adminOrgsData } = useQuery({
    queryKey: ["admin", "orgs-list"],
    queryFn: () => adminApi.listOrganizations({ limit: 100 }),
    staleTime: 60_000,
    enabled: isAdmin && !!currentOrgId,
  });

  const { data: ownOrgData } = useQuery({
    queryKey: ["org", currentOrgId],
    queryFn: () => getOrganizationApi(currentOrgId!),
    staleTime: 60_000,
    enabled: !isAdmin && !!currentOrgId,
  });

  // Normalise to a common shape used by the UI below
  const selectedOrg = isAdmin
    ? adminOrgsData?.organizations?.find((org) => org.id === currentOrgId)
    : ownOrgData
      ? {
          id: ownOrgData.id,
          name: ownOrgData.name,
          crmCompanyId: undefined as number | null | undefined,
          timezone: ownOrgData.timezone,
          memberCount: (ownOrgData as any).memberCount as number | undefined,
        }
      : undefined;

  useEffect(() => {
    setOrgName(selectedOrg?.name ?? "");
  }, [selectedOrg?.id, selectedOrg?.name]);

  async function saveOrgName() {
    if (!currentOrgId || !orgName.trim()) return;
    setSaving(true);
    try {
      await updateOrganizationApi(currentOrgId, { name: orgName.trim() });
      await queryClient.invalidateQueries({ queryKey: ["admin", "orgs-list"] });
      await queryClient.invalidateQueries({
        queryKey: ["org", currentOrgId],
      });
      toast.success("Organization name updated");
    } catch {
      toast.error("Failed to update organization");
    } finally {
      setSaving(false);
    }
  }

  if (!currentOrgId || !selectedOrg) {
    return (
      <div className="space-y-5">
        <Section
          title="Select an org to manage"
          description="Platform admins can manage CRM-synced organizations only. Pick one from the top bar before creating API keys or changing org settings."
        >
          <div className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface-overlay p-4 text-sm text-text-muted sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Building2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-text-disabled" />
              <div>
                <p className="font-medium text-text-secondary">
                  No CRM organization selected.
                </p>
                <p>
                  Use the organization selector in the admin top bar, then come
                  back here to manage its name, members, and API keys.
                </p>
              </div>
            </div>
            {isAdmin && (
              <Link
                to="/admin/organizations"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-3 py-2 text-sm font-medium text-text-secondary hover:border-border-focus hover:text-text-primary"
              >
                Browse CRM Organizations
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </Section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Section
        title="Organization Management"
        description={`Managing ${selectedOrg.name}`}
      >
        <Field
          label="Organization Name"
          hint="Visible to members and external API consumers"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder={selectedOrg.name}
              className="flex-1 rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            />
            <button
              onClick={saveOrgName}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-primary/90 disabled:opacity-60"
            >
              {saving ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save
            </button>
          </div>
        </Field>

        {isAdmin && selectedOrg.crmCompanyId !== undefined && (
          <Field
            label="CRM Company ID"
            hint="Used to keep this tracker organization linked to the CRM company record"
          >
            <span className="rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-secondary">
              {selectedOrg.crmCompanyId ?? "Unknown"}
            </span>
          </Field>
        )}

        <Field label="Timezone" hint="Used for attendance and reporting views">
          <span className="rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-secondary">
            {selectedOrg.timezone ?? "Asia/Dubai"}
          </span>
        </Field>

        {selectedOrg.memberCount !== undefined && (
          <Field
            label="Members"
            hint="Active tracked members in this organization"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl font-semibold text-text-primary">
                {selectedOrg.memberCount}
              </span>
              {isAdmin && (
                <Link
                  to={`/admin/organizations/${selectedOrg.id}`}
                  className="flex items-center gap-1 text-sm text-brand-primary hover:underline"
                >
                  View Details <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </Field>
        )}
      </Section>

      {/* API Keys */}
      {isAdmin && (
        <Section
          title="API Keys"
          description="Generate and revoke org-scoped API keys for CRM or hardware integrations."
        >
          <ApiKeysTab />
        </Section>
      )}
    </div>
  );
}

// ── Tracking tab ──────────────────────────────────────────────

const TRACKING_STORAGE_KEY = "tracker-admin-tracking-config";
function loadTrackingConfig() {
  try {
    return JSON.parse(localStorage.getItem(TRACKING_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function TrackingTab() {
  const stored = loadTrackingConfig();
  const [screenshotInterval, setScreenshotInterval] = useState<number>(
    stored.screenshotInterval ?? 5,
  );
  const [activityCheckInterval, setActivityCheckInterval] = useState<number>(
    stored.activityCheckInterval ?? 30,
  );
  const [workDayStart, setWorkDayStart] = useState<string>(
    stored.workDayStart ?? "09:00",
  );
  const [workDayEnd, setWorkDayEnd] = useState<string>(
    stored.workDayEnd ?? "18:00",
  );
  const [trackApps, setTrackApps] = useState<boolean>(stored.trackApps ?? true);
  const [trackUrls, setTrackUrls] = useState<boolean>(
    stored.trackUrls ?? false,
  );
  const [blurScreenshots, setBlurScreenshots] = useState<boolean>(
    stored.blurScreenshots ?? false,
  );
  const [saved, setSaved] = useState(false);

  function saveSettings() {
    const config = {
      screenshotInterval,
      activityCheckInterval,
      workDayStart,
      workDayEnd,
      trackApps,
      trackUrls,
      blurScreenshots,
    };
    localStorage.setItem(TRACKING_STORAGE_KEY, JSON.stringify(config));
    setSaved(true);
    toast.success("Tracking settings saved");
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-5">
      <Section
        title="Screenshot Settings"
        description="Control how and when screenshots are captured"
      >
        <Field
          label="Screenshot Interval"
          hint="How often to capture a screenshot per employee"
        >
          <NumberInput
            value={screenshotInterval}
            onChange={setScreenshotInterval}
            min={1}
            max={60}
            unit="minutes"
          />
        </Field>
        <Field
          label="Blur Screenshots"
          hint="Blur screenshots for privacy compliance"
        >
          <Toggle
            checked={blurScreenshots}
            onChange={setBlurScreenshots}
            label="Blur employee screenshots"
          />
        </Field>
      </Section>

      <Section
        title="Activity Tracking"
        description="Configure what activity data is collected"
      >
        <Field
          label="Activity Check Interval"
          hint="How often to record input activity"
        >
          <NumberInput
            value={activityCheckInterval}
            onChange={setActivityCheckInterval}
            min={10}
            max={120}
            unit="seconds"
          />
        </Field>
        <Field
          label="Track Applications"
          hint="Record which apps employees use"
        >
          <Toggle
            checked={trackApps}
            onChange={setTrackApps}
            label="Log application usage"
          />
        </Field>
        <Field
          label="Track URLs"
          hint="Record websites visited (requires browser extension)"
        >
          <Toggle
            checked={trackUrls}
            onChange={setTrackUrls}
            label="Log browser URLs"
          />
        </Field>
      </Section>

      <Section
        title="Work Schedule"
        description="Default working hours for attendance calculations"
      >
        <Field
          label="Work Day Start"
          hint="Default start of working day (UAE time)"
        >
          <input
            type="time"
            value={workDayStart}
            onChange={(e) => setWorkDayStart(e.target.value)}
            className="rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field
          label="Work Day End"
          hint="Default end of working day (UAE time)"
        >
          <input
            type="time"
            value={workDayEnd}
            onChange={(e) => setWorkDayEnd(e.target.value)}
            className="rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
      </Section>

      <div className="flex justify-end">
        <button
          onClick={saveSettings}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-medium text-white hover:bg-brand-primary/90"
        >
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saved ? "Saved!" : "Save Settings"}
        </button>
      </div>
    </div>
  );
}

// ── Notifications tab ─────────────────────────────────────────

const NOTIF_STORAGE_KEY = "tracker-admin-notif-config";
function loadNotifConfig() {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function NotificationsTab() {
  const stored = loadNotifConfig();
  const [inactivityAlert, setInactivityAlert] = useState<boolean>(
    stored.inactivityAlert ?? true,
  );
  const [inactivityThreshold, setInactivityThreshold] = useState<number>(
    stored.inactivityThreshold ?? 30,
  );
  const [lateCheckIn, setLateCheckIn] = useState<boolean>(
    stored.lateCheckIn ?? true,
  );
  const [lateThreshold, setLateThreshold] = useState<number>(
    stored.lateThreshold ?? 30,
  );
  const [dailyReport, setDailyReport] = useState<boolean>(
    stored.dailyReport ?? false,
  );
  const [weeklyReport, setWeeklyReport] = useState<boolean>(
    stored.weeklyReport ?? true,
  );
  const [newOrgAlert, setNewOrgAlert] = useState<boolean>(
    stored.newOrgAlert ?? true,
  );
  const [subscriptionAlert, setSubscriptionAlert] = useState<boolean>(
    stored.subscriptionAlert ?? true,
  );
  const [saved, setSaved] = useState(false);

  function saveSettings() {
    const config = {
      inactivityAlert,
      inactivityThreshold,
      lateCheckIn,
      lateThreshold,
      dailyReport,
      weeklyReport,
      newOrgAlert,
      subscriptionAlert,
    };
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(config));
    setSaved(true);
    toast.success("Notification settings saved");
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-5">
      <Section
        title="Employee Alerts"
        description="Alerts triggered by employee activity patterns"
      >
        <Field
          label="Inactivity Alerts"
          hint={`Alert when no activity for ${inactivityThreshold} min`}
        >
          <div className="space-y-2">
            <Toggle
              checked={inactivityAlert}
              onChange={setInactivityAlert}
              label="Enable inactivity alerts"
            />
            {inactivityAlert && (
              <NumberInput
                value={inactivityThreshold}
                onChange={setInactivityThreshold}
                min={5}
                max={120}
                unit="minutes of inactivity"
              />
            )}
          </div>
        </Field>
        <Field
          label="Late Check-In Alerts"
          hint={`Alert when employee is ${lateThreshold}+ min late`}
        >
          <div className="space-y-2">
            <Toggle
              checked={lateCheckIn}
              onChange={setLateCheckIn}
              label="Enable late check-in alerts"
            />
            {lateCheckIn && (
              <NumberInput
                value={lateThreshold}
                onChange={setLateThreshold}
                min={5}
                max={120}
                unit="minutes past expected start"
              />
            )}
          </div>
        </Field>
      </Section>

      <Section
        title="Report Delivery"
        description="Scheduled reports delivered to platform admins"
      >
        <Field
          label="Daily Summary"
          hint="End-of-day attendance & activity summary"
        >
          <Toggle
            checked={dailyReport}
            onChange={setDailyReport}
            label="Send daily report email"
          />
        </Field>
        <Field
          label="Weekly Report"
          hint="Weekly productivity & attendance report every Monday"
        >
          <Toggle
            checked={weeklyReport}
            onChange={setWeeklyReport}
            label="Send weekly report email"
          />
        </Field>
      </Section>

      <Section
        title="Platform Events"
        description="Notifications about platform-level activity"
      >
        <Field label="New Organization" hint="Alert when a new org signs up">
          <Toggle
            checked={newOrgAlert}
            onChange={setNewOrgAlert}
            label="Notify on new organization"
          />
        </Field>
        <Field
          label="Subscription Events"
          hint="Alert on subscription changes, cancellations, failures"
        >
          <Toggle
            checked={subscriptionAlert}
            onChange={setSubscriptionAlert}
            label="Notify on subscription events"
          />
        </Field>
      </Section>

      <div className="flex justify-end">
        <button
          onClick={saveSettings}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-medium text-white hover:bg-brand-primary/90"
        >
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saved ? "Saved!" : "Save Settings"}
        </button>
      </div>
    </div>
  );
}

// ── Security tab ──────────────────────────────────────────────

function SecurityTab() {
  const SEC_KEY = "tracker-admin-security-config";
  const stored = JSON.parse(localStorage.getItem(SEC_KEY) || "{}");

  const [sessionTimeout, setSessionTimeout] = useState<number>(
    stored.sessionTimeout ?? 480,
  );
  const [forcePasswordChange, setForcePasswordChange] = useState<boolean>(
    stored.forcePasswordChange ?? false,
  );
  const [passwordExpiry, setPasswordExpiry] = useState<number>(
    stored.passwordExpiry ?? 90,
  );
  const [ipWhitelist, setIpWhitelist] = useState<string>(
    stored.ipWhitelist ?? "",
  );
  const [twoFactor, setTwoFactor] = useState<boolean>(
    stored.twoFactor ?? false,
  );
  const [saved, setSaved] = useState(false);

  function saveSettings() {
    localStorage.setItem(
      SEC_KEY,
      JSON.stringify({
        sessionTimeout,
        forcePasswordChange,
        passwordExpiry,
        ipWhitelist,
        twoFactor,
      }),
    );
    setSaved(true);
    toast.success("Security settings saved");
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-5">
      <Section
        title="Session Management"
        description="Control how long user sessions remain active"
      >
        <Field label="Session Timeout" hint="Auto-logout after inactivity">
          <NumberInput
            value={sessionTimeout}
            onChange={setSessionTimeout}
            min={30}
            max={1440}
            unit="minutes"
          />
        </Field>
      </Section>

      <Section
        title="Password Policy"
        description="Enforce password standards across all accounts"
      >
        <Field
          label="Force Password Change"
          hint="Require new users to change password on first login"
        >
          <Toggle
            checked={forcePasswordChange}
            onChange={setForcePasswordChange}
            label="Force password change on first login"
          />
        </Field>
        <Field
          label="Password Expiry"
          hint="Number of days before password must be changed"
        >
          <div className="space-y-2">
            <NumberInput
              value={passwordExpiry}
              onChange={setPasswordExpiry}
              min={30}
              max={365}
              unit="days"
            />
            <p className="text-xs text-text-muted">
              Set to 365 to effectively disable expiry
            </p>
          </div>
        </Field>
      </Section>

      <Section
        title="Access Control"
        description="Restrict access to specific IP addresses or enable 2FA"
      >
        <Field
          label="IP Whitelist"
          hint="Comma-separated IP addresses allowed to access the dashboard (leave blank for all)"
        >
          <textarea
            value={ipWhitelist}
            onChange={(e) => setIpWhitelist(e.target.value)}
            placeholder="e.g. 192.168.1.0/24, 10.0.0.1"
            rows={3}
            className="w-full resize-none rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-primary placeholder-text-disabled focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field
          label="Two-Factor Authentication"
          hint="Require 2FA for all platform admin accounts"
        >
          <Toggle
            checked={twoFactor}
            onChange={setTwoFactor}
            label="Require 2FA for admins"
          />
          {twoFactor && (
            <p className="mt-1 text-xs text-amber-600">
              2FA setup requires integration with an authenticator service.
            </p>
          )}
        </Field>
      </Section>

      <div className="flex justify-end">
        <button
          onClick={saveSettings}
          className="flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-medium text-white hover:bg-brand-primary/90"
        >
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saved ? "Saved!" : "Save Settings"}
        </button>
      </div>
    </div>
  );
}

// ── Account tab ───────────────────────────────────────────────

function AccountTab() {
  const { user } = useAuthStore();
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [jobTitle, setJobTitle] = useState(user?.jobTitle ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  async function saveProfile() {
    setSavingProfile(true);
    try {
      await updateProfileApi({ fullName, jobTitle });
      toast.success("Profile updated");
    } catch {
      toast.error("Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword() {
    if (newPw !== confirmPw) {
      toast.error("Passwords do not match");
      return;
    }
    if (newPw.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setSavingPw(true);
    try {
      await changePasswordApi(currentPw, newPw);
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      toast.success("Password changed successfully");
    } catch {
      toast.error("Failed to change password — check your current password");
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="space-y-5">
      <Section title="Profile" description="Update your personal information">
        <Field label="Full Name">
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field label="Job Title">
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="e.g. Platform Administrator"
            className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field label="Email">
          <span className="text-sm text-text-secondary">{user?.email}</span>
        </Field>
        <div className="flex justify-end">
          <button
            onClick={saveProfile}
            disabled={savingProfile}
            className="flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-medium text-white hover:bg-brand-primary/90 disabled:opacity-60"
          >
            {savingProfile ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Profile
          </button>
        </div>
      </Section>

      <Section title="Change Password" description="Update your login password">
        <Field label="Current Password">
          <input
            type="password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field label="New Password">
          <input
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <Field label="Confirm Password">
          <input
            type="password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
          />
        </Field>
        <div className="flex justify-end">
          <button
            onClick={changePassword}
            disabled={savingPw || !currentPw || !newPw}
            className="flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-medium text-white hover:bg-brand-primary/90 disabled:opacity-60"
          >
            {savingPw ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            Change Password
          </button>
        </div>
      </Section>
    </div>
  );
}

// ── System tab ────────────────────────────────────────────────

function SystemTab() {
  const { data: health, isLoading, refetch, isFetching } = useBackendHealth();
  const { currentOrgId } = useAuthStore();

  const statusColor =
    health?.status === "ok" || health?.status === "healthy"
      ? "text-signal-success"
      : "text-signal-error";

  return (
    <div className="space-y-5">
      <Section
        title="Backend Health"
        description="Real-time status of the tracker API server"
      >
        <Field label="Status">
          {isLoading ? (
            <div className="h-5 w-16 animate-pulse rounded bg-surface-overlay" />
          ) : (
            <div className="flex items-center gap-2">
              <span className={cn("font-semibold capitalize", statusColor)}>
                {health?.status ?? "Unknown"}
              </span>
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  health?.status === "ok" || health?.status === "healthy"
                    ? "bg-signal-success animate-pulse"
                    : "bg-signal-error",
                )}
              />
            </div>
          )}
        </Field>
        {health?.uptime !== undefined && (
          <Field label="Uptime">
            <span className="text-sm text-text-secondary">
              {Math.floor(health.uptime / 3600)}h{" "}
              {Math.floor((health.uptime % 3600) / 60)}m
            </span>
          </Field>
        )}
        {health?.timestamp && (
          <Field label="Last Check">
            <span className="text-sm text-text-secondary">
              {new Date(health.timestamp).toLocaleString()}
            </span>
          </Field>
        )}
        <div className="pt-1">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-hover disabled:opacity-60"
          >
            <RefreshCw
              className={cn("h-4 w-4", isFetching && "animate-spin")}
            />
            Refresh Status
          </button>
        </div>
      </Section>

      <Section
        title="API Reference"
        description="External API documentation for integrating HR and biometric systems"
      >
        <div className="space-y-3 text-sm">
          <div className="rounded-lg border border-border bg-surface-overlay p-4">
            <div className="mb-2 flex items-center gap-2 font-medium text-text-primary">
              <Key className="h-4 w-4 text-brand-primary" />
              External API (Client v1)
            </div>
            <p className="text-text-muted">
              {currentOrgId
                ? "Use the selected CRM organization to generate an API key, then use the endpoint guide below to sync employees, attendance, devices, and biometric events."
                : "Select a CRM organization first, then open the Organization tab to generate an API key for that org. The guide below documents every client-v1 endpoint."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to="/admin/settings?tab=organization"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-primary/90"
              >
                Open Organization Tab
              </Link>
              <Link
                to="/admin/organizations"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              >
                Browse CRM Organizations
              </Link>
            </div>
          </div>

          <ApiInstructionsSection defaultOpen title="Client v1 Reference" />
        </div>
      </Section>

      <Section
        title="Data & Storage"
        description="Information about your data storage and retention"
      >
        <div className="space-y-3">
          {[
            { label: "Database", value: "PostgreSQL", icon: Database },
            {
              label: "Screenshot Storage",
              value: "AWS S3 / Local",
              icon: Camera,
            },
            {
              label: "Data Retention",
              value: "No automatic deletion",
              icon: Sliders,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-overlay px-4 py-3"
            >
              <div className="flex items-center gap-2 text-sm text-text-secondary">
                <item.icon className="h-4 w-4 text-text-muted" />
                {item.label}
              </div>
              <span className="text-sm font-medium text-text-primary">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ── Tabs visible to each role ─────────────────────────────────

const CRM_MEMBER_TABS: Tab[] = [
  "organization",
  "tracking",
  "notifications",
  "security",
  "account",
];

const TEAM_LEADER_TABS: Tab[] = [
  "tracking",
  "notifications",
  "security",
  "account",
];

// ── Main page ─────────────────────────────────────────────────

export default function AdminSettingsPage() {
  const { isPlatformAdmin, isCrmMember, isTeamLeaderOnly } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const isPlatformAdminUser = isPlatformAdmin();
  const isCrmMemberUser = isCrmMember();
  const isTeamLeaderUser = isTeamLeaderOnly();
  const isAllowed = isPlatformAdminUser || isCrmMemberUser;

  const visibleTabs = isPlatformAdminUser
    ? tabs
    : tabs.filter((t) =>
        (isTeamLeaderUser ? TEAM_LEADER_TABS : CRM_MEMBER_TABS).includes(t.id),
      );
  const defaultTab: Tab = isPlatformAdminUser
    ? "platform"
    : isTeamLeaderUser
      ? "account"
      : "organization";

  const [activeTab, setActiveTab] = useState<Tab>(defaultTab);

  useEffect(() => {
    if (!isAllowed) return;
    const requestedTab = searchParams.get("tab") as Tab | null;
    const isValid =
      requestedTab !== null &&
      visibleTabs.some((tab) => tab.id === requestedTab);
    const nextTab = isValid ? (requestedTab as Tab) : defaultTab;

    setActiveTab((current) => (current === nextTab ? current : nextTab));

    if (requestedTab && !isValid) {
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.delete("tab");
      setSearchParams(nextSearchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  if (!isAllowed) return <Navigate to="/admin/dashboard" replace />;

  function handleTabChange(tabId: Tab) {
    setActiveTab(tabId);
    const nextSearchParams = new URLSearchParams(searchParams);
    if (tabId === defaultTab) {
      nextSearchParams.delete("tab");
    } else {
      nextSearchParams.set("tab", tabId);
    }
    setSearchParams(nextSearchParams, { replace: true });
  }

  const tabContent: Record<Tab, React.ReactNode> = {
    platform: <PlatformTab />,
    organization: <OrganizationTab />,
    tracking: <TrackingTab />,
    notifications: <NotificationsTab />,
    security: <SecurityTab />,
    account: <AccountTab />,
    system: <SystemTab />,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Settings</h1>
        <p className="text-sm text-text-muted">
          {isPlatformAdminUser
            ? "Manage platform configuration, tracking defaults, and your account."
            : "Manage your organization, tracking preferences, and your account."}
        </p>
      </div>

      {/* Tab bar */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface-card p-1.5">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-all",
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
      {tabContent[activeTab]}
    </div>
  );
}
