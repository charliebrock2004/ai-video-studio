import { forbidden, json, notFound, requireUser, route } from "@/lib/api/http";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { videoGenerations } from "@/db/schema";
import { toGenerationDto } from "@/lib/generation/serialize";
import {
  isTerminal,
  loadGeneration,
  syncGeneration,
} from "@/lib/generation/service";
import { deleteAsset } from "@/lib/storage";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;

  const existing = await db.query.videoGenerations.findFirst({
    where: eq(videoGenerations.id, id),
    columns: { userId: true, status: true },
  });
  if (!existing) throw notFound("That generation no longer exists.");
  if (existing.userId !== user.id) throw forbidden();

  // Refresh from the provider only while the job can still change.
  const generation = isTerminal(existing.status)
    ? await loadGeneration(id)
    : await syncGeneration(id);

  if (!generation) throw notFound("That generation no longer exists.");
  return json({ generation: toGenerationDto(generation) });
});

export const DELETE = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;

  const generation = await db.query.videoGenerations.findFirst({
    where: eq(videoGenerations.id, id),
  });
  if (!generation) throw notFound("That generation no longer exists.");
  if (generation.userId !== user.id) throw forbidden();

  // Remove the blobs first; an orphaned row is recoverable, an orphaned object
  // in a bucket is not.
  await deleteAsset(generation.outputVideo);
  await deleteAsset(generation.thumbnail);

  await db.delete(videoGenerations).where(eq(videoGenerations.id, id));

  return json({ ok: true });
});
