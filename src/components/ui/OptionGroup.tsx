"use client";

import { cn } from "@/lib/cn";
import type { OptionMeta } from "@/lib/domain/options";

interface OptionGroupProps<T extends string | number> {
  label?: string;
  options: OptionMeta<T>[];
  value: T;
  onChange: (value: T) => void;
  /** "chips" wraps; "scroll" keeps one row that scrolls horizontally on phones. */
  layout?: "chips" | "scroll" | "grid";
  columns?: number;
  renderExtra?: (option: OptionMeta<T>) => React.ReactNode;
  className?: string;
}

export function OptionGroup<T extends string | number>({
  label,
  options,
  value,
  onChange,
  layout = "chips",
  columns = 2,
  renderExtra,
  className,
}: OptionGroupProps<T>) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label ? (
        <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
          {label}
        </span>
      ) : null}
      <div
        role="radiogroup"
        aria-label={label}
        className={cn(
          layout === "chips" && "flex flex-wrap gap-2",
          layout === "scroll" &&
            "no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5",
          layout === "grid" && "grid gap-2",
        )}
        style={
          layout === "grid"
            ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
            : undefined
        }
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={String(option.value)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value)}
              className={cn(
                "ring-focus tap-safe group relative flex min-h-11 shrink-0 flex-col items-start justify-center",
                "rounded-xl border px-3.5 py-2 text-left transition-all duration-200",
                active
                  ? "border-iris/60 bg-iris/12 text-ink shadow-[0_8px_24px_-14px_rgba(123,108,255,0.9)]"
                  : "border-white/10 bg-surface-2/50 text-ink-dim hover:border-white/20 hover:text-ink",
              )}
            >
              <span className="text-sm font-medium">{option.label}</span>
              {option.hint ? (
                <span
                  className={cn(
                    "text-[11px] transition-colors",
                    active ? "text-iris-bright" : "text-ink-faint",
                  )}
                >
                  {option.hint}
                </span>
              ) : null}
              {renderExtra?.(option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
