import type { SetupReport } from "@/lib/setup";

/**
 * Renders the deployment configuration report. Shown on /setup and above the
 * sign-in form whenever a blocking check fails, so a broken deploy explains
 * itself instead of returning an opaque error.
 */
export function SetupReportView({ report }: { report: SetupReport }) {
  const blocking = report.checks.filter((check) => !check.ok && check.blocking);

  return (
    <div className="panel p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span
          className={`mt-1 size-2.5 shrink-0 rounded-full ${
            report.ready ? "bg-ok" : "bg-danger"
          }`}
        />
        <div className="min-w-0">
          <h2 className="text-base font-medium">
            {report.ready
              ? "Configuration complete"
              : "Configuration required"}
          </h2>
          <p className="mt-1 text-sm text-ink-dim">
            {report.ready
              ? "Every required service is connected."
              : `${blocking.length} required ${
                  blocking.length === 1 ? "setting is" : "settings are"
                } missing. Add the environment variables below, then redeploy.`}
          </p>
        </div>
      </div>

      <ul className="mt-5 flex flex-col gap-2.5">
        {report.checks.map((check) => (
          <li
            key={check.id}
            className="rounded-xl border border-white/8 bg-surface-2/40 p-3.5"
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className={`size-1.5 rounded-full ${
                  check.ok
                    ? "bg-ok"
                    : check.blocking
                      ? "bg-danger"
                      : "bg-warn"
                }`}
              />
              <span className="text-sm font-medium">{check.label}</span>
              <span
                className={`ml-auto text-[11px] uppercase tracking-wider ${
                  check.ok
                    ? "text-ok"
                    : check.blocking
                      ? "text-danger"
                      : "text-warn"
                }`}
              >
                {check.ok ? "ok" : check.blocking ? "required" : "optional"}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-dim">
              {check.detail}
            </p>
            {!check.ok ? (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {check.requiredEnv.map((name) => (
                  <code
                    key={name}
                    className="rounded bg-white/6 px-1.5 py-0.5 text-[11px] text-ink-dim"
                  >
                    {name}
                  </code>
                ))}
              </p>
            ) : null}
          </li>
        ))}
      </ul>

      <p className="mt-5 text-xs leading-relaxed text-ink-faint">
        On Netlify these go in <strong>Site configuration → Environment
        variables</strong>. Changing them requires a redeploy to take effect.
        Full setup instructions are in the project README.
      </p>
    </div>
  );
}
