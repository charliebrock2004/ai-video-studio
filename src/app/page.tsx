import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { hasAuthSecret } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  // Without a session secret no session can be resolved. Send the operator to
  // the setup report instead of failing inside the auth layer. The database
  // itself needs no configuration — Netlify provisions it automatically.
  if (!hasAuthSecret()) redirect("/setup");

  const user = await getSessionUser().catch(() => null);
  redirect(user ? "/dashboard" : "/signin");
}
