import { LibraryView } from "@/components/library/LibraryView";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { toGenerationDto } from "@/lib/generation/serialize";

export const metadata = { title: "Favorites" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

export default async function FavoritesPage() {
  const user = await getSessionUser();
  if (!user) return null;

  const rows = await db.videoGeneration.findMany({
    where: { userId: user.id, favorite: { isNot: null } },
    orderBy: { createdAt: "desc" },
    take: PAGE_SIZE + 1,
    include: { favorite: { select: { id: true } } },
  });

  const hasMore = rows.length > PAGE_SIZE;
  const page = hasMore ? rows.slice(0, PAGE_SIZE) : rows;

  return (
    <LibraryView
      favoritesOnly
      title="Favorites"
      description="The generations you've starred."
      initial={page.map(toGenerationDto)}
      initialCursor={hasMore ? (page[page.length - 1]?.id ?? null) : null}
    />
  );
}
