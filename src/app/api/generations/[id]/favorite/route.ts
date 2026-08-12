import { forbidden, json, notFound, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { db } from "@/lib/db";

type Context = { params: Promise<{ id: string }> };

/** Toggle favourite state. Idempotent per direction. */
export const POST = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.mutate, user.id);
  const { id } = await context.params;

  const generation = await db.videoGeneration.findUnique({
    where: { id },
    select: { userId: true },
  });
  if (!generation) throw notFound("That generation no longer exists.");
  if (generation.userId !== user.id) throw forbidden();

  const existing = await db.favorite.findUnique({
    where: { generationId: id },
  });

  if (existing) {
    await db.favorite.delete({ where: { id: existing.id } });
    return json({ favorite: false });
  }

  await db.favorite.create({ data: { userId: user.id, generationId: id } });
  return json({ favorite: true });
});
