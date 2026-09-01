import { cn } from "@/utils/cn";

interface LoadingSkeletonProps {
  className?: string;
  variant?: "card" | "text" | "avatar" | "chart";
  count?: number;
}

function SkeletonPulse({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-surface-overlay",
        className
      )}
    />
  );
}

export function LoadingSkeleton({
  className,
  variant = "card",
  count = 1,
}: LoadingSkeletonProps) {
  const items = Array.from({ length: count }, (_, i) => i);

  if (variant === "text") {
    return (
      <div className={cn("space-y-3", className)}>
        {items.map((i) => (
          <SkeletonPulse key={i} className="h-4 w-full" />
        ))}
      </div>
    );
  }

  if (variant === "avatar") {
    return (
      <div className={cn("flex gap-3", className)}>
        {items.map((i) => (
          <SkeletonPulse key={i} className="h-10 w-10 rounded-full" />
        ))}
      </div>
    );
  }

  if (variant === "chart") {
    return (
      <div className={cn("card p-6", className)}>
        <SkeletonPulse className="mb-4 h-5 w-40" />
        <SkeletonPulse className="h-48 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className={cn("grid gap-4", className)}>
      {items.map((i) => (
        <div key={i} className="card p-5">
          <SkeletonPulse className="mb-3 h-4 w-24" />
          <SkeletonPulse className="mb-2 h-8 w-20" />
          <SkeletonPulse className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-center gap-3">
        <SkeletonPulse className="h-10 w-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <SkeletonPulse className="h-4 w-32" />
          <SkeletonPulse className="h-3 w-20" />
        </div>
        <SkeletonPulse className="h-6 w-16" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <SkeletonPulse className="h-4 w-24" />
          <SkeletonPulse className="h-4 w-32 flex-1" />
          <SkeletonPulse className="h-4 w-16" />
          <SkeletonPulse className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}
