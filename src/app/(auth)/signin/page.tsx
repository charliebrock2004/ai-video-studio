import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/app/(auth)/signin/SignInForm";
import { AuthCard } from "@/components/auth/AuthCard";
import { getSessionUser } from "@/lib/auth/session";

export const metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getSessionUser()) redirect("/dashboard");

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
