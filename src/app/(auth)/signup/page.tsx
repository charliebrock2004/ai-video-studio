import Link from "next/link";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/app/(auth)/signup/SignUpForm";
import { AuthCard } from "@/components/auth/AuthCard";
import { getSessionUser } from "@/lib/auth/session";
import { PRICING } from "@/lib/domain/pricing";

export const metadata = { title: "Create account" };

export default async function SignUpPage() {
  if (await getSessionUser()) redirect("/dashboard");

  return (
    <AuthCard
      title="Create your studio"
      subtitle={`Start with ${PRICING.signupGrant} credits — enough to explore every model tier.`}
      footer={
        <span>
          Already have an account?{" "}
          <Link href="/signin" className="text-iris-bright hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <SignUpForm />
    </AuthCard>
  );
}
