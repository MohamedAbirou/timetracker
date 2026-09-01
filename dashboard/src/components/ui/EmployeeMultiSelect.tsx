import type { EmployeeOverview } from "@/types";
import { cn } from "@/utils/cn";
import { Check, ChevronDown, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface EmployeeMultiSelectProps {
  employees: EmployeeOverview[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  className?: string;
}

export function EmployeeMultiSelect({
  employees,
  selectedIds,
  onChange,
  className,
}: EmployeeMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = employees.filter((e) =>
    e.fullName.toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (id: number) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((i) => i !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const selectAll = () => onChange(employees.map((e) => e.id));
  const clearAll = () => onChange([]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay px-4 py-2 text-sm text-text-primary hover:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
      >
        <Users className="h-4 w-4 text-text-muted" />
        <span>
          {selectedIds.length === 0
            ? "Select Employees"
            : `${selectedIds.length} selected`}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-text-muted transition-transform",
            isOpen && "rotate-180"
          )}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-1  rounded-lg border border-border bg-surface-overlay shadow-lg">
          <div className="p-2">
            <input
              type="text"
              placeholder="Search employees..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-border bg-surface-base px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-2 border-b border-border px-3 pb-2">
            <button
              onClick={selectAll}
              className="text-xs text-brand-primary hover:underline"
            >
              Select All
            </button>
            <span className="text-text-muted">·</span>
            <button
              onClick={clearAll}
              className="text-xs text-text-secondary hover:underline"
            >
              Clear
            </button>
          </div>

          <div className="max-h-60 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-text-muted">
                No employees found
              </p>
            ) : (
              filtered.map((emp) => (
                <button
                  key={emp.id}
                  onClick={() => toggle(emp.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                    selectedIds.includes(emp.id)
                      ? "bg-brand-primary/10 text-text-primary"
                      : "text-text-secondary hover:bg-surface-hover"
                  )}
                >
                  <div
                    className={cn(
                      "flex h-4 w-4 items-center justify-center rounded border",
                      selectedIds.includes(emp.id)
                        ? "border-brand-primary bg-brand-primary"
                        : "border-border"
                    )}
                  >
                    {selectedIds.includes(emp.id) && (
                      <Check className="h-3 w-3 text-white" />
                    )}
                  </div>
                  <span className="truncate">{emp.fullName}</span>
                  {emp.jobTitle && (
                    <span className="ml-auto truncate text-xs text-text-muted">
                      {emp.jobTitle}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
