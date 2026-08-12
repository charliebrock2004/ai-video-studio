import { json, requireUser, route } from "@/lib/api/http";
import { getBalance } from "@/lib/credits";
import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { userSettings, videoGenerations } from "@/db/schema";
import { providerSummaries } from "@/lib/providers/registry";
import { PRICING } from "@/lib/domain/pricing";

/** Session bootstrap: identity, credits, settings and the provider registry. */
export const GET = route(async () => {
  const user = await requireUser();

  const balance = await getBalance(user.id);

  const [settings] = await db
    .insert(userSettings)
    .values({ userId: user.id })
    .onConflictDoUpdate({
      target: userSettings.userId,
      // No-op update so the existing row is returned rather than nothing.
      set: { userId: user.id },
    })
    .returning();

  const statusCounts = await db
    .select({ status: videoGenerations.status, total: count() })
    .from(videoGenerations)
    .where(eq(videoGenerations.userId, user.id))
    .groupBy(videoGenerations.status);


  return json({
    user,
    credits: {
      available: balance.available,
      reserved: balance.reserved,
      lifetimeOut: balance.lifetimeOut,
    },
    settings,
    providers: providerSummaries(),
    pricing: PRICING,
    counts: Object.fromEntries(
      statusCounts.map((row) => [row.status, row.total]),
    ),
  });
});
