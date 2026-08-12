import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { SessionProvider } from "@/components/session/SessionProvider";
import { getSessionUser } from "@/lib/auth/session";
import { getBalance } from "@/lib/credits";
import { db } from "@/lib/db";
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

  const [credits, settings, counts] = await Promise.all([
    getBalance(user.id),
    db.userSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    }),
    db.videoGeneration.groupBy({
      by: ["status"],
      where: { userId: user.id },
      _count: { _all: true },
    }),
  ]);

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
          counts.map((row) => [row.status, row._count._all]),
        ),
      }}
    >
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
