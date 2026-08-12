import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  lt,
  or,
  type SQL,
} from "drizzle-orm";
import { json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { db } from "@/lib/db";
import { videoGenerations } from "@/db/schema";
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

  const filters: SQL[] = [eq(videoGenerations.userId, user.id)];

  // ilike with escaped wildcards keeps the search case-insensitive without
  // letting a user's own % or _ characters widen the match.
  if (query.q) {
    const escaped = query.q.replace(/[\\%_]/g, (c) => `\\${c}`);
    filters.push(ilike(videoGenerations.prompt, `%${escaped}%`));
  }
  if (query.status) filters.push(eq(videoGenerations.status, query.status));
  if (query.model) filters.push(eq(videoGenerations.model, query.model));
  if (query.aspectRatio) {
    filters.push(eq(videoGenerations.aspectRatio, query.aspectRatio));
  }

  const sinceMs = query.since ? SINCE_MS[query.since] : undefined;
  if (sinceMs) {
    filters.push(
      gte(videoGenerations.createdAt, new Date(Date.now() - sinceMs)),
    );
  }

  const ascending = query.sort === "oldest";

  // Keyset pagination. Prisma's `cursor` + `skip: 1` is replaced by comparing
  // against the cursor row's createdAt, with the id as a tiebreaker so rows
  // sharing a timestamp are never skipped or repeated.
  if (query.cursor) {
    const cursorRow = await db.query.videoGenerations.findFirst({
      where: and(
        eq(videoGenerations.id, query.cursor),
        eq(videoGenerations.userId, user.id),
      ),
      columns: { createdAt: true, id: true },
    });

    if (cursorRow) {
      const after = ascending
        ? or(
            gt(videoGenerations.createdAt, cursorRow.createdAt),
            and(
              eq(videoGenerations.createdAt, cursorRow.createdAt),
              gt(videoGenerations.id, cursorRow.id),
            ),
          )
        : or(
            lt(videoGenerations.createdAt, cursorRow.createdAt),
            and(
              eq(videoGenerations.createdAt, cursorRow.createdAt),
              lt(videoGenerations.id, cursorRow.id),
            ),
          );
      if (after) filters.push(after);
    }
  }

  const limit = query.limit ?? DEFAULT_LIMIT;

  const rows = await db.query.videoGenerations.findMany({
    where: and(...filters),
    orderBy: ascending
      ? [asc(videoGenerations.createdAt), asc(videoGenerations.id)]
      : [desc(videoGenerations.createdAt), desc(videoGenerations.id)],
    limit: limit + 1,
    with: { favorite: { columns: { id: true } } },
  });

  // "Favourites only" is applied after loading the relation, matching the
  // previous behaviour of filtering on the presence of a favourite row.
  const matching = query.favorites ? rows.filter((row) => row.favorite) : rows;

  const hasMore = matching.length > limit;
  const page = hasMore ? matching.slice(0, limit) : matching;

  return json({
    generations: page.map((row) =>
      toGenerationDto({ ...row, favorite: row.favorite ?? null }),
    ),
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
