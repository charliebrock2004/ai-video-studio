import { json, requireUser, route } from "@/lib/api/http";
import { getBalance } from "@/lib/credits";
import { db } from "@/lib/db";
import { providerSummaries } from "@/lib/providers/registry";
import { PRICING } from "@/lib/domain/pricing";

/** Session bootstrap: identity, credits, settings and the provider registry. */
export const GET = route(async () => {
  const user = await requireUser();

  const [balance, settings, counts] = await Promise.all([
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
      counts.map((row) => [row.status, row._count._all]),
    ),
  });
});
