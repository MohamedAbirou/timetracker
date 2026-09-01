import { EmptyState } from "@/components/ui/EmptyState";
import type { Screenshot } from "@/types";
import { toDisplayDayjs } from "@/utils/displayTime";
import { Camera, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useMemo, useState } from "react";

interface ScreenshotsTabProps {
  screenshots: Screenshot[];
}

export function ScreenshotsTab({ screenshots }: ScreenshotsTabProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const sorted = useMemo(
    () =>
      [...screenshots].sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      ),
    [screenshots],
  );

  function openLightbox(idx: number) {
    setLightboxIndex(idx);
  }

  function closeLightbox() {
    setLightboxIndex(null);
  }

  function prev() {
    if (lightboxIndex === null) return;
    setLightboxIndex(lightboxIndex > 0 ? lightboxIndex - 1 : sorted.length - 1);
  }

  function next() {
    if (lightboxIndex === null) return;
    setLightboxIndex(lightboxIndex < sorted.length - 1 ? lightboxIndex + 1 : 0);
  }

  function download(url: string, timestamp: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = `screenshot-${toDisplayDayjs(timestamp).format("HHmm")}.png`;
    a.target = "_blank";
    a.click();
  }

  // Keyboard navigation
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") prev();
    if (e.key === "ArrowRight") next();
  }

  if (sorted.length === 0) {
    return (
      <EmptyState
        icon={Camera}
        title="No screenshots"
        description="No screenshots captured for this period."
      />
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-medium text-text-secondary">Screenshots</h4>
        <span className="rounded-full bg-surface-overlay px-2.5 py-0.5 text-xs font-medium text-text-muted ring-1 ring-border">
          {sorted.length}
        </span>
      </div>
      {/* Masonry 3-column grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((ss, idx) => (
          <button
            key={ss.id}
            onClick={() => openLightbox(idx)}
            className="group relative overflow-hidden rounded-lg border border-border bg-surface-overlay transition-all hover:border-brand-primary hover:shadow-glow-brand"
          >
            <img
              src={ss.screenshotUrl}
              alt={`Screenshot at ${toDisplayDayjs(ss.timestamp).format("HH:mm")}`}
              loading="lazy"
              className="aspect-video w-full object-cover transition-transform group-hover:scale-105"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-3 py-2">
              <span className="text-xs font-medium text-white">
                {toDisplayDayjs(ss.timestamp).format("HH:mm:ss")}
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Lightbox */}
      {lightboxIndex !== null && sorted[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85"
          onClick={closeLightbox}
          onKeyDown={handleKeyDown}
          tabIndex={0}
          role="dialog"
          aria-modal
        >
          {/* Controls */}
          <div
            className="absolute right-4 top-4 flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() =>
                download(
                  sorted[lightboxIndex].screenshotUrl,
                  sorted[lightboxIndex].timestamp,
                )
              }
              className="rounded-full bg-surface-overlay p-2 text-text-primary hover:bg-surface-hover"
              title="Download"
            >
              <Download className="h-5 w-5" />
            </button>
            <button
              onClick={closeLightbox}
              className="rounded-full bg-surface-overlay p-2 text-text-primary hover:bg-surface-hover"
              title="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Nav arrows */}
          {sorted.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  prev();
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-surface-overlay/80 p-2 text-text-primary hover:bg-surface-hover"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  next();
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-surface-overlay/80 p-2 text-text-primary hover:bg-surface-hover"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          {/* Image */}
          <img
            src={sorted[lightboxIndex].screenshotUrl}
            alt="Screenshot full view"
            className="max-h-[85vh] max-w-[90vw] rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />

          {/* Info bar */}
          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-surface-overlay/90 px-4 py-2 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-text-primary">
              {toDisplayDayjs(sorted[lightboxIndex].timestamp).format(
                "HH:mm:ss",
              )}
            </span>
            <span className="ml-3 text-text-muted">
              {lightboxIndex + 1} / {sorted.length}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
