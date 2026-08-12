import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { SessionProvider } from "@/components/session/SessionProvider";
import { getSessionUser } from "@/lib/auth/session";
import { getBalance } from "@/lib/credits";
import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { userSettings, videoGenerations } from "@/db/schema";
import { providerSummaries } from "@/lib/providers/registry";
import { PRICING } from "@/lib/domain/pricing";

/**
 * Guard for every signed-in route. The session is resolved on the server, so an
 * unauthenticated visitor is redirected before any protected markup is sent.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");

  const credits = await getBalance(user.id);

  const [settingsRow] = await db
    .insert(userSettings)
    .values({ userId: user.id })
    .onConflictDoUpdate({
      target: userSettings.userId,
      // No-op update so the existing row is returned rather than nothing.
      set: { userId: user.id },
    })
    .returning();

  // The upsert always returns a row; this keeps the type non-optional.
  if (!settingsRow) throw new Error("Could not load user settings.");
  const settings = settingsRow;

  const statusCounts = await db
    .select({ status: videoGenerations.status, total: count() })
    .from(videoGenerations)
    .where(eq(videoGenerations.userId, user.id))
    .groupBy(videoGenerations.status);


  return (
    <SessionProvider
      initial={{
        user,
        credits: {
          available: credits.available,
          reserved: credits.reserved,
          lifetimeOut: credits.lifetimeOut,
        },
        settings,
        providers: providerSummaries(),
        pricing: PRICING,
        counts: Object.fromEntries(
          statusCounts.map((row) => [row.status, row.total]),
        ),
      }}
    >
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
