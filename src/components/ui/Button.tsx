"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-linear-to-b from-iris-bright to-iris text-white shadow-[0_10px_30px_-12px_rgba(123,108,255,0.9)] hover:from-iris hover:to-iris-deep active:scale-[0.985]",
  secondary:
    "bg-surface-2 text-ink border border-white/10 hover:bg-surface-3 active:scale-[0.985]",
  outline:
    "bg-transparent text-ink-dim border border-white/12 hover:text-ink hover:border-white/25",
  ghost: "bg-transparent text-ink-dim hover:text-ink hover:bg-white/5",
  danger:
    "bg-danger/12 text-danger border border-danger/30 hover:bg-danger/20",
};

// Heights meet the 44px iOS tap-target minimum at md and above; sm is reserved
// for dense desktop toolbars that also expose a larger action elsewhere.
const SIZES: Record<Size, string> = {
  sm: "h-9 px-3 text-[13px] gap-1.5 rounded-[10px]",
  md: "h-11 px-4 text-sm gap-2 rounded-xl",
  lg: "h-13 px-6 text-[15px] gap-2.5 rounded-2xl",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "secondary",
      size = "md",
      loading = false,
      icon,
      fullWidth,
      className,
      children,
      disabled,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "ring-focus tap-safe inline-flex select-none items-center justify-center font-medium transition-all duration-200",
          "disabled:pointer-events-none disabled:opacity-45",
          VARIANTS[variant],
          SIZES[size],
          fullWidth && "w-full",
          className,
        )}
        {...props}
      >
        {loading ? (
          <span
            aria-hidden
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80"
          />
        ) : (
          icon
        )}
        {children}
      </button>
    );
  },
);
