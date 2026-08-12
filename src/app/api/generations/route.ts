import type { Prisma } from "@prisma/client";
import { json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { db } from "@/lib/db";
import { createGeneration, reapStaleGenerations } from "@/lib/generation/service";
import { toGenerationDto } from "@/lib/generation/serialize";
import { getBalance } from "@/lib/credits";
import {
  createGenerationSchema,
  listGenerationsSchema,
} from "@/lib/validation/schemas";

const DEFAULT_LIMIT = 24;

const SINCE_MS: Record<string, number> = {
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

export const GET = route(async (request: Request) => {
  const user = await requireUser();

  // Opportunistic cleanup: no generation can stay stuck just because the
  // process that started it went away.
  await reapStaleGenerations(user.id);

  const url = new URL(request.url);
  const query = listGenerationsSchema.parse(
    Object.fromEntries(url.searchParams.entries()),
  );

  const where: Prisma.VideoGenerationWhereInput = { userId: user.id };

  if (query.q) where.prompt = { contains: query.q };
  if (query.status) where.status = query.status;
  if (query.model) where.model = query.model;
  if (query.aspectRatio) where.aspectRatio = query.aspectRatio;
  if (query.favorites) where.favorite = { isNot: null };

  const sinceMs = query.since ? SINCE_MS[query.since] : undefined;
  if (sinceMs) where.createdAt = { gte: new Date(Date.now() - sinceMs) };

  const limit = query.limit ?? DEFAULT_LIMIT;
  const orderBy: Prisma.VideoGenerationOrderByWithRelationInput = {
    createdAt: query.sort === "oldest" ? "asc" : "desc",
  };

  const rows = await db.videoGeneration.findMany({
    where,
    orderBy,
    take: limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    include: { favorite: { select: { id: true } } },
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  return json({
    generations: page.map(toGenerationDto),
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  });
});

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.generate, user.id);

  const input = createGenerationSchema.parse(await request.json());
  const generation = await createGeneration(user.id, input);
  const balance = await getBalance(user.id);

  return json(
    {
      generation: toGenerationDto(generation),
      credits: { available: balance.available, reserved: balance.reserved },
    },
    { status: 201 },
  );
});
