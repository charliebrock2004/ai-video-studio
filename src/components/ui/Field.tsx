"use client";

import { forwardRef, useId } from "react";
import { cn } from "@/lib/cn";

const CONTROL_BASE =
  "w-full bg-surface-2/70 border border-white/10 text-ink placeholder:text-ink-faint " +
  "rounded-xl px-3.5 transition-colors ring-focus " +
  "hover:border-white/16 focus:border-iris/60 disabled:opacity-50";

export interface LabelledProps {
  label?: string;
  hint?: string;
  error?: string;
  className?: string;
}

export function FieldShell({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
}: LabelledProps & { htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={htmlFor}
          className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint"
        >
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-ink-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextInput = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & LabelledProps
>(function TextInput({ label, hint, error, className, ...props }, ref) {
  const id = useId();
  return (
    <FieldShell
      label={label}
      hint={hint}
      error={error}
      htmlFor={props.id ?? id}
      className={className}
    >
      <input
        ref={ref}
        id={props.id ?? id}
        // 16px minimum font-size stops iOS Safari from zooming on focus.
        className={cn(CONTROL_BASE, "h-11 text-[16px] sm:text-sm")}
        {...props}
      />
    </FieldShell>
  );
});

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & LabelledProps
>(function TextArea({ label, hint, error, className, ...props }, ref) {
  const id = useId();
  return (
    <FieldShell
      label={label}
      hint={hint}
      error={error}
      htmlFor={props.id ?? id}
      className={className}
    >
      <textarea
        ref={ref}
        id={props.id ?? id}
        className={cn(
          CONTROL_BASE,
          "scroll-slim resize-none py-3 text-[16px] leading-relaxed sm:text-sm",
        )}
        {...props}
      />
    </FieldShell>
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & LabelledProps
>(function Select({ label, hint, error, className, children, ...props }, ref) {
  const id = useId();
  return (
    <FieldShell
      label={label}
      hint={hint}
      error={error}
      htmlFor={props.id ?? id}
      className={className}
    >
      <div className="relative">
        <select
          ref={ref}
          id={props.id ?? id}
          className={cn(
            CONTROL_BASE,
            "h-11 appearance-none pr-9 text-[16px] sm:text-sm",
            "[&>option]:bg-surface-2 [&>option]:text-ink",
          )}
          {...props}
        >
          {children}
        </select>
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </FieldShell>
  );
});
