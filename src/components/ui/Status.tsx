import { cn } from "@/lib/cn";
import type { GenerationStatus } from "@/lib/domain/options";

const STATUS_STYLE: Record<GenerationStatus, { label: string; cls: string }> = {
  QUEUED: { label: "Queued", cls: "text-warn bg-warn/10 border-warn/25" },
  PROCESSING: {
    label: "Generating",
    cls: "text-aqua bg-aqua/10 border-aqua/25",
  },
  COMPLETED: { label: "Ready", cls: "text-ok bg-ok/10 border-ok/25" },
  FAILED: { label: "Failed", cls: "text-danger bg-danger/10 border-danger/25" },
  CANCELLED: {
    label: "Cancelled",
    cls: "text-ink-faint bg-white/5 border-white/12",
  },
};

export function StatusPill({
  status,
  className,
}: {
  status: GenerationStatus;
  className?: string;
}) {
  const meta = STATUS_STYLE[status];
  const live = status === "QUEUED" || status === "PROCESSING";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        meta.cls,
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full bg-current",
          live && "animate-pulse",
        )}
      />
      {meta.label}
    </span>
  );
}

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-ink-dim",
        className,
      )}
    >
      {children}
    </span>
  );
}
