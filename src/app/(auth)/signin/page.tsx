import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/app/(auth)/signin/SignInForm";
import { AuthCard } from "@/components/auth/AuthCard";
import { SetupReportView } from "@/components/setup/SetupReportView";
import { getSessionUser } from "@/lib/auth/session";
import { inspectSetup } from "@/lib/setup";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function SignInPage() {
  // Surface deployment problems here rather than letting sign-in fail with a
  // generic error: this is the first page a new deployment lands on.
  const report = await inspectSetup().catch(() => null);
  if (report && !report.ready) {
    return (
      <div className="flex flex-col gap-4">
        <SetupReportView report={report} />
      </div>
    );
  }

  if (await getSessionUser().catch(() => null)) redirect("/dashboard");

  return (
    <AuthCard
      title="Sign in"
      subtitle="Pick up where you left off in your studio."
      footer={
        <span>
          New here?{" "}
          <Link href="/signup" className="text-iris-bright hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <SignInForm />
    </AuthCard>
  );
}
