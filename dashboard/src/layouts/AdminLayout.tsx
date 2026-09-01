import { useAuthStore } from "@/store/useAuthStore";
import { cn } from "@/utils/cn";
import { selectOrgApi, deselectOrgApi } from "@/api/auth.api";
import { GlobalDatePicker } from "@/components/ui/GlobalDatePicker";
import { useThemeStore, type ThemeMode } from "@/store/useThemeStore";
import { UAE_TIMEZONE } from "@/utils/displayTime";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import {
  Building2,
  CalendarCheck,
  ChevronDown,
  Clock,
  CreditCard,
  FileBarChart,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  Radio,
  Settings,
  Sun,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/api/admin.api";

dayjs.extend(utc);
dayjs.extend(timezone);

//  Nav sections

const platformNav = [
  { label: "Overview", to: "/admin", icon: LayoutGrid, exact: true },
  { label: "Organizations", to: "/admin/organizations", icon: Building2 },
  { label: "Subscriptions", to: "/admin/subscriptions", icon: CreditCard },
  { label: "Plans", to: "/admin/plans", icon: Zap },
  { label: "Settings", to: "/admin/settings", icon: Settings },
];

const trackingNav = [
  { label: "Dashboard", to: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Live Monitor", to: "/admin/live", icon: Radio },
  { label: "Employees", to: "/admin/employees", icon: Users },
  { label: "Screen Monitor", to: "/admin/screenshots", icon: Monitor },
  { label: "Attendance", to: "/admin/attendance", icon: CalendarCheck },
  { label: "Reports", to: "/admin/reports", icon: FileBarChart },
];

const trackingPaths = trackingNav.map((n) => n.to);

const adminPageTitles: Record<string, string> = {
  "/admin": "Platform Overview",
  "/admin/organizations": "Organizations",
  "/admin/subscriptions": "Subscriptions",
  "/admin/plans": "Plans",
  "/admin/settings": "Settings",
  "/admin/dashboard": "Dashboard",
  "/admin/live": "Live Monitor",
  "/admin/employees": "Employee Activity",
  "/admin/screenshots": "Screenshots",
  "/admin/attendance": "Attendance",
  "/admin/reports": "Reports",
};

//  Admin org switcher (top-bar compact)

function AdminOrgSelector() {
  const { currentOrgId, setOrg, isPlatformAdmin } = useAuthStore();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const isAdmin = isPlatformAdmin();

  const { data } = useQuery({
    queryKey: ["admin", "orgs-list"],
    queryFn: () => adminApi.listOrganizations({ limit: 100 }),
    staleTime: 60_000,
    // Only PLATFORM_ADMIN uses the admin org list
    enabled: isAdmin,
  });

  const orgs = isAdmin
    ? (data?.organizations.filter((org) => org.orgType !== "subscriber") ?? [])
    : [];
  const selectedOrg = orgs.find((o: any) => o.id === currentOrgId);

  // CRM_MEMBER has a fixed org context — show nothing interactive
  if (!isAdmin) return null;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function handleSelect(orgId: string) {
    if (orgId === currentOrgId) {
      setOpen(false);
      return;
    }
    setSwitching(true);
    try {
      const res = await selectOrgApi(orgId);
      setOrg(orgId, res.organization.role ?? "ADMIN", res.token);
      // Invalidate all data queries so pages reload for the new org
      await queryClient.invalidateQueries({
        predicate: (q) => !q.queryKey.includes("admin"),
      });
    } catch {
      // swallow
    } finally {
      setSwitching(false);
    }
    setOpen(false);
  }

  async function handleClearAll() {
    if (!currentOrgId) {
      setOpen(false);
      return;
    }
    setSwitching(true);
    try {
      const res = await deselectOrgApi();
      // Store token without org context, clear org state
      useAuthStore.setState({
        token: res.token,
        currentOrgId: null,
        currentOrgRole: null,
      });
      await queryClient.invalidateQueries({
        predicate: (q) => !q.queryKey.includes("admin"),
      });
    } catch {
      // swallow
    } finally {
      setSwitching(false);
    }
    setOpen(false);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        disabled={switching}
        className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay px-3 py-1.5 text-sm font-medium text-text-secondary transition-colors hover:border-border-focus hover:text-text-primary disabled:opacity-60"
      >
        <Building2 className="h-3.5 w-3.5 flex-shrink-0 text-text-muted" />
        <span className="max-w-[160px] truncate">
          {selectedOrg ? selectedOrg.name : "All Organizations"}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 flex-shrink-0 text-text-muted transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-surface-raised py-1 shadow-card">
          {/* All organizations option */}
          <button
            onClick={handleClearAll}
            disabled={switching}
            className={cn(
              "flex w-full items-center gap-2 border-b border-border-subtle px-3 py-2.5 text-sm transition-colors hover:bg-surface-hover",
              !currentOrgId
                ? "font-medium text-brand-primary"
                : "text-text-secondary",
            )}
          >
            <LayoutGrid className="h-4 w-4 flex-shrink-0 text-text-muted" />
            <div className="flex-1 text-left">
              <div>All Organizations</div>
              <div className="text-xs text-text-muted">
                Aggregate view across all companies
              </div>
            </div>
            {!currentOrgId && (
              <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand-primary" />
            )}
          </button>

          {orgs.length === 0 ? (
            <p className="px-3 py-2 text-xs text-text-muted">
              No organizations found
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto py-1">
              {orgs.map((org: any) => (
                <li key={org.id}>
                  <button
                    onClick={() => handleSelect(org.id)}
                    disabled={switching}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-2 text-sm transition-colors hover:bg-surface-hover disabled:opacity-50",
                      org.id === currentOrgId
                        ? "font-medium text-brand-primary"
                        : "text-text-secondary",
                    )}
                  >
                    <Building2 className="h-4 w-4 flex-shrink-0 text-text-muted" />
                    <div className="flex-1 truncate">
                      <div className="truncate">{org.name}</div>
                      <div className="text-xs text-text-muted">
                        {org.memberCount} member
                        {org.memberCount !== 1 ? "s" : ""}
                      </div>
                    </div>
                    {org.id === currentOrgId && (
                      <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand-primary" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

//  Theme toggle

function ThemeToggle() {
  const { mode, setMode } = useThemeStore();

  const modes: { value: ThemeMode; icon: typeof Sun; label: string }[] = [
    { value: "light", icon: Sun, label: "Light" },
    { value: "dark", icon: Moon, label: "Dark" },
  ];

  return (
    <div className="flex items-center rounded-lg border border-border bg-surface-overlay p-0.5">
      {modes.map((m) => {
        const Icon = m.icon;
        const active = mode === m.value;
        return (
          <button
            key={m.value}
            onClick={() => setMode(m.value)}
            title={m.label}
            className={cn(
              "rounded-md p-1.5 transition-all",
              active
                ? "bg-surface-raised text-brand-primary shadow-sm"
                : "text-text-muted hover:text-text-secondary",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}

//  Admin top bar

function AdminTopBar() {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const [uaeTime, setUaeTime] = useState(() =>
    dayjs().tz(UAE_TIMEZONE).format("hh:mm:ss A"),
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setUaeTime(dayjs().tz(UAE_TIMEZONE).format("hh:mm:ss A"));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const baseRoute =
    "/" + location.pathname.split("/").filter(Boolean).slice(0, 2).join("/");
  const isTrackingRoute = trackingPaths.some((p) =>
    location.pathname.startsWith(p),
  );
  const title =
    adminPageTitles[location.pathname] ??
    adminPageTitles[baseRoute] ??
    (location.pathname.startsWith("/admin/organizations/")
      ? "Organization Detail"
      : "Admin");

  return (
    <header className="flex h-14 items-center justify-between border-b border-border bg-surface-card px-6">
      <h1 className="text-lg font-semibold text-text-primary">{title}</h1>

      <div className="flex items-center gap-3">
        {/* Org selector  always visible in admin top bar */}
        <AdminOrgSelector />

        {/* Date picker  only for tracking pages */}
        {isTrackingRoute && <GlobalDatePicker />}

        {/* Theme toggle */}
        <ThemeToggle />

        {/* Separator */}
        <div className="h-6 w-px bg-border-subtle" />

        {/* UAE clock */}
        <div className="flex items-center gap-1.5 text-sm text-text-secondary">
          <Clock className="h-4 w-4 text-text-muted" />
          <span className="font-mono tabular-nums">{uaeTime}</span>
          <span className="text-xs text-text-muted">UAE</span>
        </div>

        {/* User info + logout */}
        <div className="flex items-center gap-2 border-l border-border-subtle pl-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/20 text-sm font-semibold text-amber-700">
            {user?.fullName?.charAt(0)?.toUpperCase() ?? "A"}
          </div>
          <div className="hidden sm:block">
            <p className="max-w-[120px] truncate text-sm font-medium text-text-primary">
              {user?.fullName}
            </p>
          </div>
          <button
            onClick={logout}
            title="Logout"
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover hover:text-signal-error"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

//  Sidebar

function AdminSidebar({
  isPlatformAdmin,
  isCrmMember,
}: {
  isPlatformAdmin: boolean;
  isCrmMember: boolean;
}) {
  const location = useLocation();

  function isActive(to: string, exact?: boolean) {
    if (exact) return location.pathname === to;
    return location.pathname.startsWith(to);
  }

  function renderItem(
    item: { label: string; to: string; icon: any; exact?: boolean },
    disabled?: boolean,
  ) {
    const Icon = item.icon;
    const active = isActive(item.to, item.exact);

    const cls = cn(
      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
      disabled
        ? "cursor-not-allowed text-text-disabled opacity-40"
        : active
          ? "bg-brand-primary/10 text-brand-primary"
          : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
    );

    if (disabled) {
      return (
        <div key={item.to} className={cls} title="Select an organization first">
          <Icon className="h-5 w-5 flex-shrink-0" />
          <span>{item.label}</span>
        </div>
      );
    }

    return (
      <NavLink key={item.to} to={item.to} className={cls}>
        <Icon className="h-5 w-5 flex-shrink-0" />
        <span>{item.label}</span>
        {item.to === "/admin/live" && (
          <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-signal-success" />
        )}
      </NavLink>
    );
  }

  return (
    <aside className="flex h-screen w-56 flex-col border-r border-border bg-surface-card">
      {/* Logo */}
      <div className="flex h-14 items-center border-b border-border-subtle px-4">
        <span className="text-lg font-bold text-brand-primary">
          Azora Tracker
        </span>
        <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
          Admin
        </span>
      </div>

      <div className="flex-1 overflow-y-auto py-3">
        {/* Platform section — PLATFORM_ADMIN only */}
        {isPlatformAdmin && (
          <>
            <div className="mb-1 px-3 pb-1 pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-text-disabled">
                Platform
              </p>
            </div>
            <nav className="space-y-0.5 px-2">
              {platformNav.map((item) => renderItem(item))}
            </nav>
          </>
        )}

        {/* Tracking section */}
        <div className={cn("mb-1 px-3 pb-1 pt-2", isPlatformAdmin && "mt-4")}>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-text-disabled">
            Tracking
          </p>
        </div>
        <nav className="space-y-0.5 px-2">
          {trackingNav.map((item) => renderItem(item))}
        </nav>

        {/* Settings link for CRM_MEMBER (PLATFORM_ADMIN has it in platformNav) */}
        {isCrmMember && !isPlatformAdmin && (
          <>
            <div className="mb-1 mt-4 px-3 pb-1 pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-text-disabled">
                Account
              </p>
            </div>
            <nav className="space-y-0.5 px-2">
              {renderItem({
                label: "Settings",
                to: "/admin/settings",
                icon: Settings,
              })}
            </nav>
          </>
        )}
      </div>
    </aside>
  );
}

//  Layout

export default function AdminLayout() {
  const { isAuthenticated, isPlatformAdmin, isCrmMember } = useAuthStore();

  if (!isAuthenticated()) return <Navigate to="/login" replace />;
  if (!isPlatformAdmin() && !isCrmMember())
    return <Navigate to="/dashboard" replace />;

  return (
    <div className="flex h-screen overflow-hidden bg-surface-base">
      <AdminSidebar
        isPlatformAdmin={isPlatformAdmin()}
        isCrmMember={isCrmMember()}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        <AdminTopBar />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
