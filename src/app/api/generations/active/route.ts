import { json, requireUser, route } from "@/lib/api/http";
import { getBalance } from "@/lib/credits";
import { db } from "@/lib/db";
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

  const active = await db.videoGeneration.findMany({
    where: { userId: user.id, status: { in: ["QUEUED", "PROCESSING"] } },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { id: true },
  });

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
