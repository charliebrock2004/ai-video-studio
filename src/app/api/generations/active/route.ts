import { json, requireUser, route } from "@/lib/api/http";
import { getBalance } from "@/lib/credits";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { videoGenerations } from "@/db/schema";
import { toGenerationDto } from "@/lib/generation/serialize";
import { reapStaleGenerations, syncGeneration } from "@/lib/generation/service";

/**
 * Polling endpoint for the generation queue.
 *
 * Returns every in-flight generation after refreshing each one against its
 * provider, plus the live credit balance so the header stays accurate without a
 * second request.
 */
export const GET = route(async () => {
  const user = await requireUser();
  await reapStaleGenerations(user.id);

  const active = await db
    .select({ id: videoGenerations.id })
    .from(videoGenerations)
    .where(
      and(
        eq(videoGenerations.userId, user.id),
        inArray(videoGenerations.status, ["QUEUED", "PROCESSING"]),
      ),
    )
    .orderBy(desc(videoGenerations.createdAt))
    .limit(6);

  const refreshed = await Promise.all(
    active.map((row) => syncGeneration(row.id).catch(() => null)),
  );

  const balance = await getBalance(user.id);

  return json({
    generations: refreshed
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .map(toGenerationDto),
    credits: { available: balance.available, reserved: balance.reserved },
  });
});
