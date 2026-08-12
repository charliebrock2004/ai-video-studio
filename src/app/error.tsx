"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Route-level error boundary. Without this, an unhandled server error renders
 * Next's default page with no way back and no indication of what to do.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] render error", error);
  }, [error]);

  return (
    <div className="relative z-10 flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="panel w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold tracking-tight">
          Something went wrong on this page
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-dim">
          This is usually a missing service or environment variable on the
          server. The deployment status page lists exactly what is required.
        </p>
        {error.digest ? (
          <p className="mt-3 text-[11px] text-ink-faint">
            Reference: {error.digest}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            onClick={reset}
            className="ring-focus tap-safe h-11 rounded-xl bg-linear-to-b from-iris-bright to-iris px-5 text-sm font-medium text-white"
          >
            Try again
          </button>
          <Link
            href="/setup"
            className="ring-focus tap-safe flex h-11 items-center rounded-xl border border-white/12 px-5 text-sm text-ink-dim transition-colors hover:text-ink"
          >
            Deployment status
          </Link>
        </div>
      </div>
    </div>
  );
}
