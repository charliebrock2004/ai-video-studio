import { forbidden, json, notFound, requireUser, route } from "@/lib/api/http";
import { db } from "@/lib/db";
import { toGenerationDto } from "@/lib/generation/serialize";
import { isTerminal, syncGeneration } from "@/lib/generation/service";
import { deleteAsset } from "@/lib/storage";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;

  const existing = await db.videoGeneration.findUnique({
    where: { id },
    select: { userId: true, status: true },
  });
  if (!existing) throw notFound("That generation no longer exists.");
  if (existing.userId !== user.id) throw forbidden();

  // Refresh from the provider only while the job can still change.
  const generation = isTerminal(existing.status)
    ? await db.videoGeneration.findUnique({
        where: { id },
        include: { favorite: { select: { id: true } } },
      })
    : await syncGeneration(id);

  if (!generation) throw notFound("That generation no longer exists.");
  return json({ generation: toGenerationDto(generation) });
});

export const DELETE = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;

  const generation = await db.videoGeneration.findUnique({ where: { id } });
  if (!generation) throw notFound("That generation no longer exists.");
  if (generation.userId !== user.id) throw forbidden();

  // Remove the blobs first; an orphaned row is recoverable, an orphaned object
  // in a bucket is not.
  await deleteAsset(generation.outputVideo);
  await deleteAsset(generation.thumbnail);

  await db.videoGeneration.delete({ where: { id } });

  return json({ ok: true });
});
