import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { hasAuthSecret, hasDatabaseUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  // A deployment with no database cannot resolve a session at all. Send the
  // operator to the setup report instead of failing inside the auth layer.
  if (!hasDatabaseUrl() || !hasAuthSecret()) redirect("/setup");

  const user = await getSessionUser().catch(() => null);
  redirect(user ? "/dashboard" : "/signin");
}
