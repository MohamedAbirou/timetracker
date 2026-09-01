import { ComparisonView } from "@/components/employee/ComparisonView";
import { EmployeeCard } from "@/components/employee/EmployeeCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { useDateStore } from "@/store/useDateStore";
import { cn } from "@/utils/cn";
import { toDisplayDayjs } from "@/utils/displayTime";
import {
  ArrowDownAZ,
  ArrowUpDown,
  ChevronDown,
  GitCompareArrows,
  Search,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

const INITIAL_COUNT = 15;

type StatusFilter = "all" | "active" | "paused" | "offline";
type SortOption =
  | "name"
  | "activity-desc"
  | "activity-asc"
  | "worked-desc"
  | "worked-asc"
  | "screenshots-desc";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "activity-desc", label: "Activity (High → Low)" },
  { value: "activity-asc", label: "Activity (Low → High)" },
  { value: "worked-desc", label: "Active Time (Most)" },
  { value: "name", label: "Name (A → Z)" },
  { value: "screenshots-desc", label: "Screenshots (Most)" },
];

export default function EmployeesActivityPage() {
  const { startDate, endDate } = useDateStore();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_COUNT);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Filter & search state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortOption, setSortOption] = useState<SortOption>("activity-desc");
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  const { data: employees, isLoading, error } = useEmployeesOverview();

  // Reset visible count when filters or date change
  useEffect(() => {
    setVisibleCount(INITIAL_COUNT);
  }, [search, statusFilter, sortOption, startDate, endDate]);

  // Progressive load-more via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((c) => c + INITIAL_COUNT);
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Close sort dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setShowSortDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Status counts
  const statusCounts = useMemo(() => {
    if (!employees) return { all: 0, active: 0, paused: 0, offline: 0 };
    return {
      all: employees.length,
      active: employees.filter((e) => e.isCheckedIn && !e.isCurrentlyPaused)
        .length,
      paused: employees.filter((e) => e.isCheckedIn && e.isCurrentlyPaused)
        .length,
      offline: employees.filter((e) => !e.isCheckedIn).length,
    };
  }, [employees]);

  // Full filtering + sorting pipeline
  const filtered = useMemo(() => {
    if (!employees) return [];
    let result = [...employees];

    // Text search
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.fullName.toLowerCase().includes(q) ||
          e.jobTitle?.toLowerCase().includes(q),
      );
    }

    // Status filter
    if (statusFilter === "active") {
      result = result.filter((e) => e.isCheckedIn && !e.isCurrentlyPaused);
    } else if (statusFilter === "paused") {
      result = result.filter((e) => e.isCheckedIn && e.isCurrentlyPaused);
    } else if (statusFilter === "offline") {
      result = result.filter((e) => !e.isCheckedIn);
    }

    // Sort
    result.sort((a, b) => {
      switch (sortOption) {
        case "name":
          return a.fullName.localeCompare(b.fullName);
        case "activity-desc":
          return b.avgActivityPercent - a.avgActivityPercent;
        case "activity-asc":
          return a.avgActivityPercent - b.avgActivityPercent;
        case "worked-desc":
          return b.totalWorkedSeconds - a.totalWorkedSeconds;
        case "screenshots-desc":
          return b.eventCount - a.eventCount;
        default:
          return 0;
      }
    });

    return result;
  }, [employees, search, statusFilter, sortOption]);

  const visibleEmployees = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  const rosterEmployees = useMemo(() => filtered.slice(0, 15), [filtered]);
  const dateLabel = useMemo(() => {
    const start = toDisplayDayjs(startDate).format("MMM D");
    const end = toDisplayDayjs(endDate).format("MMM D, YYYY");
    return startDate === endDate
      ? toDisplayDayjs(startDate).format("MMM D, YYYY")
      : `${start} - ${end}`;
  }, [startDate, endDate]);

  const hasActiveFilters = search.trim() !== "" || statusFilter !== "all";

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Employee Activity"
          description={`${filtered.length} employee${filtered.length !== 1 ? "s" : ""} · ${dateLabel}`}
        />
        <button
          onClick={() => setShowComparison((p) => !p)}
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
            showComparison
              ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
              : "border-border text-text-secondary hover:bg-surface-hover",
          )}
        >
          <GitCompareArrows className="h-4 w-4" />
          Compare
        </button>
      </div>

      {/* Search + Filters bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-3">
          {/* Search */}
          <div className="relative max-w-sm flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or job title..."
              className="w-full rounded-lg border border-border bg-surface-overlay py-2 pl-9 pr-8 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted hover:text-text-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sort dropdown */}
          <div ref={sortRef} className="relative">
            <button
              onClick={() => setShowSortDropdown(!showSortDropdown)}
              className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay px-3 py-2 text-sm text-text-secondary hover:border-brand-primary/50 focus:outline-none focus:ring-1 focus:ring-brand-primary"
            >
              <ArrowUpDown className="h-4 w-4" />
              <span className="hidden sm:inline">Sort</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  showSortDropdown && "rotate-180",
                )}
              />
            </button>
            {showSortDropdown && (
              <div className="absolute left-0 top-full z-40 mt-1 w-56 rounded-lg border border-border bg-surface-overlay py-1 shadow-lg">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setSortOption(opt.value);
                      setShowSortDropdown(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors",
                      sortOption === opt.value
                        ? "bg-brand-primary/10 text-brand-primary"
                        : "text-text-secondary hover:bg-surface-hover",
                    )}
                  >
                    {sortOption === opt.value && (
                      <ArrowDownAZ className="h-3.5 w-3.5" />
                    )}
                    <span className={sortOption !== opt.value ? "pl-5" : ""}>
                      {opt.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Clear filters */}
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-text-muted hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Status filter chips */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "active", "paused", "offline"] as StatusFilter[]).map(
          (status) => {
            const count = statusCounts[status];
            const isActive = statusFilter === status;
            return (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
                  isActive
                    ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                    : "border-border bg-surface-card text-text-secondary hover:border-brand-primary/50",
                )}
              >
                {status !== "all" && (
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      status === "active" && "bg-signal-success",
                      status === "paused" && "bg-signal-warning",
                      status === "offline" && "bg-text-muted",
                    )}
                  />
                )}
                <span className="capitalize">{status}</span>
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    isActive
                      ? "bg-brand-primary/20 text-brand-primary"
                      : "bg-surface-hover text-text-muted",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          },
        )}
      </div>

      {/* Comparison mode */}
      {showComparison && employees && employees.length > 0 && (
        <ComparisonView
          employees={employees}
          onClose={() => setShowComparison(false)}
        />
      )}

      {/* Quick roster strip */}
      {rosterEmployees.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {rosterEmployees.map((emp) => (
            <button
              key={emp.id}
              onClick={() =>
                setExpandedId(expandedId === emp.id ? null : emp.id)
              }
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
                expandedId === emp.id
                  ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                  : "border-border bg-surface-card text-text-secondary hover:border-brand-primary/50",
              )}
            >
              <UserAvatar
                name={emp.fullName}
                isCheckedIn={emp.isCheckedIn}
                isCurrentlyPaused={emp.isCurrentlyPaused}
                size="sm"
              />
              <span className="max-w-[80px] truncate">
                {emp.fullName.split(" ")[0]}
              </span>
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  emp.isCheckedIn
                    ? emp.isCurrentlyPaused
                      ? "bg-signal-warning"
                      : "bg-signal-success"
                    : "bg-text-muted",
                )}
              />
            </button>
          ))}
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="card animate-pulse p-4">
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-full bg-surface-hover" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 rounded bg-surface-hover" />
                  <div className="h-3 w-24 rounded bg-surface-hover" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-signal-error/10 p-4 text-center text-sm text-signal-error">
          Failed to load employees. Please try again.
        </div>
      )}

      {/* Empty state */}
      {!isLoading && filtered.length === 0 && (
        <EmptyState
          icon={Users}
          title="No employees found"
          description={
            hasActiveFilters
              ? "Try adjusting your search or filters."
              : "No tracked activity data for the selected period."
          }
        />
      )}

      {/* Employee cards — progressively rendered */}
      {!isLoading && visibleEmployees.length > 0 && (
        <div className="space-y-3">
          {visibleEmployees.map((emp) => (
            <EmployeeCard
              key={emp.id}
              employee={emp}
              expanded={expandedId === emp.id}
              onToggle={() =>
                setExpandedId(expandedId === emp.id ? null : emp.id)
              }
            />
          ))}

          {/* Load-more sentinel */}
          {visibleCount < filtered.length && (
            <div
              ref={sentinelRef}
              className="flex items-center justify-center py-6"
            >
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
            </div>
          )}

          {visibleCount >= filtered.length &&
            filtered.length > INITIAL_COUNT && (
              <p className="py-3 text-center text-sm text-text-muted">
                All {filtered.length} employees shown
              </p>
            )}
        </div>
      )}
    </div>
  );
}
