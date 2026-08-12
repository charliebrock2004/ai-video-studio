import { LibraryView } from "@/components/library/LibraryView";
import { getSessionUser } from "@/lib/auth/session";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { favorites, videoGenerations } from "@/db/schema";
import { toGenerationDto } from "@/lib/generation/serialize";

export const metadata = { title: "Favorites" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

export default async function FavoritesPage() {
  const user = await getSessionUser();
  if (!user) return null;

  // Inner-join the favourites table so only starred generations come back.
  const joined = await db
    .select({ id: videoGenerations.id })
    .from(videoGenerations)
    .innerJoin(favorites, eq(favorites.generationId, videoGenerations.id))
    .where(
      and(eq(videoGenerations.userId, user.id), isNotNull(favorites.id)),
    )
    .orderBy(desc(videoGenerations.createdAt))
    .limit(PAGE_SIZE + 1);

  const rows = (
    await Promise.all(
      joined.map((row) =>
        db.query.videoGenerations.findFirst({
          where: eq(videoGenerations.id, row.id),
          with: { favorite: { columns: { id: true } } },
        }),
      ),
    )
  ).filter((row): row is NonNullable<typeof row> => Boolean(row));

  const hasMore = rows.length > PAGE_SIZE;
  const page = hasMore ? rows.slice(0, PAGE_SIZE) : rows;

  return (
    <LibraryView
      favoritesOnly
      title="Favorites"
      description="The generations you've starred."
      initial={page.map((row) => toGenerationDto({ ...row, favorite: row.favorite ?? null }))}
      initialCursor={hasMore ? (page[page.length - 1]?.id ?? null) : null}
    />
  );
}
