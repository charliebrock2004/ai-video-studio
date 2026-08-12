"use client";

import { useEffect } from "react";
import { cn } from "@/lib/cn";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Full-bleed viewer for video playback vs. a centred dialog. */
  variant?: "dialog" | "viewer";
  labelledBy?: string;
  className?: string;
}

export function Modal({
  open,
  onClose,
  children,
  variant = "dialog",
  labelledBy,
  className,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="animate-fade fixed inset-0 z-50 flex items-end justify-center sm:items-center"
    >
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-void/80 backdrop-blur-md"
      />
      <div
        className={cn(
          "animate-rise relative z-10 w-full",
          variant === "dialog"
            ? "panel max-h-[90dvh] overflow-y-auto scroll-slim rounded-b-none p-5 sm:max-w-lg sm:rounded-b-[20px] sm:p-6"
            : "flex max-h-[100dvh] max-w-[min(1200px,100vw)] flex-col p-3 sm:p-6",
          className,
        )}
        style={{ paddingBottom: `calc(1.25rem + var(--safe-b))` }}
      >
        {children}
      </div>
    </div>
  );
}

export function ModalHeader({
  title,
  description,
  onClose,
  id,
}: {
  title: string;
  description?: string;
  onClose?: () => void;
  id?: string;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-sm text-ink-dim">{description}</p>
        ) : null}
      </div>
      {onClose ? (
        <button
          onClick={onClose}
          aria-label="Close"
          className="ring-focus tap-safe -mr-1 -mt-1 grid size-9 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
        >
          <svg viewBox="0 0 20 20" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
