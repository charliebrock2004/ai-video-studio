import { forbidden, json, notFound, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { favorites, videoGenerations } from "@/db/schema";

type Context = { params: Promise<{ id: string }> };

/** Toggle favourite state. Idempotent per direction. */
export const POST = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.mutate, user.id);
  const { id } = await context.params;

  const generation = await db.query.videoGenerations.findFirst({
    where: eq(videoGenerations.id, id),
    columns: { userId: true },
  });
  if (!generation) throw notFound("That generation no longer exists.");
  if (generation.userId !== user.id) throw forbidden();

  const existing = await db.query.favorites.findFirst({
    where: eq(favorites.generationId, id),
  });

  if (existing) {
    await db.delete(favorites).where(eq(favorites.id, existing.id));
    return json({ favorite: false });
  }

  await db.insert(favorites).values({ userId: user.id, generationId: id });
  return json({ favorite: true });
});
