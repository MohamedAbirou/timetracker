import { EmployeeMultiSelect } from "@/components/ui/EmployeeMultiSelect";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import UpgradeBanner from "@/components/ui/UpgradeBanner";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useEmployeesOverview } from "@/hooks/useEmployeesOverview";
import { usePlanFeatures } from "@/hooks/usePlanFeatures";
import { useScreenshots } from "@/hooks/useScreenshots";
import { useDateStore } from "@/store/useDateStore";
import { cn } from "@/utils/cn";
import { toDisplayDayjs } from "@/utils/displayTime";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Grid3X3,
  List,
  Monitor,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function ScreenshotsPage() {
  const { hasFeature, isLoading: featuresLoading } = usePlanFeatures();
  // TEST: feature gate bypassed
  // if (!featuresLoading && !hasFeature("screenshots")) {
  //   return (
  //     <UpgradeBanner feature="screenshots" featureLabel="Screen Monitor" />
  //   );
  // }
  const { startDate, endDate } = useDateStore();
  const [view, setView] = useState<"grid" | "table">("grid");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { data: employees } = useEmployeesOverview();

  // When exactly 1 employee is selected, filter to that user; otherwise show all
  const filterUserId = selectedIds.length === 1 ? selectedIds[0] : undefined;

  const { data, isLoading, isFetchingNextPage, fetchNextPage, hasNextPage } =
    useScreenshots({ userId: filterUserId });

  const screenshots = data?.pages.flatMap((p) => p.screenshots) ?? [];
  const total = data?.pages[0]?.pagination.total ?? 0;

  // Reset on date / employee change
  useEffect(() => {
    setLightboxIndex(null);
  }, [startDate, endDate, selectedIds]);

  // Infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  function openLightbox(idx: number) {
    setLightboxIndex(idx);
  }
  function closeLightbox() {
    setLightboxIndex(null);
  }
  function prev() {
    if (lightboxIndex === null) return;
    setLightboxIndex(
      lightboxIndex > 0 ? lightboxIndex - 1 : screenshots.length - 1,
    );
  }
  function next() {
    if (lightboxIndex === null) return;
    setLightboxIndex(
      lightboxIndex < screenshots.length - 1 ? lightboxIndex + 1 : 0,
    );
  }

  const currentSs = lightboxIndex !== null ? screenshots[lightboxIndex] : null;

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Screen Monitor"
          description={
            total > 0
              ? `${total} screenshot${total !== 1 ? "s" : ""}${
                  selectedIds.length === 1
                    ? ` · ${employees?.find((e) => e.id === selectedIds[0])?.fullName ?? "Employee"}`
                    : selectedIds.length > 1
                      ? ` · ${selectedIds.length} employees`
                      : " · All employees"
                }`
              : selectedIds.length > 0
                ? `${selectedIds.length} selected`
                : "All employees"
          }
        />
        {/* Employee filter + View toggle */}
        <div className="flex items-center gap-2">
          <EmployeeMultiSelect
            employees={employees ?? []}
            selectedIds={selectedIds}
            onChange={setSelectedIds}
          />
          <div className="flex rounded-lg border border-border">
            <button
              onClick={() => setView("grid")}
              className={cn(
                "rounded-l-lg p-2 transition-colors",
                view === "grid"
                  ? "bg-brand-primary/10 text-brand-primary"
                  : "text-text-muted hover:text-text-primary",
              )}
            >
              <Grid3X3 className="h-4 w-4" />
            </button>
            <button
              onClick={() => setView("table")}
              className={cn(
                "rounded-r-lg p-2 transition-colors",
                view === "table"
                  ? "bg-brand-primary/10 text-brand-primary"
                  : "text-text-muted hover:text-text-primary",
              )}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Loading skeletons ────────────────────────────────────────── */}
      {isLoading && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 15 }).map((_, i) => (
            <div
              key={i}
              className="aspect-video animate-pulse rounded-lg bg-surface-hover"
            />
          ))}
        </div>
      )}

      {/* ── Empty state ──────────────────────────────────────────────── */}
      {!isLoading && screenshots.length === 0 && (
        <EmptyState
          icon={Monitor}
          title="No screenshots"
          description={
            selectedIds.length > 0
              ? "No screenshots found for the selected employee(s) in this period."
              : "No screenshots found for the selected period."
          }
        />
      )}

      {/* ── Grid view ───────────────────────────────────────────────── */}
      {!isLoading && view === "grid" && screenshots.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {screenshots.map((ss, idx) => {
            const ssWithUser = ss as typeof ss & {
              user?: { id: number; fullName: string };
            };
            return (
              <button
                key={ss.id}
                onClick={() => openLightbox(idx)}
                className="group relative overflow-hidden rounded-lg border border-border bg-surface-overlay transition-all hover:border-brand-primary hover:shadow-glow-brand"
              >
                <img
                  src={ss.screenshotUrl}
                  alt={`Screenshot at ${toDisplayDayjs(ss.timestamp).format("HH:mm")}`}
                  loading="lazy"
                  decoding="async"
                  className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-2">
                  {ssWithUser.user && selectedIds.length !== 1 && (
                    <p className="truncate text-[10px] font-semibold text-white/90">
                      {ssWithUser.user.fullName}
                    </p>
                  )}
                  <p className="font-mono text-[10px] text-white/70">
                    {toDisplayDayjs(ss.timestamp).format("HH:mm:ss")}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Table view ──────────────────────────────────────────────── */}
      {!isLoading && view === "table" && screenshots.length > 0 && (
        <div className="card overflow-hidden">
          <div className="max-h-[640px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-surface-overlay">
                <tr className="text-xs text-text-muted">
                  <th className="px-4 py-3 text-left font-medium">Preview</th>
                  {selectedIds.length !== 1 && (
                    <th className="px-4 py-3 text-left font-medium">
                      Employee
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">
                    Local time
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {screenshots.map((ss, idx) => {
                  const ssWithUser = ss as typeof ss & {
                    user?: {
                      id: number;
                      fullName: string;
                      isCheckedIn: boolean;
                      isCurrentlyPaused: boolean;
                    };
                  };
                  const emp = employees?.find(
                    (e) => e.id === ssWithUser.user?.id,
                  );
                  return (
                    <tr
                      key={ss.id}
                      className="border-t border-border-subtle hover:bg-surface-hover/50"
                    >
                      <td className="px-4 py-2">
                        <button onClick={() => openLightbox(idx)}>
                          <img
                            src={ss.screenshotUrl}
                            alt="Screenshot"
                            className="h-12 w-20 rounded object-cover"
                            loading="lazy"
                          />
                        </button>
                      </td>
                      {selectedIds.length !== 1 && (
                        <td className="px-4 py-2">
                          {ssWithUser.user ? (
                            <div className="flex items-center gap-2">
                              <UserAvatar
                                name={ssWithUser.user.fullName}
                                isCheckedIn={emp?.isCheckedIn}
                                isCurrentlyPaused={emp?.isCurrentlyPaused}
                                size="sm"
                              />
                              <span className="text-xs text-text-secondary">
                                {ssWithUser.user.fullName}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-text-muted">—</span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-2 font-mono text-xs text-text-primary">
                        {toDisplayDayjs(ss.timestamp).format(
                          "MMM D · HH:mm:ss",
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <a
                          href={ss.screenshotUrl}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="text-text-muted hover:text-brand-primary"
                        >
                          <Download className="inline-block h-4 w-4" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Infinite scroll sentinel ─────────────────────────────────── */}
      {screenshots.length > 0 && (
        <div
          ref={sentinelRef}
          className="flex items-center justify-center py-4"
        >
          {isFetchingNextPage && (
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
          )}
          {!hasNextPage && !isFetchingNextPage && (
            <p className="text-sm text-text-muted">
              All {total} screenshots loaded
            </p>
          )}
        </div>
      )}

      {/* ── Lightbox ─────────────────────────────────────────────────── */}
      {currentSs && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90"
          onClick={closeLightbox}
        >
          {/* Controls */}
          <div
            className="absolute right-4 top-4 flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <a
              href={currentSs.screenshotUrl}
              download
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <Download className="h-5 w-5" />
            </a>
            <button
              onClick={closeLightbox}
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Nav arrows */}
          {screenshots.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  prev();
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  next();
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          {/* Image */}
          <img
            src={currentSs.screenshotUrl}
            alt="Screenshot full view"
            className="max-h-[85vh] max-w-[90vw] rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />

          {/* Caption */}
          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-black/60 px-4 py-2 text-sm backdrop-blur-sm"
            onClick={(e) => e.stopPropagation()}
          >
            {(currentSs as any).user && (
              <span className="mr-3 font-medium text-white">
                {(currentSs as any).user.fullName}
              </span>
            )}
            <span className="text-white/80">
              {toDisplayDayjs(currentSs.timestamp).format("MMM D · HH:mm:ss")}
            </span>
            <span className="ml-3 text-white/50">
              {lightboxIndex! + 1} / {screenshots.length}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
