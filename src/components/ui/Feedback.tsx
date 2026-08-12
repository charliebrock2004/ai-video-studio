import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "shimmer overflow-hidden rounded-xl bg-surface-2/60",
        className,
      )}
    />
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center",
        className,
      )}
    >
      {icon ? (
        <div className="mb-4 grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/4 text-ink-dim">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-medium">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm text-ink-dim text-balance">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/** Thin determinate progress bar used by the generation queue. */
export function ProgressBar({
  value,
  indeterminate,
  className,
}: {
  value: number;
  indeterminate?: boolean;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-valuenow={indeterminate ? undefined : Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        "h-1 w-full overflow-hidden rounded-full bg-white/8",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full bg-linear-to-r from-iris to-aqua transition-[width] duration-700 ease-out",
          indeterminate && "shimmer",
        )}
        style={{ width: `${Math.min(100, Math.max(3, value))}%` }}
      />
    </div>
  );
}
