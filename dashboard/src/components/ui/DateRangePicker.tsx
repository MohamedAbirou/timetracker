import { cn } from "@/utils/cn";
import { todayDisplayDate } from "@/utils/displayTime";
import { Calendar } from "lucide-react";

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
  singleDate?: boolean;
  maxDate?: string;
  className?: string;
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  singleDate = false,
  maxDate,
  className,
}: DateRangePickerProps) {
  const max = maxDate || todayDisplayDate();

  if (singleDate) {
    return (
      <div className={cn("relative", className)}>
        <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          type="date"
          value={startDate}
          max={max}
          onChange={(e) => onChange(e.target.value, e.target.value)}
          className="rounded-lg border border-border bg-surface-overlay px-10 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
        />
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative">
        <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          type="date"
          value={startDate}
          max={max}
          onChange={(e) => onChange(e.target.value, endDate)}
          className="rounded-lg border border-border bg-surface-overlay px-10 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
        />
      </div>
      <span className="text-text-muted">to</span>
      <div className="relative">
        <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          type="date"
          value={endDate}
          min={startDate}
          max={max}
          onChange={(e) => onChange(startDate, e.target.value)}
          className="rounded-lg border border-border bg-surface-overlay px-10 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
        />
      </div>
    </div>
  );
}
