import Link from "next/link";
import { SetupReportView } from "@/components/setup/SetupReportView";
import { IconSparkle } from "@/components/ui/icons";
import { inspectSetup } from "@/lib/setup";

export const metadata = { title: "Setup" };
export const dynamic = "force-dynamic";

/**
 * Deployment status page. The first place to look after a deploy — it names the
 * exact environment variables that are missing.
 */
export default async function SetupPage() {
  const report = await inspectSetup();

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 py-10 sm:px-8">
      <Link href="/" className="mb-8 flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-iris to-iris-deep text-white">
          <IconSparkle className="size-4.5" />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">
          Lumen Studio
        </span>
      </Link>

      <h1 className="mb-2 text-2xl font-semibold tracking-tight">
        Deployment status
      </h1>
      <p className="mb-6 text-sm text-ink-dim">
        Serving from <code className="text-ink-dim">{report.appUrl}</code>
        {report.serverless ? " · serverless runtime detected" : ""}
      </p>

      <SetupReportView report={report} />

      {report.ready ? (
        <Link
          href="/signin"
          className="ring-focus mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-linear-to-b from-iris-bright to-iris px-5 text-sm font-medium text-white"
        >
          Continue to sign in
        </Link>
      ) : null}
    </div>
  );
}
